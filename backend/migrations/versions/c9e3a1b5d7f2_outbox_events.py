"""Transactional outbox of change events (MyChart <-> Hyperspace live updates).

Revision ID: c9e3a1b5d7f2
Revises: b8d2f0a4c6e1

outbox_events: one row per recipient, written in the same transaction as the domain
change. Identifiers only (topic + resource id), never clinical content. Consumers read
their own rows in id order from a cursor.

Nothing existing changes. Downgrade drops the table (events are not a source of truth).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c9e3a1b5d7f2"
down_revision: str | Sequence[str] | None = "b8d2f0a4c6e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "outbox_events",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("clinic_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("topic", sa.String(length=40), nullable=False),
        sa.Column("resource_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("dedupe_key", sa.String(length=200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("event_id", name="outbox_events_event_id_key"),
    )
    op.create_index("ix_outbox_events_user_id_id", "outbox_events", ["user_id", "id"])
    op.create_index(
        "uq_outbox_events_user_dedupe",
        "outbox_events",
        ["user_id", "dedupe_key"],
        unique=True,
        postgresql_where=sa.text("dedupe_key IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_table("outbox_events")

"""Profile photos for professionals (no approval).

Revision ID: e2a4c6e8f0b1
Revises: d0f4b2c6e8a3

- staff_photos: at most one photo per account (unique user_id); replaced or removed
  photos are deleted at once, row and file (queued in storage_deletions), so the runtime
  role gets SELECT/INSERT/DELETE and no UPDATE.
- Audit actions for uploading and removing one.

Downgrade refuses while any staff photo exists.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e2a4c6e8f0b1"
down_revision: str | Sequence[str] | None = "d0f4b2c6e8a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AUDIT_ACTIONS = ("staff_photo_uploaded", "staff_photo_removed")


def upgrade() -> None:
    op.create_table(
        "staff_photos",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("clinic_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("storage_key", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["clinic_id"], ["clinics.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.UniqueConstraint("user_id"),
        sa.UniqueConstraint("storage_key"),
    )
    for value in AUDIT_ACTIONS:
        op.execute(f"ALTER TYPE audit_action ADD VALUE IF NOT EXISTS '{value}'")


def downgrade() -> None:
    in_use = op.get_bind().execute(sa.text("SELECT count(*) FROM staff_photos")).scalar_one()
    if in_use:
        raise RuntimeError(f"Refusing to downgrade: {in_use} staff photos would be lost.")
    op.drop_table("staff_photos")
    # audit_action labels stay, as in every other migration.

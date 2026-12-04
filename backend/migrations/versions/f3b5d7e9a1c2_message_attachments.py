"""Files, photos and voice notes in conversations.

Revision ID: f3b5d7e9a1c2
Revises: e2a4c6e8f0b1

- message_attachments: one per message; a stored file of its own (PDF, PNG/JPEG, or an
  audio recording) or a reference to a document already in the patient's record.
  Append-only for the runtime role (app/db_provisioning.py), like the messages.
- Audit action for opening one.

Downgrade refuses while any attachment exists.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f3b5d7e9a1c2"
down_revision: str | Sequence[str] | None = "e2a4c6e8f0b1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "message_attachments",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("clinic_id", sa.UUID(), nullable=False),
        sa.Column("conversation_id", sa.UUID(), nullable=False),
        sa.Column("message_id", sa.UUID(), nullable=False),
        sa.Column("uploaded_by_user_id", sa.UUID(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("document_id", sa.UUID(), nullable=True),
        sa.Column("storage_key", sa.String(length=64), nullable=True),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("file_size", sa.Integer(), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["clinic_id"], ["clinics.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="RESTRICT"),
        sa.UniqueConstraint("message_id"),
        sa.UniqueConstraint("storage_key"),
        sa.CheckConstraint("kind IN ('file', 'image', 'audio', 'document')", name="ck_message_attachments_kind"),
        sa.CheckConstraint(
            "(kind = 'document') = (document_id IS NOT NULL) AND (kind = 'document') = (storage_key IS NULL)",
            name="ck_message_attachments_source",
        ),
        sa.CheckConstraint(
            "duration_seconds IS NULL OR (kind = 'audio' AND duration_seconds BETWEEN 1 AND 300)",
            name="ck_message_attachments_duration",
        ),
        sa.CheckConstraint("file_size > 0", name="ck_message_attachments_size"),
    )
    op.create_index("ix_message_attachments_conversation", "message_attachments", ["conversation_id", "created_at"])
    op.execute("ALTER TYPE audit_action ADD VALUE IF NOT EXISTS 'message_attachment_opened'")


def downgrade() -> None:
    in_use = op.get_bind().execute(sa.text("SELECT count(*) FROM message_attachments")).scalar_one()
    if in_use:
        raise RuntimeError(f"Refusing to downgrade: {in_use} message attachments would be lost.")
    op.drop_index("ix_message_attachments_conversation", table_name="message_attachments")
    op.drop_table("message_attachments")
    # audit_action labels stay, as in every other migration.

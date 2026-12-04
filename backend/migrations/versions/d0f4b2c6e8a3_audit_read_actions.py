"""Audit action for exporting the audit trail (reading it was already audited).

Revision ID: d0f4b2c6e8a3
Revises: c9e3a1b5d7f2
"""

from collections.abc import Sequence

from alembic import op

revision: str = "d0f4b2c6e8a3"
down_revision: str | Sequence[str] | None = "c9e3a1b5d7f2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for action in ("audit_log_exported",):
        op.execute(f"ALTER TYPE audit_action ADD VALUE IF NOT EXISTS '{action}'")


def downgrade() -> None:
    # PostgreSQL enum labels on audit_action remain for historical compatibility.
    pass

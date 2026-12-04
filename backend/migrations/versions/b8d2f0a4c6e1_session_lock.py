"""Session lock: locked sessions and the clinic's inactivity policy.

Revision ID: b8d2f0a4c6e1
Revises: a7c1e9d3f5b2

- session_locks: one row per locked session (user + token issue time). A locked session
  is not revoked; it is refused everywhere except unlock, logout and the session probe.
- clinics.session_idle_lock_minutes: the clinic's inactivity limit, 1 to 60 minutes
  (default 10).
- Audit actions for locking, unlocking, failed unlocks and policy changes.

Nothing existing changes. Downgrade drops the lock state and the policy column.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "b8d2f0a4c6e1"
down_revision: str | Sequence[str] | None = "a7c1e9d3f5b2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AUDIT_ACTIONS = ("session_locked", "session_unlocked", "session_unlock_failed", "session_policy_updated")


def upgrade() -> None:
    for action in AUDIT_ACTIONS:
        op.execute(f"ALTER TYPE audit_action ADD VALUE IF NOT EXISTS '{action}'")
    op.add_column(
        "clinics", sa.Column("session_idle_lock_minutes", sa.Integer(), server_default="10", nullable=False)
    )
    op.create_check_constraint(
        "ck_clinics_session_idle_lock_minutes", "clinics", "session_idle_lock_minutes BETWEEN 1 AND 60"
    )
    op.create_table(
        "session_locks",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("token_issued_at", sa.BigInteger(), primary_key=True),
        sa.Column("locked_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("failed_unlocks", sa.Integer(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_table("session_locks")
    op.drop_constraint("ck_clinics_session_idle_lock_minutes", "clinics", type_="check")
    op.drop_column("clinics", "session_idle_lock_minutes")
    # PostgreSQL enum labels on audit_action remain for historical compatibility.

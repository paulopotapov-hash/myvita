"""Autosaved clinical drafts, internal clinical signature and addenda.

Revision ID: a7c1e9d3f5b2
Revises: d5e7f9a1b3c4

- medical_record_drafts: a professional's unsaved note, kept on the server (never in the
  browser). Private to its author; one open draft per author, patient and consultation.
- medical_records.signed_at / signed_by_staff_id / content_hash: the internal clinical
  signature. A signed record's text and attribution are immutable (trigger); sharing with
  the patient remains a separate, reversible decision.
- medical_record_addenda: append-only corrections to a signed record (trigger).
- Audit actions for signing, adding an addendum and discarding a draft.

Nothing existing changes: every current record stays unsigned and editable. Downgrade
refuses while a signed record or an addendum exists (it would drop legal-clinical history).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a7c1e9d3f5b2"
down_revision: str | Sequence[str] | None = "d5e7f9a1b3c4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AUDIT_ACTIONS = ("medical_record_signed", "medical_record_addendum_created", "medical_record_draft_discarded")


def upgrade() -> None:
    for action in AUDIT_ACTIONS:
        op.execute(f"ALTER TYPE audit_action ADD VALUE IF NOT EXISTS '{action}'")

    op.add_column("medical_records", sa.Column("signed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("medical_records", sa.Column("signed_by_staff_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("medical_records", sa.Column("content_hash", sa.String(length=64), nullable=True))
    op.create_foreign_key(
        "medical_records_signed_by_staff_id_fkey",
        "medical_records",
        "staff",
        ["signed_by_staff_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_medical_records_signature_complete",
        "medical_records",
        "(signed_at IS NULL AND signed_by_staff_id IS NULL AND content_hash IS NULL) OR "
        "(signed_at IS NOT NULL AND signed_by_staff_id IS NOT NULL AND content_hash IS NOT NULL)",
    )
    # A signed record is a fact: its text and attribution can no longer change and it
    # cannot be deleted, whatever role runs the statement. Visibility (and the version /
    # updated_at it bumps) stays changeable: publishing is not editing.
    op.execute(
        """
        CREATE FUNCTION medical_records_signed_immutable() RETURNS trigger AS $$
        BEGIN
            IF OLD.signed_at IS NULL THEN
                IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
                RETURN NEW;
            END IF;
            IF TG_OP = 'DELETE' THEN
                RAISE EXCEPTION 'signed medical records cannot be deleted';
            END IF;
            IF NEW.title IS DISTINCT FROM OLD.title
               OR NEW.content IS DISTINCT FROM OLD.content
               OR NEW.author_staff_id IS DISTINCT FROM OLD.author_staff_id
               OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
               OR NEW.clinic_id IS DISTINCT FROM OLD.clinic_id
               OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
               OR NEW.signed_by_staff_id IS DISTINCT FROM OLD.signed_by_staff_id
               OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
               OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
                RAISE EXCEPTION 'signed medical records are immutable; add an addendum';
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        "CREATE TRIGGER medical_records_signed_immutable BEFORE UPDATE OR DELETE ON medical_records "
        "FOR EACH ROW EXECUTE FUNCTION medical_records_signed_immutable()"
    )

    op.create_table(
        "medical_record_addenda",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("record_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("medical_records.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("clinic_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("author_staff_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("staff.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_medical_record_addenda_record_id", "medical_record_addenda", ["record_id"])
    op.execute(
        """
        CREATE FUNCTION medical_record_addenda_append_only() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'medical record addenda are append-only';
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        "CREATE TRIGGER medical_record_addenda_append_only BEFORE UPDATE OR DELETE ON medical_record_addenda "
        "FOR EACH ROW EXECUTE FUNCTION medical_record_addenda_append_only()"
    )

    op.create_table(
        "medical_record_drafts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("clinic_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("patient_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("author_staff_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("staff.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("appointment_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("appointments.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("title", sa.String(length=200), server_default="", nullable=False),
        sa.Column("content", sa.Text(), server_default="", nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("finalized_record_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("medical_records.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("finalized_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_medical_record_drafts_clinic_patient", "medical_record_drafts", ["clinic_id", "patient_id"])
    op.create_index(
        "uq_medical_record_drafts_open_no_appointment",
        "medical_record_drafts",
        ["author_staff_id", "patient_id"],
        unique=True,
        postgresql_where=sa.text("appointment_id IS NULL AND finalized_record_id IS NULL"),
    )
    op.create_index(
        "uq_medical_record_drafts_open_appointment",
        "medical_record_drafts",
        ["author_staff_id", "patient_id", "appointment_id"],
        unique=True,
        postgresql_where=sa.text("appointment_id IS NOT NULL AND finalized_record_id IS NULL"),
    )


def downgrade() -> None:
    bind = op.get_bind()
    signed = bind.execute(sa.text("SELECT count(*) FROM medical_records WHERE signed_at IS NOT NULL")).scalar_one()
    addenda = bind.execute(sa.text("SELECT count(*) FROM medical_record_addenda")).scalar_one()
    if signed or addenda:
        raise RuntimeError("Refusing to downgrade: signed records or addenda exist.")
    op.drop_table("medical_record_drafts")
    op.execute("DROP TRIGGER IF EXISTS medical_record_addenda_append_only ON medical_record_addenda")
    op.execute("DROP FUNCTION IF EXISTS medical_record_addenda_append_only()")
    op.drop_table("medical_record_addenda")
    op.execute("DROP TRIGGER IF EXISTS medical_records_signed_immutable ON medical_records")
    op.execute("DROP FUNCTION IF EXISTS medical_records_signed_immutable()")
    op.drop_constraint("ck_medical_records_signature_complete", "medical_records", type_="check")
    op.drop_constraint("medical_records_signed_by_staff_id_fkey", "medical_records", type_="foreignkey")
    op.drop_column("medical_records", "content_hash")
    op.drop_column("medical_records", "signed_by_staff_id")
    op.drop_column("medical_records", "signed_at")
    # PostgreSQL enum labels on audit_action remain for historical compatibility.

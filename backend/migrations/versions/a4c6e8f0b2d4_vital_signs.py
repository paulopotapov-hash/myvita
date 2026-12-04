"""Vital signs measured by the care team.

Revision ID: a4c6e8f0b2d4
Revises: f3b5d7e9a1c2

- vital_signs: one row per measurement (heart rate, blood pressure, SpO2, temperature,
  weight, height). Append-only for the runtime role (app/db_provisioning.py).
- Audit actions for recording a measurement and viewing the series.

Downgrade refuses while any measurement exists.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a4c6e8f0b2d4"
down_revision: str | Sequence[str] | None = "f3b5d7e9a1c2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MEASURES = ("heart_rate", "systolic", "diastolic", "oxygen_saturation", "temperature", "weight_kg", "height_cm")


def upgrade() -> None:
    op.create_table(
        "vital_signs",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("clinic_id", sa.UUID(), nullable=False),
        sa.Column("patient_id", sa.UUID(), nullable=False),
        sa.Column("recorded_by_staff_id", sa.UUID(), nullable=False),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("heart_rate", sa.SmallInteger(), nullable=True),
        sa.Column("systolic", sa.SmallInteger(), nullable=True),
        sa.Column("diastolic", sa.SmallInteger(), nullable=True),
        sa.Column("oxygen_saturation", sa.SmallInteger(), nullable=True),
        sa.Column("temperature", sa.Numeric(3, 1), nullable=True),
        sa.Column("weight_kg", sa.Numeric(4, 1), nullable=True),
        sa.Column("height_cm", sa.SmallInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["clinic_id"], ["clinics.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["patient_id", "clinic_id"], ["patients.id", "patients.clinic_id"],
            name="fk_vital_signs_patient_clinic", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by_staff_id", "clinic_id"], ["staff.id", "staff.clinic_id"],
            name="fk_vital_signs_staff_clinic", ondelete="RESTRICT",
        ),
        sa.CheckConstraint(" OR ".join(f"{measure} IS NOT NULL" for measure in MEASURES), name="ck_vital_signs_any"),
        sa.CheckConstraint("(systolic IS NULL) = (diastolic IS NULL)", name="ck_vital_signs_pressure_pair"),
        sa.CheckConstraint("heart_rate BETWEEN 20 AND 250", name="ck_vital_signs_heart_rate"),
        sa.CheckConstraint(
            "systolic BETWEEN 50 AND 300 AND diastolic BETWEEN 20 AND 200 AND systolic > diastolic",
            name="ck_vital_signs_pressure",
        ),
        sa.CheckConstraint("oxygen_saturation BETWEEN 50 AND 100", name="ck_vital_signs_oxygen"),
        sa.CheckConstraint("temperature BETWEEN 30 AND 45", name="ck_vital_signs_temperature"),
        sa.CheckConstraint("weight_kg > 0 AND weight_kg <= 400", name="ck_vital_signs_weight"),
        sa.CheckConstraint("height_cm BETWEEN 30 AND 250", name="ck_vital_signs_height"),
    )
    op.create_index("ix_vital_signs_clinic_patient_measured", "vital_signs", ["clinic_id", "patient_id", "measured_at"])
    op.execute("ALTER TYPE audit_action ADD VALUE IF NOT EXISTS 'vital_signs_recorded'")
    op.execute("ALTER TYPE audit_action ADD VALUE IF NOT EXISTS 'vital_signs_viewed'")


def downgrade() -> None:
    in_use = op.get_bind().execute(sa.text("SELECT count(*) FROM vital_signs")).scalar_one()
    if in_use:
        raise RuntimeError(f"Refusing to downgrade: {in_use} vital sign measurements would be lost.")
    op.drop_index("ix_vital_signs_clinic_patient_measured", table_name="vital_signs")
    op.drop_table("vital_signs")
    # audit_action labels stay, as in every other migration.

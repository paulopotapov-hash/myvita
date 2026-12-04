"""Vital signs measured by the care team: one row per measurement session.

Append-only (app/db_provisioning.py): a wrong reading is corrected by recording a new one,
never by editing what was measured. At least one measure per row; blood pressure is both
values or neither. Ranges are physiological limits, not reference ranges: they stop typos
(a heart rate of 720), not unusual readings.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Numeric, SmallInteger, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

MEASURES = ("heart_rate", "systolic", "diastolic", "oxygen_saturation", "temperature", "weight_kg", "height_cm")


class VitalSign(Base):
    __tablename__ = "vital_signs"
    __table_args__ = (
        Index("ix_vital_signs_clinic_patient_measured", "clinic_id", "patient_id", "measured_at"),
        ForeignKeyConstraint(
            ["patient_id", "clinic_id"], ["patients.id", "patients.clinic_id"],
            name="fk_vital_signs_patient_clinic", ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["recorded_by_staff_id", "clinic_id"], ["staff.id", "staff.clinic_id"],
            name="fk_vital_signs_staff_clinic", ondelete="RESTRICT",
        ),
        CheckConstraint(" OR ".join(f"{measure} IS NOT NULL" for measure in MEASURES), name="ck_vital_signs_any"),
        CheckConstraint("(systolic IS NULL) = (diastolic IS NULL)", name="ck_vital_signs_pressure_pair"),
        CheckConstraint("heart_rate BETWEEN 20 AND 250", name="ck_vital_signs_heart_rate"),
        CheckConstraint("systolic BETWEEN 50 AND 300 AND diastolic BETWEEN 20 AND 200 AND systolic > diastolic",
                        name="ck_vital_signs_pressure"),
        CheckConstraint("oxygen_saturation BETWEEN 50 AND 100", name="ck_vital_signs_oxygen"),
        CheckConstraint("temperature BETWEEN 30 AND 45", name="ck_vital_signs_temperature"),
        CheckConstraint("weight_kg > 0 AND weight_kg <= 400", name="ck_vital_signs_weight"),
        CheckConstraint("height_cm BETWEEN 30 AND 250", name="ck_vital_signs_height"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    clinic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    recorded_by_staff_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    heart_rate: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # bpm
    systolic: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # mmHg
    diastolic: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # mmHg
    oxygen_saturation: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # %
    temperature: Mapped[Decimal | None] = mapped_column(Numeric(3, 1), nullable=True)  # °C
    weight_kg: Mapped[Decimal | None] = mapped_column(Numeric(4, 1), nullable=True)
    height_cm: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Clinic(Base):
    """The tenant root. Every other clinical entity hangs off a clinic_id."""

    __tablename__ = "clinics"
    __table_args__ = (
        CheckConstraint(
            "session_idle_lock_minutes BETWEEN 1 AND 60", name="ck_clinics_session_idle_lock_minutes"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    nif: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)
    address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    # Session lock policy: minutes without activity before a professional's session locks.
    session_idle_lock_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=10, server_default="10")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # NOTE: deliberately NO delete cascade here. clinic_id uses ON DELETE
    # RESTRICT at the DB level (see patients/staff/appointments FKs) so a
    # clinic with any data CANNOT be deleted, accidentally or otherwise.
    # An ORM-level cascade would delete the children before the DB gets a
    # chance to enforce that — do not add cascade="all, delete-orphan" here.
    users = relationship("User", back_populates="clinic")
    patients = relationship("Patient", back_populates="clinic")
    staff = relationship("Staff", back_populates="clinic")
    appointments = relationship("Appointment", back_populates="clinic")
    consents = relationship("Consent", back_populates="clinic")

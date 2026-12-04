"""Profile photo of a professional (doctor, nurse, reception, clinic admin).

Unlike a patient's photo (app/models/patient_photo.py) it needs no approval: the
professional chooses it in Perfil and it is used at once. One row per account; a new
upload replaces the previous one. The image lives in the same private storage as the
patient photos and is served only to signed-in users of the same clinic
(app/modules/staff_photos).

Retention: a photo no longer in use (replaced or removed) is deleted at once, row and
file, through the same `storage_deletions` queue as the patient photos.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class StaffPhoto(Base):
    __tablename__ = "staff_photos"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    clinic_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    storage_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

"""'Marcar com quem já conheces': the patient's own professionals and the next free slot of each.

The professionals the patient most recently saw (then those of upcoming appointments), each with
the type of that appointment and, for a type booked directly, the first free slot within the
clinic's booking horizon. One tap on that slot and a confirmation books it.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.models import Appointment, AppointmentType, BookingMode, Specialty, Staff, StaffPhoto, User
from app.modules.scheduling import service
from app.modules.scheduling.availability import TZ, Slot, free_slots, patient_busy_intervals
from app.modules.scheduling.eligibility import PAST_RELATION, bookable_professionals, own_patient

MAX_PROFESSIONALS = 3
SEARCH_WINDOW_DAYS = 14


@dataclass(frozen=True)
class KnownProfessional:
    staff_id: uuid.UUID
    full_name: str
    photo_id: uuid.UUID | None
    specialty: str | None
    appointment_type: AppointmentType
    next_slot: Slot | None


def photo_ids(db: Session, staff_ids: list[uuid.UUID]) -> dict[uuid.UUID, uuid.UUID]:
    """Each professional's profile photo id (opaque; the image endpoint checks the clinic)."""
    if not staff_ids:
        return {}
    return dict(
        db.query(Staff.id, StaffPhoto.id).join(StaffPhoto, StaffPhoto.user_id == Staff.user_id).filter(Staff.id.in_(staff_ids)).all()
    )


def _next_slot(db: Session, user: User, patient_id: uuid.UUID, appointment_type: AppointmentType, staff_id: uuid.UUID, horizon_days: int) -> Slot | None:
    today = datetime.now(TZ).date()
    last = today + timedelta(days=horizon_days)
    start = today
    while start <= last:
        end = min(start + timedelta(days=SEARCH_WINDOW_DAYS - 1), last)
        found = free_slots(
            db,
            clinic_id=user.clinic_id,  # type: ignore[arg-type]
            appointment_type=appointment_type,
            staff_ids=[staff_id],
            day_from=start,
            day_to=end,
        )
        busy = patient_busy_intervals(db, patient_id, found)
        for slot in found:
            if not any(begin < slot.ends_at and finish > slot.starts_at for begin, finish in busy):
                return slot
        start = end + timedelta(days=1)
    return None


def known_professionals(db: Session, user: User) -> list[KnownProfessional]:
    patient = own_patient(db, user)
    if patient is None:
        return []
    # Most recently seen first (past appointments, newest first), then upcoming ones (soonest first).
    rows = (
        db.query(Appointment.staff_id, Appointment.appointment_type_id, Appointment.scheduled_at)
        .filter(
            Appointment.patient_id == patient.id,
            Appointment.status.in_(PAST_RELATION),
            Appointment.appointment_type_id.is_not(None),
        )
        .all()
    )
    now = datetime.now(TZ)
    past = sorted((row for row in rows if row.scheduled_at <= now), key=lambda row: row.scheduled_at, reverse=True)
    upcoming = sorted((row for row in rows if row.scheduled_at > now), key=lambda row: row.scheduled_at)
    latest: dict[uuid.UUID, uuid.UUID] = {}  # staff -> type of the appointment that ranks them
    for staff_id, type_id, _when in [*past, *upcoming]:
        latest.setdefault(staff_id, type_id)
    settings = service.get_settings(db, user.clinic_id)
    result: list[KnownProfessional] = []
    for staff_id, type_id in latest.items():
        if len(result) == MAX_PROFESSIONALS:
            break
        appointment_type = (
            db.query(AppointmentType)
            .filter(
                AppointmentType.id == type_id,
                AppointmentType.clinic_id == user.clinic_id,
                AppointmentType.active.is_(True),
            )
            .first()
        )
        if appointment_type is None:
            continue
        eligible = {
            staff.id: name
            for staff, name, _known in bookable_professionals(
                db, clinic_id=user.clinic_id, appointment_type_id=appointment_type.id, patient=patient
            )
        }
        if staff_id not in eligible:
            continue  # no longer offers this type (or left the clinic)
        photo_id = photo_ids(db, [staff_id]).get(staff_id)
        specialty = db.query(Specialty.name).filter(Specialty.id == appointment_type.specialty_id).scalar()
        next_slot = (
            _next_slot(db, user, patient.id, appointment_type, staff_id, settings.booking_horizon_days)
            if appointment_type.booking_mode == BookingMode.DIRECT
            else None
        )
        result.append(KnownProfessional(staff_id, eligible[staff_id], photo_id, specialty, appointment_type, next_slot))
    return result

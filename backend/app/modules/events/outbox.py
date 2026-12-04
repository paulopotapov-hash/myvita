"""Writing to the transactional outbox (see app/models/outbox.py).

`emit` stages rows in the caller's transaction: nothing is delivered unless the domain
change commits, and a retried request with the same dedupe key adds nothing.
"""

import uuid

from sqlalchemy import String, event, func, literal, or_, select
from sqlalchemy.dialects.postgresql import UUID, insert
from sqlalchemy.orm import Session
from sqlalchemy.orm.unitofwork import UOWTransaction
from sqlalchemy.sql.elements import ColumnElement

from app.models import Appointment, OutboxEvent, Patient, Staff, StaffRole, User, UserRole

TOPIC_APPOINTMENTS = "appointments"


def emit(
    db: Session,
    *,
    clinic_id: uuid.UUID,
    recipients: ColumnElement[bool],  # a SQL condition on User selecting the recipients
    topic: str,
    resource_id: uuid.UUID | None = None,
    dedupe_key: str | None = None,
) -> None:
    """One event per recipient user of `clinic_id` matching `recipients`. Never crosses clinics:
    the recipient set is always intersected with the clinic's own users."""
    statement = insert(OutboxEvent).from_select(
        ["event_id", "clinic_id", "user_id", "topic", "resource_id", "dedupe_key"],
        select(
            func.gen_random_uuid(),
            literal(clinic_id, UUID(as_uuid=True)),
            User.id,
            literal(topic, String()),
            literal(resource_id, UUID(as_uuid=True)),
            literal(dedupe_key, String()),
        ).where(User.clinic_id == clinic_id, User.is_active.is_(True), recipients),
    )
    if dedupe_key is not None:
        statement = statement.on_conflict_do_nothing(
            index_elements=["user_id", "dedupe_key"], index_where=OutboxEvent.dedupe_key.isnot(None)
        )
    db.execute(statement)


def _appointment_audience(appointment: Appointment) -> ColumnElement[bool]:
    """Who works from this appointment: its patient, its professional and the clinic's schedulers
    (reception and the clinic administrator). Nobody else learns that it changed."""
    patient_user = select(Patient.user_id).where(Patient.id == appointment.patient_id).scalar_subquery()
    professional_user = select(Staff.user_id).where(Staff.id == appointment.staff_id).scalar_subquery()
    reception = select(Staff.user_id).where(
        Staff.clinic_id == appointment.clinic_id, Staff.staff_role == StaffRole.ADMIN
    )
    return or_(
        User.id == patient_user,
        User.id == professional_user,
        User.role == UserRole.CLINIC_ADMIN,
        User.id.in_(reception),
    )


@event.listens_for(Session, "after_flush")
def _appointments_to_outbox(session: Session, _flush_context: UOWTransaction) -> None:
    """Every created or changed appointment, whatever path changed it (staff, patient booking,
    request acceptance, waiting list, reminders), announces itself in the same transaction."""
    changed = [obj for obj in session.new if isinstance(obj, Appointment)]
    changed += [obj for obj in session.dirty if isinstance(obj, Appointment) and session.is_modified(obj)]
    for appointment in changed:
        emit(
            session,
            clinic_id=appointment.clinic_id,
            recipients=_appointment_audience(appointment),
            topic=TOPIC_APPOINTMENTS,
            resource_id=appointment.id,
        )

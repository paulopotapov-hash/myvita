import uuid
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.core.audit import audit_denials, client_ip, record_audit_event
from app.core.clinical_access import ClinicalAction, clinical_access, has_role_action, staff_profile
from app.core.database import get_db
from app.core.security import get_current_clinic_id, get_current_user, require_roles
from app.models import (
    Appointment,
    AppointmentStatus,
    AuditAction,
    AuditResult,
    Patient,
    Staff,
    StaffRole,
    User,
    UserRole,
)
from app.modules.appointments.schemas import (
    AppointmentCreateRequest,
    AppointmentOut,
    AppointmentPatientView,
    AppointmentPublic,
    AppointmentUpdateRequest,
)
from app.modules.appointments.service import (
    AppointmentFilters,
    cancel_appointment,
    create_appointment,
    get_appointment_for_clinic,
    list_appointments_for_user,
    update_appointment,
)
from app.modules.appointments.views import patient_views
from app.modules.scheduling.audit import audit_auto_assignment, audit_released_assignment
from app.modules.scheduling.availability import MAX_RANGE_DAYS

router = APIRouter()

# require_roles(...) is called once here, at import time (a dependency
# factory returning a closure) — never per-request. Named module-level so
# the linter (and readers) don't mistake it for a mutable default re-evaluated
# on every call, which is the actual footgun B008 exists to catch.
_staff_or_admin_only = require_roles(UserRole.STAFF, UserRole.CLINIC_ADMIN)




def _staff_names(db: Session, staff_ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not staff_ids:
        return {}
    rows = db.query(Staff.id, User.full_name).join(User, User.id == Staff.user_id).filter(Staff.id.in_(staff_ids)).all()
    return {staff_id: name for staff_id, name in rows}


def _for_audience(
    appointments: list[Appointment], user: User, db: Session, *, may_read_reason: bool | None = None
) -> list[AppointmentPublic | AppointmentPatientView]:
    """Explicit per-audience schemas: patients get the professional's display name, never ids."""
    if user.role != UserRole.PATIENT:
        names = _display_names(db, appointments)
        return [_public(appointment, user, db, may_read_reason=may_read_reason, names=names) for appointment in appointments]
    return list(patient_views(db, appointments))


def _display_names(
    db: Session, appointments: list[Appointment]
) -> tuple[dict[uuid.UUID, str], dict[uuid.UUID, str]]:
    """Patient and professional display names for a page of appointments, in two queries.

    Only for rows the caller is already allowed to list; the names add no access."""
    patient_ids = {appointment.patient_id for appointment in appointments}
    patients: dict[uuid.UUID, str] = {}
    if patient_ids:
        rows = db.query(Patient.id, User.full_name).join(User, User.id == Patient.user_id).filter(Patient.id.in_(patient_ids)).all()
        patients = {patient_id: name for patient_id, name in rows}
    return patients, _staff_names(db, {appointment.staff_id for appointment in appointments})


def _public(
    appointment: Appointment,
    user: User,
    db: Session,
    *,
    may_read_reason: bool | None = None,
    names: tuple[dict[uuid.UUID, str], dict[uuid.UUID, str]] | None = None,
) -> AppointmentPublic:
    if may_read_reason is None:
        staff = staff_profile(db, user)
        may_read_reason = user.role == UserRole.PATIENT or (
            staff is not None
            and has_role_action(staff.staff_role, ClinicalAction.VIEW_APPOINTMENT_REASON)
            and _has_assignment(db, appointment.patient_id, staff.id, user.clinic_id)
        )
    if names is None:
        # Single-row responses (create, update, cancel, detail) carry the same names as list rows.
        names = _display_names(db, [appointment])
    return AppointmentPublic(
        id=appointment.id,
        clinic_id=appointment.clinic_id,
        patient_id=appointment.patient_id,
        staff_id=appointment.staff_id,
        scheduled_at=appointment.scheduled_at,
        duration_minutes=appointment.duration_minutes,
        status=appointment.status,
        reason=appointment.reason if may_read_reason else None,
        patient_confirmed_at=appointment.patient_confirmed_at,
        patient_name=names[0].get(appointment.patient_id),
        staff_name=names[1].get(appointment.staff_id),
    )


def _has_assignment(db: Session, patient_id: uuid.UUID, staff_id: uuid.UUID, clinic_id: uuid.UUID | None) -> bool:
    from app.models import ClinicalCareAssignment

    return (
        db.query(ClinicalCareAssignment.id)
        .filter(
            ClinicalCareAssignment.patient_id == patient_id,
            ClinicalCareAssignment.staff_id == staff_id,
            ClinicalCareAssignment.clinic_id == clinic_id,
            ClinicalCareAssignment.active.is_(True),
        )
        .first()
        is not None
    )


def _reject_admin_reason(
    payload: AppointmentCreateRequest | AppointmentUpdateRequest,
    user: User,
    db: Session,
    patient_id: uuid.UUID,
) -> None:
    staff = staff_profile(db, user)
    if "reason" in payload.model_fields_set and not (
        staff is not None
        and has_role_action(staff.staff_role, ClinicalAction.VIEW_APPOINTMENT_REASON)
        and _has_assignment(db, patient_id, staff.id, user.clinic_id)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Apenas profissionais clínicos podem registar o motivo da consulta.",
        )


def _hide_cross_tenant_targets(payload: AppointmentCreateRequest, clinic_id: str, db: Session) -> None:
    patient = db.get(Patient, payload.patient_id)
    if patient is None or str(patient.clinic_id) != str(clinic_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Paciente não encontrado nesta clínica."
        )
    staff = db.get(Staff, payload.staff_id)
    if staff is None or str(staff.clinic_id) != str(clinic_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Profissional não encontrado nesta clínica."
        )


@router.post(
    "",
    response_model=AppointmentPublic,
    status_code=201,
    dependencies=[],
)
def create(
    request: Request,
    payload: AppointmentCreateRequest,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    _staff_user: User = Depends(_staff_or_admin_only),
) -> AppointmentPublic:
    with audit_denials(request, _staff_user, "appointment", payload.patient_id):
        _hide_cross_tenant_targets(payload, clinic_id, db)
        actor_staff = staff_profile(db, _staff_user) if _staff_user.role == UserRole.STAFF else None
        if _staff_user.role == UserRole.STAFF and (
            actor_staff is None or actor_staff.staff_role != StaffRole.ADMIN
        ):
            clinical_access(db, payload.patient_id, _staff_user, ClinicalAction.EDIT_APPOINTMENTS)
        _reject_admin_reason(payload, _staff_user, db, payload.patient_id)
        appointment, assignment = create_appointment(db, clinic_id, payload, _staff_user.id)
    record_audit_event(
        action=AuditAction.APPOINTMENT_CREATED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=_staff_user.id,
        actor_email=_staff_user.email,
        resource_type="appointment",
        resource_id=appointment.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"patient_id": appointment.patient_id},
    )
    audit_auto_assignment(request, _staff_user, assignment, appointment.id)
    return _public(appointment, _staff_user, db)


@router.get("", response_model=list[AppointmentOut])
def list_mine(
    request: Request,
    response: Response,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    day_from: date | None = Query(default=None, alias="from", description="Clinic-local day, inclusive; requires `to`"),
    day_to: date | None = Query(default=None, alias="to", description="Clinic-local day, inclusive; requires `from`"),
    staff_id: uuid.UUID | None = Query(default=None),
    patient_id: uuid.UUID | None = Query(default=None, description="Narrows the caller's own scope to one patient"),
    status_filter: list[AppointmentStatus] | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, min_length=1, max_length=100, description="Patient name substring"),
    when: Literal["upcoming", "past"] | None = Query(
        default=None, description="upcoming: from now, soonest first; past: before now, most recent first"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[AppointmentPublic | AppointmentPatientView]:
    """
    Patients get their own appointments; clinic admins and administrative staff
    every appointment in their own clinic; clinicians only their care team's.
    Scoping happens entirely server-side based on the authenticated session —
    see service.list_appointments_for_user. The optional filters (day range,
    professional, status, patient name) only narrow that scoped list; they can
    never reveal another clinic's or another care team's appointments.
    Total in `X-Total-Count`.
    """
    if (day_from is None) != (day_to is None):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Indica o início e o fim do intervalo.")
    if day_from is not None and day_to is not None and (day_to < day_from or (day_to - day_from).days >= MAX_RANGE_DAYS):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Escolhe um intervalo de 1 a {MAX_RANGE_DAYS} dias."
        )
    if search is not None and not search.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Pesquisa vazia.")
    filters = AppointmentFilters(
        day_from=day_from,
        day_to=day_to,
        staff_id=staff_id,
        patient_id=patient_id,
        statuses=tuple(status_filter or ()),
        search=search.strip() if search else None,
        when=when,
    )
    appointments, total = list_appointments_for_user(
        db, user, offset=(page - 1) * page_size, limit=page_size, filters=filters
    )
    response.headers["X-Total-Count"] = str(total)
    # Clinical access log: who looked at appointment data, and whose.
    # One row per request (not per appointment) — the "resource" for this
    # event is "the appointment list this user is entitled to see", not
    # each individual row, which would flood the table for no
    # investigative benefit.
    record_audit_event(
        action=(
            AuditAction.PATIENT_VIEWED_OWN_RECORD
            if user.role == UserRole.PATIENT
            else AuditAction.STAFF_VIEWED_APPOINTMENT
        ),
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="appointment_list",
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"count": len(appointments)},
    )
    # Once per request, not once per row: the listing is already restricted to
    # the clinician's care team, so the per-row assignment check is implied.
    staff = staff_profile(db, user)
    may_read_reason = user.role == UserRole.PATIENT or (
        staff is not None and has_role_action(staff.staff_role, ClinicalAction.VIEW_APPOINTMENT_REASON)
    )
    return _for_audience(appointments, user, db, may_read_reason=may_read_reason)


@router.get("/{appointment_id}", response_model=AppointmentOut)
def detail(
    appointment_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    _user: User = Depends(get_current_user),
) -> AppointmentPublic | AppointmentPatientView:
    with audit_denials(request, _user, "appointment", appointment_id):
        appointment = get_appointment_for_clinic(db, appointment_id, clinic_id)
        if _user.role == UserRole.PATIENT:
            patient = db.query(Patient).filter(Patient.user_id == _user.id).first()
            if patient is None or appointment.patient_id != patient.id:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consulta não encontrada.")
        elif _user.role == UserRole.STAFF:
            actor_staff = staff_profile(db, _user)
            if actor_staff is None or actor_staff.staff_role != StaffRole.ADMIN:
                clinical_access(db, appointment.patient_id, _user, ClinicalAction.VIEW_APPOINTMENTS)
    record_audit_event(
        action=(
            AuditAction.PATIENT_VIEWED_OWN_RECORD
            if _user.role == UserRole.PATIENT
            else AuditAction.STAFF_VIEWED_APPOINTMENT
        ),
        result=AuditResult.SUCCESS,
        clinic_id=_user.clinic_id,
        actor_user_id=_user.id,
        actor_email=_user.email,
        resource_type="appointment",
        resource_id=appointment.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return _for_audience([appointment], _user, db)[0]


@router.patch("/{appointment_id}", response_model=AppointmentPublic)
def update(
    appointment_id: uuid.UUID,
    payload: AppointmentUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    staff_user: User = Depends(_staff_or_admin_only),
) -> AppointmentPublic:
    with audit_denials(request, staff_user, "appointment", appointment_id):
        current = get_appointment_for_clinic(db, appointment_id, clinic_id)
        patient_id = payload.patient_id or current.patient_id
        actor_staff = staff_profile(db, staff_user) if staff_user.role == UserRole.STAFF else None
        if actor_staff is not None and actor_staff.staff_role != StaffRole.ADMIN:
            clinical_access(db, current.patient_id, staff_user, ClinicalAction.EDIT_APPOINTMENTS)
            clinical_access(db, patient_id, staff_user, ClinicalAction.EDIT_APPOINTMENTS)
        _reject_admin_reason(payload, staff_user, db, patient_id)
        appointment, assignment, ended = update_appointment(db, appointment_id, clinic_id, payload, staff_user.id)
    record_audit_event(
        action=AuditAction.APPOINTMENT_UPDATED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=staff_user.id,
        actor_email=staff_user.email,
        resource_type="appointment",
        resource_id=appointment.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"patient_id": appointment.patient_id, "status": appointment.status},
    )
    audit_released_assignment(request, staff_user, ended, appointment.id, via="appointment_moved")
    audit_auto_assignment(request, staff_user, assignment, appointment.id)
    return _public(appointment, staff_user, db)


@router.post("/{appointment_id}/cancel", response_model=AppointmentPublic)
def cancel(
    appointment_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    staff_user: User = Depends(_staff_or_admin_only),
) -> AppointmentPublic:
    with audit_denials(request, staff_user, "appointment", appointment_id):
        current = get_appointment_for_clinic(db, appointment_id, clinic_id)
        actor_staff = staff_profile(db, staff_user) if staff_user.role == UserRole.STAFF else None
        if actor_staff is not None and actor_staff.staff_role != StaffRole.ADMIN:
            clinical_access(db, current.patient_id, staff_user, ClinicalAction.EDIT_APPOINTMENTS)
        appointment, ended = cancel_appointment(db, appointment_id, clinic_id, staff_user.id)
    record_audit_event(
        action=AuditAction.APPOINTMENT_CANCELLED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=staff_user.id,
        actor_email=staff_user.email,
        resource_type="appointment",
        resource_id=appointment.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"patient_id": appointment.patient_id},
    )
    audit_released_assignment(request, staff_user, ended, appointment.id, via="appointment_cancelled")
    return _public(appointment, staff_user, db)

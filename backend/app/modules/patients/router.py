import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.core.audit import audit_denials, client_ip, record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.pt_identifiers import mask
from app.core.rate_limit import (
    AUTHENTICATED_WRITE_RATE_LIMIT,
    IDENTIFIER_REVEAL_RATE_LIMIT,
    REGISTRATION_RATE_LIMIT,
    limiter,
    per_ip,
)
from app.core.security import get_current_clinic_id, get_current_user, require_roles, set_session_cookie
from app.models import AuditAction, AuditResult, Patient, User, UserRole
from app.modules.patients.schemas import (
    CareAssignmentCreateRequest,
    CareAssignmentPublic,
    PatientAddress,
    PatientIdentification,
    PatientIdentifiersMasked,
    PatientIdentifiersRevealed,
    PatientIdentifiersUpdateRequest,
    PatientPublic,
    PatientRegisterRequest,
    PatientSummary,
    PatientUpdateRequest,
)
from app.modules.patients.service import (
    assign_clinical_staff,
    deactivate_patient,
    end_clinical_assignment,
    get_identification,
    get_patient_for_user,
    list_patients_for_clinic,
    register_patient,
    reveal_identifiers,
    update_identifiers,
    update_patient,
)

router = APIRouter()

# See app/modules/appointments/router.py for why this is a module-level
# variable instead of an inline require_roles(...) call in the signature.
_staff_or_admin_only = require_roles(UserRole.STAFF, UserRole.CLINIC_ADMIN)
_admin_only = require_roles(UserRole.CLINIC_ADMIN)


def _masked(patient: Patient) -> PatientIdentifiersMasked:
    return PatientIdentifiersMasked(
        nif=mask(patient.nif),
        niss=mask(patient.niss),
        national_health_number=mask(patient.national_health_number),
    )


def _public(patient: Patient, full_name: str | None = None, is_active: bool | None = None, email: str | None = None) -> PatientPublic:
    return PatientPublic(
        id=patient.id,
        clinic_id=patient.clinic_id,
        full_name=full_name if full_name is not None else patient.user.full_name,
        email=email if email is not None else patient.user.email,
        birth_date=patient.birth_date,
        phone=patient.phone,
        address=PatientAddress(
            street=patient.address_street,
            postal_code=patient.address_postal_code,
            locality=patient.address_locality,
        ),
        identifiers=_masked(patient),
        is_active=is_active if is_active is not None else patient.user.is_active,
    )


def _identification(patient: Patient, can_edit: bool) -> PatientIdentification:
    """The administrative card: identification plus contact data, nothing clinical."""
    return PatientIdentification(
        id=patient.id,
        full_name=patient.user.full_name,
        identifiers=_masked(patient),
        can_edit=can_edit,
        birth_date=patient.birth_date,
        email=patient.user.email,
        phone=patient.phone,
        address=PatientAddress(
            street=patient.address_street,
            postal_code=patient.address_postal_code,
            locality=patient.address_locality,
        ),
        is_active=patient.user.is_active,
    )


def _summary(patient: Patient) -> PatientSummary:
    return PatientSummary(
        id=patient.id,
        clinic_id=patient.clinic_id,
        full_name=patient.user.full_name,
        is_active=patient.user.is_active,
    )


@router.post("/register", response_model=PatientPublic, status_code=201)
@per_ip(REGISTRATION_RATE_LIMIT)
def register(
    request: Request, payload: PatientRegisterRequest, response: Response, db: Session = Depends(get_db)
) -> PatientPublic:
    if not settings.ALLOW_PUBLIC_PATIENT_REGISTRATION:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Registo público de pacientes desativado.",
        )
    patient, user = register_patient(db, payload)
    set_session_cookie(response, user)  # auto-login after successful registration
    record_audit_event(
        action=AuditAction.PATIENT_CREATED,
        result=AuditResult.SUCCESS,
        clinic_id=patient.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="patient",
        resource_id=patient.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return _public(patient, full_name=user.full_name, is_active=user.is_active, email=user.email)


@router.get("", response_model=list[PatientSummary])
def list_mine(
    request: Request,
    response: Response,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    search: str | None = Query(default=None, min_length=1, max_length=100),
    order: Literal["name", "-name"] = Query(default="name", description="By name, A-Z (name) or Z-A (-name)"),
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    staff_user: User = Depends(_staff_or_admin_only),
) -> list[PatientSummary]:
    """
    Patient directory for the caller's own clinic — needed so staff can
    pick a patient when creating an appointment, and so appointment lists
    can show a name instead of a bare UUID. Never a cross-clinic listing:
    clinic_id always comes from the staff member's own session.
    """
    if search is not None and not search.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Pesquisa vazia.")
    patients, total = list_patients_for_clinic(
        db, clinic_id, staff_user, offset=(page - 1) * page_size, limit=page_size, search=search,
        descending=order == "-name",
    )
    response.headers["X-Total-Count"] = str(total)
    record_audit_event(
        action=AuditAction.STAFF_VIEWED_PATIENT,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=staff_user.id,
        actor_email=staff_user.email,
        resource_type="patient_list",
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"count": len(patients)},
    )
    return [_summary(p) for p in patients]


@router.get("/{patient_id}", response_model=PatientPublic)
def detail(
    patient_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PatientPublic:
    with audit_denials(request, user, "patient", patient_id):
        patient = get_patient_for_user(db, patient_id, user)
    record_audit_event(
        action=(
            AuditAction.PATIENT_VIEWED_OWN_RECORD
            if user.role == UserRole.PATIENT
            else AuditAction.STAFF_VIEWED_PATIENT
        ),
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="patient",
        resource_id=patient.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return _public(patient)


@router.patch("/{patient_id}", response_model=PatientPublic)
def update(
    patient_id: uuid.UUID,
    payload: PatientUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PatientPublic:
    with audit_denials(request, user, "patient", patient_id):
        patient, changed = update_patient(db, patient_id, payload, user)
    record_audit_event(
        action=AuditAction.PATIENT_UPDATED,
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="patient",
        resource_id=patient.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        # Field names only: never phone numbers or addresses.
        metadata={"fields": changed},
    )
    return _public(patient)


@router.get("/{patient_id}/identification", response_model=PatientIdentification)
def identification(
    patient_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PatientIdentification:
    """Name and masked identifiers (last three digits), for everyone who may handle them."""
    with audit_denials(request, user, "patient_identifiers", patient_id):
        patient, can_edit = get_identification(db, patient_id, user)
    return _identification(patient, can_edit)


@router.post("/{patient_id}/identification/reveal", response_model=PatientIdentifiersRevealed)
@limiter.limit(IDENTIFIER_REVEAL_RATE_LIMIT)
def reveal(
    patient_id: uuid.UUID,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PatientIdentifiersRevealed:
    """Full NIF / NISS / Nº de utente. Every reveal is audited ("dados identificativos consultados")."""
    with audit_denials(request, user, "patient_identifiers", patient_id):
        patient = reveal_identifiers(db, patient_id, user)
    record_audit_event(
        action=AuditAction.PATIENT_IDENTIFIERS_VIEWED,
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="patient",
        resource_id=patient.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    response.headers["Cache-Control"] = "no-store"
    return PatientIdentifiersRevealed(
        nif=patient.nif, niss=patient.niss, national_health_number=patient.national_health_number
    )


@router.patch("/{patient_id}/identification", response_model=PatientIdentification)
def update_identification(
    patient_id: uuid.UUID,
    payload: PatientIdentifiersUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PatientIdentification:
    """Change identifiers: assigned doctors/nurses, administrative staff, clinic administrator."""
    with audit_denials(request, user, "patient_identifiers", patient_id):
        patient, changed = update_identifiers(db, patient_id, payload, user)
    record_audit_event(
        action=AuditAction.PATIENT_IDENTIFIERS_UPDATED,
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="patient",
        resource_id=patient.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"fields": changed},
    )
    return _identification(patient, True)


@router.post("/{patient_id}/care-team", response_model=CareAssignmentPublic, status_code=201)
def assign_care_team_member(
    patient_id: uuid.UUID,
    payload: CareAssignmentCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_admin_only),
) -> CareAssignmentPublic:
    with audit_denials(request, admin, "care_assignment", patient_id):
        assignment = assign_clinical_staff(db, patient_id, payload.staff_id, clinic_id, admin)
    record_audit_event(
        action=AuditAction.CARE_ASSIGNMENT_CREATED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=admin.id,
        actor_email=admin.email,
        resource_type="care_assignment",
        resource_id=assignment.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"patient_id": str(patient_id), "staff_id": str(payload.staff_id)},
    )
    return CareAssignmentPublic.model_validate(assignment)


@router.delete("/{patient_id}/care-team/{staff_id}", response_model=CareAssignmentPublic)
def remove_care_team_member(
    patient_id: uuid.UUID,
    staff_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_admin_only),
) -> CareAssignmentPublic:
    with audit_denials(request, admin, "care_assignment", patient_id):
        assignment = end_clinical_assignment(db, patient_id, staff_id, clinic_id)
    record_audit_event(
        action=AuditAction.CARE_ASSIGNMENT_ENDED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=admin.id,
        actor_email=admin.email,
        resource_type="care_assignment",
        resource_id=assignment.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"patient_id": str(patient_id), "staff_id": str(staff_id)},
    )
    return CareAssignmentPublic.model_validate(assignment)


@router.post("/{patient_id}/deactivate", response_model=PatientSummary)
@limiter.limit(AUTHENTICATED_WRITE_RATE_LIMIT)
def deactivate(
    patient_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_admin_only),
) -> PatientSummary:
    patient = deactivate_patient(db, patient_id, clinic_id, admin)
    record_audit_event(
        action=AuditAction.USER_DISABLED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=admin.id,
        actor_email=admin.email,
        resource_type="user",
        resource_id=patient.user_id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return _summary(patient)

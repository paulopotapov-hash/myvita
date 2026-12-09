import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, selectinload

from app.core.audit import audit_denials, client_ip, record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import AUTHENTICATED_WRITE_RATE_LIMIT, limiter
from app.core.security import get_current_clinic_id, get_current_user, require_roles
from app.models import AuditAction, AuditResult, Staff, User, UserRole
from app.core.clinical_access import staff_profile
from app.modules.scheduling.quick import photo_ids
from app.modules.staff.schemas import MyStaffProfile, StaffCreateRequest, StaffPublic, StaffRoleUpdateRequest
from app.modules.staff.service import (
    activate_staff_member,
    create_staff_member,
    deactivate_staff_member,
    update_staff_role,
)

router = APIRouter()

# See app/modules/appointments/router.py for why this is a module-level
# variable instead of an inline require_roles(...) call in the signature.
_clinic_admin_only = require_roles(UserRole.CLINIC_ADMIN)


@router.post("", response_model=StaffPublic, status_code=201)
@limiter.limit(AUTHENTICATED_WRITE_RATE_LIMIT)
def create(
    request: Request,
    payload: StaffCreateRequest,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    _admin: User = Depends(_clinic_admin_only),
) -> StaffPublic:
    if not settings.ALLOW_DIRECT_STAFF_CREATION:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Criação direta desativada. Utilize um convite seguro.",
        )
    staff = create_staff_member(db, clinic_id, payload)
    record_audit_event(
        action=AuditAction.STAFF_CREATED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=_admin.id,
        actor_email=_admin.email,
        resource_type="staff",
        resource_id=staff.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return StaffPublic(
        id=staff.id,
        clinic_id=staff.clinic_id,
        full_name=payload.full_name,
        staff_role=staff.staff_role,
        specialty=staff.specialty,
        is_active=staff.user.is_active,
    )


@router.get("/me", response_model=MyStaffProfile)
def my_profile(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> MyStaffProfile:
    """The caller's own professional profile (staff and clinic admins only)."""
    if user.role not in (UserRole.STAFF, UserRole.CLINIC_ADMIN):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Não encontrado.")
    staff = staff_profile(db, user)
    return MyStaffProfile(
        staff_id=staff.id if staff else None,
        staff_role=staff.staff_role if staff else None,
        specialty=staff.specialty if staff else None,
        license_number=staff.license_number if staff else None,
        member_since=staff.created_at if staff else user.created_at,
    )


@router.get("", response_model=list[StaffPublic])
def list_mine(
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    user: User = Depends(get_current_user),
) -> list[StaffPublic]:
    """
    Staff directory for the caller's own clinic, for staff roles only
    (staff/clinic_admin pick a professional when booking or triaging).
    Patients get 404: they never choose a professional to message (M4).
    """
    with audit_denials(request, user, "staff", user.id):
        if user.role not in (UserRole.STAFF, UserRole.CLINIC_ADMIN):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Não encontrado.")
    staff_members = (
        db.query(Staff)
        .options(selectinload(Staff.user))
        .filter(Staff.clinic_id == clinic_id)
        .all()
    )
    photos = photo_ids(db, [s.id for s in staff_members])
    return [
        StaffPublic(
            id=s.id,
            clinic_id=s.clinic_id,
            full_name=s.user.full_name,
            staff_role=s.staff_role,
            specialty=s.specialty,
            is_active=s.user.is_active,
            photo_id=photos.get(s.id),
        )
        for s in staff_members
    ]


@router.post("/{staff_id}/deactivate", response_model=StaffPublic)
@limiter.limit(AUTHENTICATED_WRITE_RATE_LIMIT)
def deactivate(
    staff_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_clinic_admin_only),
) -> StaffPublic:
    staff = deactivate_staff_member(db, staff_id, clinic_id, admin)
    record_audit_event(
        action=AuditAction.USER_DISABLED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=admin.id,
        actor_email=admin.email,
        resource_type="user",
        resource_id=staff.user_id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return _staff_public(staff)


def _staff_public(staff: Staff) -> StaffPublic:
    return StaffPublic(
        id=staff.id,
        clinic_id=staff.clinic_id,
        full_name=staff.user.full_name,
        staff_role=staff.staff_role,
        specialty=staff.specialty,
        is_active=staff.user.is_active,
    )


@router.post("/{staff_id}/activate", response_model=StaffPublic)
@limiter.limit(AUTHENTICATED_WRITE_RATE_LIMIT)
def activate(
    staff_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_clinic_admin_only),
) -> StaffPublic:
    staff = activate_staff_member(db, staff_id, clinic_id, admin)
    record_audit_event(
        action=AuditAction.USER_ENABLED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=admin.id,
        actor_email=admin.email,
        resource_type="user",
        resource_id=staff.user_id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    return _staff_public(staff)


@router.patch("/{staff_id}/role", response_model=StaffPublic)
@limiter.limit(AUTHENTICATED_WRITE_RATE_LIMIT)
def change_role(
    staff_id: uuid.UUID,
    payload: StaffRoleUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_clinic_admin_only),
) -> StaffPublic:
    staff = update_staff_role(db, staff_id, clinic_id, payload)
    record_audit_event(
        action=AuditAction.STAFF_UPDATED,
        result=AuditResult.SUCCESS,
        clinic_id=clinic_id,
        actor_user_id=admin.id,
        actor_email=admin.email,
        resource_type="staff",
        resource_id=staff.id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"staff_role": staff.staff_role.value},
    )
    return _staff_public(staff)

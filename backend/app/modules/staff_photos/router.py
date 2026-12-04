"""Professional profile photos (see service.py). Image responses are private: no caching,
no sniffing, inline, and never a file name from the upload."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.audit import client_ip, record_audit_event
from app.core.database import get_db
from app.core.security import get_current_user
from app.models import AuditAction, AuditResult, User
from app.modules.patient_photos.images import MAX_BYTES, TOO_LARGE
from app.modules.patient_photos.schemas import PHOTO_REQUIREMENTS
from app.modules.staff_photos import service

router = APIRouter()
_CHUNK = 64 * 1024


class StaffPhotoRef(BaseModel):
    id: uuid.UUID
    created_at: datetime


class MyStaffPhotoOut(BaseModel):
    photo: StaffPhotoRef | None
    requirements: list[str]


def _audit(request: Request, user: User, action: AuditAction, photo_id: uuid.UUID) -> None:
    # Identifiers only: never the image or a file name.
    record_audit_event(
        action=action,
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        resource_type="staff_photo",
        resource_id=photo_id,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )


def _mine(db: Session, user: User) -> MyStaffPhotoOut:
    photo = service.mine(db, user)
    return MyStaffPhotoOut(
        photo=StaffPhotoRef(id=photo.id, created_at=photo.created_at) if photo else None,
        requirements=list(PHOTO_REQUIREMENTS),
    )


@router.get("/mine", response_model=MyStaffPhotoOut)
def my_photo(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> MyStaffPhotoOut:
    return _mine(db, user)


@router.post("", response_model=MyStaffPhotoOut, status_code=201)
def upload(
    request: Request, file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> MyStaffPhotoOut:
    """The professional's new photo (JPEG or PNG, up to 5 MB): normalised and used at once."""
    data = bytearray()
    while chunk := file.file.read(_CHUNK):
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=TOO_LARGE)
    photo, replaced = service.upload(db, user, bytes(data))
    if replaced is not None:
        _audit(request, user, AuditAction.STAFF_PHOTO_REMOVED, replaced)
    _audit(request, user, AuditAction.STAFF_PHOTO_UPLOADED, photo.id)
    return _mine(db, user)


@router.post("/{photo_id}/remove", response_model=MyStaffPhotoOut)
def remove(photo_id: uuid.UUID, request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> MyStaffPhotoOut:
    service.remove(db, user, photo_id)
    _audit(request, user, AuditAction.STAFF_PHOTO_REMOVED, photo_id)
    return _mine(db, user)


@router.get("/{photo_id}/image")
def photo_image(photo_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    return Response(
        content=service.image(db, user, photo_id),
        media_type="image/jpeg",
        headers={
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": 'inline; filename="foto.jpg"',
            "Cross-Origin-Resource-Policy": "same-origin",
        },
    )

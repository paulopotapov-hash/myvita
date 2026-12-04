"""Professional profile photos: upload (replacing the previous one), removal, and the image.

No approval step (decision of 2026-12-01): a doctor, nurse, receptionist or clinic admin
chooses their own photo and it is used at once. The same checks as a patient photo apply
(app/modules/patient_photos/images.py: JPEG/PNG, 5 MB, 200x200, colour, metadata
stripped, 512x512 JPEG). The image is served to any signed-in user of the same clinic.
"""

import io
import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import StaffPhoto, StorageDeletion, User, UserRole
from app.modules.patient_photos.images import PhotoRejected, normalise
from app.modules.patient_photos.service import remove_files, storage

_NOT_FOUND = "Foto não encontrada."
STAFF_ONLY = "Só profissionais da clínica gerem aqui a sua foto."


def _require_staff(user: User) -> None:
    if user.role not in (UserRole.STAFF, UserRole.CLINIC_ADMIN):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=STAFF_ONLY)


def mine(db: Session, user: User) -> StaffPhoto | None:
    _require_staff(user)
    return db.query(StaffPhoto).filter(StaffPhoto.user_id == user.id).first()


def _delete(db: Session, photo: StaffPhoto, keys: list[str]) -> None:
    db.add(StorageDeletion(storage_key=photo.storage_key))
    keys.append(photo.storage_key)
    db.delete(photo)
    db.flush()


def upload(db: Session, user: User, data: bytes) -> tuple[StaffPhoto, uuid.UUID | None]:
    """Store the new photo; returns it and the id of the photo it replaced (if any)."""
    _require_staff(user)
    # One upload at a time per account.
    db.query(User).filter(User.id == user.id).with_for_update().first()
    try:
        jpeg = normalise(data)
    except PhotoRejected as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from None
    store = storage()
    key = store.new_key()
    store.save(key, io.BytesIO(jpeg))
    keys: list[str] = []
    replaced: uuid.UUID | None = None
    try:
        previous = db.query(StaffPhoto).filter(StaffPhoto.user_id == user.id).first()
        if previous is not None:
            replaced = previous.id
            _delete(db, previous, keys)
        photo = StaffPhoto(clinic_id=user.clinic_id, user_id=user.id, storage_key=key)
        db.add(photo)
        db.commit()
    except BaseException:
        db.rollback()
        store.delete(key)  # nothing refers to it
        raise
    db.refresh(photo)
    remove_files(db, keys)
    return photo, replaced


def remove(db: Session, user: User, photo_id: uuid.UUID) -> None:
    _require_staff(user)
    photo = (
        db.query(StaffPhoto)
        .filter(StaffPhoto.id == photo_id, StaffPhoto.user_id == user.id)
        .with_for_update()
        .first()
    )
    if photo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_NOT_FOUND)
    keys: list[str] = []
    _delete(db, photo, keys)
    db.commit()
    remove_files(db, keys)


def image(db: Session, user: User, photo_id: uuid.UUID) -> bytes:
    """The stored JPEG for any signed-in user of the same clinic (404 otherwise)."""
    photo = db.query(StaffPhoto).filter(StaffPhoto.id == photo_id, StaffPhoto.clinic_id == user.clinic_id).first()
    if photo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_NOT_FOUND)
    with storage().open(photo.storage_key) as handle:
        return handle.read()

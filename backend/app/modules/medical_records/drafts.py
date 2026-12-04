"""Autosaved clinical drafts.

The server is the source of truth for an unsaved note: the browser keeps nothing
persistent. A draft is private to its author, is never a medical record and never
reaches the patient. Every write states the version it was based on; a stale
write is refused with 409 and never merged or silently overwritten. Access to
the patient is re-checked on every request, so a professional who loses the care
assignment (or the session) mid-edit can no longer save.
"""

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.clinical_access import ClinicalAction, clinical_access, clinical_staff
from app.models import (
    Appointment,
    MedicalRecord,
    MedicalRecordDraft,
    MedicalRecordVisibility,
    Staff,
    User,
)
from app.modules.medical_records.schemas import DraftCreateRequest, DraftFinalizeRequest, DraftUpdateRequest
from app.modules.medical_records.service import _notify_patient_of_share, _snapshot, apply_signature


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rascunho não encontrado.")


def _stale() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="O rascunho foi alterado noutra janela ou dispositivo. Recarrega-o antes de continuar.",
    )


def _author(db: Session, patient_id: uuid.UUID, user: User) -> Staff:
    """The caller as a professional allowed to write this patient's records, checked now."""
    clinical_access(db, patient_id, user, ClinicalAction.EDIT_MEDICAL_RECORDS)
    return clinical_staff(db, user, patient_id, ClinicalAction.EDIT_MEDICAL_RECORDS)


def _own_draft(db: Session, draft_id: uuid.UUID, user: User, *, lock: bool = False) -> tuple[MedicalRecordDraft, Staff]:
    """A draft exists only for its author: anyone else gets the same 404 as for a missing one."""
    query = db.query(MedicalRecordDraft).filter(
        MedicalRecordDraft.id == draft_id, MedicalRecordDraft.clinic_id == user.clinic_id
    )
    if lock:
        query = query.with_for_update()
    draft = query.first()
    if draft is None:
        raise _not_found()
    staff = _author(db, draft.patient_id, user)
    if draft.author_staff_id != staff.id:
        raise _not_found()
    return draft, staff


def _open_draft(
    db: Session, staff: Staff, patient_id: uuid.UUID, appointment_id: uuid.UUID | None
) -> MedicalRecordDraft | None:
    query = db.query(MedicalRecordDraft).filter(
        MedicalRecordDraft.author_staff_id == staff.id,
        MedicalRecordDraft.patient_id == patient_id,
        MedicalRecordDraft.finalized_record_id.is_(None),
    )
    if appointment_id is None:
        query = query.filter(MedicalRecordDraft.appointment_id.is_(None))
    else:
        query = query.filter(MedicalRecordDraft.appointment_id == appointment_id)
    return query.first()


def list_drafts(db: Session, patient_id: uuid.UUID, user: User) -> list[MedicalRecordDraft]:
    """The caller's own open drafts for this patient (never a colleague's)."""
    staff = _author(db, patient_id, user)
    return (
        db.query(MedicalRecordDraft)
        .filter(
            MedicalRecordDraft.author_staff_id == staff.id,
            MedicalRecordDraft.patient_id == patient_id,
            MedicalRecordDraft.clinic_id == user.clinic_id,
            MedicalRecordDraft.finalized_record_id.is_(None),
        )
        .order_by(MedicalRecordDraft.updated_at.desc())
        .all()
    )


def open_or_create_draft(
    db: Session, patient_id: uuid.UUID, payload: DraftCreateRequest, user: User
) -> tuple[MedicalRecordDraft, bool]:
    """The open draft for this author, patient and consultation, created if there is none.

    Returns (draft, created). Re-opening never overwrites the stored text with the
    request's: the existing draft is returned as it is, for the client to resume.
    """
    staff = _author(db, patient_id, user)
    if payload.appointment_id is not None:
        appointment = (
            db.query(Appointment.id)
            .filter(
                Appointment.id == payload.appointment_id,
                Appointment.clinic_id == user.clinic_id,
                Appointment.patient_id == patient_id,
            )
            .first()
        )
        if appointment is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A consulta não pertence a este paciente."
            )
    existing = _open_draft(db, staff, patient_id, payload.appointment_id)
    if existing is not None:
        return existing, False
    draft = MedicalRecordDraft(
        clinic_id=staff.clinic_id,
        patient_id=patient_id,
        author_staff_id=staff.id,
        appointment_id=payload.appointment_id,
        title=payload.title,
        content=payload.content,
        version=1,
    )
    db.add(draft)
    try:
        db.commit()
    except IntegrityError:
        # Two tabs opened the same context at once: the unique index let one win.
        db.rollback()
        existing = _open_draft(db, staff, patient_id, payload.appointment_id)
        if existing is None:
            raise
        return existing, False
    db.refresh(draft)
    return draft, True


def save_draft(db: Session, draft_id: uuid.UUID, payload: DraftUpdateRequest, user: User) -> MedicalRecordDraft:
    draft, _staff = _own_draft(db, draft_id, user, lock=True)
    if draft.finalized_record_id is not None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este rascunho já foi gravado como nota.")
    if draft.version != payload.expected_version:
        db.rollback()
        raise _stale()
    draft.title = payload.title
    draft.content = payload.content
    draft.version += 1
    db.commit()
    db.refresh(draft)
    return draft


def discard_draft(db: Session, draft_id: uuid.UUID, user: User) -> MedicalRecordDraft:
    draft, _staff = _own_draft(db, draft_id, user, lock=True)
    if draft.finalized_record_id is not None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este rascunho já foi gravado como nota.")
    db.delete(draft)
    db.commit()
    return draft


def finalize_draft(
    db: Session, draft_id: uuid.UUID, payload: DraftFinalizeRequest, user: User
) -> tuple[MedicalRecord, bool]:
    """Turn the draft into a medical record, exactly once, in one transaction.

    Returns (record, created). A repeated finalize of the same draft (a retry after a
    lost response) returns the record it already produced instead of a second one.
    """
    draft, staff = _own_draft(db, draft_id, user, lock=True)
    if draft.finalized_record_id is not None:
        record = db.query(MedicalRecord).filter(MedicalRecord.id == draft.finalized_record_id).one()
        db.rollback()
        return record, False
    if draft.version != payload.expected_version:
        db.rollback()
        raise _stale()
    title, content = draft.title.strip(), draft.content.strip()
    if not title or not content:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A nota precisa de título e de conteúdo."
        )
    patient = clinical_access(db, draft.patient_id, user, ClinicalAction.EDIT_MEDICAL_RECORDS)
    record = MedicalRecord(
        clinic_id=draft.clinic_id,
        patient_id=draft.patient_id,
        author_staff_id=staff.id,
        title=title,
        content=content,
        patient_visibility=MedicalRecordVisibility.INTERNAL,
        version=1,
    )
    if payload.share_with_patient:
        record.patient_visibility = MedicalRecordVisibility.SHARED
        record.visibility_changed_at = datetime.now(UTC)
        record.visibility_changed_by_staff_id = staff.id
    db.add(record)
    db.flush()
    if payload.sign:
        apply_signature(record, staff)
    _snapshot(db, record, staff)
    if payload.share_with_patient:
        _notify_patient_of_share(db, record, patient)
    draft.finalized_record_id = record.id
    draft.finalized_at = datetime.now(UTC)
    db.commit()
    db.refresh(record)
    return record, True

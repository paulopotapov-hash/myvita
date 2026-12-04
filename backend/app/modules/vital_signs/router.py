"""Vital signs: the care team records measurements; the patient and the care team read them.

Reading follows the clinical history policy (the patient's own, the assigned care team);
recording is the care team's (EDIT_CLINICAL_HISTORY). Rows are append-only.
"""

import uuid
from typing import Never

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.core.audit import record_access, record_denied_access
from app.core.clinical_access import ClinicalAction, clinical_access, clinical_staff
from app.core.database import get_db
from app.core.security import get_current_user
from app.models import AuditAction, User, VitalSign
from app.modules.clinical_results.service import _staff_names as staff_names
from app.modules.vital_signs.schemas import VitalSignCreateRequest, VitalSignOut

router = APIRouter()
RESOURCE = "vital_signs"


def _out(row: VitalSign, names: dict[uuid.UUID, str]) -> VitalSignOut:
    return VitalSignOut(
        id=row.id,
        measured_at=row.measured_at,
        heart_rate=row.heart_rate,
        systolic=row.systolic,
        diastolic=row.diastolic,
        oxygen_saturation=row.oxygen_saturation,
        temperature=float(row.temperature) if row.temperature is not None else None,
        weight_kg=float(row.weight_kg) if row.weight_kg is not None else None,
        height_cm=row.height_cm,
        recorded_by=names.get(row.recorded_by_staff_id, "Profissional de saúde"),
    )


def _denied(request: Request, user: User, patient_id: uuid.UUID, exc: HTTPException) -> Never:
    if exc.status_code in {403, 404}:
        record_denied_access(request, user, RESOURCE, patient_id)
    raise exc


@router.get("/patients/{patient_id}/vital-signs", response_model=list[VitalSignOut])
def list_for_patient(
    patient_id: uuid.UUID,
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[VitalSignOut]:
    """The latest measurements, newest first."""
    try:
        patient = clinical_access(db, patient_id, user, ClinicalAction.VIEW_CLINICAL_HISTORY)
    except HTTPException as exc:
        _denied(request, user, patient_id, exc)
    rows = (
        db.query(VitalSign)
        .filter(VitalSign.clinic_id == patient.clinic_id, VitalSign.patient_id == patient.id)
        .order_by(VitalSign.measured_at.desc(), VitalSign.id.desc())
        .limit(limit)
        .all()
    )
    names = staff_names(db, {row.recorded_by_staff_id for row in rows})
    record_access(request, user, AuditAction.VITAL_SIGNS_VIEWED, RESOURCE, patient_id, metadata={"count": len(rows)})
    return [_out(row, names) for row in rows]


@router.post("/patients/{patient_id}/vital-signs", response_model=VitalSignOut, status_code=201)
def record(
    patient_id: uuid.UUID,
    payload: VitalSignCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> VitalSignOut:
    try:
        patient = clinical_access(db, patient_id, user, ClinicalAction.EDIT_CLINICAL_HISTORY)
        staff = clinical_staff(db, user, patient_id, ClinicalAction.EDIT_CLINICAL_HISTORY)
    except HTTPException as exc:
        _denied(request, user, patient_id, exc)
    row = VitalSign(clinic_id=patient.clinic_id, patient_id=patient.id, recorded_by_staff_id=staff.id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    record_access(
        request, user, AuditAction.VITAL_SIGNS_RECORDED, "vital_sign", row.id, metadata={"patient_id": patient.id}
    )
    return _out(row, staff_names(db, {staff.id}))

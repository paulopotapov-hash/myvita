"""The report a clinic issues for a released result: what a lab or imaging service prints.

One report covers one "requisition": the released results of the same patient, category,
clinical date and responsible professional (a blood test of several analyses is one
report). A result replaced by a released correction is left out; the correction is in.
Only released results ever appear: a report is something the clinic has issued.

The same report feeds the app (JSON) and the PDF (report_pdf.py), so both always agree.
"""

import re
import uuid
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models import Clinic, ClinicalResult, ClinicalResultCategory, ClinicalResultStatus, Document, Patient, User
from app.models.scheduling import CLINIC_TIME_ZONE
from app.modules.clinical_results.schemas import ClinicalResultReport, ReportClinic, ReportPatient, ReportRow
from app.modules.clinical_results.service import ResultConflict
from app.modules.clinical_results.service import _staff_names as staff_names

LISBON = ZoneInfo(CLINIC_TIME_ZONE)
NOT_RELEASED = "Só um resultado disponibilizado tem relatório."

TITLES = {
    ClinicalResultCategory.LABORATORY: ("Boletim de análises clínicas", "Patologia Clínica"),
    ClinicalResultCategory.IMAGING: ("Relatório de imagiologia", "Imagiologia"),
    ClinicalResultCategory.PATHOLOGY: ("Relatório de anatomia patológica", "Anatomia Patológica"),
    ClinicalResultCategory.OTHER: ("Relatório de exame", "Meios complementares de diagnóstico"),
}

_NUMBER = r"[-+]?\d+(?:[.,]\d+)?"
_RANGE = re.compile(rf"^\s*({_NUMBER})\s*(?:-|–|—|a|até)\s*({_NUMBER})\s*$")
_BOUND = re.compile(rf"^\s*(<=|>=|≤|≥|<|>)\s*({_NUMBER})\s*$")


def _number(text: str) -> float | None:
    match = re.fullmatch(rf"\s*({_NUMBER})\s*", text)
    return float(match.group(1).replace(",", ".")) if match else None


def range_flag(value: str | None, reference_range: str | None) -> str | None:
    """'low' or 'high' when a numeric value falls outside a simple reference range
    ("30 – 100", "0,4 - 4,0", "< 190", "≥ 40"); None when in range or not comparable."""
    if value is None or reference_range is None:
        return None
    number = _number(value)
    if number is None:
        return None
    if match := _RANGE.match(reference_range):
        low, high = (float(group.replace(",", ".")) for group in match.groups())
        return "low" if number < low else "high" if number > high else None
    if match := _BOUND.match(reference_range):
        operator, limit_text = match.groups()
        limit = float(limit_text.replace(",", "."))
        if operator in {"<", "<=", "≤"}:
            return "high" if (number >= limit if operator == "<" else number > limit) else None
        return "low" if (number <= limit if operator == ">" else number < limit) else None
    return None


def report_number(result_ids: list[uuid.UUID]) -> str:
    """A stable, human-sized report number (not an identifier the API exposes elsewhere)."""
    digest = uuid.uuid5(uuid.NAMESPACE_OID, ",".join(sorted(str(item) for item in result_ids))).hex.upper()
    return f"{digest[:4]}-{digest[4:8]}"


def group_of(db: Session, result: ClinicalResult) -> list[ClinicalResult]:
    """The released results issued together with `result`, in the order they were recorded."""
    if result.status != ClinicalResultStatus.RELEASED:
        raise ResultConflict(NOT_RELEASED, "report_of_draft")
    rows = (
        db.query(ClinicalResult)
        .filter(
            ClinicalResult.clinic_id == result.clinic_id,
            ClinicalResult.patient_id == result.patient_id,
            ClinicalResult.category == result.category,
            ClinicalResult.result_date == result.result_date,
            ClinicalResult.author_staff_id == result.author_staff_id,
            ClinicalResult.status == ClinicalResultStatus.RELEASED,
        )
        .order_by(ClinicalResult.created_at, ClinicalResult.id)
        .all()
    )
    replaced = {
        row.corrects_result_id
        for row in db.query(ClinicalResult.corrects_result_id).filter(
            ClinicalResult.corrects_result_id.in_([row.id for row in rows]),
            ClinicalResult.status == ClinicalResultStatus.RELEASED,
        )
    }
    return [row for row in rows if row.id == result.id or row.id not in replaced]


def build_report(db: Session, result: ClinicalResult, now: datetime) -> tuple[ClinicalResultReport, list[ClinicalResult]]:
    rows = group_of(db, result)
    clinic = db.get(Clinic, result.clinic_id)
    patient = db.get(Patient, result.patient_id)
    patient_user = db.get(User, patient.user_id) if patient is not None else None
    names = staff_names(db, {result.author_staff_id})
    images = {
        document_id
        for (document_id,) in db.query(Document.id).filter(
            Document.id.in_([row.document_id for row in rows if row.document_id is not None]),
            Document.content_type.in_(("image/png", "image/jpeg")),
        )
    }
    validated = max(row.released_at for row in rows if row.released_at is not None)
    title, service = TITLES[result.category]
    report = ClinicalResultReport(
        number=report_number([row.id for row in rows]),
        title=title,
        service=service,
        category=result.category,
        clinic=ReportClinic(
            name=clinic.name if clinic else "",
            address=clinic.address if clinic else None,
            phone=clinic.phone if clinic else None,
            nif=clinic.nif if clinic else None,
        ),
        patient=ReportPatient(
            name=patient_user.full_name if patient_user else "",
            birth_date=patient.birth_date if patient else None,
        ),
        clinical_date=result.result_date,
        validated_at=validated,
        validated_by=names.get(result.author_staff_id, "Profissional de saúde"),
        issued_at=now,
        rows=[
            ReportRow(
                result_id=row.id,
                title=row.title,
                value=row.value,
                unit=row.unit,
                reference_range=row.reference_range,
                flag=range_flag(row.value, row.reference_range),
                summary=row.summary,
                document_id=row.document_id,
                document_is_image=row.document_id in images,
                corrects_previous=row.corrects_result_id is not None,
            )
            for row in rows
        ],
    )
    return report, rows


def age_on(birth: date, day: date) -> int:
    return day.year - birth.year - ((day.month, day.day) < (birth.month, birth.day))


def local(moment: datetime) -> datetime:
    return moment.astimezone(LISBON)

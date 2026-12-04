"""A prescription as the clinic issues it: a formal A4 document with the clinic's header,
the patient, the medicine and how to take it, and the prescriber's signature.

Only a professional's prescription has one (a patient's own declaration is not a
prescription). It is a record of the clinic's prescription, not the national electronic
prescription a pharmacy dispenses from; the document says so.
"""

import uuid
from dataclasses import dataclass
from datetime import date

from app.core.pdf_sheet import Sheet
from app.models import Medication, MedicationStatus
from app.modules.clinical_results.report import age_on, local

STATUS_LABELS = {
    MedicationStatus.ACTIVE: "Em curso",
    MedicationStatus.COMPLETED: "Concluída",
    MedicationStatus.DISCONTINUED: "Suspensa",
}
NOT_A_PRESCRIPTION = "Só a medicação prescrita pela equipa clínica tem documento de prescrição."


@dataclass(frozen=True)
class Prescriber:
    name: str
    specialty: str | None
    license_number: str | None


@dataclass(frozen=True)
class ClinicInfo:
    name: str
    address: str | None
    phone: str | None
    nif: str | None


@dataclass(frozen=True)
class PatientInfo:
    name: str
    birth_date: date | None
    health_number: str | None


def prescription_number(medication: Medication) -> str:
    """A stable, human-sized number for the document (not an identifier the API exposes)."""
    digest = uuid.uuid5(uuid.NAMESPACE_OID, f"prescription:{medication.id}").hex.upper()
    return f"RX-{local(medication.created_at):%Y}-{digest[:6]}"


def filename(medication: Medication) -> str:
    slug = "".join(char if char.isalnum() else "-" for char in medication.name.lower()).strip("-")
    while "--" in slug:
        slug = slug.replace("--", "-")
    return f"prescricao-{slug[:40] or 'medicamento'}-{local(medication.created_at):%Y-%m-%d}.pdf"


def render_prescription_pdf(medication: Medication, clinic: ClinicInfo, patient: PatientInfo, prescriber: Prescriber) -> bytes:
    prescribed_on = local(medication.created_at).date()
    contacts = " · ".join(part for part in (
        clinic.address,
        f"Tel. {clinic.phone}" if clinic.phone else None,
        f"NIF {clinic.nif}" if clinic.nif else None,
    ) if part)
    sheet = Sheet(
        clinic.name,
        prescriber.specialty or "Consulta médica",
        "Prescrição médica",
        prescription_number(medication),
        prescribed_on,
        contacts or None,
    )
    born = f"{patient.birth_date:%d/%m/%Y} ({age_on(patient.birth_date, prescribed_on)} anos)" if patient.birth_date else "—"
    sheet.patient([
        ("Utente", patient.name),
        ("N.º de utente", patient.health_number or "—"),
        ("Data de nascimento", born),
        ("Data da prescrição", f"{prescribed_on:%d/%m/%Y}"),
    ])

    sheet.heading("Medicamento prescrito")
    sheet.paragraph(medication.name, size=14, bold=True)
    if medication.dosage:
        sheet.paragraph(medication.dosage, size=10.5)
    sheet.y -= 6
    start = medication.start_date
    sheet.fields([
        ("Via de administração", medication.route or "—"),
        ("Posologia", medication.frequency or "—"),
        ("Início", f"{start:%d/%m/%Y}" if start else "—"),
        ("Fim", f"{medication.end_date:%d/%m/%Y}" if medication.end_date else "Sem data de fim (tratamento contínuo)"),
        ("Estado", STATUS_LABELS[medication.status]),
    ])
    if medication.instructions:
        sheet.heading("Indicações ao utente")
        sheet.paragraph(medication.instructions)

    lines = [prescriber.specialty or "Médico(a)"]
    if prescriber.license_number:
        lines.append(f"Cédula profissional n.º {prescriber.license_number}")
    sheet.signature(prescriber.name, lines, prescribed_on, verb="Prescrito e assinado")
    return sheet.bytes([
        "Registo da prescrição da clínica. Não substitui a receita eletrónica para dispensa em farmácia.",
    ])

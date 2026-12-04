"""Extend the local DEMO database: specialists, more patients and a fuller agenda.

Runs after seed.py on the dedicated myvita_demo database only. It adds:

- six specialists (dermatology, cardiology, ophthalmology, orthopaedics, neurology,
  physiotherapy), each with a bookable specialty, an appointment type and a weekly agenda;
  the base doctor gets the "Medicina Geral" specialty and an agenda too;
- Ana's appointments with those specialists (past, cancelled and upcoming);
- five more fictitious patients and the base doctor's agenda with them (today, the next
  clinic days and the last eight weeks);
- care assignments only where there is an appointment, and four short conversations;
- the imaging stage: a radiologist (Radiologia) and three of Ana's radiographs, each a
  released imaging result linked to the JPEG in dev_only/assets (CC0 images).

A database extended before the imaging stage existed takes only that stage.

Dates are relative to the day it runs. It is all-or-nothing (one transaction) and
idempotent: a database that already holds the extension is left as it is, and any
account outside the DEMO fixture makes it refuse.

    LOCAL_DEMO_MODE=true DATABASE_URL=... python -m dev_only.extend
"""

import io
import secrets
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import (
    Appointment,
    AppointmentStatus,
    AppointmentType,
    BookingMode,
    Clinic,
    ClinicalCareAssignment,
    ClinicalResult,
    ClinicalResultCategory,
    ClinicalResultStatus,
    Conversation,
    Document,
    ConversationStatus,
    Message,
    Patient,
    ScheduleRule,
    ScheduleRuleType,
    Specialty,
    Staff,
    StaffRole,
    User,
    UserRole,
    VitalSign,
)
from app.models.scheduling import CLINIC_TIME_ZONE
from app.modules.documents.storage import LocalDocumentStorage
from app.modules.notifications.events import NotificationEvent, NotificationTarget, TargetType, notify
from dev_only.fixture import (
    ALL_EMAILS,
    BASE_EMAILS,
    EXTENDED_EMAILS,
    EXTRA_PATIENTS,
    GENERAL_PRACTICE,
    RADIOLOGY,
    SPECIALISTS,
    DemoProfessional,
    is_demo_fixture,
)

ASSETS = Path(__file__).resolve().parent / "assets"

LISBON = ZoneInfo(CLINIC_TIME_ZONE)
NOT_CANCELLED = (
    AppointmentStatus.SCHEDULED,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.COMPLETED,
    AppointmentStatus.NO_SHOW,
)

# Ana's visits to the specialists: (specialty, days from today, status, reason).
ANA_VISITS = (
    ("Dermatologia", -75, AppointmentStatus.COMPLETED, "Sinal no braço para avaliar"),
    ("Cardiologia", -50, AppointmentStatus.COMPLETED, "Palpitações ocasionais"),
    ("Oftalmologia", -14, AppointmentStatus.COMPLETED, "Revisão da graduação"),
    ("Ortopedia", -6, AppointmentStatus.CANCELLED, "Dor no joelho direito"),
    ("Cardiologia", 3, AppointmentStatus.CONFIRMED, "Resultado do Holter"),
    ("Fisioterapia", 5, AppointmentStatus.CONFIRMED, "Reabilitação do joelho"),
    ("Dermatologia", 10, AppointmentStatus.SCHEDULED, "Revisão do sinal"),
    ("Fisioterapia", 12, AppointmentStatus.SCHEDULED, "Reabilitação do joelho"),
    ("Neurologia", 20, AppointmentStatus.SCHEDULED, "Enxaquecas frequentes"),
    ("Ortopedia", 27, AppointmentStatus.SCHEDULED, "Dor no joelho direito"),
)

# Ana's radiographs: (days ago, ordering specialty, title, file, conclusion).
ANA_RADIOGRAPHS = (
    (-4, "Ortopedia", "Radiografia do joelho direito", "xray-knee.jpg",
     "Rótula de morfologia e posição normais. Sem fraturas nem derrame articular visível."),
    (-21, "Cardiologia", "Radiografia do tórax (PA)", "xray-chest.jpg",
     "Campos pulmonares sem alterações. Índice cardiotorácico normal. Seios costofrénicos livres."),
    (-60, "Ortopedia", "Radiografia do pé direito", "xray-foot.jpg",
     "Sem fraturas. Alinhamento articular conservado; partes moles sem alterações."),
)

# The base doctor's clinic day: (time, index into EXTRA_PATIENTS, reason).
DOCTOR_DAY = (
    ("09:00", 0, "Controlo da tensão arterial"),
    ("09:30", 1, "Renovação de receita"),
    ("10:30", 2, "Análises de rotina"),
    ("11:30", 3, "Dor lombar"),
    ("14:30", 4, "Atestado desportivo"),
)
# Completed visits per week over the last eight weeks (most recent first).
DOCTOR_PAST_WEEKS = (3, 2, 4, 1, 3, 2, 3, 2)


def _at(day: date, hhmm: str) -> datetime:
    hours, minutes = (int(part) for part in hhmm.split(":"))
    return datetime.combine(day, time(hours, minutes), tzinfo=LISBON)


def _on_or_after(day: date, weekdays: tuple[int, ...]) -> date:
    while day.weekday() not in weekdays:
        day += timedelta(days=1)
    return day


def _on_or_before(day: date, weekdays: tuple[int, ...]) -> date:
    while day.weekday() not in weekdays:
        day -= timedelta(days=1)
    return day


def _account(db: Session, clinic: Clinic, name: str, email: str, role: UserRole) -> User:
    user = User(
        full_name=name, email=email, role=role, clinic_id=clinic.id,
        hashed_password=hash_password(secrets.token_urlsafe(48)),
        must_change_password=False,
    )
    db.add(user)
    db.flush()
    return user


def _specialty(db: Session, clinic: Clinic, name: str) -> Specialty:
    found = db.scalar(select(Specialty).where(Specialty.clinic_id == clinic.id, Specialty.name == name))
    if found is None:
        found = Specialty(id=uuid.uuid4(), clinic_id=clinic.id, name=name)
        db.add(found)
        db.flush()
    return found


def _visit_type(db: Session, clinic: Clinic, professional: DemoProfessional, specialty: Specialty) -> AppointmentType:
    found = db.scalar(
        select(AppointmentType).where(AppointmentType.clinic_id == clinic.id, AppointmentType.name == professional.visit_type)
    )
    if found is None:
        found = AppointmentType(
            id=uuid.uuid4(), clinic_id=clinic.id, name=professional.visit_type,
            duration_minutes=professional.minutes, specialty_id=specialty.id,
            booking_mode=BookingMode(professional.booking_mode),
        )
        db.add(found)
        db.flush()
    return found


def _weekly_agenda(db: Session, clinic: Clinic, staff: Staff, professional: DemoProfessional, visit_type: AppointmentType) -> None:
    """One block per weekday, unless the professional already has an agenda."""
    if db.scalar(select(func.count()).select_from(ScheduleRule).where(ScheduleRule.staff_id == staff.id)):
        return
    start, end = (time(*(int(part) for part in hhmm.split(":"))) for hhmm in professional.hours)
    for weekday in professional.weekdays:
        rule = ScheduleRule(id=uuid.uuid4(), clinic_id=clinic.id, staff_id=staff.id, weekday=weekday,
                            start_time=start, end_time=end)
        db.add(rule)
        db.flush()
        db.add(ScheduleRuleType(rule_id=rule.id, appointment_type_id=visit_type.id, clinic_id=clinic.id))


def _free_start(db: Session, staff: Staff, patient: Patient, start: datetime, minutes: int) -> datetime:
    """The first start from `start`, in 30-minute steps, where neither side has another visit."""
    candidate = start
    for _ in range(32):
        end = candidate + timedelta(minutes=minutes)
        clash = db.scalar(
            select(func.count()).select_from(Appointment).where(
                Appointment.status.in_(NOT_CANCELLED),
                or_(Appointment.staff_id == staff.id, Appointment.patient_id == patient.id),
                Appointment.scheduled_at < end,
                Appointment.ends_at > candidate,
            )
        )
        if not clash:
            return candidate
        candidate += timedelta(minutes=30)
    raise RuntimeError(f"Sem horário livre perto de {start.isoformat()}.")


def _appointment(
    db: Session, clinic: Clinic, staff: Staff, patient: Patient, visit_type: AppointmentType,
    start: datetime, status: AppointmentStatus, reason: str, cancelled_by: User | None = None,
) -> Appointment:
    if status != AppointmentStatus.CANCELLED:
        start = _free_start(db, staff, patient, start, visit_type.duration_minutes)
    appointment = Appointment(
        id=uuid.uuid4(), clinic_id=clinic.id, patient_id=patient.id, staff_id=staff.id,
        scheduled_at=start, duration_minutes=visit_type.duration_minutes,
        appointment_type_id=visit_type.id, status=status, reason=reason,
    )
    if status == AppointmentStatus.CANCELLED:
        assert cancelled_by is not None
        appointment.cancelled_at = start - timedelta(days=2)
        appointment.cancelled_by_user_id = cancelled_by.id
    db.add(appointment)
    db.flush()
    return appointment


def _professional(
    db: Session, clinic: Clinic, professional: DemoProfessional,
) -> tuple[Staff, AppointmentType, DemoProfessional, User]:
    """A professional's account, staff row, specialty, appointment type and weekly agenda."""
    account = _account(db, clinic, professional.full_name, professional.email, UserRole.STAFF)
    specialty = _specialty(db, clinic, professional.specialty)
    visit_type = _visit_type(db, clinic, professional, specialty)
    staff = Staff(
        id=uuid.uuid4(), user_id=account.id, clinic_id=clinic.id,
        staff_role=StaffRole(professional.staff_role), specialty=professional.specialty,
        specialty_id=specialty.id,
    )
    db.add(staff)
    db.flush()
    _weekly_agenda(db, clinic, staff, professional, visit_type)
    return staff, visit_type, professional, account


def _assign(db: Session, clinic: Clinic, staff: Staff, patient: Patient, admin: User) -> None:
    """A care assignment, only where an appointment exists and none is active yet."""
    active = db.scalar(select(ClinicalCareAssignment).where(
        ClinicalCareAssignment.staff_id == staff.id,
        ClinicalCareAssignment.patient_id == patient.id,
        ClinicalCareAssignment.active.is_(True),
    ))
    if active is not None:
        return
    first = db.scalar(
        select(Appointment).where(Appointment.staff_id == staff.id, Appointment.patient_id == patient.id)
        .order_by(Appointment.scheduled_at).limit(1)
    )
    if first is None:
        return
    db.add(ClinicalCareAssignment(
        clinic_id=clinic.id, patient_id=patient.id, staff_id=staff.id,
        assigned_by_user_id=admin.id, origin_appointment_id=first.id,
    ))


def _conversation(
    db: Session, clinic: Clinic, staff: Staff, patient: Patient,
    messages: list[tuple[User, str, datetime, bool]],
) -> None:
    """messages: (sender, body, sent at, read by the other side)."""
    last_sender, _, last_at, _ = messages[-1]
    from_team = last_sender.id != patient.user_id
    conversation = Conversation(
        id=uuid.uuid4(), clinic_id=clinic.id, patient_id=patient.id, staff_id=staff.id,
        created_at=messages[0][2], updated_at=last_at,
        status=ConversationStatus.WAITING_FOR_PATIENT if from_team else ConversationStatus.WAITING_FOR_TEAM,
    )
    db.add(conversation)
    db.flush()
    for sender, body, sent_at, read in messages:
        db.add(Message(
            conversation_id=conversation.id, clinic_id=clinic.id, sender_user_id=sender.id, body=body,
            created_at=sent_at, read_at=sent_at + timedelta(hours=1) if read else None,
        ))


def extend(db: Session, clinic: Clinic, now: datetime) -> None:
    now = now.astimezone(LISBON)
    today = now.date()

    def user(email: str) -> User:
        return db.scalars(select(User).where(User.email == email)).one()

    admin = user("sofia.costa@demo.example.com")
    ana_user = user("ana.ferreira@demo.example.com")
    ana = db.scalars(select(Patient).where(Patient.user_id == ana_user.id)).one()
    doctor_user = user(GENERAL_PRACTICE.email)
    doctor = db.scalars(select(Staff).where(Staff.user_id == doctor_user.id)).one()

    # The base doctor: a bookable specialty and a weekly agenda.
    general = _specialty(db, clinic, GENERAL_PRACTICE.specialty)
    general_visit = _visit_type(db, clinic, GENERAL_PRACTICE, general)
    if doctor.specialty_id is None:
        doctor.specialty_id = general.id
    _weekly_agenda(db, clinic, doctor, GENERAL_PRACTICE, general_visit)

    # The specialists.
    specialists: dict[str, tuple[Staff, AppointmentType, DemoProfessional, User]] = {}
    for professional in SPECIALISTS:
        specialists[professional.specialty] = _professional(db, clinic, professional)

    # Ana's visits to the specialists.
    for specialty_name, offset, status, reason in ANA_VISITS:
        staff, visit_type, professional, _ = specialists[specialty_name]
        target = today + timedelta(days=offset)
        day = _on_or_before(target, professional.weekdays) if offset < 0 else _on_or_after(target, professional.weekdays)
        _appointment(db, clinic, staff, ana, visit_type, _at(day, professional.hours[0]), status, reason,
                     cancelled_by=ana_user)
    for staff, _, _, _ in specialists.values():
        _assign(db, clinic, staff, ana, admin)

    # More patients, and the base doctor's agenda with them.
    patients: list[Patient] = []
    patient_users: list[User] = []
    for fixture_patient in EXTRA_PATIENTS:
        account = _account(db, clinic, fixture_patient.full_name, fixture_patient.email, UserRole.PATIENT)
        patient = Patient(id=uuid.uuid4(), user_id=account.id, clinic_id=clinic.id, birth_date=fixture_patient.birth_date)
        db.add(patient)
        db.flush()
        patients.append(patient)
        patient_users.append(account)

    weekdays = GENERAL_PRACTICE.weekdays
    clinic_day = _on_or_after(today, weekdays)
    for hhmm, index, reason in DOCTOR_DAY:
        start = _at(clinic_day, hhmm)
        done = start + timedelta(minutes=general_visit.duration_minutes) <= now
        status = AppointmentStatus.COMPLETED if done else AppointmentStatus.CONFIRMED
        _appointment(db, clinic, doctor, patients[index], general_visit, start, status, reason)

    day = clinic_day
    for step in range(1, 8):
        day = _on_or_after(day + timedelta(days=1), weekdays)
        for slot, hhmm in enumerate(("10:00", "15:00")):
            patient = patients[(step * 2 + slot) % len(patients)]
            _appointment(db, clinic, doctor, patient, general_visit, _at(day, hhmm),
                         AppointmentStatus.SCHEDULED, "Consulta de seguimento")

    monday = clinic_day - timedelta(days=clinic_day.weekday())
    for week, count in enumerate(DOCTOR_PAST_WEEKS, start=1):
        for index in range(count):
            day = monday - timedelta(weeks=week) + timedelta(days=index)
            status = AppointmentStatus.NO_SHOW if (week, index) == (3, 1) else AppointmentStatus.COMPLETED
            _appointment(db, clinic, doctor, patients[(week + index) % len(patients)], general_visit,
                         _at(day, "10:00"), status, "Consulta de seguimento")

    for patient in patients:
        _assign(db, clinic, doctor, patient, admin)

    # A few conversations: two for Ana (one unread), two waiting for the base doctor.
    dermatology, _, _, dermatology_user = specialists["Dermatologia"]
    cardiology, _, _, cardiology_user = specialists["Cardiologia"]
    _conversation(db, clinic, dermatology, ana, [
        (dermatology_user, "Olá Ana, o relatório da dermatoscopia já está disponível nos seus resultados. "
                           "Está tudo tranquilo; falamos na revisão.", now - timedelta(hours=5), False),
    ])
    _conversation(db, clinic, cardiology, ana, [
        (ana_user, "Boa tarde, doutor. Preciso de levar o Holter no dia da consulta?", now - timedelta(days=2), True),
        (cardiology_user, "Boa tarde, Ana. Sim, traga o aparelho e o diário de sintomas.",
         now - timedelta(days=2) + timedelta(hours=3), True),
    ])
    _conversation(db, clinic, doctor, patients[0], [
        (patient_users[0], "Bom dia, doutor. A tensão de ontem à noite estava 14/9. É para ir medindo?",
         now - timedelta(hours=3), False),
    ])
    _conversation(db, clinic, doctor, patients[3], [
        (patient_users[3], "Boa tarde. A dor lombar melhorou com o anti-inflamatório, mas volta ao fim do dia.",
         now - timedelta(days=1), False),
    ])


def extend_imaging(
    db: Session, clinic: Clinic, now: datetime, storage: LocalDocumentStorage, keys: list[str],
) -> None:
    """The radiologist and Ana's radiographs. Every file it stores goes into `keys`, so a
    failed run can remove them (the database rows roll back on their own)."""
    now = now.astimezone(LISBON)
    today = now.date()
    admin = db.scalars(select(User).where(User.email == "sofia.costa@demo.example.com")).one()
    ana_user = db.scalars(select(User).where(User.email == "ana.ferreira@demo.example.com")).one()
    ana = db.scalars(select(Patient).where(Patient.user_id == ana_user.id)).one()
    staff, visit_type, professional, account = _professional(db, clinic, RADIOLOGY)

    for offset, ordered_by, title, filename, conclusion in ANA_RADIOGRAPHS:
        day = _on_or_before(today + timedelta(days=offset), professional.weekdays)
        start = _at(day, professional.hours[0])
        _appointment(db, clinic, staff, ana, visit_type, start, AppointmentStatus.COMPLETED,
                     f"{title} (pedido de {ordered_by})")
        data = (ASSETS / filename).read_bytes()
        key = storage.new_key()
        storage.save(key, io.BytesIO(data))
        keys.append(key)
        document = Document(
            clinic_id=clinic.id, patient_id=ana.id, uploaded_by_user_id=account.id, title=title,
            original_filename=filename, storage_key=key, content_type="image/jpeg", file_size=len(data),
            created_at=start + timedelta(hours=2),
        )
        db.add(document)
        db.flush()
        released = start + timedelta(hours=3)
        result = ClinicalResult(
            clinic_id=clinic.id, patient_id=ana.id, author_staff_id=staff.id,
            category=ClinicalResultCategory.IMAGING, title=title, summary=conclusion, result_date=day,
            document_id=document.id, status=ClinicalResultStatus.RELEASED,
            released_at=released, released_by_staff_id=staff.id,
        )
        db.add(result)
        db.flush()
        notify(db, NotificationEvent.RESULT_AVAILABLE, clinic_id=clinic.id, recipient_user_id=ana_user.id,
               target=NotificationTarget(TargetType.RESULT, result.id), dedupe_key=str(result.id))
    _assign(db, clinic, staff, ana, admin)


# Ana's measurements over the last year (days ago, heart rate, systolic/diastolic, SpO2,
# temperature, weight): steady, slightly better since the levothyroxine dose was adjusted.
ANA_VITALS = (
    (350, 84, 128, 82, 97, "36.7", "63.8"),
    (300, 81, 126, 80, 98, "36.5", "63.5"),
    (250, 86, 130, 84, 97, "37.1", "63.9"),
    (200, 78, 124, 79, 98, "36.6", "63.1"),
    (160, 76, 122, 78, 98, "36.4", "62.8"),
    (120, 79, 121, 77, 99, "36.6", "62.5"),
    (90, 74, 119, 76, 98, "36.5", "62.2"),
    (60, 77, 120, 78, 98, "36.8", "62.0"),
    (30, 72, 118, 75, 99, "36.6", "61.8"),
    (4, 74, 117, 76, 98, "36.5", "61.6"),
)
ANA_HEIGHT_CM = 165


def extend_vitals(db: Session, clinic: Clinic, now: datetime) -> int:
    """Ana's vital signs, measured by her family doctor. Added once: returns how many."""
    ana_user = db.scalars(select(User).where(User.email == "ana.ferreira@demo.example.com")).one()
    ana = db.scalars(select(Patient).where(Patient.user_id == ana_user.id)).one()
    if db.scalar(select(func.count()).select_from(VitalSign).where(VitalSign.patient_id == ana.id)):
        return 0
    doctor_user = db.scalars(select(User).where(User.email == GENERAL_PRACTICE.email)).one()
    doctor = db.scalars(select(Staff).where(Staff.user_id == doctor_user.id)).one()
    for index, (days, heart, systolic, diastolic, oxygen, temperature, weight) in enumerate(ANA_VITALS):
        day = (now.astimezone(LISBON) - timedelta(days=days)).date()
        db.add(VitalSign(
            clinic_id=clinic.id, patient_id=ana.id, recorded_by_staff_id=doctor.id,
            measured_at=_at(day, "09:30"), heart_rate=heart, systolic=systolic, diastolic=diastolic,
            oxygen_saturation=oxygen, temperature=Decimal(temperature), weight_kg=Decimal(weight),
            height_cm=ANA_HEIGHT_CM if index in (0, len(ANA_VITALS) - 1) else None,
        ))
    db.flush()
    return len(ANA_VITALS)


def main(now: datetime | None = None) -> None:
    if not settings.LOCAL_DEMO_MODE:
        raise RuntimeError("LOCAL_DEMO_MODE is required to extend demo data.")
    with SessionLocal() as db:
        clinics = db.scalars(select(Clinic)).all()
        emails = set(db.scalars(select(User.email)).all())
        if len(clinics) != 1 or not is_demo_fixture(emails):
            raise RuntimeError("Demo database differs from the demo fixture; refusing to change it.")
        when = now or datetime.now(LISBON)
        if emails == ALL_EMAILS:
            added = extend_vitals(db, clinics[0], when)
            db.commit()
            print(f"Base DEMO já estendida; dados preservados{f' (+{added} medições de sinais vitais)' if added else ''}.")
            return
        storage = LocalDocumentStorage(settings.DOCUMENT_STORAGE_DIR)
        keys: list[str] = []
        try:
            if emails == BASE_EMAILS:
                extend(db, clinics[0], when)
            extend_imaging(db, clinics[0], when, storage, keys)
            extend_vitals(db, clinics[0], when)
            db.commit()
        except Exception:
            db.rollback()
            for key in keys:
                storage.delete(key)
            raise
    if emails == EXTENDED_EMAILS:
        print(f"Base DEMO: acrescentada {RADIOLOGY.specialty} e {len(ANA_RADIOGRAPHS)} radiografias.")
    else:
        print(f"Base DEMO estendida: {len(SPECIALISTS) + 1} especialistas, {len(EXTRA_PATIENTS)} pacientes, "
              f"agenda, conversas e {len(ANA_RADIOGRAPHS)} radiografias.")


if __name__ == "__main__":
    main()

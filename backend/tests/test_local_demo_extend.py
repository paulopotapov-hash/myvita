"""dev_only.extend — specialists, more patients and a fuller agenda for the local DEMO.

Runs the real seed and the real extension against the disposable test database, then
checks what the DEMO patient and doctor see through the real API.
"""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import func, select

from app.models import (
    Appointment,
    AppointmentStatus,
    ClinicalCareAssignment,
    ClinicalResult,
    Clinic,
    Conversation,
    Document,
    Patient,
    ScheduleRule,
    Specialty,
    Staff,
    User,
    UserRole,
)
from tests.account_support import http_client
from tests.test_local_demo_select import _logout, _select, demo_app  # noqa: F401  (fixture)

LISBON = ZoneInfo("Europe/Lisbon")
FRIDAY_NOON = datetime(2026, 12, 4, 12, 0, tzinfo=LISBON)
SUNDAY = datetime(2026, 12, 6, 18, 0, tzinfo=LISBON)


@pytest.fixture()
def demo_mode(monkeypatch):
    from dev_only import extend, seed

    monkeypatch.setattr(seed.settings, "LOCAL_DEMO_MODE", True)
    monkeypatch.setattr(extend.settings, "LOCAL_DEMO_MODE", True)
    seed.main()
    return extend


def _count(db, model, *where):
    return db.scalar(select(func.count()).select_from(model).where(*where))


@pytest.mark.parametrize("now", [FRIDAY_NOON, SUNDAY], ids=["friday-noon", "sunday"])
def test_extend_adds_specialists_patients_agenda_and_conversations(demo_mode, now):
    from dev_only.fixture import ALL_EMAILS, RADIOLOGY, SPECIALISTS

    professionals = (*SPECIALISTS, RADIOLOGY)
    demo_mode.main(now=now)
    with http_client() as client, client.session_factory() as db:
        assert set(db.scalars(select(User.email))) == ALL_EMAILS
        assert _count(db, Clinic) == 1
        assert _count(db, Staff) == 1 + len(professionals)
        assert _count(db, Staff, Staff.specialty_id.is_(None)) == 0
        assert {name for name in db.scalars(select(Specialty.name))} == {
            "Medicina Geral", *(professional.specialty for professional in professionals)
        }
        assert _count(db, ScheduleRule) == 5 + sum(len(p.weekdays) for p in professionals)

        ana = db.scalars(select(Patient).join(User).where(User.email == "ana.ferreira@demo.example.com")).one()
        ana_visits = db.scalars(select(Appointment).where(Appointment.patient_id == ana.id)).all()
        assert len(ana_visits) == 10 + 3  # ten visits and three radiographs
        assert sum(a.status == AppointmentStatus.CANCELLED for a in ana_visits) == 1
        assert sum(a.scheduled_at > now for a in ana_visits) == 6
        assert all(a.appointment_type_id is not None for a in ana_visits)
        # Care assignments only where there is an appointment: the base doctor + every specialist.
        assert _count(db, ClinicalCareAssignment, ClinicalCareAssignment.patient_id == ana.id) == 1 + len(professionals)

        miguel = db.scalars(select(Staff).join(User).where(User.email == "miguel.santos@demo.example.com")).one()
        miguel_visits = db.scalars(select(Appointment).where(Appointment.staff_id == miguel.id)).all()
        clinic_day = now.date() if now.weekday() < 5 else None
        if clinic_day:
            today = [a for a in miguel_visits if a.scheduled_at.astimezone(LISBON).date() == clinic_day]
            assert len(today) == 5
            assert {a.status for a in today} == {AppointmentStatus.COMPLETED, AppointmentStatus.CONFIRMED}
        assert sum(a.status == AppointmentStatus.SCHEDULED for a in miguel_visits) == 14
        assert sum(a.status == AppointmentStatus.NO_SHOW for a in miguel_visits) == 1
        assert _count(db, Conversation) == 4


def test_extend_is_idempotent(demo_mode):
    from app.models import VitalSign
    from dev_only.extend import ANA_VITALS

    demo_mode.main(now=FRIDAY_NOON)
    with http_client() as client, client.session_factory() as db:
        before = (_count(db, User), _count(db, Appointment), _count(db, Conversation), _count(db, ClinicalResult))
    demo_mode.main(now=FRIDAY_NOON)
    with http_client() as client, client.session_factory() as db:
        assert (_count(db, User), _count(db, Appointment), _count(db, Conversation), _count(db, ClinicalResult)) == before
        # Ana's vital signs are added once, by the family doctor.
        assert _count(db, VitalSign) == len(ANA_VITALS)


def test_extend_refuses_a_database_with_a_foreign_account(demo_mode):
    with http_client() as client, client.session_factory() as db:
        clinic = db.scalars(select(Clinic)).one()
        db.add(User(full_name="Pessoa Real", email="real@clinica.pt", role=UserRole.STAFF,
                    clinic_id=clinic.id, hashed_password="x", must_change_password=False))
        db.commit()
    with pytest.raises(RuntimeError, match="refusing"):
        demo_mode.main(now=FRIDAY_NOON)


def test_extend_requires_local_demo_mode(monkeypatch):
    from dev_only import extend

    monkeypatch.setattr(extend.settings, "LOCAL_DEMO_MODE", False)
    with pytest.raises(RuntimeError, match="LOCAL_DEMO_MODE"):
        extend.main(now=FRIDAY_NOON)


def test_demo_login_and_api_after_extend(demo_app, demo_mode):  # noqa: F811
    demo_mode.main(now=FRIDAY_NOON)
    with http_client() as client:
        assert _select(client, "patient").status_code == 200
        appointments = client.get("/api/v1/appointments")
        assert appointments.status_code == 200, appointments.text
        specialties = {item.get("specialty") for item in appointments.json()}
        assert {"Dermatologia", "Cardiologia", "Oftalmologia", "Ortopedia", "Neurologia", "Fisioterapia"} <= specialties
        conversations = client.get("/api/v1/conversations")
        assert conversations.status_code == 200, conversations.text
        assert sum(item["unread_count"] for item in conversations.json()) == 1
        assert _logout(client).status_code == 204

        assert _select(client, "doctor").status_code == 200
        agenda = client.get("/api/v1/appointments")
        assert agenda.status_code == 200, agenda.text
        assert len({item["patient_id"] for item in agenda.json()}) == 6  # Ana + five more
        assert _logout(client).status_code == 204


def test_patient_view_falls_back_to_the_professionals_specialty_and_sends_the_photo_id(demo_app, demo_mode):  # noqa: F811
    from app.models import StaffPhoto

    demo_mode.main(now=FRIDAY_NOON)
    with http_client() as client:
        with client.session_factory() as db:
            miguel = db.scalars(select(Staff).join(User).where(User.email == "miguel.santos@demo.example.com")).one()
            ana = db.scalars(select(Patient).join(User).where(User.email == "ana.ferreira@demo.example.com")).one()
            # An appointment from before appointment types existed: no type.
            db.add(Appointment(clinic_id=miguel.clinic_id, patient_id=ana.id, staff_id=miguel.id,
                               scheduled_at=datetime(2026, 1, 12, 10, 0, tzinfo=LISBON), status=AppointmentStatus.COMPLETED))
            photo = StaffPhoto(clinic_id=miguel.clinic_id, user_id=miguel.user_id, storage_key="f" * 32)
            db.add(photo)
            db.commit()
            photo_id = str(photo.id)
        assert _select(client, "patient").status_code == 200
        items = client.get("/api/v1/appointments").json()
        untyped = [item for item in items if item["appointment_type"] == "Consulta"]
        assert len(untyped) == 1
        assert untyped[0]["specialty"] == "Medicina Geral"
        assert untyped[0]["staff_photo_id"] == photo_id
        others = [item for item in items if item["staff_name"] != "Dr. Miguel Santos"]
        assert others and all(item["staff_photo_id"] is None for item in others)


def test_seed_accepts_an_extended_database(demo_mode):
    from dev_only import seed

    demo_mode.main(now=FRIDAY_NOON)
    seed.main()  # "já inicializada": no error, nothing changed


def test_imaging_stage_on_a_database_extended_before_it(demo_mode):
    """A DEMO database extended before the imaging stage existed takes only that stage."""
    from dev_only.fixture import ALL_EMAILS, EXTENDED_EMAILS

    with http_client() as client, client.session_factory() as db:
        demo_mode.extend(db, db.scalars(select(Clinic)).one(), FRIDAY_NOON)
        db.commit()
        assert set(db.scalars(select(User.email))) == EXTENDED_EMAILS
        before = (_count(db, Appointment), _count(db, Conversation))
    demo_mode.main(now=FRIDAY_NOON)
    with http_client() as client, client.session_factory() as db:
        assert set(db.scalars(select(User.email))) == ALL_EMAILS
        assert _count(db, Appointment) == before[0] + 3
        assert _count(db, Conversation) == before[1]
        assert _count(db, ClinicalResult) == 3
        assert _count(db, Document, Document.content_type == "image/jpeg") == 3


def test_imaging_stage_removes_its_files_when_it_fails(demo_mode, monkeypatch, tmp_path):
    from dev_only import extend

    monkeypatch.setattr(extend.settings, "DOCUMENT_STORAGE_DIR", str(tmp_path))
    real_notify = extend.notify
    calls = []

    def failing_notify(*args, **kwargs):
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("boom")
        return real_notify(*args, **kwargs)

    monkeypatch.setattr(extend, "notify", failing_notify)
    with pytest.raises(RuntimeError, match="boom"):
        demo_mode.main(now=FRIDAY_NOON)
    assert [path for path in tmp_path.rglob("*") if path.is_file()] == []
    with http_client() as client, client.session_factory() as db:
        assert _count(db, Document) == 0
        assert _count(db, ClinicalResult) == 0
        assert _count(db, Staff) == 1  # nothing of the extension was kept


def test_patient_sees_the_radiographs_as_images(demo_app, demo_mode):  # noqa: F811
    demo_mode.main(now=FRIDAY_NOON)
    with http_client() as client:
        assert _select(client, "patient").status_code == 200
        me = client.get("/api/v1/auth/me").json()
        results = client.get(f"/api/v1/patients/{me['patient_id']}/results?page=1&page_size=20")
        assert results.status_code == 200, results.text
        imaging = [item for item in results.json() if item["category"] == "imaging"]
        assert [item["title"] for item in imaging] == [
            "Radiografia do joelho direito", "Radiografia do tórax (PA)", "Radiografia do pé direito",
        ]
        assert all(item["document_is_image"] and item["author_name"] == "Dra. Marta Lopes" for item in imaging)
        picture = client.get(f"/api/v1/documents/{imaging[0]['document_id']}/download")
        assert picture.status_code == 200
        assert picture.headers["content-type"] == "image/jpeg"
        assert picture.content.startswith(b"\xff\xd8\xff")

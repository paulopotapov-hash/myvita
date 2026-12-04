"""
Hyperspace list filters on GET /api/v1/appointments (day range, professional,
status, patient name) and display names, plus patient_id on agenda items.

The filters are applied after the role/tenant/care-team scoping, so they can
only narrow what the caller may already see. These tests prove the narrowing
and, above all, that no filter widens access across clinics or care teams.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import get_db
from app.main import app
from app.models import AuditLog
from tests.conftest import TEST_DATABASE_URL
from tests.test_appointments_integration import (
    _capture_identity,
    _new_clinic_with_staff_and_patient,
    _use_identity,
)


@pytest.fixture()
def client():
    engine = create_engine(TEST_DATABASE_URL, future=True)
    session_factory = sessionmaker(bind=engine, future=True)

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        test_client.test_session_factory = session_factory
        yield test_client
    app.dependency_overrides.clear()
    engine.dispose()

PASSWORD = "SenhaForte123!"


def _book(client, headers, tenant, when: str) -> dict:
    response = client.post(
        "/api/v1/appointments",
        json={"patient_id": tenant["patient_id"], "staff_id": tenant["staff_id"], "scheduled_at": when},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _login(client, email: str) -> dict:
    response = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return _capture_identity(response)


def test_filters_narrow_the_list_and_rows_carry_display_names(client):
    a = _new_clinic_with_staff_and_patient(client, "hsfilter")
    headers = _use_identity(client, a["admin"])
    first = _book(client, headers, a, "2026-10-02T09:00:00Z")
    _book(client, headers, a, "2026-10-05T09:00:00Z")
    cancelled = _book(client, headers, a, "2026-10-02T14:00:00Z")
    assert client.post(f"/api/v1/appointments/{cancelled['id']}/cancel", headers=headers).status_code == 200

    day = client.get("/api/v1/appointments?from=2026-10-02&to=2026-10-02")
    assert day.status_code == 200
    assert {row["id"] for row in day.json()} == {first["id"], cancelled["id"]}
    assert day.headers["X-Total-Count"] == "2"
    row = next(row for row in day.json() if row["id"] == first["id"])
    assert row["patient_name"] == "Paciente hsfilter"
    assert row["staff_name"] == "Dr. hsfilter"

    active = client.get("/api/v1/appointments?from=2026-10-02&to=2026-10-02&status=scheduled&status=confirmed")
    assert [row["id"] for row in active.json()] == [first["id"]]

    by_name = client.get("/api/v1/appointments?search=hsfil")
    assert by_name.headers["X-Total-Count"] == "3"
    assert client.get("/api/v1/appointments?search=ninguem").json() == []

    by_staff = client.get(f"/api/v1/appointments?staff_id={a['staff_id']}&from=2026-10-05&to=2026-10-05")
    assert len(by_staff.json()) == 1


def test_filters_never_widen_access_across_clinics_or_care_teams(client):
    a = _new_clinic_with_staff_and_patient(client, "hswideA")
    b = _new_clinic_with_staff_and_patient(client, "hswideB")
    headers = _use_identity(client, a["admin"])
    _book(client, headers, a, "2026-10-02T09:00:00Z")

    # Another clinic's admin: searching the patient's name or passing clinic A's
    # professional finds nothing.
    _use_identity(client, b["admin"])
    assert client.get("/api/v1/appointments?search=hswideA").json() == []
    assert client.get(f"/api/v1/appointments?staff_id={a['staff_id']}").json() == []

    # A second doctor of clinic A with no care assignment sees nothing, whatever the filters.
    headers = _use_identity(client, a["admin"])
    response = client.post(
        "/api/v1/staff",
        json={
            "full_name": "Dra. Sem Equipa",
            "email": "semequipa-hswide@x.pt",
            "password": PASSWORD,
            "staff_role": "doctor",
            "require_password_change": False,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    _use_identity(client, _login(client, "semequipa-hswide@x.pt"))
    assert client.get("/api/v1/appointments?search=hswideA").json() == []
    assert client.get(f"/api/v1/appointments?staff_id={a['staff_id']}&from=2026-10-02&to=2026-10-02").json() == []

    # The treating doctor (assigned by the booking) does see it.
    _use_identity(client, _login(client, "doctorhswideA@x.pt"))
    rows = client.get("/api/v1/appointments?search=hswideA").json()
    assert len(rows) == 1 and rows[0]["patient_name"] == "Paciente hswideA"


def test_invalid_filters_are_rejected(client):
    a = _new_clinic_with_staff_and_patient(client, "hsinvalid")
    _use_identity(client, a["admin"])
    assert client.get("/api/v1/appointments?from=2026-10-02").status_code == 422
    assert client.get("/api/v1/appointments?from=2026-10-05&to=2026-10-02").status_code == 422
    assert client.get("/api/v1/appointments?from=2026-10-01&to=2026-12-01").status_code == 422
    assert client.get("/api/v1/appointments?search=%20%20").status_code == 422
    assert client.get("/api/v1/appointments?status=unknown").status_code == 422


def test_search_terms_are_not_written_to_the_audit_log(client):
    a = _new_clinic_with_staff_and_patient(client, "hsaudit")
    _use_identity(client, a["admin"])
    assert client.get("/api/v1/appointments?search=TermoSensivelXYZ").status_code == 200
    with client.test_session_factory() as db:
        rows = db.query(AuditLog).filter(AuditLog.resource_type == "appointment_list").all()
        assert rows, "the list access is still audited"
        assert all("TermoSensivelXYZ" not in repr(row.event_metadata) for row in rows)


def test_agenda_items_carry_the_patient_id(client):
    a = _new_clinic_with_staff_and_patient(client, "hsagenda")
    headers = _use_identity(client, a["admin"])
    booked = _book(client, headers, a, "2026-10-02T09:00:00Z")
    _use_identity(client, _login(client, "doctorhsagenda@x.pt"))
    agenda = client.get("/api/v1/scheduling/agenda?from=2026-10-02&to=2026-10-02")
    assert agenda.status_code == 200, agenda.text
    items = agenda.json()["appointments"]
    assert [(item["id"], item["patient_id"]) for item in items] == [(booked["id"], a["patient_id"])]


def test_patient_filter_narrows_but_never_grants_access(client):
    a = _new_clinic_with_staff_and_patient(client, "hspatA")
    b = _new_clinic_with_staff_and_patient(client, "hspatB")
    headers = _use_identity(client, a["admin"])
    booked = _book(client, headers, a, "2026-10-02T09:00:00Z")

    # The treating doctor gets that patient's appointments.
    _use_identity(client, _login(client, "doctorhspatA@x.pt"))
    rows = client.get(f"/api/v1/appointments?patient_id={a['patient_id']}").json()
    assert [row["id"] for row in rows] == [booked["id"]]

    # Clinic B's doctor (no assignment, other tenant) and admin get nothing for clinic A's patient.
    _use_identity(client, _login(client, "doctorhspatB@x.pt"))
    assert client.get(f"/api/v1/appointments?patient_id={a['patient_id']}").json() == []
    _use_identity(client, b["admin"])
    assert client.get(f"/api/v1/appointments?patient_id={a['patient_id']}").json() == []

    # The patient cannot use it to see someone else's appointments.
    _use_identity(client, b["patient"])
    assert client.get(f"/api/v1/appointments?patient_id={a['patient_id']}").json() == []

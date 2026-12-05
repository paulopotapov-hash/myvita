"""'Marcar com quem já conheces': the patient's own professionals with their next free slot.
Synthetic data only."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.models import Appointment, AppointmentStatus
from tests.clinical_support import Tenant, make_tenant
from tests.scheduling_support import next_weekday, setup_booking

URL = "/api/v1/scheduling/known-professionals"


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, f"known-{uuid.uuid4().hex[:8]}")


def _book_first_slot(client: TestClient, tenant: Tenant, type_id: str) -> dict:
    day = next_weekday(1)
    tenant.act(client, "patient")
    slot = client.get(f"/api/v1/scheduling/slots?appointment_type_id={type_id}&from={day}&to={day}").json()[0]
    booked = client.post(
        "/api/v1/scheduling/bookings",
        headers=tenant.act(client, "patient"),
        json={"appointment_type_id": type_id, "staff_id": tenant.staff_ids["doctor"], "starts_at": slot["starts_at"]},
    )
    assert booked.status_code == 201, booked.text
    return slot


def test_a_patient_without_appointments_has_no_shortcuts(client: TestClient, tenant: Tenant):
    setup_booking(client, tenant)
    tenant.act(client, "patient")
    response = client.get(URL)
    assert response.status_code == 200 and response.json() == []


def test_the_professional_already_seen_comes_with_the_type_and_the_next_free_slot(client: TestClient, tenant: Tenant):
    ids = setup_booking(client, tenant)
    booked = _book_first_slot(client, tenant, ids["type_id"])
    tenant.act(client, "patient")
    (row,) = client.get(URL).json()
    assert row["staff_id"] == tenant.staff_ids["doctor"]
    assert (row["appointment_type_id"], row["appointment_type"], row["specialty"]) == (ids["type_id"], "Consulta de rotina", "Medicina Geral")
    assert row["booking_mode"] == "direct" and row["duration_minutes"] == 30
    slot = row["next_slot"]
    assert slot is not None and slot["staff_id"] == tenant.staff_ids["doctor"]
    assert slot["starts_at"] != booked["starts_at"]  # never the time the patient is already booked at
    # The slot offered can be booked as is.
    second = client.post(
        "/api/v1/scheduling/bookings",
        headers=tenant.act(client, "patient"),
        json={"appointment_type_id": row["appointment_type_id"], "staff_id": row["staff_id"], "starts_at": slot["starts_at"]},
    )
    assert second.status_code == 201, second.text


def test_other_patients_and_staff_get_nothing(client: TestClient, tenant: Tenant):
    ids = setup_booking(client, tenant)
    _book_first_slot(client, tenant, ids["type_id"])
    tenant.act(client, "other_patient")
    assert client.get(URL).json() == []
    tenant.act(client, "doctor")
    assert client.get(URL).json() == []


def test_a_type_booked_by_request_has_no_slot(client: TestClient, tenant: Tenant):
    ids = setup_booking(client, tenant)
    _book_first_slot(client, tenant, ids["type_id"])
    switched = client.patch(
        f"/api/v1/scheduling/appointment-types/{ids['type_id']}", headers=tenant.act(client, "clinic_admin"), json={"booking_mode": "request"}
    )
    assert switched.status_code == 200, switched.text
    tenant.act(client, "patient")
    (row,) = client.get(URL).json()
    assert row["booking_mode"] == "request" and row["next_slot"] is None



def test_the_professional_seen_most_recently_comes_before_upcoming_ones(client: TestClient, tenant: Tenant):
    ids = setup_booking(client, tenant)
    nurse = tenant.staff_ids["nurse"]
    headers = tenant.act(client, "clinic_admin")
    profile = client.patch(f"/api/v1/scheduling/professionals/{nurse}", headers=headers, json={"specialty_id": ids["specialty_id"]})
    assert profile.status_code == 200, profile.text
    schedule = client.post(
        f"/api/v1/scheduling/professionals/{nurse}/schedule",
        headers=headers,
        json={"rules": [{"weekday": weekday, "start_time": "14:00", "end_time": "17:00", "appointment_type_ids": [ids["type_id"]]} for weekday in range(5)]},
    )
    assert schedule.status_code == 200, schedule.text
    _book_first_slot(client, tenant, ids["type_id"])  # upcoming, with the doctor
    seen = datetime.now(UTC) - timedelta(days=10)
    with client.session_factory() as db:  # type: ignore[attr-defined]
        db.add(Appointment(
            clinic_id=uuid.UUID(tenant.clinic_id), patient_id=uuid.UUID(tenant.patient_id), staff_id=uuid.UUID(nurse),
            scheduled_at=seen, ends_at=seen + timedelta(minutes=30), duration_minutes=30,
            appointment_type_id=uuid.UUID(ids["type_id"]), status=AppointmentStatus.COMPLETED,
        ))
        db.commit()
    tenant.act(client, "patient")
    assert [row["staff_id"] for row in client.get(URL).json()] == [nurse, tenant.staff_ids["doctor"]]


def test_bookable_professionals_carry_their_photo_id_and_no_more(client: TestClient, tenant: Tenant):
    ids = setup_booking(client, tenant)
    tenant.act(client, "patient")
    (row,) = client.get(f"/api/v1/scheduling/bookable-professionals?appointment_type_id={ids['type_id']}").json()
    assert set(row) == {"id", "full_name", "known", "photo_id"}
    assert row["photo_id"] is None  # no photo uploaded in this tenant

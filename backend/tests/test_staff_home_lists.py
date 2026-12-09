"""Lists behind the staff pages: appointments split into upcoming and past, and the team
directory with each professional's photo (as patients already see them)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.models import Appointment, AppointmentStatus, Staff, StaffPhoto
from tests.clinical_support import Tenant, book, make_tenant, slot


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, f"home-{uuid.uuid4().hex[:8]}")


def _past(client: TestClient, tenant: Tenant, days_ago: int) -> str:
    with client.session_factory() as db:  # type: ignore[attr-defined]
        staff = db.get(Staff, uuid.UUID(tenant.staff_ids["doctor"]))
        appointment = Appointment(
            clinic_id=staff.clinic_id,
            patient_id=uuid.UUID(tenant.patient_id),
            staff_id=staff.id,
            scheduled_at=datetime.now(UTC).replace(hour=9, minute=0, second=0, microsecond=0) - timedelta(days=days_ago),
            status=AppointmentStatus.COMPLETED,
        )
        db.add(appointment)
        db.commit()
        return str(appointment.id)


def test_upcoming_soonest_first_and_past_most_recent_first(client: TestClient, tenant: Tenant):
    later = book(client, tenant, scheduled_at=slot(days=5))["id"]
    sooner = book(client, tenant, scheduled_at=slot(days=2))["id"]
    long_ago = _past(client, tenant, 40)
    recently = _past(client, tenant, 3)
    doctor = tenant.act(client, "doctor")

    upcoming = client.get("/api/v1/appointments?when=upcoming", headers=doctor)
    assert upcoming.status_code == 200, upcoming.text
    assert [item["id"] for item in upcoming.json()] == [sooner, later]
    assert upcoming.headers["X-Total-Count"] == "2"

    past = client.get("/api/v1/appointments?when=past&page_size=1", headers=doctor)
    assert [item["id"] for item in past.json()] == [recently]
    assert past.headers["X-Total-Count"] == "2"
    page_two = client.get("/api/v1/appointments?when=past&page_size=1&page=2", headers=doctor)
    assert [item["id"] for item in page_two.json()] == [long_ago]

    # Without `when` the list is as before: everything, oldest first.
    everything = client.get("/api/v1/appointments", headers=doctor).json()
    assert [item["id"] for item in everything] == [long_ago, recently, sooner, later]
    assert client.get("/api/v1/appointments?when=soon", headers=doctor).status_code == 422


def test_when_only_narrows_the_callers_scope(client: TestClient, tenant: Tenant):
    book(client, tenant, scheduled_at=slot(days=2))
    # The other patient is not on the doctor's care team: nothing of theirs appears.
    other = client.get(
        f"/api/v1/appointments?when=upcoming&patient_id={tenant.other_patient_id}", headers=tenant.act(client, "doctor")
    )
    assert other.status_code == 200 and other.json() == []


def test_the_team_directory_carries_each_photo(client: TestClient, tenant: Tenant):
    with client.session_factory() as db:  # type: ignore[attr-defined]
        doctor = db.get(Staff, uuid.UUID(tenant.staff_ids["doctor"]))
        photo = StaffPhoto(clinic_id=doctor.clinic_id, user_id=doctor.user_id, storage_key=uuid.uuid4().hex)
        db.add(photo)
        db.commit()
        photo_id = str(photo.id)
    team = client.get("/api/v1/staff", headers=tenant.act(client, "admin"))
    assert team.status_code == 200, team.text
    photos = {member["id"]: member["photo_id"] for member in team.json()}
    assert photos[tenant.staff_ids["doctor"]] == photo_id
    assert all(value is None for key, value in photos.items() if key != tenant.staff_ids["doctor"])

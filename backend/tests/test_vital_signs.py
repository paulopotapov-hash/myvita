"""Vital signs: recorded by the care team, read by the patient and the care team.

Append-only measurements; physiological limits stop typos; the patient sees who measured
by name, never a staff identifier; every read and write is audited without values.
"""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from tests.clinical_support import Tenant, audit, make_tenant, prescribe


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "vitals")


def _when(days: int = 0) -> str:
    return (datetime.now(UTC) - timedelta(days=days)).isoformat()


def _record(client: TestClient, tenant: Tenant, role: str = "doctor", **measures):
    return client.post(
        f"/api/v1/patients/{tenant.patient_id}/vital-signs",
        headers=tenant.act(client, role),
        json={"measured_at": _when(), **measures},
    )


def test_care_team_records_and_patient_reads_newest_first(client: TestClient, tenant: Tenant):
    older = client.post(
        f"/api/v1/patients/{tenant.patient_id}/vital-signs",
        headers=tenant.act(client, "nurse"),
        json={"measured_at": _when(30), "heart_rate": 80, "weight_kg": 61.4},
    )
    assert older.status_code == 201, older.text
    newer = _record(client, tenant, heart_rate=72, systolic=118, diastolic=76, oxygen_saturation=98, temperature=36.6)
    assert newer.status_code == 201, newer.text
    assert newer.json()["recorded_by"] == "Doctor vitals"

    tenant.act(client, "patient")
    response = client.get(f"/api/v1/patients/{tenant.patient_id}/vital-signs")
    assert response.status_code == 200, response.text
    rows = response.json()
    assert [row["heart_rate"] for row in rows] == [72, 80]
    assert rows[0]["temperature"] == 36.6 and rows[1]["weight_kg"] == 61.4
    assert rows[1]["recorded_by"] == "Nurse vitals"
    for internal in tenant.staff_ids.values():
        assert internal not in response.text

    recorded = audit(client, "vital_signs_recorded")
    assert len(recorded) == 2 and all(set(row.event_metadata or {}) <= {"patient_id", "actor_staff_role"} for row in recorded)
    viewed = audit(client, "vital_signs_viewed", resource_id=tenant.patient_id)
    assert viewed and (viewed[-1].event_metadata or {}).get("count") == 2


@pytest.mark.parametrize(
    ("measures", "fragment"),
    [
        ({}, "pelo menos uma"),
        ({"heart_rate": 720}, "less than or equal"),
        ({"systolic": 120}, "sistólica e diastólica"),
        ({"systolic": 70, "diastolic": 90}, "maior do que a diastólica"),
        ({"temperature": 36.65}, "decimal"),
    ],
)
def test_impossible_readings_are_refused(client: TestClient, tenant: Tenant, measures: dict, fragment: str):
    response = _record(client, tenant, **measures)
    assert response.status_code == 422
    assert fragment in response.text


def test_a_future_measurement_is_refused(client: TestClient, tenant: Tenant):
    response = client.post(
        f"/api/v1/patients/{tenant.patient_id}/vital-signs",
        headers=tenant.act(client, "doctor"),
        json={"measured_at": (datetime.now(UTC) + timedelta(hours=2)).isoformat(), "heart_rate": 70},
    )
    assert response.status_code == 422
    assert "futuro" in response.text


@pytest.mark.parametrize("role", ["patient", "admin", "clinic_admin", "physiotherapist"])
def test_only_the_care_team_records(client: TestClient, tenant: Tenant, role: str):
    assert _record(client, tenant, role=role, heart_rate=70).status_code in {403, 404}


def test_other_patients_and_unassigned_roles_cannot_read(client: TestClient, tenant: Tenant):
    assert _record(client, tenant, heart_rate=70).status_code == 201
    for role in ("other_patient", "admin", "clinic_admin"):
        tenant.act(client, role)
        assert client.get(f"/api/v1/patients/{tenant.patient_id}/vital-signs").status_code in {403, 404}
    assert audit(client, "permission_denied", resource_id=tenant.patient_id)


def test_a_prescription_names_who_prescribed_it(client: TestClient, tenant: Tenant):
    prescribe(client, tenant, "Levotiroxina")
    tenant.act(client, "patient")
    response = client.get(f"/api/v1/patients/{tenant.patient_id}/medications")
    assert response.status_code == 200
    item = response.json()[0]
    assert item["prescribed_by"] == "Doctor vitals"
    assert tenant.staff_ids["doctor"] not in response.text

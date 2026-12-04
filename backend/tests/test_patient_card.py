"""The administrative patient card (GET /patients/{id}/identification): identification
plus contact data for the front desk, nothing clinical (decision of 2026-12-01)."""

import uuid

from fastapi.testclient import TestClient

from tests.clinical_support import make_tenant


def test_administrative_card_carries_contact_data_but_nothing_clinical(client: TestClient):
    tenant = make_tenant(client, f"card-{uuid.uuid4().hex[:6]}")
    url = f"/api/v1/patients/{tenant.patient_id}"
    changed = client.patch(url, headers=tenant.act(client, "doctor"), json={"phone": "912345678", "address_locality": "Lisboa"})
    assert changed.status_code == 200, changed.text
    for role in ("clinic_admin", "admin"):
        card = client.get(f"{url}/identification", headers=tenant.act(client, role))
        assert card.status_code == 200, role
        body = card.json()
        assert body["phone"] == "912345678" and body["address"]["locality"] == "Lisboa", role
        assert body["email"] and body["is_active"] is True, role
        assert set(body) == {"id", "full_name", "identifiers", "can_edit", "birth_date", "email", "phone", "address", "is_active"}
        # The clinical file itself stays closed to administration.
        assert client.get(url, headers=tenant.act(client, role)).status_code == 403, role

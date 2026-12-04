"""A professional's prescription has a formal PDF (the clinic's document); a patient's own
declaration has none. Same access as the medication itself, audited as a view."""

import pytest
from fastapi.testclient import TestClient

from app.models import Medication
from app.modules.medications.prescription_pdf import prescription_number
from tests.clinical_support import Tenant, audit, make_tenant, prescribe


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "rx")


def test_patient_and_team_open_the_prescription_as_a_formal_pdf(client: TestClient, tenant: Tenant):
    medication = client.post(
        f"/api/v1/patients/{tenant.patient_id}/medications",
        headers=tenant.act(client, "doctor"),
        json={
            "name": "Levotiroxina", "dosage": "50 µg", "route": "Oral", "frequency": "1 comprimido em jejum",
            "start_date": "2026-01-01", "instructions": "Tomar 30 minutos antes do pequeno-almoço.",
        },
    ).json()
    tenant.act(client, "patient")
    shown = client.get(f"/api/v1/medications/{medication['id']}/prescription.pdf?view=true")
    assert shown.status_code == 200, shown.text
    assert shown.headers["content-type"] == "application/pdf"
    assert shown.headers["content-disposition"].startswith('inline; filename="prescricao-levotiroxina-')
    body = shown.content
    assert body.startswith(b"%PDF-1.4") and b"/Count 1" in body
    for text in ("PRESCRIÇÃO MÉDICA", "Levotiroxina", "50 µg", "1 comprimido em jejum", "Tomar 30 minutos",
                 "Doctor rx", "Em curso", "Não substitui a receita eletrónica"):
        assert text.encode("cp1252") in body, text
    # Internal identifiers never print.
    for internal in (tenant.clinic_id, tenant.staff_ids["doctor"], tenant.patient_id):
        assert internal.encode() not in body

    downloaded = client.get(f"/api/v1/medications/{medication['id']}/prescription.pdf")
    assert downloaded.headers["content-disposition"].startswith("attachment;")
    formats = [(row.event_metadata or {}).get("format") for row in audit(client, "medication_viewed", resource_id=medication["id"])]
    assert formats[-2:] == ["view", "pdf"]

    assert client.get(f"/api/v1/medications/{medication['id']}/prescription.pdf", headers=tenant.act(client, "nurse")).status_code == 200


def test_no_prescription_for_a_declaration_nor_for_others(client: TestClient, tenant: Tenant):
    declared = client.post(
        f"/api/v1/patients/{tenant.patient_id}/medications",
        headers=tenant.act(client, "patient"),
        json={"name": "Vitamina D"},
    ).json()
    refused = client.get(f"/api/v1/medications/{declared['id']}/prescription.pdf")
    assert refused.status_code == 409
    assert "prescrita pela equipa clínica" in refused.json()["detail"]

    medication = prescribe(client, tenant)
    tenant.act(client, "other_patient")
    assert client.get(f"/api/v1/medications/{medication['id']}/prescription.pdf").status_code == 404


def test_the_number_is_stable_and_names_the_year(client: TestClient, tenant: Tenant):
    medication = prescribe(client, tenant)
    tenant.act(client, "patient")
    first = client.get(f"/api/v1/medications/{medication['id']}/prescription.pdf").content
    second = client.get(f"/api/v1/medications/{medication['id']}/prescription.pdf").content
    with client.session_factory() as db:  # type: ignore[attr-defined]
        number = prescription_number(db.get(Medication, medication["id"]))
    assert number.startswith("RX-") and len(number) == len("RX-2026-ABCDEF")
    assert f"N.º {number}".encode("cp1252") in first and f"N.º {number}".encode("cp1252") in second

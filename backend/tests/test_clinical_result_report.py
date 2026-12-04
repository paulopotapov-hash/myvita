"""The clinic's report of a released result: JSON for the app, an A4 PDF to download.

One report per requisition (same patient, category, clinical date and professional);
released results only; same access rules as the result itself; audited as a view.
"""

import pytest
from fastapi.testclient import TestClient

from app.modules.clinical_results.report import range_flag, report_number
from app.modules.clinical_results.report_pdf import text_width, wrap
from tests.clinical_support import Tenant, audit, make_tenant


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "report")


def _result(client: TestClient, tenant: Tenant, release: bool = True, **fields) -> str:
    payload = {
        "category": "laboratory", "title": "Hemoglobina", "value": "13,2", "unit": "g/dL",
        "reference_range": "12,0 – 15,5", "result_date": "2026-11-03", "release": release, **fields,
    }
    response = client.post(f"/api/v1/patients/{tenant.patient_id}/results", headers=tenant.act(client, "doctor"), json=payload)
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.mark.parametrize(
    ("value", "reference", "flag"),
    [
        ("24", "30 – 100", "low"),
        ("13,2", "12,0 – 15,5", None),
        ("16", "12,0-15,5", "high"),
        ("182", "< 190", None),
        ("190", "< 190", "high"),
        ("35", "≥ 40", "low"),
        ("Negativo", "Negativo", None),
        ("12", None, None),
    ],
)
def test_range_flag(value, reference, flag):
    assert range_flag(value, reference) == flag


def test_report_number_is_stable_and_order_free():
    import uuid

    first, second = uuid.uuid4(), uuid.uuid4()
    assert report_number([first, second]) == report_number([second, first])
    assert len(report_number([first])) == 9


def test_wrapping_measures_helvetica():
    assert text_width("ã", 10) == text_width("a", 10)
    lines = wrap("Rótula de morfologia e posição normais. Sem fraturas nem derrame articular visível.", 9.5, 150)
    assert len(lines) > 1 and all(text_width(line, 9.5) <= 150 for line in lines)


def test_patient_gets_the_requisition_as_one_report(client: TestClient, tenant: Tenant):
    vitamin = _result(client, tenant, title="Vitamina D (25-OH)", value="24", unit="ng/mL", reference_range="30 – 100",
                      summary="Valor baixo; repetir em 3 meses.")
    _result(client, tenant)  # same requisition
    _result(client, tenant, title="TSH", value="2,1", unit="mUI/L", reference_range="0,4 – 4,0", result_date="2026-10-01")
    _result(client, tenant, title="Draft", release=False)

    tenant.act(client, "patient")
    response = client.get(f"/api/v1/results/{vitamin}/report")
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["title"] == "Boletim de análises clínicas"
    assert report["service"] == "Patologia Clínica"
    assert report["patient"]["name"] == "Patient 0 report"
    assert report["clinic"]["name"] == "Clinic report"
    assert report["clinical_date"] == "2026-11-03"
    assert report["validated_by"] == "Doctor report"
    assert [row["title"] for row in report["rows"]] == ["Vitamina D (25-OH)", "Hemoglobina"]
    assert [row["flag"] for row in report["rows"]] == ["low", None]
    # Patient-facing: no internal identifiers of the record or the staff.
    for internal in (tenant.patient_id, *tenant.staff_ids.values()):
        assert internal not in response.text

    pdf = client.get(f"/api/v1/results/{vitamin}/report.pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.headers["cache-control"] == "no-store"
    assert pdf.headers["content-disposition"] == 'attachment; filename="boletim-2026-11-03.pdf"'
    assert pdf.content.startswith(b"%PDF-1.4") and pdf.content.rstrip().endswith(b"%%EOF")
    # Text is written as PDF strings: parentheses are escaped.
    assert b"Vitamina D \\(25-OH\\)" in pdf.content and b"Hemoglobina" in pdf.content
    assert "Patologia Clínica".encode("cp1252") in pdf.content  # accents in WinAnsi
    assert b"TSH" not in pdf.content and b"Draft" not in pdf.content

    # Every result shown is audited as viewed, in both formats.
    views = audit(client, "clinical_result_viewed")
    assert {(row.event_metadata or {}).get("format") for row in views} >= {"report", "pdf"}
    assert len([row for row in views if (row.event_metadata or {}).get("format") == "pdf"]) == 2


def test_report_follows_the_result_access_rules(client: TestClient, tenant: Tenant):
    released = _result(client, tenant)
    draft = _result(client, tenant, release=False)

    tenant.act(client, "patient")
    assert client.get(f"/api/v1/results/{draft}/report").status_code == 404  # a draft does not exist for the patient
    tenant.act(client, "other_patient")
    assert client.get(f"/api/v1/results/{released}/report").status_code == 404
    assert client.get(f"/api/v1/results/{released}/report.pdf").status_code == 404

    tenant.act(client, "doctor")
    assert client.get(f"/api/v1/results/{released}/report").status_code == 200
    refused = client.get(f"/api/v1/results/{draft}/report")
    assert refused.status_code == 409
    assert refused.json()["detail"] == "Só um resultado disponibilizado tem relatório."


def test_a_released_correction_replaces_the_original_in_the_report(client: TestClient, tenant: Tenant):
    original = _result(client, tenant, value="9,0")
    corrected = client.post(
        f"/api/v1/results/{original}/corrections",
        headers=tenant.act(client, "doctor"),
        json={"category": "laboratory", "title": "Hemoglobina", "value": "13,2", "unit": "g/dL",
              "reference_range": "12,0 – 15,5", "result_date": "2026-11-03", "release": True,
              "correction_reason": "Erro de transcrição"},
    )
    assert corrected.status_code == 201, corrected.text
    tenant.act(client, "patient")
    rows = client.get(f"/api/v1/results/{corrected.json()['id']}/report").json()["rows"]
    assert [(row["value"], row["corrects_previous"]) for row in rows] == [("13,2", True)]
    # Opening the old version still shows it (the patient asked for that one).
    old_rows = client.get(f"/api/v1/results/{original}/report").json()["rows"]
    assert {row["value"] for row in old_rows} == {"9,0", "13,2"}


def test_imaging_report_embeds_the_xray(client: TestClient, tenant: Tenant):
    import io

    from PIL import Image

    buffer = io.BytesIO()
    Image.new("L", (300, 400), 90).save(buffer, "JPEG")
    upload = client.post(
        f"/api/v1/patients/{tenant.patient_id}/documents",
        headers=tenant.act(client, "doctor"),
        data={"title": "Radiografia"},
        files={"file": ("rx.jpg", buffer.getvalue(), "image/jpeg")},
    )
    assert upload.status_code == 201, upload.text
    xray = _result(client, tenant, category="imaging", title="Radiografia do tórax (PA)", value=None, unit=None,
                   reference_range=None, summary="Campos pulmonares sem alterações.", document_id=upload.json()["id"])
    tenant.act(client, "patient")
    report = client.get(f"/api/v1/results/{xray}/report").json()
    assert report["title"] == "Relatório de imagiologia"
    assert report["rows"][0]["document_is_image"] is True
    pdf = client.get(f"/api/v1/results/{xray}/report.pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-disposition"] == 'attachment; filename="relatorio-2026-11-03.pdf"'
    assert b"/Subtype /Image" in pdf.content and b"/DCTDecode" in pdf.content
    assert b"/ColorSpace /DeviceGray" in pdf.content

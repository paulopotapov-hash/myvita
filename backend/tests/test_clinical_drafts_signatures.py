"""
Autosaved clinical drafts, the internal clinical signature and addenda.

Invariants proven here:
- a draft lives on the server, belongs to its author only and is never a medical record;
- a stale autosave is refused (409) and never overwrites newer text;
- finalizing creates exactly one record, even when the request is retried;
- a signed record's text cannot change through the API or through SQL; corrections are
  append-only addenda;
- none of it crosses clinics or care teams, and the patient only ever sees shared notes.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.models import MedicalRecord, MedicalRecordAddendum, MedicalRecordDraft
from tests.clinical_support import Tenant, audit, book, make_tenant, write_record


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "drafts")


def _open(client: TestClient, tenant: Tenant, role: str = "doctor", **body) -> dict:
    response = client.post(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=tenant.act(client, role), json=body
    )
    assert response.status_code in (200, 201), response.text
    return response.json()


def _save(client: TestClient, tenant: Tenant, draft: dict, role: str = "doctor", **changes):
    body = {"title": draft["title"], "content": draft["content"], "expected_version": draft["version"], **changes}
    return client.patch(f"/api/v1/medical-record-drafts/{draft['id']}", headers=tenant.act(client, role), json=body)


def _records(client: TestClient) -> int:
    with client.session_factory() as db:  # type: ignore[attr-defined]
        return db.query(MedicalRecord).count()


# --- Autosave -----------------------------------------------------------------------------------


def test_draft_is_saved_on_the_server_resumed_and_versioned(client: TestClient, tenant: Tenant):
    draft = _open(client, tenant)
    assert (draft["version"], draft["title"], draft["content"]) == (1, "", "")

    # Rapid successive saves each move the version forward by exactly one.
    for index in range(1, 6):
        response = _save(client, tenant, draft, title="Consulta", content="TA 12" + "8" * index)
        assert response.status_code == 200, response.text
        draft = response.json()
        assert draft["version"] == index + 1
    # Text is stored exactly as typed (no trimming while the professional is writing).
    spaced = _save(client, tenant, draft, content="linha em curso \n").json()
    assert spaced["content"] == "linha em curso \n"

    # Navigating away and back (or another device) resumes the same draft, text intact.
    resumed = client.post(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts",
        headers=tenant.act(client, "doctor"),
        json={"title": "ignored on resume", "content": "ignored"},
    )
    assert resumed.status_code == 200
    assert resumed.json() == spaced
    listed = client.get(f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts").json()
    assert [row["id"] for row in listed] == [draft["id"]]
    # A draft is not a medical record.
    assert _records(client) == 0


def test_stale_autosave_is_refused_and_never_overwrites(client: TestClient, tenant: Tenant):
    draft = _open(client, tenant)
    first_tab = _save(client, tenant, draft, title="Nota", content="texto da janela A")
    assert first_tab.status_code == 200
    # A second window still holds version 1.
    stale = _save(client, tenant, draft, title="Nota", content="texto antigo da janela B")
    assert stale.status_code == 409
    current = client.get(f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts").json()[0]
    assert current["content"] == "texto da janela A"
    assert current["version"] == 2


def test_draft_is_private_to_its_author_and_scoped_to_the_context(client: TestClient, tenant: Tenant):
    appointment = book(client, tenant)
    draft = _open(client, tenant, appointment_id=appointment["id"])
    _save(client, tenant, draft, title="Privado", content="só do autor")

    # The nurse is on the same care team: still cannot see, save, finalize or discard it.
    assert client.get(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=tenant.act(client, "nurse")
    ).json() == []
    assert _save(client, tenant, {**draft, "version": 2}, role="nurse", content="sobrescrito").status_code == 404
    assert client.post(
        f"/api/v1/medical-record-drafts/{draft['id']}/finalize",
        headers=tenant.act(client, "nurse"),
        json={"expected_version": 2},
    ).status_code == 404
    assert client.post(
        f"/api/v1/medical-record-drafts/{draft['id']}/discard", headers=tenant.act(client, "nurse")
    ).status_code == 404
    # The nurse opening the same context gets a draft of their own.
    own = _open(client, tenant, role="nurse", appointment_id=appointment["id"])
    assert own["id"] != draft["id"]
    # The same author without an appointment is a different context.
    assert _open(client, tenant)["id"] != draft["id"]
    # The patient never sees drafts.
    assert client.get(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=tenant.act(client, "patient")
    ).status_code in (403, 404)


def test_drafts_require_clinical_write_access_now(client: TestClient, tenant: Tenant):
    for role in ("admin", "clinic_admin", "physiotherapist"):
        response = client.post(
            f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=tenant.act(client, role), json={}
        )
        assert response.status_code == 403, role
    # No care assignment for the other patient.
    assert client.post(
        f"/api/v1/patients/{tenant.other_patient_id}/medical-record-drafts",
        headers=tenant.act(client, "doctor"),
        json={},
    ).status_code == 403
    # An appointment of another patient cannot be attached.
    appointment = book(client, tenant)
    assert client.post(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts",
        headers=tenant.act(client, "nurse"),
        json={"appointment_id": "00000000-0000-0000-0000-000000000000"},
    ).status_code == 422
    assert appointment["patient_id"] == tenant.patient_id

    # Losing the care assignment mid-edit: the next autosave is refused, the text stays as saved.
    draft = _open(client, tenant)
    saved = _save(client, tenant, draft, title="Antes", content="guardado").json()
    removed = client.delete(
        f"/api/v1/patients/{tenant.patient_id}/care-team/{tenant.staff_ids['doctor']}",
        headers=tenant.act(client, "clinic_admin"),
    )
    assert removed.status_code in (200, 204), removed.text
    assert _save(client, tenant, saved, content="depois de perder o acesso").status_code == 403
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecordDraft).filter(MedicalRecordDraft.id == draft["id"]).one().content == "guardado"


def test_logout_ends_autosave_but_keeps_what_the_server_confirmed(client: TestClient, tenant: Tenant):
    draft = _open(client, tenant)
    saved = _save(client, tenant, draft, title="Nota", content="confirmado pelo servidor").json()
    headers = tenant.act(client, "doctor")
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 204
    # A save still in flight after logout is rejected (the old session is revoked).
    assert client.patch(
        f"/api/v1/medical-record-drafts/{draft['id']}",
        headers=headers,
        json={"title": "Nota", "content": "pendente", "expected_version": saved["version"]},
    ).status_code == 401
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecordDraft).one().content == "confirmado pelo servidor"


def test_finalize_creates_exactly_one_internal_record_even_when_retried(client: TestClient, tenant: Tenant):
    draft = _open(client, tenant)
    assert client.post(
        f"/api/v1/medical-record-drafts/{draft['id']}/finalize",
        headers=tenant.act(client, "doctor"),
        json={"expected_version": 1},
    ).status_code == 422  # empty note
    saved = _save(client, tenant, draft, title="  Consulta de controlo ", content="TA 128/82.\n").json()
    assert client.post(
        f"/api/v1/medical-record-drafts/{draft['id']}/finalize",
        headers=tenant.act(client, "doctor"),
        json={"expected_version": 1},
    ).status_code == 409  # the reviewed version is not the stored one

    body = {"expected_version": saved["version"]}
    first = client.post(f"/api/v1/medical-record-drafts/{draft['id']}/finalize", headers=tenant.act(client, "doctor"), json=body)
    assert first.status_code == 201, first.text
    record = first.json()
    assert (record["title"], record["content"], record["visibility"], record["status"]) == (
        "Consulta de controlo", "TA 128/82.", "internal", "unsigned",
    )
    # The response was lost and the client retries: same record, nothing new.
    retry = client.post(f"/api/v1/medical-record-drafts/{draft['id']}/finalize", headers=tenant.act(client, "doctor"), json=body)
    assert retry.status_code == 200 and retry.json()["id"] == record["id"]
    assert _records(client) == 1
    assert len(audit(client, "medical_record_created", resource_id=record["id"])) == 1
    # The draft is gone from the author's list and can no longer be edited or discarded.
    assert client.get(f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts").json() == []
    assert _save(client, tenant, saved, content="tarde demais").status_code == 409
    assert client.post(f"/api/v1/medical-record-drafts/{draft['id']}/discard", headers=tenant.act(client, "doctor")).status_code == 409
    # Internal by default: the patient does not see it.
    assert client.get(
        f"/api/v1/patients/{tenant.patient_id}/medical-records", headers=tenant.act(client, "patient")
    ).json() == []


def test_discarding_a_draft_is_audited_without_its_text(client: TestClient, tenant: Tenant):
    draft = _open(client, tenant)
    _save(client, tenant, draft, title="Segredo clínico", content="conteúdo sensível")
    assert client.post(f"/api/v1/medical-record-drafts/{draft['id']}/discard", headers=tenant.act(client, "doctor")).status_code == 204
    rows = audit(client, "medical_record_draft_discarded", resource_id=draft["id"])
    assert len(rows) == 1
    assert "sensível" not in repr(rows[0].event_metadata) and "Segredo" not in repr(rows[0].event_metadata)
    assert client.get(f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts").json() == []


def test_drafts_do_not_cross_clinics(client: TestClient, tenant: Tenant):
    other = make_tenant(client, "drafts-b")
    draft = _open(client, tenant)
    for path, method, body in (
        (f"/api/v1/medical-record-drafts/{draft['id']}", "patch", {"title": "x", "content": "y", "expected_version": 1}),
        (f"/api/v1/medical-record-drafts/{draft['id']}/finalize", "post", {"expected_version": 1}),
        (f"/api/v1/medical-record-drafts/{draft['id']}/discard", "post", None),
    ):
        response = client.request(method, path, headers=other.act(client, "doctor"), json=body)
        assert response.status_code == 404, path
    assert client.post(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=other.act(client, "doctor"), json={}
    ).status_code == 404


# --- Signature and addenda ----------------------------------------------------------------------


def test_signing_makes_the_note_immutable_and_names_the_signer(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant, "Texto original")
    assert record["status"] == "unsigned" and record["signed_at"] is None
    # The signer states the version reviewed.
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "doctor"), json={"expected_version": 9}
    ).status_code == 409
    signed = client.post(
        f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "doctor"), json={"expected_version": 1}
    )
    assert signed.status_code == 200, signed.text
    body = signed.json()
    assert body["status"] == "signed" and body["signed_at"] and len(body["content_hash"]) == 64
    assert body["signed_by_name"] == body["author_name"]
    assert len(audit(client, "medical_record_signed", resource_id=record["id"])) == 1

    # No further edits, no second signature.
    edit = client.patch(
        f"/api/v1/medical-records/{record['id']}",
        headers=tenant.act(client, "doctor"),
        json={"title": "Assessment", "content": "Texto alterado", "expected_version": body["version"]},
    )
    assert edit.status_code == 409
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/sign",
        headers=tenant.act(client, "doctor"),
        json={"expected_version": body["version"]},
    ).status_code == 409
    detail = client.get(f"/api/v1/medical-records/{record['id']}").json()
    assert detail["content"] == "Texto original"
    # History is preserved: creation and signature.
    revisions = client.get(f"/api/v1/medical-records/{record['id']}/revisions").json()
    assert [row["version"] for row in revisions] == [1, 2]


def test_only_the_author_signs_and_only_clinicians_with_access(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant)
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "nurse"), json={"expected_version": 1}
    ).status_code == 403
    for role in ("admin", "clinic_admin", "physiotherapist"):
        assert client.post(
            f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, role), json={"expected_version": 1}
        ).status_code == 403, role
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "patient"), json={"expected_version": 1}
    ).status_code in (403, 404)
    assert client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "doctor")).json()["status"] == "unsigned"


def test_signed_text_cannot_be_changed_or_deleted_even_with_sql(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant, "Texto assinado")
    client.post(f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "doctor"), json={"expected_version": 1})
    for statement in (
        "UPDATE medical_records SET content = 'adulterado' WHERE id = :id",
        "UPDATE medical_records SET title = 'adulterado' WHERE id = :id",
        "UPDATE medical_records SET signed_at = NULL, signed_by_staff_id = NULL, content_hash = NULL WHERE id = :id",
        "DELETE FROM medical_records WHERE id = :id",
    ):
        with client.session_factory() as db:  # type: ignore[attr-defined]
            with pytest.raises(DBAPIError):
                db.execute(text(statement), {"id": record["id"]})
                db.commit()
    # Publishing is not editing: visibility can still change on a signed note.
    version = client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "doctor")).json()["version"]
    shared = client.post(
        f"/api/v1/medical-records/{record['id']}/share", headers=tenant.act(client, "doctor"), json={"expected_version": version}
    )
    assert shared.status_code == 200 and shared.json()["visibility"] == "shared"
    assert shared.json()["content"] == "Texto assinado"


def test_addenda_amend_signed_notes_only_and_are_append_only(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant, "Dose: 50 mg")
    unsigned = client.post(
        f"/api/v1/medical-records/{record['id']}/addenda", headers=tenant.act(client, "doctor"), json={"content": "x"}
    )
    assert unsigned.status_code == 409  # an unsigned note is edited, not amended
    client.post(f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "doctor"), json={"expected_version": 1})

    # Any clinician on the care team may amend; the signed text stays.
    amended = client.post(
        f"/api/v1/medical-records/{record['id']}/addenda",
        headers=tenant.act(client, "nurse"),
        json={"content": "  Correção: a dose correta é 5 mg.  "},
    )
    assert amended.status_code == 201, amended.text
    body = amended.json()
    assert body["status"] == "amended" and body["content"] == "Dose: 50 mg"
    assert [item["content"] for item in body["addenda"]] == ["Correção: a dose correta é 5 mg."]
    second = client.post(
        f"/api/v1/medical-records/{record['id']}/addenda", headers=tenant.act(client, "doctor"), json={"content": "Confirmado."}
    ).json()
    assert [item["content"] for item in second["addenda"]] == ["Correção: a dose correta é 5 mg.", "Confirmado."]
    assert len(audit(client, "medical_record_addendum_created", resource_id=record["id"])) == 2
    # The audit trail never carries the clinical text.
    assert all("5 mg" not in repr(row.event_metadata) for row in audit(client, "medical_record_addendum_created"))

    for role in ("admin", "clinic_admin", "physiotherapist"):
        assert client.post(
            f"/api/v1/medical-records/{record['id']}/addenda", headers=tenant.act(client, role), json={"content": "x"}
        ).status_code == 403, role
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/addenda", headers=tenant.act(client, "patient"), json={"content": "x"}
    ).status_code in (403, 404)
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/addenda", headers=tenant.act(client, "doctor"), json={"content": "   "}
    ).status_code == 422

    with client.session_factory() as db:  # type: ignore[attr-defined]
        addendum_id = db.query(MedicalRecordAddendum).first().id
    for statement in ("UPDATE medical_record_addenda SET content = 'x' WHERE id = :id", "DELETE FROM medical_record_addenda WHERE id = :id"):
        with client.session_factory() as db:  # type: ignore[attr-defined]
            with pytest.raises(DBAPIError):
                db.execute(text(statement), {"id": addendum_id})
                db.commit()


def test_patient_sees_signature_and_addenda_only_of_shared_notes(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant, "Plano terapêutico")
    client.post(f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "doctor"), json={"expected_version": 1})
    client.post(f"/api/v1/medical-records/{record['id']}/addenda", headers=tenant.act(client, "doctor"), json={"content": "Adenda interna"})
    assert client.get(
        f"/api/v1/patients/{tenant.patient_id}/medical-records", headers=tenant.act(client, "patient")
    ).json() == []
    version = client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "doctor")).json()["version"]
    client.post(f"/api/v1/medical-records/{record['id']}/share", headers=tenant.act(client, "doctor"), json={"expected_version": version})
    seen = client.get(
        f"/api/v1/patients/{tenant.patient_id}/medical-records", headers=tenant.act(client, "patient")
    ).json()
    assert len(seen) == 1 and seen[0]["view"] == "patient"
    assert seen[0]["signed_by_name"] and [item["content"] for item in seen[0]["addenda"]] == ["Adenda interna"]
    assert "content_hash" not in seen[0] and "version" not in seen[0]


def test_signature_and_addenda_do_not_cross_clinics(client: TestClient, tenant: Tenant):
    other = make_tenant(client, "sign-b")
    record = write_record(client, tenant)
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/sign", headers=other.act(client, "doctor"), json={"expected_version": 1}
    ).status_code == 404
    client.post(f"/api/v1/medical-records/{record['id']}/sign", headers=tenant.act(client, "doctor"), json={"expected_version": 1})
    assert client.post(
        f"/api/v1/medical-records/{record['id']}/addenda", headers=other.act(client, "doctor"), json={"content": "x"}
    ).status_code == 404
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecordAddendum).count() == 0


def test_finalizing_with_signature_signs_in_the_same_step(client: TestClient, tenant: Tenant):
    draft = _open(client, tenant)
    saved = _save(client, tenant, draft, title="Alta", content="Sem intercorrências.").json()
    response = client.post(
        f"/api/v1/medical-record-drafts/{draft['id']}/finalize",
        headers=tenant.act(client, "doctor"),
        json={"expected_version": saved["version"], "sign": True},
    )
    assert response.status_code == 201, response.text
    record = response.json()
    assert record["status"] == "signed" and record["visibility"] == "internal"
    assert len(audit(client, "medical_record_signed", resource_id=record["id"])) == 1

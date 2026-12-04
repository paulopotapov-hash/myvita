"""
Inbox extensions of GET /api/v1/conversations used by the Hyperspace chat layout:
latest-message preview, search by the other participant's name, the unread filter,
and live-update events for everyone in a conversation (send and read receipts).

The extensions narrow or describe the caller's existing scope; none of them widens it.
"""

import pytest
from fastapi.testclient import TestClient

from app.models import OutboxEvent
from app.modules.messages.service import PREVIEW_LENGTH, message_preview
from tests.clinical_support import Tenant, make_tenant


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "inbox")


def _start(client: TestClient, tenant: Tenant, patient_key: str = "patient") -> dict:
    patient_id = tenant.patient_id if patient_key == "patient" else tenant.other_patient_id
    if patient_key != "patient":
        assigned = client.post(
            f"/api/v1/patients/{patient_id}/care-team",
            headers=tenant.act(client, "clinic_admin"),
            json={"staff_id": tenant.staff_ids["doctor"]},
        )
        assert assigned.status_code == 201, assigned.text
    response = client.post("/api/v1/conversations", headers=tenant.act(client, "doctor"), json={"patient_id": patient_id})
    assert response.status_code in (200, 201), response.text
    return response.json()


def _send(client: TestClient, tenant: Tenant, role: str, conversation_id: str, body: str) -> None:
    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages", headers=tenant.act(client, role), json={"body": body}
    )
    assert response.status_code == 201, response.text


def _list(client: TestClient, tenant: Tenant, role: str, query: str = "") -> list[dict]:
    response = client.get(f"/api/v1/conversations{query}", headers=tenant.act(client, role))
    assert response.status_code == 200, response.text
    return response.json()


def test_preview_is_one_short_line_of_the_latest_message_seen_from_each_side(client: TestClient, tenant: Tenant):
    conversation = _start(client, tenant)
    empty = _list(client, tenant, "doctor")[0]
    assert (empty["last_message_preview"], empty["last_message_at"], empty["last_message_is_mine"]) == (None, None, None)

    _send(client, tenant, "doctor", conversation["id"], "Bom dia.\n\nComo está a tensão?")
    doctor_row = _list(client, tenant, "doctor")[0]
    assert doctor_row["last_message_preview"] == "Bom dia. Como está a tensão?"
    assert doctor_row["last_message_is_mine"] is True
    patient_row = _list(client, tenant, "patient")[0]
    assert patient_row["last_message_preview"] == "Bom dia. Como está a tensão?"
    assert patient_row["last_message_is_mine"] is False
    # The nurse on the same care team sees the doctor's message as someone else's.
    assert _list(client, tenant, "nurse")[0]["last_message_is_mine"] is False

    _send(client, tenant, "patient", conversation["id"], "x" * 400)
    latest = _list(client, tenant, "doctor")[0]
    assert len(latest["last_message_preview"]) == PREVIEW_LENGTH and latest["last_message_preview"].endswith("…")
    assert latest["last_message_is_mine"] is False
    assert latest["last_message_at"] is not None


def test_message_preview_helper():
    assert message_preview(None) is None
    assert message_preview("  a \t b\n c  ") == "a b c"
    assert message_preview("y" * PREVIEW_LENGTH) == "y" * PREVIEW_LENGTH
    assert len(message_preview("z" * (PREVIEW_LENGTH + 1)) or "") == PREVIEW_LENGTH


def test_search_and_unread_filters_narrow_the_callers_own_inbox(client: TestClient, tenant: Tenant):
    first = _start(client, tenant)
    second = _start(client, tenant, "other_patient")
    _send(client, tenant, "doctor", first["id"], "Olá")
    _send(client, tenant, "patient", first["id"], "Resposta por ler")

    # Staff search the patient's name; case-insensitive substring.
    found = _list(client, tenant, "doctor", "?search=patient%201")
    assert [row["id"] for row in found] == [second["id"]]
    assert _list(client, tenant, "doctor", "?search=ninguem") == []
    # Wildcards are literal, not patterns.
    assert _list(client, tenant, "doctor", "?search=%25") == []
    # The patient searches the professional's name and only ever finds their own thread.
    assert [row["id"] for row in _list(client, tenant, "patient", "?search=doctor")] == [first["id"]]
    assert _list(client, tenant, "patient", "?search=Patient%201") == []

    unread = _list(client, tenant, "doctor", "?unread=true")
    assert [row["id"] for row in unread] == [first["id"]] and unread[0]["unread_count"] == 1
    assert client.post(f"/api/v1/conversations/{first['id']}/read", headers=tenant.act(client, "doctor")).status_code == 200
    assert _list(client, tenant, "doctor", "?unread=true") == []
    assert len(_list(client, tenant, "doctor")) == 2
    # Validation.
    assert client.get("/api/v1/conversations?search=", headers=tenant.act(client, "doctor")).status_code == 422


def test_filters_never_widen_access(client: TestClient, tenant: Tenant):
    other = make_tenant(client, "inbox-b")
    conversation = _start(client, tenant)
    _send(client, tenant, "doctor", conversation["id"], "Mensagem privada")
    # Another clinic, the other patient and non-messaging roles find nothing, whatever they search.
    assert _list(client, other, "doctor", "?search=Patient") == []
    assert _list(client, other, "doctor", "?unread=true") == []
    assert _list(client, tenant, "other_patient", "?search=doctor") == []
    for role in ("admin", "clinic_admin"):
        assert client.get("/api/v1/conversations?search=Patient", headers=tenant.act(client, role)).status_code == 403
    assert "Mensagem privada" not in client.get("/api/v1/conversations", headers=other.act(client, "doctor")).text


def test_every_participant_gets_a_live_event_for_messages_and_read_receipts(client: TestClient, tenant: Tenant):
    conversation = _start(client, tenant)
    cursors = {
        role: client.get("/api/v1/events", headers=tenant.act(client, role)).json()["cursor"]
        for role in ("doctor", "nurse", "patient", "other_patient", "admin")
    }

    def topics(role: str) -> list[str]:
        events = client.get(f"/api/v1/events?after={cursors[role]}", headers=tenant.act(client, role)).json()["events"]
        cursors[role] = events[-1]["id"] if events else cursors[role]
        return [e["resource_id"] for e in events if e["topic"] == "conversations"]

    # The doctor writes: the patient, the nurse colleague and the doctor's own other windows all hear it.
    _send(client, tenant, "doctor", conversation["id"], "Nova mensagem")
    for role in ("doctor", "nurse", "patient"):
        assert conversation["id"] in topics(role), role
    for role in ("other_patient", "admin"):
        assert topics(role) == [], role

    # The patient reads it: the team's ticks refresh from a real read receipt.
    assert client.post(f"/api/v1/conversations/{conversation['id']}/read", headers=tenant.act(client, "patient")).json()["updated_count"] == 1
    assert conversation["id"] in topics("doctor")
    # Reading again changes nothing and announces nothing.
    assert client.post(f"/api/v1/conversations/{conversation['id']}/read", headers=tenant.act(client, "patient")).json()["updated_count"] == 0
    assert topics("doctor") == []

    with client.session_factory() as db:  # type: ignore[attr-defined]
        rows = db.query(OutboxEvent).filter(OutboxEvent.topic == "conversations").all()
        assert all("Nova mensagem" not in (row.dedupe_key or "") for row in rows)

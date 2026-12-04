"""
Transactional outbox and the resumable event feed between MyChart and Hyperspace.

Invariants: an event exists if and only if its domain change committed; each recipient gets
it once; a consumer resumes exactly where it stopped; nobody reads another user's or another
clinic's events; events carry identifiers only.
"""

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.models import OutboxEvent
from tests.clinical_support import Tenant, book, make_tenant, write_record


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "events")


def _cursor(client: TestClient, tenant: Tenant, role: str) -> int:
    response = client.get("/api/v1/events", headers=tenant.act(client, role))
    assert response.status_code == 200, response.text
    assert response.json()["events"] == []  # no history without a cursor
    return response.json()["cursor"]


def _events(client: TestClient, tenant: Tenant, role: str, after: int) -> list[dict]:
    response = client.get(f"/api/v1/events?after={after}", headers=tenant.act(client, role))
    assert response.status_code == 200, response.text
    return response.json()["events"]


def test_booking_reaches_patient_professional_and_reception_but_nobody_else(client: TestClient, tenant: Tenant):
    cursors = {role: _cursor(client, tenant, role) for role in ("patient", "doctor", "admin", "clinic_admin", "nurse", "other_patient")}
    appointment = book(client, tenant, role="clinic_admin")

    for role in ("patient", "doctor", "admin", "clinic_admin"):
        events = _events(client, tenant, role, cursors[role])
        assert any(e["topic"] == "appointments" and e["resource_id"] == appointment["id"] for e in events), role
    # Not on this appointment and not a scheduler: no event at all.
    assert _events(client, tenant, "nurse", cursors["nurse"]) == []
    assert _events(client, tenant, "other_patient", cursors["other_patient"]) == []

    # A status change made in Hyperspace reaches the patient's MyChart feed.
    before = _events(client, tenant, "patient", cursors["patient"])[-1]["id"]
    assert client.patch(
        f"/api/v1/appointments/{appointment['id']}", headers=tenant.act(client, "clinic_admin"), json={"status": "confirmed"}
    ).status_code == 200
    changed = _events(client, tenant, "patient", before)
    assert [e["topic"] for e in changed].count("appointments") >= 1


def test_events_are_transactional_resumable_and_never_repeated(client: TestClient, tenant: Tenant):
    cursor = _cursor(client, tenant, "doctor")
    # A refused booking (unknown patient) commits nothing: no event.
    refused = client.post(
        "/api/v1/appointments",
        headers=tenant.act(client, "clinic_admin"),
        json={"patient_id": "00000000-0000-0000-0000-000000000000", "staff_id": tenant.staff_ids["doctor"], "scheduled_at": "2031-01-06T10:00:00Z"},
    )
    assert refused.status_code in (403, 404, 422)
    assert _events(client, tenant, "doctor", cursor) == []

    first = book(client, tenant, role="clinic_admin")
    seen = _events(client, tenant, "doctor", cursor)
    assert len(seen) >= 1
    last = seen[-1]["id"]
    # The consumer "fails" here and comes back later: only what is new, in order, once.
    second = book(client, tenant, role="clinic_admin", scheduled_at="2031-01-07T10:00:00+00:00")
    resumed = _events(client, tenant, "doctor", last)
    assert resumed and {e["resource_id"] for e in resumed if e["topic"] == "appointments"} == {second["id"]}
    assert first["id"] not in {e["resource_id"] for e in resumed}
    assert all(e["id"] > last for e in resumed)
    assert [e["id"] for e in resumed] == sorted(e["id"] for e in resumed)
    # Reading again from the same cursor is idempotent; from the new cursor there is nothing.
    assert _events(client, tenant, "doctor", last) == resumed
    assert _events(client, tenant, "doctor", resumed[-1]["id"]) == []
    assert first["id"] != second["id"]
    # Unique identifiers.
    with client.session_factory() as db:  # type: ignore[attr-defined]
        ids = [row.event_id for row in db.query(OutboxEvent).all()]
    assert len(ids) == len(set(ids))


def test_duplicate_domain_events_are_recorded_once(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant)
    cursor = _cursor(client, tenant, "patient")
    share = lambda: client.post(  # noqa: E731
        f"/api/v1/medical-records/{record['id']}/share", headers=tenant.act(client, "doctor"), json={"expected_version": 1}
    )
    assert share().status_code == 200
    share()  # a retried request: the record is already shared, nothing new happens
    events = [e for e in _events(client, tenant, "patient", cursor) if e["topic"] == "medical_records"]
    assert len(events) == 1 and events[0]["resource_id"] == record["id"]
    # The same dedupe key can never be stored twice for a recipient, even by a buggy producer.
    with client.session_factory() as db:  # type: ignore[attr-defined]
        row = db.query(OutboxEvent).filter(OutboxEvent.dedupe_key.isnot(None)).first()
        from sqlalchemy.exc import IntegrityError

        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "INSERT INTO outbox_events (event_id, clinic_id, user_id, topic, dedupe_key) "
                    "VALUES (gen_random_uuid(), :clinic, :user, 'medical_records', :key)"
                ),
                {"clinic": row.clinic_id, "user": row.user_id, "key": row.dedupe_key},
            )
            db.commit()


def test_events_carry_identifiers_only_and_never_cross_clinics_or_users(client: TestClient, tenant: Tenant):
    other = make_tenant(client, "events-b")
    other_cursor = _cursor(client, other, "clinic_admin")
    doctor_cursor = _cursor(client, tenant, "doctor")
    record = write_record(client, tenant, "Conteúdo clínico muito sensível")
    client.post(f"/api/v1/medical-records/{record['id']}/share", headers=tenant.act(client, "doctor"), json={"expected_version": 1})
    book(client, tenant, role="clinic_admin")

    # Another clinic's administrator sees nothing, whatever cursor they try.
    assert _events(client, other, "clinic_admin", other_cursor) == []
    assert _events(client, other, "clinic_admin", 0) == [] or all(
        e["resource_id"] != record["id"] for e in _events(client, other, "clinic_admin", 0)
    )
    # A user cannot read someone else's events by guessing a cursor: the feed is always their own.
    mine = _events(client, tenant, "doctor", doctor_cursor)
    with client.session_factory() as db:  # type: ignore[attr-defined]
        rows = db.query(OutboxEvent).all()
        doctor_ids = {row.id for row in rows if str(row.user_id) == tenant.user_ids["doctor"]}
        assert {e["id"] for e in mine} <= doctor_ids
        assert {str(row.clinic_id) for row in rows} == {tenant.clinic_id}
        dump = json.dumps([[row.topic, str(row.resource_id), row.dedupe_key] for row in rows])
    assert "sensível" not in dump and "Conteúdo" not in dump
    assert client.get("/api/v1/events").status_code in (200,)  # authenticated
    client.cookies.clear()
    assert client.get("/api/v1/events").status_code == 401
    assert client.get("/api/v1/events/stream?once=true").status_code == 401


def test_stream_catches_up_from_last_event_id_and_ends_when_locked(client: TestClient, tenant: Tenant):
    cursor = _cursor(client, tenant, "doctor")
    first = book(client, tenant, role="clinic_admin")
    headers = tenant.act(client, "doctor")
    stream = client.get("/api/v1/events/stream?once=true", headers={**headers, "Last-Event-ID": str(cursor)})
    assert stream.status_code == 200 and stream.headers["content-type"].startswith("text/event-stream")
    frames = [frame for frame in stream.text.split("\n\n") if frame.strip()]
    assert frames[0].startswith(f"id: {cursor}\nevent: ready")
    changes = [frame for frame in frames if "event: change" in frame]
    assert any(first["id"] in frame and '"topic": "appointments"' in frame for frame in changes)
    last = int(changes[-1].split("\n")[0].removeprefix("id: "))
    # Reconnecting after the last id received delivers nothing twice.
    again = client.get("/api/v1/events/stream?once=true", headers={**headers, "Last-Event-ID": str(last)})
    assert "event: change" not in again.text
    # A new consumer (no cursor) starts from now, not from history.
    fresh = client.get("/api/v1/events/stream?once=true", headers=headers)
    assert "event: change" not in fresh.text
    # A locked session cannot open the stream.
    assert client.post("/api/v1/auth/lock", headers=headers).status_code == 204
    assert client.get("/api/v1/events/stream?once=true", headers=headers).status_code == 423
    assert client.get("/api/v1/events?after=0", headers=headers).status_code == 423

"""
Concurrency and integrity: simultaneous requests against the real database.

Each scenario fires its requests from separate threads released by a barrier, each with its
own HTTP client, and then checks the BUSINESS invariant in the database (one winner, no lost
or duplicated work, immutable signed text), not just the status codes.
"""

import hashlib
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import Appointment, MedicalRecord, MedicalRecordDraft, MedicalRecordRevision, OutboxEvent
from tests.clinical_support import PASSWORD, Tenant, book, make_tenant, raw_headers, write_record


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "race")


def race(*calls: Callable[[TestClient], int]) -> list[int]:
    """Run the calls at the same instant, each on its own client (no shared cookie jar)."""
    barrier = Barrier(len(calls))

    def run(call: Callable[[TestClient], int]) -> int:
        with TestClient(app) as own:
            barrier.wait(timeout=10)
            return call(own)

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return [future.result(timeout=30) for future in [pool.submit(run, call) for call in calls]]


def _draft(client: TestClient, tenant: Tenant, title: str = "Nota", content: str = "base") -> dict:
    draft = client.post(
        f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=tenant.act(client, "doctor"), json={}
    ).json()
    return client.patch(
        f"/api/v1/medical-record-drafts/{draft['id']}",
        headers=tenant.act(client, "doctor"),
        json={"title": title, "content": content, "expected_version": draft["version"]},
    ).json()


def test_two_windows_saving_the_same_draft_one_wins_and_nothing_is_merged(client: TestClient, tenant: Tenant):
    draft = _draft(client, tenant)
    headers = raw_headers(tenant.who["doctor"])

    def save(text: str) -> Callable[[TestClient], int]:
        return lambda own: own.patch(
            f"/api/v1/medical-record-drafts/{draft['id']}",
            headers=headers,
            json={"title": "Nota", "content": text, "expected_version": draft["version"]},
        ).status_code

    for _ in range(5):  # several rounds: the outcome must never depend on timing
        statuses = race(save("texto da janela A"), save("texto da janela B"))
        assert sorted(statuses) == [200, 409]
        with client.session_factory() as db:  # type: ignore[attr-defined]
            row = db.query(MedicalRecordDraft).one()
            assert row.content in {"texto da janela A", "texto da janela B"}  # whole text of one writer
            assert row.version == draft["version"] + 1  # exactly one write happened
        draft = {**draft, "version": draft["version"] + 1}


def test_concurrent_finalize_creates_exactly_one_record(client: TestClient, tenant: Tenant):
    draft = _draft(client, tenant, "Consulta", "TA 128/82")
    headers = raw_headers(tenant.who["doctor"])
    finalize = lambda own: own.post(  # noqa: E731
        f"/api/v1/medical-record-drafts/{draft['id']}/finalize", headers=headers, json={"expected_version": draft["version"]}
    ).status_code
    statuses = race(finalize, finalize, finalize)
    assert sorted(statuses) == [200, 200, 201]
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecord).count() == 1
        assert db.query(MedicalRecordRevision).count() == 1
        assert db.query(MedicalRecordDraft).one().finalized_record_id == db.query(MedicalRecord).one().id


def test_signing_while_a_colleague_edits_never_signs_unseen_text(client: TestClient, tenant: Tenant):
    for round_number in range(4):
        record = write_record(client, tenant, f"Texto original {round_number}")
        sign = lambda own: own.post(  # noqa: E731
            f"/api/v1/medical-records/{record['id']}/sign",  # noqa: B023
            headers=raw_headers(tenant.who["doctor"]),
            json={"expected_version": 1},
        ).status_code
        edit = lambda own: own.patch(  # noqa: E731
            f"/api/v1/medical-records/{record['id']}",  # noqa: B023
            headers=raw_headers(tenant.who["nurse"]),
            json={"title": "Assessment", "content": "Texto alterado pela enfermeira", "expected_version": 1},
        ).status_code
        signed_status, edit_status = race(sign, edit)
        # Exactly one of the two acted on version 1; the other was told it is stale or signed.
        assert sorted([signed_status, edit_status]) == [200, 409]
        with client.session_factory() as db:  # type: ignore[attr-defined]
            row = db.query(MedicalRecord).filter(MedicalRecord.id == record["id"]).one()
            if signed_status == 200:
                assert row.signed_at is not None and row.content == f"Texto original {round_number}"
                material = "\n".join([
                    str(row.id), str(row.patient_id), str(row.author_staff_id), str(row.signed_by_staff_id),
                    row.signed_at.isoformat(), row.title, row.content,
                ])
                assert row.content_hash == hashlib.sha256(material.encode()).hexdigest()
            else:
                assert row.signed_at is None and row.content == "Texto alterado pela enfermeira"
            assert row.version == 2


def test_two_requests_changing_the_same_appointment_leave_one_valid_state(client: TestClient, tenant: Tenant):
    appointment = book(client, tenant, role="clinic_admin")
    admin, reception = raw_headers(tenant.who["clinic_admin"]), raw_headers(tenant.who["admin"])
    confirm = lambda own: own.patch(  # noqa: E731
        f"/api/v1/appointments/{appointment['id']}", headers=admin, json={"status": "confirmed"}
    ).status_code
    cancel = lambda own: own.post(f"/api/v1/appointments/{appointment['id']}/cancel", headers=reception).status_code  # noqa: E731
    statuses = race(confirm, cancel)
    with client.session_factory() as db:  # type: ignore[attr-defined]
        final = db.query(Appointment).filter(Appointment.id == appointment["id"]).one().status.value
    # Cancelling always wins in the end or was applied first; never an impossible state.
    assert final in {"cancelled", "confirmed"}
    if final == "confirmed":
        assert statuses[1] != 200  # the cancel did not report success and then vanish
    else:
        assert statuses[1] == 200
    # Two professionals taking the same free slot: exactly one booking exists.
    slot = {"patient_id": tenant.patient_id, "staff_id": tenant.staff_ids["doctor"], "scheduled_at": "2031-03-03T10:00:00Z", "duration_minutes": 30}
    other = {**slot, "patient_id": tenant.other_patient_id}
    booked = race(
        lambda own: own.post("/api/v1/appointments", headers=admin, json=slot).status_code,
        lambda own: own.post("/api/v1/appointments", headers=reception, json=other).status_code,
    )
    assert sorted(booked) == [201, 409]
    with client.session_factory() as db:  # type: ignore[attr-defined]
        from datetime import UTC, datetime

        assert db.query(Appointment).filter(Appointment.scheduled_at == datetime(2031, 3, 3, 10, tzinfo=UTC)).count() == 1


def test_the_same_event_is_never_stored_or_delivered_twice(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant)
    headers = raw_headers(tenant.who["doctor"])
    share = lambda own: own.post(  # noqa: E731
        f"/api/v1/medical-records/{record['id']}/share", headers=headers, json={"expected_version": 1}
    ).status_code
    statuses = race(share, share, share)
    assert all(code in (200, 409) for code in statuses) and 200 in statuses
    with client.session_factory() as db:  # type: ignore[attr-defined]
        events = db.query(OutboxEvent).filter(OutboxEvent.topic == "medical_records", OutboxEvent.resource_id == record["id"]).all()
        assert len(events) == 1
        assert db.query(MedicalRecord).one().version == 2  # shared once
    feed = client.get("/api/v1/events?after=0", headers=tenant.act(client, "patient")).json()["events"]
    assert [e["resource_id"] for e in feed if e["topic"] == "medical_records"] == [record["id"]]


def test_locking_the_session_during_an_autosave_never_half_applies(client: TestClient, tenant: Tenant):
    draft = _draft(client, tenant)
    headers = raw_headers(tenant.who["doctor"])
    lock = lambda own: own.post("/api/v1/auth/lock", headers=headers).status_code  # noqa: E731
    save = lambda own: own.patch(  # noqa: E731
        f"/api/v1/medical-record-drafts/{draft['id']}",
        headers=headers,
        json={"title": "Nota", "content": "gravado durante o bloqueio", "expected_version": draft["version"]},
    ).status_code
    lock_status, save_status = race(lock, save)
    assert lock_status == 204 and save_status in (200, 423)
    with client.session_factory() as db:  # type: ignore[attr-defined]
        row = db.query(MedicalRecordDraft).one()
        # Either the whole save landed before the lock, or none of it did.
        assert (row.content, row.version) == (
            ("gravado durante o bloqueio", draft["version"] + 1) if save_status == 200 else ("base", draft["version"])
        )
    # After the lock everything is refused until the password is given again.
    assert client.get("/api/v1/appointments", headers=headers).status_code == 423
    assert client.post("/api/v1/auth/unlock", headers=tenant.act(client, "doctor"), json={"password": PASSWORD}).status_code == 200


def test_losing_the_care_assignment_while_saving_is_all_or_nothing(client: TestClient, tenant: Tenant):
    draft = _draft(client, tenant)
    doctor, admin = raw_headers(tenant.who["doctor"]), raw_headers(tenant.who["clinic_admin"])
    revoke = lambda own: own.delete(  # noqa: E731
        f"/api/v1/patients/{tenant.patient_id}/care-team/{tenant.staff_ids['doctor']}", headers=admin
    ).status_code
    save = lambda own: own.patch(  # noqa: E731
        f"/api/v1/medical-record-drafts/{draft['id']}",
        headers=doctor,
        json={"title": "Nota", "content": "última frase", "expected_version": draft["version"]},
    ).status_code
    revoke_status, save_status = race(revoke, save)
    assert revoke_status in (200, 204) and save_status in (200, 403)
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecordDraft).one().content == ("última frase" if save_status == 200 else "base")
    # From now on the former member can neither save nor turn the draft into a record.
    assert client.patch(
        f"/api/v1/medical-record-drafts/{draft['id']}", headers=doctor, json={"title": "x", "content": "y", "expected_version": draft["version"] + 1}
    ).status_code == 403
    assert client.post(
        f"/api/v1/medical-record-drafts/{draft['id']}/finalize", headers=doctor, json={"expected_version": draft["version"] + 1}
    ).status_code == 403
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecord).count() == 0

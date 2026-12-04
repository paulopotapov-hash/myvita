"""
Session lock: a locked session is refused everywhere (423) until the user re-authenticates,
without being revoked. Locking is per session, never reveals clinical data, and keeps what
the server already saved.
"""

import pytest
from fastapi.testclient import TestClient

from app.models import MedicalRecordDraft, SessionLock
from tests.clinical_support import PASSWORD, Tenant, _login, audit, make_tenant, use


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "lock")


def _lock(client: TestClient, tenant: Tenant, role: str = "doctor") -> dict:
    headers = tenant.act(client, role)
    assert client.post("/api/v1/auth/lock", headers=headers).status_code == 204
    return headers


def test_locked_session_is_refused_everywhere_until_reauthentication(client: TestClient, tenant: Tenant):
    headers = _lock(client, tenant)
    # Idempotent: locking twice is one lock, one audit event.
    assert client.post("/api/v1/auth/lock", headers=headers).status_code == 204
    assert len(audit(client, "session_locked")) == 1

    for method, path in (
        ("get", f"/api/v1/patients/{tenant.patient_id}"),
        ("get", f"/api/v1/patients/{tenant.patient_id}/medical-records"),
        ("get", "/api/v1/appointments"),
        ("get", "/api/v1/notifications/unread-count"),
        ("post", f"/api/v1/patients/{tenant.patient_id}/medical-records"),
        ("post", "/api/v1/auth/change-password"),
    ):
        response = client.request(method, path, headers=headers, json={} if method == "post" else None)
        assert response.status_code == 423, path
        assert response.headers["X-Session-Locked"] == "1"
        # The refusal says nothing about the resource.
        assert "paciente" not in response.text.lower() or "sessão" in response.text.lower()

    # The session probe still answers, with the lock state and no clinical data.
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200 and me.json()["session_locked"] is True

    wrong = client.post("/api/v1/auth/unlock", headers=headers, json={"password": "errada"})
    assert wrong.status_code == 403
    assert client.get("/api/v1/appointments").status_code == 423

    ok = client.post("/api/v1/auth/unlock", headers=headers, json={"password": PASSWORD})
    assert ok.status_code == 200 and ok.json()["session_locked"] is False
    assert client.get("/api/v1/appointments").status_code == 200
    assert len(audit(client, "session_unlock_failed")) == 1
    assert len(audit(client, "session_unlocked")) == 1
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(SessionLock).count() == 0


def test_lock_is_per_session_and_not_a_revocation(client: TestClient, tenant: Tenant):
    first = tenant.who["doctor"]
    # Token issue times have one-second resolution: make the second session distinct.
    import time

    time.sleep(1.1)
    second = _login(client, tenant.emails["doctor"])
    use(client, first)
    assert client.post("/api/v1/auth/lock", headers=use(client, first)).status_code == 204
    assert client.get("/api/v1/appointments").status_code == 423
    # The other device keeps working, and unlocking nothing there is a no-op.
    use(client, second)
    assert client.get("/api/v1/appointments").status_code == 200
    assert client.get("/api/v1/auth/me").json()["session_locked"] is False
    # The locked one resumes with the same cookie: it was never revoked.
    assert client.post("/api/v1/auth/unlock", headers=use(client, first), json={"password": PASSWORD}).status_code == 200
    assert client.get("/api/v1/appointments").status_code == 200


def test_repeated_wrong_passwords_revoke_the_locked_session(client: TestClient, tenant: Tenant):
    headers = _lock(client, tenant)
    for _ in range(4):
        assert client.post("/api/v1/auth/unlock", headers=headers, json={"password": "errada"}).status_code == 403
    assert client.post("/api/v1/auth/unlock", headers=headers, json={"password": "errada"}).status_code == 401
    # Even the right password no longer helps: a full sign-in is required.
    use(client, tenant.who["doctor"])
    assert client.post("/api/v1/auth/unlock", headers=headers, json={"password": PASSWORD}).status_code == 401
    assert client.get("/api/v1/auth/me").status_code == 401
    fresh = _login(client, tenant.emails["doctor"])
    use(client, fresh)
    assert client.get("/api/v1/auth/me").json()["session_locked"] is False


def test_lock_blocks_autosave_but_keeps_the_confirmed_draft(client: TestClient, tenant: Tenant):
    headers = tenant.act(client, "doctor")
    draft = client.post(f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=headers, json={}).json()
    saved = client.patch(
        f"/api/v1/medical-record-drafts/{draft['id']}", headers=headers, json={"title": "Nota", "content": "confirmado", "expected_version": 1}
    ).json()
    assert client.post("/api/v1/auth/lock", headers=headers).status_code == 204
    # A save in flight when the lock landed is refused; nothing changes on the server.
    blocked = client.patch(
        f"/api/v1/medical-record-drafts/{draft['id']}",
        headers=headers,
        json={"title": "Nota", "content": "escrito com a sessão bloqueada", "expected_version": saved["version"]},
    )
    assert blocked.status_code == 423
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MedicalRecordDraft).one().content == "confirmado"
    assert client.post("/api/v1/auth/unlock", headers=headers, json={"password": PASSWORD}).status_code == 200
    resumed = client.post(f"/api/v1/patients/{tenant.patient_id}/medical-record-drafts", headers=headers, json={}).json()
    assert (resumed["content"], resumed["version"]) == ("confirmado", saved["version"])


def test_logout_expiry_and_account_change_while_locked(client: TestClient, tenant: Tenant):
    headers = _lock(client, tenant)
    # Logout is always possible and ends the lock with the session.
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 204
    use(client, tenant.who["doctor"])
    # A revoked/expired session answers 401 (sign in again), never 423.
    assert client.get("/api/v1/appointments").status_code == 401
    assert client.post("/api/v1/auth/unlock", headers=headers, json={"password": PASSWORD}).status_code == 401
    # Another account signing in on the same browser is not locked.
    assert client.get("/api/v1/appointments", headers=tenant.act(client, "nurse")).status_code == 200
    assert client.get("/api/v1/auth/me").json()["session_locked"] is False
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(SessionLock).count() == 0


def test_unlock_requires_a_session_and_csrf(client: TestClient, tenant: Tenant):
    headers = _lock(client, tenant)
    assert client.post("/api/v1/auth/unlock", json={"password": PASSWORD}).status_code == 403  # no CSRF token
    client.cookies.clear()
    assert client.post("/api/v1/auth/unlock", headers=headers, json={"password": PASSWORD}).status_code == 401
    assert client.post("/api/v1/auth/lock", headers=headers).status_code == 401


def test_clinic_admin_sets_the_inactivity_policy_within_safe_limits(client: TestClient, tenant: Tenant):
    other = make_tenant(client, "lock-b")
    assert client.get("/api/v1/auth/me", headers=tenant.act(client, "doctor")).json()["idle_lock_minutes"] == 10
    for role in ("doctor", "nurse", "admin", "patient"):
        assert client.patch(
            "/api/v1/auth/session-policy", headers=tenant.act(client, role), json={"idle_lock_minutes": 5}
        ).status_code == 403, role
    for value in (0, 61, -1):
        assert client.patch(
            "/api/v1/auth/session-policy", headers=tenant.act(client, "clinic_admin"), json={"idle_lock_minutes": value}
        ).status_code == 422
    changed = client.patch(
        "/api/v1/auth/session-policy", headers=tenant.act(client, "clinic_admin"), json={"idle_lock_minutes": 5}
    )
    assert changed.status_code == 200 and changed.json() == {"idle_lock_minutes": 5}
    assert client.get("/api/v1/auth/me", headers=tenant.act(client, "doctor")).json()["idle_lock_minutes"] == 5
    # Another clinic keeps its own policy.
    assert client.get("/api/v1/auth/me", headers=other.act(client, "doctor")).json()["idle_lock_minutes"] == 10
    assert len(audit(client, "session_policy_updated")) == 1

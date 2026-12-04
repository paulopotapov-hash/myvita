"""POST /api/v1/auth/demo/select — the local DEMO one-click login.

The DEMO router is mounted only when LOCAL_DEMO_MODE is on, and that flag is
only accepted for an isolated `myvita_demo` database (app/core/config.py). The
suite runs against the disposable `*_test` database, so these tests mount the
real `dev_only.demo` router onto the real application for the duration of a
test (same middleware, CSRF, rate limits and audit path) and seed it with the
real `dev_only.seed` fixture. Startup refusal is exercised in a subprocess, the
way the application actually starts.
"""

import json
import os
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.security import decode_access_token
from app.main import app
from app.models import AuditAction, AuditLog, Clinic, Patient, User, UserRole
from tests.account_support import http_client
from tests.conftest import csrf_headers

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEMO_PREFIX = "/api/v1/auth/demo"
ORIGIN = {"Origin": "http://localhost:5173"}
PROFILES = {
    "doctor": ("miguel.santos@demo.example.com", UserRole.STAFF),
    "patient": ("ana.ferreira@demo.example.com", UserRole.PATIENT),
    "admin": ("sofia.costa@demo.example.com", UserRole.CLINIC_ADMIN),
}


@pytest.fixture()
def demo_app():
    """Mount the real DEMO router on the real app for one test, then remove it."""
    from dev_only.demo import router as demo_router

    before = list(app.router.routes)
    app.include_router(demo_router, prefix=DEMO_PREFIX, tags=["local-demo"])
    try:
        yield app
    finally:
        app.router.routes[:] = before


@pytest.fixture()
def seeded(monkeypatch):
    """The real one-shot DEMO seed: one clinic, three accounts, one record."""
    from dev_only import seed

    monkeypatch.setattr(seed.settings, "LOCAL_DEMO_MODE", True)
    seed.main()


@pytest.fixture()
def demo_client(demo_app, seeded):
    with http_client() as client:
        yield client


def _select(client, profile, *, headers=None, **kwargs):
    return client.post(f"{DEMO_PREFIX}/select", json={"profile": profile}, headers=ORIGIN if headers is None else headers, **kwargs)


def _logout(client):
    return client.post("/api/v1/auth/logout", headers={**ORIGIN, **csrf_headers(client)})


def mounted_demo_paths(application) -> list[str]:
    """Effective route paths under the DEMO prefix.

    FastAPI >= 0.141 keeps included routers as `_IncludedRouter` entries without
    a `.path`, so scanning `app.routes` for `.path` never finds them. A fresh
    (uncached) OpenAPI build resolves every included route.
    """
    from fastapi.openapi.utils import get_openapi

    paths = get_openapi(title="probe", version="0", routes=application.routes)["paths"]
    return sorted(p for p in paths if p.startswith(DEMO_PREFIX))


# --- switch off ----------------------------------------------------------------------------------


def test_mount_probe_detects_the_demo_router(demo_app):
    assert mounted_demo_paths(demo_app) == [f"{DEMO_PREFIX}/select", f"{DEMO_PREFIX}/status"]


def test_switch_off_router_is_not_mounted_and_select_is_404(client):
    assert settings.LOCAL_DEMO_MODE is False
    assert mounted_demo_paths(app) == []
    assert client.get(f"{DEMO_PREFIX}/status").status_code == 404
    assert client.post(f"{DEMO_PREFIX}/select", json={"profile": "doctor"}, headers=ORIGIN).status_code == 404


# --- the three accounts --------------------------------------------------------------------------


def test_status_reports_enabled_when_mounted(demo_client):
    assert demo_client.get(f"{DEMO_PREFIX}/status").json() == {"enabled": True}


@pytest.mark.parametrize("profile", sorted(PROFILES))
def test_each_profile_logs_into_its_own_account_with_the_right_role(demo_client, profile):
    email, role = PROFILES[profile]
    response = _select(demo_client, profile)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["email"] == email
    assert body["role"] == role.value
    me = demo_client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == email and me.json()["role"] == role.value


@pytest.mark.parametrize("payload", [
    {"profile": "root"},
    {"profile": "DOCTOR"},
    {"profile": "miguel.santos@demo.example.com"},
    {"email": "miguel.santos@demo.example.com"},
    {"profile": "doctor", "email": "someone@clinic.pt"},
    {},
])
def test_profiles_or_emails_outside_the_allowlist_are_rejected(demo_client, payload):
    response = demo_client.post(f"{DEMO_PREFIX}/select", json=payload, headers=ORIGIN)
    if payload.get("profile") == "doctor":
        # Extra keys are ignored by the schema: the session is still the fixed DEMO doctor,
        # never the e-mail the caller supplied.
        assert response.status_code == 200
        assert response.json()["email"] == PROFILES["doctor"][0]
    else:
        assert response.status_code == 422
        assert settings.COOKIE_NAME not in demo_client.cookies


def test_a_real_account_in_the_database_disables_the_switch(demo_client):
    """Only the three seeded accounts may exist; anything else means this is not the DEMO DB."""
    with demo_client.session_factory() as db:
        clinic = db.scalars(select(Clinic)).one()
        db.add(User(full_name="Pessoa Real", email="real@clinica.pt", role=UserRole.STAFF,
                    clinic_id=clinic.id, hashed_password="x", must_change_password=False))
        db.commit()
    for profile in PROFILES:
        response = _select(demo_client, profile)
        assert response.status_code == 503
    assert settings.COOKIE_NAME not in demo_client.cookies


# --- session shape: same path as the normal login ------------------------------------------------


def test_session_is_httponly_cookie_plus_csrf_cookie_bound_to_token_epoch(demo_client):
    response = _select(demo_client, "doctor")
    assert response.status_code == 200
    set_cookies = response.headers.get_list("set-cookie")
    session = next(c for c in set_cookies if c.startswith(f"{settings.COOKIE_NAME}="))
    csrf = next(c for c in set_cookies if c.startswith(f"{settings.CSRF_COOKIE_NAME}="))
    assert "httponly" in session.lower()
    assert "httponly" not in csrf.lower()
    assert "samesite" in session.lower()
    claims = decode_access_token(demo_client.cookies.get(settings.COOKIE_NAME))
    with demo_client.session_factory() as db:
        user = db.get(User, uuid.UUID(claims["sub"]))
        assert claims["epoch"] == user.token_epoch
        assert claims["role"] == UserRole.STAFF.value
        assert claims["clinic_id"] == str(user.clinic_id)


# --- request hardening ---------------------------------------------------------------------------


@pytest.mark.parametrize("headers", [
    {},
    {"Origin": "http://localhost:8000"},
    {"Origin": "http://127.0.0.1:5173"},
    {"Origin": "https://evil.example"},
    {"Origin": "null"},
])
def test_select_requires_the_local_vite_origin(demo_client, headers):
    response = _select(demo_client, "doctor", headers=headers)
    assert response.status_code == 403
    assert settings.COOKIE_NAME not in demo_client.cookies


def test_select_requires_json(demo_client):
    response = demo_client.post(f"{DEMO_PREFIX}/select", content="profile=doctor",
                                headers={**ORIGIN, "Content-Type": "application/x-www-form-urlencoded"})
    assert response.status_code in {415, 422}
    assert settings.COOKIE_NAME not in demo_client.cookies


def test_select_refuses_to_replace_a_live_session(demo_client):
    assert _select(demo_client, "doctor").status_code == 200
    assert _select(demo_client, "admin").status_code == 409
    assert demo_client.get("/api/v1/auth/me").json()["email"] == PROFILES["doctor"][0]


def test_authenticated_writes_from_a_demo_session_still_need_csrf(demo_client):
    assert _select(demo_client, "doctor").status_code == 200
    missing = demo_client.post("/api/v1/auth/logout", headers=ORIGIN)
    assert missing.status_code == 403
    forged = demo_client.post("/api/v1/auth/logout", headers={**ORIGIN, settings.CSRF_HEADER_NAME: "forged.token"})
    assert forged.status_code == 403
    assert demo_client.get("/api/v1/auth/me").status_code == 200  # still logged in: nothing happened
    assert _logout(demo_client).status_code == 204


# --- audit ---------------------------------------------------------------------------------------


def test_every_demo_login_is_audited_with_local_demo_true(demo_client):
    for profile in PROFILES:
        assert _select(demo_client, profile).status_code == 200
        assert _logout(demo_client).status_code == 204
    with demo_client.session_factory() as db:
        rows = db.scalars(select(AuditLog).where(AuditLog.action == AuditAction.LOGIN_SUCCESS)).all()
    assert sorted(r.actor_email for r in rows) == sorted(email for email, _ in PROFILES.values())
    assert all((r.event_metadata or {}).get("local_demo") is True for r in rows)


# --- logout / profile switch ---------------------------------------------------------------------


def test_logout_invalidates_the_demo_session_and_allows_switching_profile(demo_client):
    assert _select(demo_client, "doctor").status_code == 200
    stolen = demo_client.cookies.get(settings.COOKIE_NAME)
    assert _logout(demo_client).status_code == 204
    assert demo_client.get("/api/v1/auth/me").status_code == 401
    # The old token is dead even if replayed (token_epoch was bumped).
    demo_client.cookies.set(settings.COOKIE_NAME, stolen)
    assert demo_client.get("/api/v1/auth/me").status_code == 401
    demo_client.cookies.clear()
    switched = _select(demo_client, "patient")
    assert switched.status_code == 200
    assert demo_client.get("/api/v1/auth/me").json()["role"] == UserRole.PATIENT.value


# --- RBAC and tenant isolation -------------------------------------------------------------------


def _login(client, profile):
    client.cookies.clear()
    assert _select(client, profile).status_code == 200


def test_rbac_is_enforced_per_demo_profile(demo_client):
    _login(demo_client, "patient")
    me = demo_client.get("/api/v1/auth/me").json()
    own = me["patient_id"]
    assert demo_client.get(f"/api/v1/patients/{own}").status_code == 200
    assert demo_client.get("/api/v1/patients").status_code == 403
    assert demo_client.get("/api/v1/audit-events").status_code == 403
    assert _logout(demo_client).status_code == 204

    _login(demo_client, "doctor")
    listing = demo_client.get("/api/v1/patients")
    assert listing.status_code == 200
    assert [p["id"] for p in listing.json()] == [own]
    assert demo_client.get("/api/v1/audit-events").status_code == 403
    assert _logout(demo_client).status_code == 204

    _login(demo_client, "admin")
    assert demo_client.get("/api/v1/audit-events").status_code == 200
    assert _logout(demo_client).status_code == 204


def test_demo_sessions_cannot_reach_another_clinic(demo_client):
    # Log in first: with a second clinic present the switch refuses new sessions (tested above).
    sessions = {}
    for profile in PROFILES:
        demo_client.cookies.clear()
        assert _select(demo_client, profile).status_code == 200
        sessions[profile] = dict(demo_client.cookies)
    with demo_client.session_factory() as db:
        other = Clinic(name="Outra clínica")
        db.add(other)
        db.flush()
        outsider = User(full_name="Fora", email="fora@outra.pt", role=UserRole.PATIENT, clinic_id=other.id,
                        hashed_password="x", must_change_password=False)
        db.add(outsider)
        db.flush()
        foreign = Patient(user_id=outsider.id, clinic_id=other.id)
        db.add(foreign)
        db.commit()
        foreign_id = str(foreign.id)
    for profile, cookies in sessions.items():
        demo_client.cookies.clear()
        for name, value in cookies.items():
            demo_client.cookies.set(name, value)
        response = demo_client.get(f"/api/v1/patients/{foreign_id}")
        assert response.status_code in {403, 404}, (profile, response.status_code)
        assert foreign_id not in demo_client.get("/api/v1/patients").text
    # And no new DEMO session can be opened while another clinic exists.
    demo_client.cookies.clear()
    assert _select(demo_client, "doctor").status_code == 503


# --- startup refusal (real process start) --------------------------------------------------------

DEMO_ENV = {
    "ENVIRONMENT": "development",
    "LOCAL_DEMO_MODE": "true",
    "DATABASE_URL": "postgresql+psycopg://myvita_demo:x@127.0.0.1:5434/myvita_demo",
    "JWT_SECRET_KEY": "local-test-secret-with-sufficient-length-123456",
    "COOKIE_SECURE": "false",
    "MFA_REQUIRED_FOR_STAFF": "false",
    "CORS_ORIGINS": '["http://localhost:5173"]',
    "ALLOWED_HOSTS": '["localhost","127.0.0.1"]',
    "ALLOW_PUBLIC_CLINIC_ONBOARDING": "false",
    "ALLOW_PUBLIC_PATIENT_REGISTRATION": "false",
    "ALLOW_DIRECT_STAFF_CREATION": "false",
}
PROBE = (
    "import json, app.main as m; from fastapi.openapi.utils import get_openapi as g; "
    "print(json.dumps(sorted(p for p in g(title='p', version='0', routes=m.app.routes)['paths'] "
    "if p.startswith('/api/v1/auth/demo'))))"
)


def _start(**overrides):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("TEST_DATABASE", "MIGRATION_DATABASE"))}
    env.update(DEMO_ENV)
    env.update(overrides)
    return subprocess.run([sys.executable, "-c", PROBE], cwd=BACKEND_DIR, env=env, capture_output=True, text=True, timeout=60)


def test_isolated_local_demo_configuration_starts_and_mounts_only_status_and_select():
    result = _start()
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout.strip().splitlines()[-1]) == [f"{DEMO_PREFIX}/select", f"{DEMO_PREFIX}/status"]


def test_switch_off_starts_without_the_demo_router():
    result = _start(LOCAL_DEMO_MODE="false")
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout.strip().splitlines()[-1]) == []


@pytest.mark.parametrize("override", [
    {"ENVIRONMENT": "production"},
    {"ENVIRONMENT": "staging"},
    {"MFA_REQUIRED_FOR_STAFF": "true"},
    {"CORS_ORIGINS": '["https://app.myvita.pt"]'},
    {"CORS_ORIGINS": '["http://localhost:5173","https://evil.example"]'},
    {"ALLOWED_HOSTS": '["app.myvita.pt"]'},
    {"COOKIE_SECURE": "true"},
    {"ALLOW_PUBLIC_PATIENT_REGISTRATION": "true"},
    {"DATABASE_URL": "postgresql+psycopg://myvita:x@127.0.0.1:5432/myvita"},
    {"DATABASE_URL": "postgresql+psycopg://myvita_demo:x@db.example.org:5432/myvita_demo"},
    {"DATABASE_URL": "postgresql+psycopg://myvita_demo:x@127.0.0.1:5434/myvita_demo_test"},
], ids=lambda o: next(iter(o)) + "=" + next(iter(o.values()))[:30])
def test_application_refuses_to_start_with_demo_on_outside_isolated_development(override):
    result = _start(**override)
    assert result.returncode != 0
    assert "LOCAL_DEMO_MODE" in result.stderr

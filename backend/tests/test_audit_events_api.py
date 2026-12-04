"""
The audit trail API: read-only, clinic administrator only, own clinic only, filtered and
paginated, itself audited, immutable underneath, with rule-based security alerts.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from tests.clinical_support import Tenant, audit, make_tenant, write_record


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "auditapi")


def _list(client: TestClient, tenant: Tenant, query: str = ""):
    return client.get(f"/api/v1/audit-events{query}", headers=tenant.act(client, "clinic_admin"))


def test_administrator_reads_the_clinic_trail_with_filters_and_pagination(client: TestClient, tenant: Tenant):
    record = write_record(client, tenant, "Texto clínico que nunca aparece na auditoria")
    client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "doctor"))
    # A refusal is part of the trail too.
    assert client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "admin")).status_code == 403

    everything = _list(client, tenant, "?page_size=100")
    assert everything.status_code == 200
    total = int(everything.headers["X-Total-Count"])
    rows = everything.json()
    assert total == len(rows) > 5
    assert [row["timestamp"] for row in rows] == sorted((row["timestamp"] for row in rows), reverse=True)
    assert {"id", "timestamp", "action", "result", "actor_user_id", "actor_email", "resource_type", "resource_id", "ip_address", "metadata"} == set(rows[0])
    # Identifiers and allow-listed metadata only: no clinical text, passwords or tokens.
    assert "Texto clínico" not in everything.text and "SenhaForte" not in everything.text and "eyJ" not in everything.text

    created = _list(client, tenant, "?action=medical_record_created").json()
    assert len(created) == 1 and created[0]["resource_id"] == record["id"]
    assert created[0]["actor_user_id"] == tenant.user_ids["doctor"]
    by_resource = _list(client, tenant, f"?resource_type=medical_record&resource_id={record['id']}").json()
    assert {row["action"] for row in by_resource} >= {"medical_record_created", "medical_record_viewed"}
    denied = _list(client, tenant, "?result=denied").json()
    assert denied and all(row["result"] == "denied" for row in denied)
    by_actor = _list(client, tenant, f"?actor_user_id={tenant.user_ids['doctor']}").json()
    assert by_actor and all(row["actor_user_id"] == tenant.user_ids["doctor"] for row in by_actor)

    # Paginate a stable subset (reading the trail adds rows of its own to the unfiltered list).
    doctor = f"?actor_user_id={tenant.user_ids['doctor']}&page_size=1"
    first, second = _list(client, tenant, doctor + "&page=1"), _list(client, tenant, doctor + "&page=2")
    assert first.headers["X-Total-Count"] == second.headers["X-Total-Count"] == str(len(by_actor))
    assert len(first.json()) == len(second.json()) == 1 and first.json()[0]["id"] != second.json()[0]["id"]
    assert _list(client, tenant, "?from=2031-01-01T00:00:00Z&to=2031-01-02T00:00:00Z").json() == []
    assert _list(client, tenant, "?from=2020-01-01T00:00:00Z&to=2031-01-02T00:00:00Z").status_code == 422
    assert _list(client, tenant, "?action=not_an_action").status_code == 422
    # Reading the trail is itself recorded.
    assert len(audit(client, "audit_log_viewed")) >= 5


def test_only_the_clinic_administrator_reads_and_only_their_own_clinic(client: TestClient, tenant: Tenant):
    other = make_tenant(client, "auditapi-b")
    record = write_record(client, tenant)
    for role in ("doctor", "nurse", "admin", "physiotherapist", "patient"):
        for path in ("/api/v1/audit-events", "/api/v1/audit-events/alerts", "/api/v1/audit-events/export?from=2026-01-01T00:00:00Z&to=2026-02-01T00:00:00Z"):
            assert client.get(path, headers=tenant.act(client, role)).status_code == 403, (role, path)
    client.cookies.clear()
    assert client.get("/api/v1/audit-events").status_code == 401

    foreign = client.get("/api/v1/audit-events?page_size=100", headers=other.act(client, "clinic_admin")).json()
    assert all(row["resource_id"] != record["id"] for row in foreign)
    assert all(row["actor_user_id"] not in set(tenant.user_ids.values()) for row in foreign)
    # Naming the other clinic's record or user as a filter finds nothing.
    assert client.get(f"/api/v1/audit-events?resource_id={record['id']}", headers=other.act(client, "clinic_admin")).json() == []
    assert client.get(f"/api/v1/audit-events?actor_user_id={tenant.user_ids['doctor']}", headers=other.act(client, "clinic_admin")).json() == []


def test_the_trail_cannot_be_altered_and_the_api_is_read_only(client: TestClient, tenant: Tenant):
    write_record(client, tenant)
    row = _list(client, tenant, "?page_size=1").json()[0]
    for method in ("post", "put", "patch", "delete"):
        assert client.request(method, "/api/v1/audit-events", headers=tenant.act(client, "clinic_admin"), json={}).status_code == 405
        assert client.request(method, f"/api/v1/audit-events/{row['id']}", headers=tenant.act(client, "clinic_admin"), json={}).status_code in (404, 405)
    for statement in ("UPDATE audit_logs SET actor_email = 'x' WHERE id = :id", "DELETE FROM audit_logs WHERE id = :id"):
        with client.session_factory() as db:  # type: ignore[attr-defined]
            with pytest.raises(DBAPIError):
                db.execute(text(statement), {"id": row["id"]})
                db.commit()


def test_export_is_bounded_audited_and_safe_for_spreadsheets(client: TestClient, tenant: Tenant):
    write_record(client, tenant)
    headers = tenant.act(client, "clinic_admin")
    assert client.get("/api/v1/audit-events/export", headers=headers).status_code == 422  # a period is required
    exported = client.get("/api/v1/audit-events/export?from=2026-01-01T00:00:00Z&to=2026-03-30T00:00:00Z", headers=headers)
    assert exported.status_code == 200 and exported.headers["content-type"].startswith("text/csv")
    wide = client.get("/api/v1/audit-events/export?from=2020-01-01T00:00:00Z&to=2031-01-01T00:00:00Z", headers=headers)
    assert wide.status_code == 422
    from datetime import UTC, datetime, timedelta

    now = datetime.now(UTC)
    window = f"from={(now - timedelta(days=1)).strftime('%Y-%m-%dT%H:%M:%SZ')}&to={(now + timedelta(days=1)).strftime('%Y-%m-%dT%H:%M:%SZ')}"
    today = client.get(f"/api/v1/audit-events/export?{window}", headers=headers)
    lines = today.text.strip().splitlines()
    assert lines[0] == "timestamp,action,result,actor_email,actor_user_id,resource_type,resource_id,ip_address"
    assert any("medical_record_created" in line for line in lines[1:])
    assert not any(cell.startswith(("=", "+", "@")) for line in lines for cell in line.split(","))
    assert len(audit(client, "audit_log_exported")) == 2


def test_security_alerts_follow_explicit_thresholds(client: TestClient, tenant: Tenant):
    headers = tenant.act(client, "clinic_admin")
    assert client.get("/api/v1/audit-events/alerts", headers=headers).json() == []
    record = write_record(client, tenant)
    # Four refusals: below the threshold of five.
    for _ in range(4):
        client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "admin"))
    assert client.get("/api/v1/audit-events/alerts", headers=tenant.act(client, "clinic_admin")).json() == []
    client.get(f"/api/v1/medical-records/{record['id']}", headers=tenant.act(client, "admin"))
    alerts = client.get("/api/v1/audit-events/alerts", headers=tenant.act(client, "clinic_admin")).json()
    assert len(alerts) == 1
    assert (alerts[0]["rule"], alerts[0]["count"], alerts[0]["threshold"], alerts[0]["actor_user_id"]) == (
        "repeated_denials", 5, 5, tenant.user_ids["admin"],
    )
    # Another clinic's administrator is not told about it.
    other = make_tenant(client, "auditapi-c")
    assert client.get("/api/v1/audit-events/alerts", headers=other.act(client, "clinic_admin")).json() == []

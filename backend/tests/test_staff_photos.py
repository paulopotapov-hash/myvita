"""Professional profile photo (no approval): upload, replacement, removal, who sees it.

Synthetic images only.
"""

import io
import uuid

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import settings
from app.models import AuditAction, AuditLog, StaffPhoto
from app.modules.documents.storage import LocalDocumentStorage
from app.modules.patient_photos.images import NOT_IN_COLOUR
from tests.clinical_support import Tenant, make_tenant

URL = "/api/v1/staff-photos"


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, f"sphoto-{uuid.uuid4().hex[:8]}")


def _image(colour: tuple[int, int, int] = (190, 120, 90), size: tuple[int, int] = (800, 600)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, colour).save(out, "JPEG")
    return out.getvalue()


def _upload(client: TestClient, tenant: Tenant, who: str, data: bytes | None = None):
    return client.post(URL, headers=tenant.act(client, who), files={"file": ("x.jpg", data or _image(), "image/jpeg")})


def _row(client: TestClient, photo_id: str) -> StaffPhoto | None:
    with client.session_factory() as db:  # type: ignore[attr-defined]
        return db.get(StaffPhoto, uuid.UUID(photo_id))


def _stored(key: str) -> bool:
    return LocalDocumentStorage(settings.DOCUMENT_STORAGE_DIR).exists(key)


@pytest.mark.parametrize("who", ["doctor", "nurse", "admin", "clinic_admin"])
def test_professional_uploads_and_it_is_used_at_once(client: TestClient, tenant: Tenant, who: str):
    tenant.act(client, who)
    assert client.get(f"{URL}/mine").json()["photo"] is None
    response = _upload(client, tenant, who)
    assert response.status_code == 201, response.text
    photo = response.json()["photo"]
    assert photo is not None
    image = client.get(f"{URL}/{photo['id']}/image")
    assert image.status_code == 200
    assert image.headers["content-type"] == "image/jpeg"
    assert "no-store" in image.headers["cache-control"] and image.headers["x-content-type-options"] == "nosniff"
    assert Image.open(io.BytesIO(image.content)).size == (512, 512)


def test_patient_cannot_use_staff_photos(client: TestClient, tenant: Tenant):
    assert _upload(client, tenant, "patient").status_code == 403
    assert client.get(f"{URL}/mine").status_code == 403


def test_same_clinic_sees_it_other_clinic_does_not(client: TestClient, tenant: Tenant):
    photo_id = _upload(client, tenant, "doctor").json()["photo"]["id"]
    for who in ("patient", "nurse", "clinic_admin"):
        tenant.act(client, who)
        assert client.get(f"{URL}/{photo_id}/image").status_code == 200, who
    other = make_tenant(client, f"sphoto-other-{uuid.uuid4().hex[:8]}")
    other.act(client, "doctor")
    assert client.get(f"{URL}/{photo_id}/image").status_code == 404


def test_replacing_deletes_the_previous_photo(client: TestClient, tenant: Tenant):
    first = _upload(client, tenant, "doctor").json()["photo"]["id"]
    row = _row(client, first)
    assert row is not None
    key = row.storage_key
    assert _stored(key)
    second = _upload(client, tenant, "doctor", _image((40, 90, 160))).json()["photo"]["id"]
    assert second != first
    assert _row(client, first) is None
    assert not _stored(key)
    assert client.get(f"{URL}/{first}/image").status_code == 404


def test_remove_only_own_photo(client: TestClient, tenant: Tenant):
    photo_id = _upload(client, tenant, "doctor").json()["photo"]["id"]
    assert client.post(f"{URL}/{photo_id}/remove", headers=tenant.act(client, "nurse")).status_code == 404
    response = client.post(f"{URL}/{photo_id}/remove", headers=tenant.act(client, "doctor"))
    assert response.status_code == 200
    assert response.json()["photo"] is None
    assert _row(client, photo_id) is None
    with client.session_factory() as db:  # type: ignore[attr-defined]
        actions = [log.action for log in db.query(AuditLog).filter(AuditLog.resource_id == uuid.UUID(photo_id))]
    assert AuditAction.STAFF_PHOTO_UPLOADED in actions and AuditAction.STAFF_PHOTO_REMOVED in actions


def test_same_image_checks_as_patient_photos(client: TestClient, tenant: Tenant):
    response = _upload(client, tenant, "doctor", _image((128, 128, 128)))
    assert response.status_code == 422
    assert response.json()["detail"] == NOT_IN_COLOUR


def test_conversations_carry_the_photo_ids_for_the_avatars(client: TestClient, tenant: Tenant):
    """Staff see both photos; the patient sees the professional's only (never their own id leaks elsewhere)."""
    staff_photo = _upload(client, tenant, "doctor").json()["photo"]["id"]
    pending = client.post(
        "/api/v1/patient-photos", headers=tenant.act(client, "patient"), files={"file": ("x.jpg", _image((60, 140, 90)), "image/jpeg")}
    ).json()["pending"]["id"]
    approved = client.post(f"/api/v1/patient-photos/{pending}/approve", headers=tenant.act(client, "doctor"))
    assert approved.status_code == 200, approved.text
    created = client.post("/api/v1/conversations", headers=tenant.act(client, "doctor"), json={"patient_id": tenant.patient_id})
    assert created.status_code in (200, 201), created.text
    conversation_id = created.json()["id"]

    staff_view = client.get("/api/v1/conversations", headers=tenant.act(client, "doctor")).json()[0]
    assert staff_view["staff_photo_id"] == staff_photo
    assert staff_view["patient_photo_id"] == pending
    detail = client.get(f"/api/v1/conversations/{conversation_id}", headers=tenant.act(client, "doctor")).json()
    assert detail["patient_photo_id"] == pending

    patient_view = client.get("/api/v1/conversations", headers=tenant.act(client, "patient")).json()[0]
    assert patient_view["staff_photo_id"] == staff_photo
    assert patient_view["patient_photo_id"] is None
    assert client.get(f"{URL}/{staff_photo}/image").status_code == 200


def test_my_staff_profile(client: TestClient, tenant: Tenant):
    response = client.get("/api/v1/staff/me", headers=tenant.act(client, "doctor"))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["staff_id"] == tenant.staff_ids["doctor"]
    assert body["staff_role"] == "doctor"
    assert body["member_since"]
    assert client.get("/api/v1/staff/me", headers=tenant.act(client, "patient")).status_code == 404

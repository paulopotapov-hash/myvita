"""Files, photos and voice notes in a conversation: one per message, same rules as text.

Who may send and open them is the conversation's (its patient and the active care team);
the upload is checked like a document; a record document is attached by reference; the
inbox line never shows a filename; every send and open is audited without content.
"""

import io
import os

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.rate_limit import TOO_MANY
from app.models import MessageAttachment
from tests.clinical_support import Tenant, audit, make_tenant

PDF = b"%PDF-1.4\nresultado\n%%EOF\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 64
M4A = b"\x00\x00\x00\x18ftypM4A " + b"\x00" * 64
WAV = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 64


@pytest.fixture(autouse=True)
def _document_storage(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "DOCUMENT_STORAGE_DIR", str(tmp_path))


@pytest.fixture()
def tenant(client: TestClient) -> Tenant:
    return make_tenant(client, "attach")


def _conversation(client: TestClient, tenant: Tenant) -> str:
    response = client.post("/api/v1/conversations", headers=tenant.act(client, "doctor"), json={"patient_id": tenant.patient_id})
    assert response.status_code in {200, 201}, response.text
    return response.json()["id"]


def _send(client: TestClient, headers: dict, conversation: str, name: str, data: bytes, content_type: str, **form):
    return client.post(
        f"/api/v1/conversations/{conversation}/attachments",
        headers=headers,
        files={"file": (name, io.BytesIO(data), content_type)},
        data={key: str(value) for key, value in form.items()},
    )


def _stored(tmp_path) -> list[str]:
    return [name for name in os.listdir(tmp_path)]


def test_patient_sends_a_photo_and_a_voice_note_and_the_team_opens_them(client: TestClient, tenant: Tenant, tmp_path):
    conversation = _conversation(client, tenant)
    h = tenant.act(client, "patient")
    photo = _send(client, h, conversation, "joelho.png", PNG, "image/png", body="  Está assim desde ontem  ")
    assert photo.status_code == 201, photo.text
    assert photo.json()["body"] == "Está assim desde ontem"
    assert photo.json()["attachment"] == {
        "id": photo.json()["attachment"]["id"], "kind": "image", "filename": "joelho.png",
        "content_type": "image/png", "file_size": len(PNG), "duration_seconds": None,
    }
    # The browser's own type for a recording, with its codec, is accepted.
    voice = _send(client, h, conversation, "mensagem-de-voz.webm", WEBM, "audio/webm;codecs=opus", duration_seconds=7)
    assert voice.status_code == 201, voice.text
    assert voice.json()["body"] == ""
    assert voice.json()["attachment"]["kind"] == "audio"
    assert voice.json()["attachment"]["duration_seconds"] == 7
    assert len(_stored(tmp_path)) == 2

    # The inbox line of a voice note: what it is, never a filename.
    inbox = client.get("/api/v1/conversations").json()
    assert inbox[0]["last_message_preview"] == "Mensagem de voz"

    tenant.act(client, "nurse")
    messages = client.get(f"/api/v1/conversations/{conversation}").json()["messages"]
    assert [message["attachment"]["kind"] for message in messages] == ["audio", "image"]
    opened = client.get(f"/api/v1/conversations/{conversation}/attachments/{voice.json()['attachment']['id']}")
    assert opened.status_code == 200
    assert opened.content == WEBM
    assert opened.headers["content-type"] == "audio/webm"
    assert opened.headers["cache-control"] == "no-store"
    assert opened.headers["content-disposition"].startswith("inline;")

    sent = audit(client, "message_sent")
    assert {(row.event_metadata or {}).get("attachment_kind") for row in sent} >= {"image", "audio"}
    opens = audit(client, "message_attachment_opened")
    assert len(opens) == 1
    assert {"conversation_id": conversation, "attachment_kind": "audio"}.items() <= opens[0].event_metadata.items()


def test_strangers_cannot_send_or_open(client: TestClient, tenant: Tenant, tmp_path):
    conversation = _conversation(client, tenant)
    h = tenant.act(client, "doctor")
    sent = _send(client, h, conversation, "relatorio.pdf", PDF, "application/pdf")
    assert sent.status_code == 201, sent.text
    attachment = sent.json()["attachment"]["id"]
    assert sent.json()["attachment"]["kind"] == "file"

    h = tenant.act(client, "other_patient")
    assert client.get(f"/api/v1/conversations/{conversation}/attachments/{attachment}").status_code == 404
    refused = _send(client, h, conversation, "x.pdf", PDF, "application/pdf")
    assert refused.status_code == 404
    # Nothing is stored for a refused upload.
    assert len(_stored(tmp_path)) == 1

    # An attachment id under another conversation's URL is not found either.
    other = make_tenant(client, "attach-other")
    other_conversation = _conversation(client, other)
    other.act(client, "patient")
    assert client.get(f"/api/v1/conversations/{other_conversation}/attachments/{attachment}").status_code == 404


@pytest.mark.parametrize(
    ("name", "data", "content_type", "form", "status"),
    [
        ("nota.txt", b"ola", "text/plain", {}, 422),  # not a supported format
        ("foto.png", PDF, "image/png", {}, 422),  # content does not match the type
        ("foto.png", PNG, "image/jpeg", {}, 422),  # declared type does not match the extension
        ("voz.webm", WEBM, "audio/webm", {}, 422),  # a voice note needs its duration
        ("voz.webm", WEBM, "audio/webm", {"duration_seconds": 301}, 422),  # at most 5 minutes
        ("foto.png", PNG, "image/png", {"duration_seconds": 3}, 422),  # only voice notes have one
        ("vazio.pdf", b"", "application/pdf", {}, 422),
        ("voz.wav", b"RIFF\x00\x00\x00\x00AVI " + b"\x00" * 8, "audio/wav", {"duration_seconds": 2}, 422),  # RIFF, not WAVE
    ],
)
def test_uploads_are_checked(client: TestClient, tenant: Tenant, tmp_path, name, data, content_type, form, status):
    conversation = _conversation(client, tenant)
    h = tenant.act(client, "patient")
    assert _send(client, h, conversation, name, data, content_type, **form).status_code == status
    assert _stored(tmp_path) == []


def test_safari_recordings_and_size_limit(client: TestClient, tenant: Tenant, monkeypatch, tmp_path):
    conversation = _conversation(client, tenant)
    h = tenant.act(client, "patient")
    assert _send(client, h, conversation, "voz.m4a", M4A, "audio/mp4", duration_seconds=3).status_code == 201
    # What the app records now: WAV, which every browser and the desktop app play.
    wav = _send(client, h, conversation, "mensagem-de-voz.wav", WAV, "audio/wav", duration_seconds=4)
    assert wav.status_code == 201, wav.text
    assert (wav.json()["attachment"]["kind"], wav.json()["attachment"]["content_type"]) == ("audio", "audio/wav")
    monkeypatch.setattr(settings, "DOCUMENT_MAX_UPLOAD_BYTES", 1024)
    too_big = _send(client, h, conversation, "grande.pdf", PDF + b"x" * 2048, "application/pdf")
    assert too_big.status_code == 413
    assert len(_stored(tmp_path)) == 2


def test_a_record_document_is_attached_by_reference(client: TestClient, tenant: Tenant, tmp_path):
    conversation = _conversation(client, tenant)
    upload = client.post(
        f"/api/v1/patients/{tenant.patient_id}/documents",
        headers=tenant.act(client, "doctor"),
        data={"title": "Análises"},
        files={"file": ("analises.pdf", PDF, "application/pdf")},
    )
    assert upload.status_code == 201, upload.text
    document_id = upload.json()["id"]
    # A document of a patient of another clinic.
    other = make_tenant(client, "attach-doc")
    other_document = client.post(
        f"/api/v1/patients/{other.patient_id}/documents",
        headers=other.act(client, "doctor"),
        data={"title": "Outro"},
        files={"file": ("outro.pdf", PDF, "application/pdf")},
    )
    assert other_document.status_code == 201, other_document.text

    h = tenant.act(client, "patient")
    url = f"/api/v1/conversations/{conversation}/attachments"
    sent = client.post(url, headers=h, data={"document_id": document_id, "body": "Pode ver isto?"})
    assert sent.status_code == 201, sent.text
    assert sent.json()["attachment"]["kind"] == "document"
    assert sent.json()["attachment"]["filename"] == "analises.pdf"
    # No second copy of the file.
    assert len(_stored(tmp_path)) == 2
    opened = client.get(f"{url}/{sent.json()['attachment']['id']}")
    assert opened.status_code == 200 and opened.content == PDF
    assert opened.headers["content-disposition"].startswith("attachment;")

    # Another patient's document cannot be attached; neither file and document together, nor nothing.
    assert client.post(url, headers=h, data={"document_id": other_document.json()["id"]}).status_code == 404
    both = client.post(url, headers=h, data={"document_id": document_id}, files={"file": ("a.pdf", PDF, "application/pdf")})
    assert both.status_code == 422
    assert client.post(url, headers=h, data={"body": "só texto"}).status_code == 422


def test_closed_conversation_refuses_attachments_and_keeps_no_file(client: TestClient, tenant: Tenant, tmp_path):
    conversation = _conversation(client, tenant)
    closed = client.post(
        f"/api/v1/conversations/{conversation}/status", headers=tenant.act(client, "doctor"), json={"status": "closed"}
    )
    assert closed.status_code == 200, closed.text
    h = tenant.act(client, "patient")
    assert _send(client, h, conversation, "foto.png", PNG, "image/png").status_code == 403
    assert _stored(tmp_path) == []
    with client.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(MessageAttachment).count() == 0


def test_uploads_are_limited_per_user_like_documents(client: TestClient, tenant: Tenant):
    conversation = _conversation(client, tenant)
    patient = tenant.act(client, "patient")
    statuses = [_send(client, patient, conversation, f"foto-{index}.png", PNG, "image/png").status_code for index in range(11)]
    assert statuses == [201] * 10 + [429]
    refused = _send(client, patient, conversation, "mais.png", PNG, "image/png")
    assert refused.status_code == 429 and refused.json()["detail"] == TOO_MANY
    # Text messages are not uploads, and the doctor (same IP) still sends files.
    text = client.post(f"/api/v1/conversations/{conversation}/messages", headers=patient, json={"body": "Ainda aqui"})
    assert text.status_code == 201, text.text
    assert _send(client, tenant.act(client, "doctor"), conversation, "relatorio.pdf", PDF, "application/pdf").status_code == 201

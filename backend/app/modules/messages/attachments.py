"""Files, photos and voice notes sent in a conversation (one per message).

The upload is checked like a document's (extension, declared type and the file's own
signature must agree) and stored in the private document storage before the message is
committed; if the message cannot be saved the stored file is removed again. A document
already in the patient's record is attached by reference (no second copy).
"""

import tempfile
import uuid
from dataclasses import dataclass
from typing import BinaryIO

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.clinical_access import accessible_patient
from app.core.config import settings
from app.models import Conversation, Document, Message, MessageAttachment, MessageAttachmentKind, Patient, User
from app.modules.documents.storage import LocalDocumentStorage
from app.modules.messages.service import SendResult, get_conversation_for_user, send_message

MAX_VOICE_SECONDS = 300


def _is_mp4(data: bytes) -> bool:
    return data[4:8] == b"ftyp"


# extension -> (kind, content type, signature check)
_ALLOWED = {
    "pdf": (MessageAttachmentKind.FILE, "application/pdf", lambda data: data.startswith(b"%PDF-")),
    "png": (MessageAttachmentKind.IMAGE, "image/png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "jpg": (MessageAttachmentKind.IMAGE, "image/jpeg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "jpeg": (MessageAttachmentKind.IMAGE, "image/jpeg", lambda data: data.startswith(b"\xff\xd8\xff")),
    # Voice notes: WAV (what the app records now: plays in every browser and the desktop app),
    # and as browsers' own recorders save them: WebM/Opus (Chromium), MP4/AAC (Safari), Ogg.
    "wav": (MessageAttachmentKind.AUDIO, "audio/wav", lambda data: data[:4] == b"RIFF" and data[8:12] == b"WAVE"),
    "webm": (MessageAttachmentKind.AUDIO, "audio/webm", lambda data: data.startswith(b"\x1a\x45\xdf\xa3")),
    "m4a": (MessageAttachmentKind.AUDIO, "audio/mp4", _is_mp4),
    "mp4": (MessageAttachmentKind.AUDIO, "audio/mp4", _is_mp4),
    "ogg": (MessageAttachmentKind.AUDIO, "audio/ogg", lambda data: data.startswith(b"OggS")),
}
UNSUPPORTED = "Formato não suportado. Envia um PDF, uma fotografia (PNG ou JPEG) ou uma mensagem de voz."


@dataclass(frozen=True)
class CheckedUpload:
    kind: MessageAttachmentKind
    content_type: str
    filename: str


def check_upload(file: UploadFile, duration_seconds: int | None) -> CheckedUpload:
    filename = (file.filename or "").strip()
    if not filename or len(filename) > 255 or any(char in filename for char in "/\\\x00") or filename in {".", ".."}:
        raise HTTPException(status_code=422, detail="Nome de ficheiro inválido.")
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    allowed = _ALLOWED.get(extension)
    # "audio/webm;codecs=opus" is audio/webm.
    declared = (file.content_type or "").split(";", 1)[0].strip().lower()
    if allowed is None or declared != allowed[1]:
        raise HTTPException(status_code=422, detail=UNSUPPORTED)
    kind = allowed[0]
    if kind == MessageAttachmentKind.AUDIO:
        if duration_seconds is None:
            raise HTTPException(status_code=422, detail="Indica a duração da mensagem de voz.")
    elif duration_seconds is not None:
        raise HTTPException(status_code=422, detail="Só uma mensagem de voz tem duração.")
    return CheckedUpload(kind, allowed[1], filename)


def _spool(file: UploadFile, checked: CheckedUpload) -> tuple[BinaryIO, int]:
    buffer = tempfile.SpooledTemporaryFile(max_size=1024 * 1024, mode="w+b")  # noqa: SIM115 - closed by the caller
    size = 0
    while chunk := file.file.read(64 * 1024):
        size += len(chunk)
        if size > settings.DOCUMENT_MAX_UPLOAD_BYTES:
            buffer.close()
            raise HTTPException(status_code=413, detail="O ficheiro excede o tamanho máximo permitido.")
        buffer.write(chunk)
    if size == 0:
        buffer.close()
        raise HTTPException(status_code=422, detail="O ficheiro está vazio.")
    buffer.seek(0)
    signature = buffer.read(16)
    if not _ALLOWED[checked.filename.rsplit(".", 1)[-1].lower()][2](signature):
        buffer.close()
        raise HTTPException(status_code=422, detail="O conteúdo do ficheiro não corresponde ao formato indicado.")
    buffer.seek(0)
    return buffer, size


def send_with_upload(
    db: Session,
    storage: LocalDocumentStorage,
    conversation_id: uuid.UUID,
    user: User,
    *,
    body: str,
    file: UploadFile,
    duration_seconds: int | None,
) -> tuple[SendResult, MessageAttachment]:
    # Visibility first: a stranger learns nothing (404) and nothing is stored.
    get_conversation_for_user(db, conversation_id, user)
    checked = check_upload(file, duration_seconds)
    buffer, size = _spool(file, checked)
    key = storage.new_key()
    try:
        with buffer:
            storage.save(key, buffer)
    except OSError:
        raise HTTPException(status_code=503, detail="Não foi possível guardar o ficheiro.") from None
    created: list[MessageAttachment] = []

    def attach(message: Message, conversation: Conversation, _patient: Patient) -> None:
        attachment = MessageAttachment(
            clinic_id=conversation.clinic_id,
            conversation_id=conversation.id,
            message_id=message.id,
            uploaded_by_user_id=user.id,
            kind=checked.kind.value,
            storage_key=key,
            filename=checked.filename,
            content_type=checked.content_type,
            file_size=size,
            duration_seconds=duration_seconds,
        )
        db.add(attachment)
        db.flush()
        created.append(attachment)

    try:
        result = send_message(db, conversation_id, body, user, attach=attach)
    except BaseException:
        # Nothing was committed: the stored file belongs to no message.
        storage.delete(key)
        raise
    return result, created[0]


def send_with_document(
    db: Session, conversation_id: uuid.UUID, user: User, *, body: str, document_id: uuid.UUID
) -> tuple[SendResult, MessageAttachment]:
    conversation = get_conversation_for_user(db, conversation_id, user)
    document = (
        db.query(Document)
        .filter(
            Document.id == document_id,
            Document.clinic_id == conversation.clinic_id,
            Document.patient_id == conversation.patient_id,
        )
        .first()
    )
    if document is None:
        # Another patient's document, or none: the same answer.
        raise HTTPException(status_code=404, detail="Documento não encontrado.")
    # The sender must be able to read it themselves (the patient, or their care team).
    accessible_patient(db, document.patient_id, user)
    created: list[MessageAttachment] = []

    def attach(message: Message, conv: Conversation, _patient: Patient) -> None:
        attachment = MessageAttachment(
            clinic_id=conv.clinic_id,
            conversation_id=conv.id,
            message_id=message.id,
            uploaded_by_user_id=user.id,
            kind=MessageAttachmentKind.DOCUMENT.value,
            document_id=document.id,
            filename=document.original_filename,
            content_type=document.content_type,
            file_size=document.file_size,
        )
        db.add(attachment)
        db.flush()
        created.append(attachment)

    result = send_message(db, conversation_id, body, user, attach=attach)
    return result, created[0]


def open_attachment(
    db: Session, storage: LocalDocumentStorage, conversation_id: uuid.UUID, attachment_id: uuid.UUID, user: User
) -> tuple[MessageAttachment, BinaryIO]:
    """The attachment's bytes, for a participant of its conversation only (404 otherwise)."""
    conversation = get_conversation_for_user(db, conversation_id, user)
    attachment = (
        db.query(MessageAttachment)
        .filter(
            MessageAttachment.id == attachment_id,
            MessageAttachment.conversation_id == conversation.id,
            MessageAttachment.clinic_id == conversation.clinic_id,
        )
        .first()
    )
    if attachment is None:
        raise HTTPException(status_code=404, detail="Anexo não encontrado.")
    key = attachment.storage_key
    if attachment.document_id is not None:
        document = db.get(Document, attachment.document_id)
        if document is None:
            raise HTTPException(status_code=404, detail="Anexo não encontrado.")
        key = document.storage_key
    assert key is not None
    try:
        return attachment, storage.open(key)
    except (FileNotFoundError, ValueError):
        raise HTTPException(status_code=404, detail="Ficheiro não encontrado.") from None
    except OSError:
        raise HTTPException(status_code=503, detail="Não foi possível abrir o ficheiro.") from None

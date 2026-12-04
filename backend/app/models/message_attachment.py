"""A file, photo or voice note sent in a clinical conversation (one per message).

The bytes live in the same private storage as the documents; a document already in the
patient's record can be attached by reference instead (kind "document", no new copy).
Append-only, like the messages: an attachment is never edited or deleted by the app.
Access is the conversation's: its patient and the patient's active care team.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class MessageAttachmentKind(str, enum.Enum):
    FILE = "file"  # a PDF
    IMAGE = "image"  # a photo (PNG or JPEG), from the gallery or the camera
    AUDIO = "audio"  # a voice note recorded in the app
    DOCUMENT = "document"  # a document already in the patient's record


class MessageAttachment(Base):
    __tablename__ = "message_attachments"
    __table_args__ = (
        CheckConstraint("kind IN ('file', 'image', 'audio', 'document')", name="ck_message_attachments_kind"),
        # A reference to the record's document, or a stored file of its own: never both.
        CheckConstraint(
            "(kind = 'document') = (document_id IS NOT NULL) AND (kind = 'document') = (storage_key IS NULL)",
            name="ck_message_attachments_source",
        ),
        CheckConstraint(
            "duration_seconds IS NULL OR (kind = 'audio' AND duration_seconds BETWEEN 1 AND 300)",
            name="ck_message_attachments_duration",
        ),
        CheckConstraint("file_size > 0", name="ck_message_attachments_size"),
        Index("ix_message_attachments_conversation", "conversation_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    clinic_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("conversations.id", ondelete="RESTRICT"), nullable=False
    )
    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("messages.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    uploaded_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="RESTRICT"), nullable=True
    )
    storage_key: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

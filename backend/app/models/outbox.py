"""Transactional outbox of change events, one row per recipient.

A row is written in the SAME transaction as the domain change it announces (a booking, a
message, a released result...), so an event exists if and only if the change was
committed. Consumers (the MyChart and Hyperspace event streams) read their own rows in
`id` order from a cursor: delivery is at-least-once and resumable, and a consumer that
disconnects loses nothing. Rows carry identifiers only, never clinical content: the
client re-reads the resource through the normal, authorised API.
"""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class OutboxEvent(Base):
    __tablename__ = "outbox_events"
    __table_args__ = (
        # Idempotency: the same domain event is recorded once per recipient.
        Index(
            "uq_outbox_events_user_dedupe",
            "user_id",
            "dedupe_key",
            unique=True,
            postgresql_where=text("dedupe_key IS NOT NULL"),
        ),
        Index("ix_outbox_events_user_id_id", "user_id", "id"),
    )

    # Monotonic delivery cursor (the SSE event id).
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    event_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True, default=uuid.uuid4)
    clinic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clinics.id", ondelete="RESTRICT"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # What changed, as the client's cache knows it: appointments, conversations, results...
    topic: Mapped[str] = mapped_column(String(40), nullable=False)
    resource_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    dedupe_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

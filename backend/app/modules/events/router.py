"""Reading one's own change events: a resumable JSON feed and a Server-Sent Events stream.

A user only ever reads rows addressed to them, in their own clinic. The stream is
re-authenticated on every poll, so logout, revocation or a session lock ends it within a
couple of seconds. Reconnecting with `Last-Event-ID` (or `after`) resumes exactly after
the last event received: nothing is lost and nothing is repeated.
"""

import asyncio
import json
from collections.abc import AsyncIterator

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.core.security import get_current_user
from app.models import OutboxEvent, User
from app.modules.events import outbox  # noqa: F401 - registers the appointment listener

router = APIRouter()

POLL_SECONDS = 2.0
HEARTBEAT_SECONDS = 15.0
MAX_STREAM_SECONDS = 600.0  # the client reconnects with Last-Event-ID
PAGE = 200


class EventOut(BaseModel):
    id: int
    event_id: str
    topic: str
    resource_id: str | None


class EventPage(BaseModel):
    events: list[EventOut]
    cursor: int


def _latest(db: Session, user: User) -> int:
    return db.query(func.coalesce(func.max(OutboxEvent.id), 0)).filter(OutboxEvent.user_id == user.id).scalar() or 0


def read_events(db: Session, user: User, after: int, limit: int = PAGE) -> list[OutboxEvent]:
    """The caller's events after the cursor, oldest first. Tenant and recipient are both enforced."""
    return (
        db.query(OutboxEvent)
        .filter(OutboxEvent.user_id == user.id, OutboxEvent.clinic_id == user.clinic_id, OutboxEvent.id > after)
        .order_by(OutboxEvent.id)
        .limit(limit)
        .all()
    )


def _out(row: OutboxEvent) -> EventOut:
    return EventOut(
        id=row.id,
        event_id=str(row.event_id),
        topic=row.topic,
        resource_id=str(row.resource_id) if row.resource_id else None,
    )


@router.get("", response_model=EventPage)
def list_events(
    after: int | None = Query(default=None, ge=0, description="Cursor: the last event id received"),
    limit: int = Query(default=PAGE, ge=1, le=PAGE),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EventPage:
    """Events after `after`. Without a cursor, returns no history and the current cursor to start from."""
    if after is None:
        return EventPage(events=[], cursor=_latest(db, user))
    rows = read_events(db, user, after, limit)
    return EventPage(events=[_out(row) for row in rows], cursor=rows[-1].id if rows else after)


def _poll(request: Request, session_token: str | None, cursor: int) -> list[EventOut] | None:
    """One authenticated read with its own short-lived DB session. None ends the stream."""
    with SessionLocal() as db:
        try:
            user = get_current_user(request, session_token, db)
        except HTTPException:
            return None
        return [_out(row) for row in read_events(db, user, cursor)]


@router.get("/stream")
async def stream(
    request: Request,
    last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
    after: int | None = Query(default=None, ge=0),
    once: bool = Query(default=False, description="Send what is pending and close (catch-up)"),
    session_token: str | None = Cookie(default=None, alias=settings.COOKIE_NAME),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StreamingResponse:
    if last_event_id is not None and last_event_id.isdigit():
        cursor = int(last_event_id)
    elif after is not None:
        cursor = after
    else:
        cursor = _latest(db, user)  # a new consumer starts from now, not from history

    async def body() -> AsyncIterator[str]:
        position = cursor
        # Tells the client where it stands; EventSource keeps it as Last-Event-ID.
        yield f"id: {position}\nevent: ready\ndata: {{}}\n\n"
        elapsed = 0.0
        since_beat = 0.0
        while elapsed < MAX_STREAM_SECONDS:
            if await request.is_disconnected():
                return
            events = await run_in_threadpool(_poll, request, session_token, position)
            if events is None:
                return  # logged out, revoked, locked or deactivated
            for item in events:
                position = item.id
                payload = json.dumps({"topic": item.topic, "resource_id": item.resource_id, "event_id": item.event_id})
                yield f"id: {item.id}\nevent: change\ndata: {payload}\n\n"
            if once:
                return
            if not events:
                since_beat += POLL_SECONDS
                if since_beat >= HEARTBEAT_SECONDS:
                    since_beat = 0.0
                    yield ": keep-alive\n\n"
            await asyncio.sleep(POLL_SECONDS)
            elapsed += POLL_SECONDS

    return StreamingResponse(
        body(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )

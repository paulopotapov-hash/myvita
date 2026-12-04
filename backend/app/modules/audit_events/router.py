"""The clinic's audit trail, read-only, for its administrator.

This is the clinical audit record (who did what to which resource, and what was refused),
not the application log. Only the clinic administrator may read it, only for their own
clinic; rows are immutable (database triggers) and carry identifiers and allow-listed
metadata, never clinical text, passwords or tokens. Every read and export is itself
audited. Security alerts are derived from the trail by fixed, explainable rules.
"""

import csv
import io
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Query as OrmQuery
from sqlalchemy.orm import Session

from app.core.audit import record_access
from app.core.database import get_db
from app.core.security import get_current_clinic_id, require_roles
from app.models import AuditAction, AuditLog, AuditResult, User, UserRole

router = APIRouter()
_clinic_admin_only = require_roles(UserRole.CLINIC_ADMIN)

MAX_RANGE_DAYS = 92
EXPORT_LIMIT = 5000

# Alert rules: (code, description, actions, results, threshold within the window).
ALERT_WINDOW_HOURS = 24
ALERT_RULES: tuple[tuple[str, str, tuple[AuditAction, ...], tuple[AuditResult, ...], int], ...] = (
    (
        "repeated_denials",
        "Acessos recusados repetidos pelo mesmo utilizador",
        (),
        (AuditResult.DENIED,),
        5,
    ),
    (
        "failed_logins",
        "Tentativas de início de sessão falhadas na mesma conta",
        (AuditAction.LOGIN_FAILURE,),
        (),
        5,
    ),
    (
        "failed_unlocks",
        "Tentativas falhadas de desbloqueio de sessão",
        (AuditAction.SESSION_UNLOCK_FAILED,),
        (),
        3,
    ),
)


class AuditEventOut(BaseModel):
    id: uuid.UUID
    timestamp: datetime
    action: str
    result: str
    actor_user_id: uuid.UUID | None
    actor_email: str | None
    resource_type: str | None
    resource_id: uuid.UUID | None
    ip_address: str | None
    metadata: dict | None


class SecurityAlert(BaseModel):
    rule: str
    description: str
    actor_email: str | None
    actor_user_id: uuid.UUID | None
    count: int
    threshold: int
    window_hours: int
    last_seen: datetime


def _filtered(
    db: Session,
    clinic_id: str,
    *,
    start: datetime | None,
    end: datetime | None,
    action: AuditAction | None,
    result: AuditResult | None,
    actor_user_id: uuid.UUID | None,
    resource_type: str | None,
    resource_id: uuid.UUID | None,
) -> OrmQuery[AuditLog]:
    if start is not None and end is not None:
        if end < start or (end - start) > timedelta(days=MAX_RANGE_DAYS):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Escolhe um intervalo de até {MAX_RANGE_DAYS} dias.",
            )
    # The tenant filter comes from the session and is always applied first.
    query = db.query(AuditLog).filter(AuditLog.clinic_id == clinic_id)
    if start is not None:
        query = query.filter(AuditLog.timestamp >= start)
    if end is not None:
        query = query.filter(AuditLog.timestamp <= end)
    if action is not None:
        query = query.filter(AuditLog.action == action)
    if result is not None:
        query = query.filter(AuditLog.result == result)
    if actor_user_id is not None:
        query = query.filter(AuditLog.actor_user_id == actor_user_id)
    if resource_type is not None:
        query = query.filter(AuditLog.resource_type == resource_type)
    if resource_id is not None:
        query = query.filter(AuditLog.resource_id == resource_id)
    return query


def _out(row: AuditLog) -> AuditEventOut:
    return AuditEventOut(
        id=row.id,
        timestamp=row.timestamp,
        action=row.action.value,
        result=row.result.value,
        actor_user_id=row.actor_user_id,
        actor_email=row.actor_email,
        resource_type=row.resource_type,
        resource_id=row.resource_id,
        ip_address=row.ip_address,
        metadata=row.event_metadata,
    )


@router.get("", response_model=list[AuditEventOut])
def list_events(
    request: Request,
    response: Response,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    start: datetime | None = Query(default=None, alias="from"),
    end: datetime | None = Query(default=None, alias="to"),
    action: AuditAction | None = Query(default=None),
    result: AuditResult | None = Query(default=None),
    actor_user_id: uuid.UUID | None = Query(default=None),
    resource_type: str | None = Query(default=None, max_length=50),
    resource_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_clinic_admin_only),
) -> list[AuditEventOut]:
    """Newest first. Total in `X-Total-Count`."""
    query = _filtered(
        db, clinic_id, start=start, end=end, action=action, result=result,
        actor_user_id=actor_user_id, resource_type=resource_type, resource_id=resource_id,
    )
    total = query.count()
    rows = query.order_by(AuditLog.timestamp.desc(), AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    response.headers["X-Total-Count"] = str(total)
    record_access(request, admin, AuditAction.AUDIT_LOG_VIEWED, "audit_log", None, metadata={"count": len(rows)})
    return [_out(row) for row in rows]


@router.get("/export")
def export_events(
    request: Request,
    start: datetime = Query(alias="from"),
    end: datetime = Query(alias="to"),
    action: AuditAction | None = Query(default=None),
    result: AuditResult | None = Query(default=None),
    actor_user_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    admin: User = Depends(_clinic_admin_only),
) -> Response:
    """CSV of a bounded period (at most EXPORT_LIMIT rows): a controlled, audited export."""
    query = _filtered(
        db, clinic_id, start=start, end=end, action=action, result=result,
        actor_user_id=actor_user_id, resource_type=None, resource_id=None,
    )
    rows = query.order_by(AuditLog.timestamp, AuditLog.id).limit(EXPORT_LIMIT + 1).all()
    if len(rows) > EXPORT_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"O período tem mais de {EXPORT_LIMIT} eventos. Reduz o intervalo ou filtra.",
        )
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["timestamp", "action", "result", "actor_email", "actor_user_id", "resource_type", "resource_id", "ip_address"])
    for row in rows:
        writer.writerow([
            row.timestamp.astimezone(UTC).isoformat(), row.action.value, row.result.value, _csv_safe(row.actor_email),
            row.actor_user_id or "", _csv_safe(row.resource_type), row.resource_id or "", _csv_safe(row.ip_address),
        ])
    record_access(request, admin, AuditAction.AUDIT_LOG_EXPORTED, "audit_log", None, metadata={"count": len(rows)})
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="auditoria.csv"', "Cache-Control": "no-store"},
    )


def _csv_safe(value: str | None) -> str:
    """Neutralise spreadsheet formulas in exported text (CSV injection)."""
    if not value:
        return ""
    return f"'{value}" if value[0] in ("=", "+", "-", "@", "\t", "\r") else value


@router.get("/alerts", response_model=list[SecurityAlert])
def security_alerts(
    db: Session = Depends(get_db),
    clinic_id: str = Depends(get_current_clinic_id),
    _admin: User = Depends(_clinic_admin_only),
) -> list[SecurityAlert]:
    """Rule-based alerts over the last 24 hours of this clinic's trail (no scoring, no guessing)."""
    since = datetime.now(UTC) - timedelta(hours=ALERT_WINDOW_HOURS)
    alerts: list[SecurityAlert] = []
    for code, description, actions, results, threshold in ALERT_RULES:
        query = db.query(
            AuditLog.actor_user_id, AuditLog.actor_email, func.count(AuditLog.id), func.max(AuditLog.timestamp)
        ).filter(AuditLog.clinic_id == clinic_id, AuditLog.timestamp >= since)
        if actions:
            query = query.filter(AuditLog.action.in_(actions))
        if results:
            query = query.filter(AuditLog.result.in_(results))
        for actor_user_id, actor_email, count, last_seen in (
            query.group_by(AuditLog.actor_user_id, AuditLog.actor_email).having(func.count(AuditLog.id) >= threshold).all()
        ):
            alerts.append(
                SecurityAlert(
                    rule=code, description=description, actor_email=actor_email, actor_user_id=actor_user_id,
                    count=count, threshold=threshold, window_hours=ALERT_WINDOW_HOURS, last_seen=last_seen,
                )
            )
    return sorted(alerts, key=lambda alert: alert.last_seen, reverse=True)

"""One-click sessions for a dedicated, disposable local demo database only."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.audit import client_ip, record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import LOGIN_RATE_LIMIT, per_ip
from app.core.security import decode_access_token, set_session_cookie
from app.models import AuditAction, AuditResult, Clinic, User, UserRole
from app.modules.auth.router import _public_user
from app.modules.auth.schemas import UserPublic
from dev_only.fixture import is_demo_fixture

router = APIRouter()

PROFILES = {
    "doctor": ("miguel.santos@demo.example.com", UserRole.STAFF),
    "patient": ("ana.ferreira@demo.example.com", UserRole.PATIENT),
    "admin": ("sofia.costa@demo.example.com", UserRole.CLINIC_ADMIN),
}


class Selection(BaseModel):
    profile: Literal["doctor", "patient", "admin"]


def _require_local_request(request: Request) -> None:
    # Require a browser request from the local Vite origin.  A malicious web
    # page cannot forge this header; the backend is bound to loopback in the
    # dedicated Compose profile. Missing Origin is rejected here, unlike the
    # ordinary API, because this endpoint grants a session without a password.
    if request.headers.get("origin") != "http://localhost:5173":
        raise HTTPException(status_code=403, detail="Origem DEMO não permitida.")
    if request.headers.get("content-type", "").split(";", 1)[0].strip() != "application/json":
        raise HTTPException(status_code=415, detail="JSON obrigatório.")


@router.get("/status")
def status() -> dict[str, bool]:
    return {"enabled": True}


@router.post("/select")
@per_ip(LOGIN_RATE_LIMIT)
def select_profile(request: Request, payload: Selection, response: Response, db: Session = Depends(get_db)) -> UserPublic:
    _require_local_request(request)
    previous_token = request.cookies.get(settings.COOKIE_NAME)
    if previous_token:
        try:
            claims = decode_access_token(previous_token)
        except HTTPException:
            claims = None
        if claims:
            previous_user = db.get(User, claims["sub"])
            if previous_user and previous_user.is_active and previous_user.token_epoch == claims["epoch"]:
                raise HTTPException(status_code=409, detail="Termina a sessão atual antes de trocar de perfil.")
    email, role = PROFILES[payload.profile]
    # Refuse a database with anything beyond the one synthetic clinic and the
    # fictitious fixture accounts (the three seeded ones, or those plus the
    # extend.py extension). This guards against accidentally pointing the demo
    # switch at a database that subsequently acquired real accounts.
    if db.query(Clinic).count() != 1:
        raise HTTPException(status_code=503, detail="Base DEMO não inicializada ou contaminada.")
    if not is_demo_fixture({value[0] for value in db.query(User.email).all()}):
        raise HTTPException(status_code=503, detail="Base DEMO não inicializada ou contaminada.")
    user = db.query(User).filter(User.email == email, User.role == role, User.is_active.is_(True)).one_or_none()
    if user is None or user.clinic_id is None or user.must_change_password:
        raise HTTPException(status_code=503, detail="Perfil DEMO indisponível.")
    set_session_cookie(response, user)
    record_audit_event(
        action=AuditAction.LOGIN_SUCCESS,
        result=AuditResult.SUCCESS,
        clinic_id=user.clinic_id,
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"local_demo": True},
    )
    return _public_user(db, user)

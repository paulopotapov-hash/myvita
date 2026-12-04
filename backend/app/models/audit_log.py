"""
Append-only audit trail — covers both:
  - security/administrative events (login, permission checks, CRUD on
    patients/staff/appointments/clinics)
  - clinical access events (staff viewing a patient's record, a patient
    viewing their own record)

These are kept in ONE table (not two) on purpose: they're the same shape
(who, what, when, on what, with what result) and every query a real
investigation needs ("who touched this patient's record, and when?") spans
both anyway. Splitting them would mean either two tables joined for every
investigation, or duplicated logging code — see AuditAction below for how
the two categories are told apart when needed (by prefix/import site, not
by a second table).

STRICT RULE: never put clinical content, passwords, JWTs, cookies, CSRF
tokens, or full request/response bodies in `metadata`. Only identifiers
(a patient's UUID, not their name; a resource type string, not its payload).
This table is written to by app.core.audit.record_audit_event — write
through that helper, not directly, so the "no full session available"
requirement in its docstring is respected everywhere.

The database enforces append-only semantics (migration f6a7b8c9d0e1):
UPDATE/DELETE/TRUNCATE are rejected by triggers, except the referential
ON DELETE SET NULL of clinic_id/actor_user_id, and the runtime role is
granted INSERT/SELECT only (app/db_provisioning.py).
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AuditAction(str, enum.Enum):
    # --- security / administrative ---
    LOGIN_SUCCESS = "login_success"
    LOGIN_FAILURE = "login_failure"
    LOGOUT = "logout"
    # Session lock: the session stays valid but unusable until re-authentication.
    SESSION_LOCKED = "session_locked"
    SESSION_UNLOCKED = "session_unlocked"
    SESSION_UNLOCK_FAILED = "session_unlock_failed"
    SESSION_POLICY_UPDATED = "session_policy_updated"
    PASSWORD_CHANGE = "password_change"
    PASSWORD_CHANGE_REQUIRED = "password_change_required"
    PASSWORD_RESET_REQUESTED = "password_reset_requested"
    PASSWORD_RESET_ISSUED = "password_reset_issued"
    PASSWORD_RESET_COMPLETED = "password_reset_completed"
    LOGIN_MFA_CHALLENGE = "login_mfa_challenge"
    MFA_ENABLED = "mfa_enabled"
    MFA_DISABLED = "mfa_disabled"
    MFA_RESET = "mfa_reset"
    MFA_FAILURE = "mfa_failure"
    MFA_RECOVERY_CODE_USED = "mfa_recovery_code_used"
    MFA_RECOVERY_CODES_REGENERATED = "mfa_recovery_codes_regenerated"
    INVITATION_CREATED = "invitation_created"
    INVITATION_ACCEPTED = "invitation_accepted"
    INVITATION_REVOKED = "invitation_revoked"
    USER_CREATED = "user_created"
    USER_DISABLED = "user_disabled"
    USER_ENABLED = "user_enabled"
    PATIENT_CREATED = "patient_created"
    PATIENT_UPDATED = "patient_updated"
    PATIENT_DELETED = "patient_deleted"
    STAFF_CREATED = "staff_created"
    STAFF_UPDATED = "staff_updated"
    APPOINTMENT_CREATED = "appointment_created"
    APPOINTMENT_UPDATED = "appointment_updated"
    APPOINTMENT_CANCELLED = "appointment_cancelled"
    APPOINTMENT_REQUEST_CREATED = "appointment_request_created"
    APPOINTMENT_REQUEST_ACCEPTED = "appointment_request_accepted"
    APPOINTMENT_REQUEST_REJECTED = "appointment_request_rejected"
    APPOINTMENT_REQUEST_CANCELLED = "appointment_request_cancelled"
    APPOINTMENT_RESCHEDULED = "appointment_rescheduled"
    APPOINTMENT_REQUEST_PROPOSED = "appointment_request_proposed"
    APPOINTMENT_REQUEST_PROPOSAL_ACCEPTED = "appointment_request_proposal_accepted"
    APPOINTMENT_REQUEST_PROPOSAL_DECLINED = "appointment_request_proposal_declined"
    WAITLIST_JOINED = "waitlist_joined"
    WAITLIST_LEFT = "waitlist_left"
    WAITLIST_OFFER_ACCEPTED = "waitlist_offer_accepted"
    WAITLIST_OFFER_DECLINED = "waitlist_offer_declined"
    APPOINTMENT_PATIENT_CONFIRMED = "appointment_patient_confirmed"
    PATIENT_PHOTO_UPLOADED = "patient_photo_uploaded"
    PATIENT_PHOTO_APPROVED = "patient_photo_approved"
    PATIENT_PHOTO_REJECTED = "patient_photo_rejected"
    PATIENT_PHOTO_REMOVED = "patient_photo_removed"
    PATIENT_PHOTO_DELETED = "patient_photo_deleted"
    STAFF_PHOTO_UPLOADED = "staff_photo_uploaded"
    STAFF_PHOTO_REMOVED = "staff_photo_removed"
    CLINIC_CREATED = "clinic_created"
    CONSENT_GRANTED = "consent_granted"
    CONSENT_REVOKED = "consent_revoked"
    MEDICAL_RECORD_CREATED = "medical_record_created"
    MEDICAL_RECORD_UPDATED = "medical_record_updated"
    MEDICATION_CREATED = "medication_created"
    MEDICATION_UPDATED = "medication_updated"
    MEDICATION_DEACTIVATED = "medication_deactivated"
    NOTIFICATION_READ = "notification_read"
    PERMISSION_DENIED = "permission_denied"
    # Reading the audit trail is itself audited.
    AUDIT_LOG_EXPORTED = "audit_log_exported"
    CSRF_FAILURE = "csrf_failure"
    RATE_LIMITED = "rate_limited"
    # Unused since integration: the tenant-facing audit listing was removed (Parent A's
    # rule). Kept because the PostgreSQL enum label exists and historical rows may hold it.
    AUDIT_LOG_VIEWED = "audit_log_viewed"
    # --- clinical access (who looked at what) ---
    STAFF_VIEWED_PATIENT = "staff_viewed_patient"
    STAFF_VIEWED_APPOINTMENT = "staff_viewed_appointment"
    PATIENT_VIEWED_OWN_RECORD = "patient_viewed_own_record"
    CONSENT_VIEWED = "consent_viewed"
    MEDICAL_RECORD_VIEWED = "medical_record_viewed"
    MEDICATION_VIEWED = "medication_viewed"
    CARE_ASSIGNMENT_CREATED = "care_assignment_created"
    CARE_ASSIGNMENT_ENDED = "care_assignment_ended"
    DOCUMENT_CREATED = "document_created"
    DOCUMENT_UPDATED = "document_updated"
    DOCUMENT_VIEWED = "document_viewed"
    DOCUMENT_DOWNLOADED = "document_downloaded"
    DOCUMENT_UPLOADED = "document_uploaded"
    DOCUMENT_DELETED = "document_deleted"
    CONVERSATION_CREATED = "conversation_created"
    CONVERSATION_VIEWED = "conversation_viewed"
    MESSAGE_SENT = "message_sent"
    MESSAGE_READ = "message_read"
    # A file, photo or voice note of a conversation was opened (migration f3b5d7e9a1c2).
    MESSAGE_ATTACHMENT_OPENED = "message_attachment_opened"
    # Vital signs (migration a4c6e8f0b2d4): a measurement recorded, the series viewed.
    VITAL_SIGNS_RECORDED = "vital_signs_recorded"
    VITAL_SIGNS_VIEWED = "vital_signs_viewed"
    CONVERSATION_STATUS_CHANGED = "conversation_status_changed"
    CONVERSATION_ESCALATED = "conversation_escalated"
    CONVERSATION_ESCALATION_CLEARED = "conversation_escalation_cleared"
    CLINICAL_RESULT_CREATED = "clinical_result_created"
    CLINICAL_RESULT_DRAFT_UPDATED = "clinical_result_draft_updated"
    CLINICAL_RESULT_RELEASED = "clinical_result_released"
    CLINICAL_RESULT_CORRECTED = "clinical_result_corrected"
    CLINICAL_RESULT_VIEWED = "clinical_result_viewed"
    MEDICAL_RECORD_SHARED = "medical_record_shared"
    MEDICAL_RECORD_UNSHARED = "medical_record_unshared"
    # Clinical signature lifecycle (internal signature, addenda) and autosaved drafts.
    MEDICAL_RECORD_SIGNED = "medical_record_signed"
    MEDICAL_RECORD_ADDENDUM_CREATED = "medical_record_addendum_created"
    MEDICAL_RECORD_DRAFT_DISCARDED = "medical_record_draft_discarded"
    # Personal identifiers (NIF, NISS, Nº de utente): who revealed or changed them, never the values.
    PATIENT_IDENTIFIERS_VIEWED = "patient_identifiers_viewed"  # "dados identificativos consultados"
    PATIENT_IDENTIFIERS_UPDATED = "patient_identifiers_updated"
    # Clinical history (commit 3): identifiers, category and changed field names only.
    CLINICAL_HISTORY_VIEWED = "clinical_history_viewed"
    CLINICAL_HISTORY_CREATED = "clinical_history_created"
    CLINICAL_HISTORY_DECLARED = "clinical_history_declared"
    CLINICAL_HISTORY_UPDATED = "clinical_history_updated"
    CLINICAL_HISTORY_CONFIRMED = "clinical_history_confirmed"
    CLINICAL_HISTORY_HIDDEN = "clinical_history_hidden"
    CLINICAL_HISTORY_SHOWN = "clinical_history_shown"
    CLINICAL_HISTORY_DELETED = "clinical_history_deleted"
    MEDICATION_DECLARED = "medication_declared"
    MEDICATION_CONFIRMED = "medication_confirmed"
    MEDICATION_HIDDEN = "medication_hidden"
    MEDICATION_SHOWN = "medication_shown"
    MEDICATION_DELETED = "medication_deleted"
    # Scheduling configuration and agendas (ids only in metadata).
    SPECIALTY_CREATED = "specialty_created"
    SPECIALTY_UPDATED = "specialty_updated"
    APPOINTMENT_TYPE_CREATED = "appointment_type_created"
    APPOINTMENT_TYPE_UPDATED = "appointment_type_updated"
    BOOKING_SETTINGS_UPDATED = "booking_settings_updated"
    SCHEDULE_UPDATED = "schedule_updated"
    STAFF_BOOKING_PROFILE_UPDATED = "staff_booking_profile_updated"
    ABSENCE_CREATED = "absence_created"
    ABSENCE_DELETED = "absence_deleted"


class AuditResult(str, enum.Enum):
    SUCCESS = "success"
    FAILURE = "failure"
    DENIED = "denied"


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        # These four are the actual investigation queries this table exists
        # for: "everything in clinic X", "everything user Y did", "everything
        # that happened to resource Z", "what happened around time T".
        # Deliberately not indexing `metadata` or `result` — nobody searches
        # audit history by those alone.
        Index("ix_audit_logs_clinic_id", "clinic_id"),
        Index("ix_audit_logs_actor_user_id", "actor_user_id"),
        Index("ix_audit_logs_resource", "resource_type", "resource_id"),
        # The administrator listing is always "this clinic, newest first".
        Index("ix_audit_logs_clinic_timestamp", "clinic_id", "timestamp"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    # Nullable: some events genuinely have no clinic (a login attempt for an
    # email that doesn't exist) or no user (same case). SET NULL on delete
    # so a later user/clinic deletion can never silently delete history —
    # it just loses the live FK link, while actor_email keeps the identity.
    clinic_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clinics.id", ondelete="SET NULL"), nullable=True
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)

    action: Mapped[AuditAction] = mapped_column(
        Enum(AuditAction, name="audit_action", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
        index=True,
    )
    resource_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    resource_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    result: Mapped[AuditResult] = mapped_column(
        Enum(AuditResult, name="audit_result", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
    )

    ip_address: Mapped[str | None] = mapped_column(String(45), nullable=True)  # long enough for IPv6
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Correlates with the X-Request-ID echoed to the client and the request log line.
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Minimal identifiers only — see module docstring. JSONB, not JSON: we
    # never query into it in a hot path, but JSONB is the Postgres-idiomatic
    # choice and costs nothing extra here.
    event_metadata: Mapped[dict | None] = mapped_column("metadata", JSONB, nullable=True)

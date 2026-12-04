"""
Provision the least-privilege PostgreSQL role the application runs as.

Run as the schema owner (the role that runs Alembic), after migrations:

    APP_DB_ROLE=myvita_app APP_DB_PASSWORD=... python -m app.db_provisioning

Idempotent: safe to run on every deployment. The runtime role ends up with:
- LOGIN, and none of SUPERUSER / CREATEDB / CREATEROLE / REPLICATION /
  BYPASSRLS (verified; an existing role with any of them is refused);
- CONNECT on the database and USAGE (never CREATE) on schema public, so it
  cannot create, alter or drop objects;
- SELECT/INSERT/UPDATE/DELETE on application tables (including tables
  created by future migrations, via default privileges);
- SELECT/INSERT only on audit_logs, documents, medical_record_revisions,
  clinical_history_revisions, reminder_deliveries (a reminder sent is a fact) and
  message_attachments (kept like the messages they belong to), vital_signs —
  it can append to each but never edit, delete or truncate them (a database
  trigger also stops accidental audit-history rewrites; documents are
  append-only by decision D3; record revisions are the edit and sharing
  history of medical records, P2.5);
- SELECT/INSERT plus column-level UPDATE (no DELETE) on conversations,
  messages, invitations, appointment_requests, medical_records,
  clinical_results, the waiting list and storage_deletions (see COLUMN_UPDATE_TABLES);
- SELECT/INSERT/DELETE, no UPDATE, on staff_photos (INSERT_DELETE_TABLES);
- the same plus DELETE on patient_photos (COLUMN_UPDATE_DELETE_TABLES): photos no
  longer in use are deleted at once, by decision; For clinical results this means
  a result can never be deleted or moved to another patient, clinic, author or
  correction chain by the app role; that a RELEASED result is never updated
  or deleted is enforced by a table trigger (migration 8d9e0f1a2b3c);
- no privilege at all on the deprecated Parent A tables (NO_ACCESS_TABLES);
- SELECT only on alembic_version.

Default privileges grant full DML on new tables; a future append-only
table must be added to APPEND_ONLY_TABLES here.
"""

import os
import re
import sys

from sqlalchemy import String, create_engine, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import DBAPIError

APPEND_ONLY_TABLES = (
    "audit_logs",
    "documents",
    "medical_record_revisions",
    "medical_record_addenda",
    "clinical_history_revisions",
    "reminder_deliveries",
    # Files, photos and voice notes sent in conversations are kept like the messages.
    "message_attachments",
    # Vital signs: a wrong reading is corrected by a new measurement, never edited.
    "vital_signs",
)
READ_ONLY_TABLES = ("alembic_version",)
# Tables the app inserts into and updates only specific columns of (column-level UPDATE,
# no DELETE). Each column list is exactly what the services write, including onupdate columns.
COLUMN_UPDATE_TABLES: dict[str, tuple[str, ...]] = {
    "conversations": (
        "updated_at",
        "status",
        "needs_doctor_review",
        "escalated_at",
        "escalated_by_staff_id",
        "closed_at",
        "closed_by_staff_id",
    ),
    "messages": ("read_at",),
    "invitations": ("status", "accepted_at"),
    # Step 5: the clinic's proposal is set, and cleared if the slot is taken before the answer.
    "appointment_requests": (
        "status",
        "decided_by_user_id",
        "decided_at",
        "appointment_id",
        "updated_at",
        "proposed_staff_id",
        "proposed_start",
        "proposed_duration_minutes",
        "proposed_at",
        "proposed_by_user_id",
    ),
    # Files of deleted patient photos still to remove: marked done, never deleted.
    "storage_deletions": ("attempts", "last_attempt_at", "deleted_at"),
    # Step 6: waiting list. Entries and offers end by status, never by deletion.
    "waitlist_entries": ("status", "ended_at"),
    "waitlist_offers": ("status", "decided_at", "new_appointment_id"),
    "medical_records": (
        "title",
        "content",
        "version",
        "patient_visibility",
        "visibility_changed_at",
        "visibility_changed_by_staff_id",
        "updated_at",
        # Internal clinical signature: set once (a trigger makes a signed record immutable).
        "signed_at",
        "signed_by_staff_id",
        "content_hash",
    ),
    # Clinical history (commit 3): soft delete only, so no DELETE; ids, patient, clinic,
    # category, origin and author never change after creation.
    "clinical_history_entries": (
        "name",
        "condition_status",
        "onset_date",
        "onset_precision",
        "resolved_date",
        "resolved_precision",
        "occurred_on",
        "occurred_precision",
        "location",
        "reaction",
        "severity",
        "note_text",
        "confirmed_by_staff_id",
        "confirmed_at",
        "hidden_by_staff_id",
        "hidden_at",
        "hidden_reason",
        "version",
        "updated_at",
        "deleted_at",
        "deleted_by_user_id",
        "deletion_reason",
    ),
    # D8: medication is soft-deleted, never deleted; patient, clinic, origin and authors are fixed.
    "medications": (
        "name",
        "dosage",
        "route",
        "frequency",
        "instructions",
        "status",
        "start_date",
        "start_precision",
        "end_date",
        "confirmed_by_staff_id",
        "confirmed_at",
        "hidden_by_staff_id",
        "hidden_at",
        "hidden_reason",
        "updated_at",
        "deleted_at",
        "deleted_by_user_id",
        "deletion_reason",
    ),
    "clinical_results": (
        "category",
        "title",
        "value",
        "unit",
        "reference_range",
        "summary",
        "result_date",
        "document_id",
        "correction_reason",
        "status",
        "released_at",
        "released_by_staff_id",
        "updated_at",
    ),
}
# Tables whose rows the app deletes for good, by decision: SELECT/INSERT, UPDATE on these
# columns only, and DELETE. Patient photos no longer in use are deleted at once, row and
# file (decision of 2026-10-12, docs/patient-photos.md). Only these and INSERT_DELETE_TABLES get DELETE.
COLUMN_UPDATE_DELETE_TABLES: dict[str, tuple[str, ...]] = {
    "patient_photos": ("status", "storage_key", "decided_by_staff_id", "decided_at", "rejection_reason"),
}
# Same, with no UPDATE at all: a professional's photo is replaced by deleting the old row
# and inserting a new one (staff_photos, migration e2a4c6e8f0b1).
INSERT_DELETE_TABLES = ("staff_photos",)
# Deprecated tables kept by integration decision (app/core/schema_policy.py): the app never
# touches them, so the runtime role gets no privilege at all on them.
NO_ACCESS_TABLES = (
    "clinical_conversations",
    "clinical_messages",
    "clinical_documents",
    "clinical_document_versions",
    "deprecated_notification_targets",
)
_ROLE_NAME = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


class ProvisioningError(RuntimeError):
    pass


def _quote_literal(connection: Connection, value: str) -> str:
    processor = String().literal_processor(dialect=connection.dialect)
    assert processor is not None
    return str(processor(value))


def provision_runtime_role(connection: Connection, *, role: str, password: str) -> None:
    if not _ROLE_NAME.match(role):
        raise ProvisioningError("APP_DB_ROLE must be a lower-case PostgreSQL identifier.")
    if len(password) < 16:
        raise ProvisioningError("APP_DB_PASSWORD must be at least 16 characters.")
    owner = connection.execute(text("SELECT current_user")).scalar_one()
    if role == owner:
        raise ProvisioningError("The runtime role must differ from the schema owner running migrations.")
    database = connection.execute(text("SELECT current_database()")).scalar_one()

    exists = connection.execute(text("SELECT 1 FROM pg_roles WHERE rolname = :role"), {"role": role}).first()
    password_sql = _quote_literal(connection, password)
    verb = "ALTER" if exists else "CREATE"
    try:
        # Elevated attributes all default to false, and a non-superuser owner
        # may not even name them; they are verified below instead.
        connection.execute(text(f'{verb} ROLE "{role}" LOGIN PASSWORD {password_sql}'))
    except DBAPIError as exc:
        # The failing statement contains the password: never let it reach
        # logs or tracebacks.
        sqlstate = getattr(exc.orig, "sqlstate", None)
        raise ProvisioningError(f"Could not {verb.lower()} role '{role}' (SQLSTATE {sqlstate}).") from None

    attributes = connection.execute(
        text(
            "SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls "
            "FROM pg_roles WHERE rolname = :role"
        ),
        {"role": role},
    ).one()
    if any(attributes):
        raise ProvisioningError(
            f"Role '{role}' has elevated attributes (SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS); "
            "remove them manually before provisioning."
        )

    statements = [
        f'GRANT CONNECT ON DATABASE "{database}" TO "{role}"',
        f'GRANT USAGE ON SCHEMA public TO "{role}"',
        f'REVOKE CREATE ON SCHEMA public FROM "{role}"',
        f'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "{role}"',
        f'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "{role}"',
        f'ALTER DEFAULT PRIVILEGES FOR ROLE "{owner}" IN SCHEMA public '
        f'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "{role}"',
        f'ALTER DEFAULT PRIVILEGES FOR ROLE "{owner}" IN SCHEMA public '
        f'GRANT USAGE, SELECT ON SEQUENCES TO "{role}"',
    ]
    for table in APPEND_ONLY_TABLES:
        statements.append(f'REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "{table}" FROM "{role}"')
        statements.append(f'GRANT SELECT, INSERT ON "{table}" TO "{role}"')
    for table in READ_ONLY_TABLES:
        statements.append(f'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "{table}" FROM "{role}"')
        statements.append(f'GRANT SELECT ON "{table}" TO "{role}"')
    for table, columns in COLUMN_UPDATE_TABLES.items():
        column_list = ", ".join(f'"{column}"' for column in columns)
        statements.append(f'REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "{table}" FROM "{role}"')
        statements.append(f'GRANT SELECT, INSERT ON "{table}" TO "{role}"')
        statements.append(f'GRANT UPDATE ({column_list}) ON "{table}" TO "{role}"')
    for table, columns in COLUMN_UPDATE_DELETE_TABLES.items():
        column_list = ", ".join(f'"{column}"' for column in columns)
        statements.append(f'REVOKE UPDATE, TRUNCATE, REFERENCES, TRIGGER ON "{table}" FROM "{role}"')
        statements.append(f'GRANT SELECT, INSERT, DELETE ON "{table}" TO "{role}"')
        statements.append(f'GRANT UPDATE ({column_list}) ON "{table}" TO "{role}"')
    for table in INSERT_DELETE_TABLES:
        statements.append(f'REVOKE UPDATE, TRUNCATE, REFERENCES, TRIGGER ON "{table}" FROM "{role}"')
        statements.append(f'GRANT SELECT, INSERT, DELETE ON "{table}" TO "{role}"')
    for table in NO_ACCESS_TABLES:
        # Tolerate databases where a deprecated table never existed (e.g. built from Parent B).
        statements.append(
            f"DO $$ BEGIN IF to_regclass('public.\"{table}\"') IS NOT NULL THEN "
            f'REVOKE ALL ON "{table}" FROM "{role}"; END IF; END $$'
        )
    for statement in statements:
        connection.execute(text(statement))


def main() -> int:
    url = os.environ.get("MIGRATION_DATABASE_URL") or os.environ.get("DATABASE_URL")
    role = os.environ.get("APP_DB_ROLE", "")
    password = os.environ.get("APP_DB_PASSWORD", "")
    if not url:
        print("MIGRATION_DATABASE_URL (or DATABASE_URL) must point at the schema owner.", file=sys.stderr)
        return 2
    engine = create_engine(url, future=True)
    try:
        with engine.begin() as connection:
            provision_runtime_role(connection, role=role, password=password)
    except ProvisioningError as exc:
        print(f"Provisioning refused: {exc}", file=sys.stderr)
        return 2
    finally:
        engine.dispose()
    # Never print the password or the URL.
    print(f"Runtime role '{role}' provisioned with least privilege.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

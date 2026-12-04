"""Seed only an empty, dedicated myvita_demo PostgreSQL database."""

import secrets
from datetime import UTC, date, datetime

from sqlalchemy import text

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import (
    Clinic,
    ClinicalCareAssignment,
    MedicalRecord,
    MedicalRecordRevision,
    MedicalRecordVisibility,
    Patient,
    Staff,
    StaffRole,
    User,
    UserRole,
)
from dev_only.fixture import is_demo_fixture


def main() -> None:
    if not settings.LOCAL_DEMO_MODE:
        raise RuntimeError("LOCAL_DEMO_MODE is required to seed demo data.")
    with SessionLocal() as db:
        # Seeding is intentionally one-shot. Never overwrite an existing
        # account, clinic, clinical record, or audit history.
        existing = db.execute(text("SELECT count(*) FROM users")).scalar_one()
        clinics = db.execute(text("SELECT count(*) FROM clinics")).scalar_one()
        if existing or clinics:
            emails = {row[0] for row in db.execute(text("SELECT email FROM users")).all()}
            # The base fixture, possibly already extended by dev_only.extend.
            if clinics == 1 and is_demo_fixture(emails):
                print("Base DEMO já inicializada; dados preservados.")
                return
            raise RuntimeError("Demo database is not empty or differs from the demo fixture; refusing to change it.")
        clinic = Clinic(name="Clínica DEMO myVita")
        db.add(clinic)
        db.flush()

        def account(name: str, email: str, role: UserRole) -> User:
            user = User(
                full_name=name, email=email, role=role, clinic_id=clinic.id,
                hashed_password=hash_password(secrets.token_urlsafe(48)),
                must_change_password=False,
            )
            db.add(user)
            db.flush()
            return user

        doctor = account("Dr. Miguel Santos", "miguel.santos@demo.example.com", UserRole.STAFF)
        patient_user = account("Ana Ferreira", "ana.ferreira@demo.example.com", UserRole.PATIENT)
        admin = account("Sofia Costa", "sofia.costa@demo.example.com", UserRole.CLINIC_ADMIN)
        staff = Staff(user_id=doctor.id, clinic_id=clinic.id, staff_role=StaffRole.DOCTOR, specialty="Medicina Geral")
        patient = Patient(user_id=patient_user.id, clinic_id=clinic.id, birth_date=date(1991, 4, 12))
        db.add_all([staff, patient])
        db.flush()
        db.add(ClinicalCareAssignment(
            clinic_id=clinic.id, patient_id=patient.id, staff_id=staff.id,
            assigned_by_user_id=admin.id,
        ))
        record = MedicalRecord(
            clinic_id=clinic.id, patient_id=patient.id, author_staff_id=staff.id,
            title="Consulta de demonstração", content="Registo inteiramente fictício para testes locais.",
            patient_visibility=MedicalRecordVisibility.SHARED,
            visibility_changed_by_staff_id=staff.id,
            visibility_changed_at=datetime.now(UTC),
            version=1,
        )
        db.add(record)
        db.flush()
        db.add(MedicalRecordRevision(
            record_id=record.id, editor_staff_id=staff.id, version=1,
            title=record.title, content=record.content,
            patient_visibility=record.patient_visibility,
        ))
        db.commit()
    print("Base DEMO criada: uma clínica, três contas e um registo clínico fictício.")


if __name__ == "__main__":
    main()

"""Load profile photos for the local DEMO accounts from a folder of JPEG/PNG files.

Each file is named after the account's first name (miguel.jpg, joana.jpg, rui.jpg, ...).
It goes through the real services, so the same checks apply as in the app (JPEG/PNG,
at least 200x200, metadata stripped, stored as 512x512 JPEG):

- professionals: the staff photo upload, which replaces any previous photo;
- patients: the patient's own upload, then approval by a doctor assigned to them.

Accounts without a file keep the photo they have. DEMO database only.

    LOCAL_DEMO_MODE=true DATABASE_URL=... python -m dev_only.photos ../.local-demo/photos
"""

import sys
import unicodedata
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import ClinicalCareAssignment, Clinic, Patient, Staff, StaffRole, User, UserRole
from app.modules.patient_photos import service as patient_photos
from app.modules.staff_photos import service as staff_photos
from dev_only.fixture import is_demo_fixture


def _file_stem(full_name: str) -> str:
    first = full_name.removeprefix("Dr. ").removeprefix("Dra. ").split()[0].lower()
    return unicodedata.normalize("NFKD", first).encode("ascii", "ignore").decode()


def _assigned_doctor(db, patient: Patient) -> User | None:
    return db.scalars(
        select(User).join(Staff, Staff.user_id == User.id)
        .join(ClinicalCareAssignment, ClinicalCareAssignment.staff_id == Staff.id)
        .where(
            ClinicalCareAssignment.patient_id == patient.id,
            ClinicalCareAssignment.active.is_(True),
            Staff.staff_role == StaffRole.DOCTOR,
        )
        .order_by(ClinicalCareAssignment.created_at)
        .limit(1)
    ).first()


def main(folder: Path) -> None:
    if not settings.LOCAL_DEMO_MODE:
        raise RuntimeError("LOCAL_DEMO_MODE is required to load demo photos.")
    files = {path.stem.lower(): path for path in folder.iterdir() if path.suffix.lower() in {".jpg", ".jpeg", ".png"}}
    with SessionLocal() as db:
        if db.query(Clinic).count() != 1 or not is_demo_fixture(set(db.scalars(select(User.email)))):
            raise RuntimeError("Demo database differs from the demo fixture; refusing to change it.")
        users = db.scalars(select(User).order_by(User.full_name)).all()
        loaded, skipped = [], []
        for user in users:
            path = files.get(_file_stem(user.full_name))
            if path is None:
                skipped.append(user.full_name)
                continue
            data = path.read_bytes()
            if user.role in (UserRole.STAFF, UserRole.CLINIC_ADMIN):
                staff_photos.upload(db, user, data)
            else:
                patient = db.scalars(select(Patient).where(Patient.user_id == user.id)).one()
                doctor = _assigned_doctor(db, patient)
                if doctor is None:
                    raise RuntimeError(f"{user.full_name}: no assigned doctor to approve the photo.")
                outcome = patient_photos.upload(db, user, data)
                assert outcome.photo is not None
                patient_photos.approve(db, doctor, outcome.photo.id)
            loaded.append(user.full_name)
    print(f"Fotos carregadas ({len(loaded)}): {', '.join(loaded)}")
    print(f"Sem ficheiro, ficam como estavam ({len(skipped)}): {', '.join(skipped)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python -m dev_only.photos <folder>")
    main(Path(sys.argv[1]))

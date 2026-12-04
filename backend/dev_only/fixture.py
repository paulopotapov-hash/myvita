"""The local DEMO fixture: every account a DEMO database may hold.

All names are fictitious. The DEMO one-click login and both seed steps accept a
database only when its accounts are exactly the base fixture (seed.py) or the base
plus the extension (extend.py), with or without its imaging stage; any other account
means it is not the DEMO database.
"""

from dataclasses import dataclass
from datetime import date

BASE_EMAILS = frozenset({
    "miguel.santos@demo.example.com",
    "ana.ferreira@demo.example.com",
    "sofia.costa@demo.example.com",
})


@dataclass(frozen=True)
class DemoProfessional:
    full_name: str
    email: str
    staff_role: str  # a StaffRole value
    specialty: str
    visit_type: str  # the appointment type offered
    minutes: int
    booking_mode: str  # a BookingMode value
    weekdays: tuple[int, ...]  # 0 = Monday
    hours: tuple[str, str]  # one weekly block, Europe/Lisbon wall clock


@dataclass(frozen=True)
class DemoPatient:
    full_name: str
    email: str
    birth_date: date


# The base fixture's doctor, given a bookable specialty and a weekly agenda by extend.py.
GENERAL_PRACTICE = DemoProfessional(
    "Dr. Miguel Santos", "miguel.santos@demo.example.com", "doctor", "Medicina Geral",
    "Consulta de Medicina Geral", 30, "direct", (0, 1, 2, 3, 4), ("09:00", "18:00"),
)

SPECIALISTS = (
    DemoProfessional("Dra. Joana Ribeiro", "joana.ribeiro@demo.example.com", "doctor", "Dermatologia",
                     "Consulta de Dermatologia", 30, "direct", (0, 2), ("09:00", "13:00")),
    DemoProfessional("Dr. Ricardo Almeida", "ricardo.almeida@demo.example.com", "doctor", "Cardiologia",
                     "Consulta de Cardiologia", 45, "request", (1, 3), ("14:00", "18:00")),
    DemoProfessional("Dra. Inês Carvalho", "ines.carvalho@demo.example.com", "doctor", "Oftalmologia",
                     "Consulta de Oftalmologia", 30, "direct", (0, 4), ("14:00", "18:00")),
    DemoProfessional("Dr. Tiago Moreira", "tiago.moreira@demo.example.com", "doctor", "Ortopedia",
                     "Consulta de Ortopedia", 30, "request", (2, 4), ("09:00", "13:00")),
    DemoProfessional("Dra. Catarina Sousa", "catarina.sousa@demo.example.com", "doctor", "Neurologia",
                     "Consulta de Neurologia", 45, "request", (1,), ("09:00", "13:00")),
    DemoProfessional("Pedro Martins", "pedro.martins@demo.example.com", "physiotherapist", "Fisioterapia",
                     "Sessão de Fisioterapia", 45, "direct", (0, 2, 4), ("08:00", "12:00")),
)

EXTRA_PATIENTS = (
    DemoPatient("Rui Fernandes", "rui.fernandes@demo.example.com", date(1968, 2, 3)),
    DemoPatient("Beatriz Gomes", "beatriz.gomes@demo.example.com", date(1985, 7, 21)),
    DemoPatient("Carlos Pinto", "carlos.pinto@demo.example.com", date(1952, 11, 9)),
    DemoPatient("Helena Marques", "helena.marques@demo.example.com", date(1977, 5, 30)),
    DemoPatient("Duarte Silva", "duarte.silva@demo.example.com", date(2001, 9, 14)),
)

# The imaging stage (added later, so an already extended DEMO database can take it alone).
RADIOLOGY = DemoProfessional(
    "Dra. Marta Lopes", "marta.lopes@demo.example.com", "doctor", "Radiologia",
    "Exame de Radiologia", 15, "direct", (0, 1, 2, 3, 4), ("08:00", "12:00"),
)

EXTENSION_EMAILS = frozenset(
    [professional.email for professional in SPECIALISTS] + [patient.email for patient in EXTRA_PATIENTS]
)
IMAGING_EMAILS = frozenset({RADIOLOGY.email})
EXTENDED_EMAILS = BASE_EMAILS | EXTENSION_EMAILS  # extended before the imaging stage
ALL_EMAILS = EXTENDED_EMAILS | IMAGING_EMAILS


def is_demo_fixture(emails: set[str]) -> bool:
    """True only for the exact base fixture or one of the exact extended fixtures."""
    return emails in (BASE_EMAILS, EXTENDED_EMAILS, ALL_EMAILS)

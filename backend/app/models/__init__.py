"""
Import every model here so Base.metadata is fully populated for Alembic
autogenerate, and so `from app.models import User` etc. works elsewhere.
"""

from app.models.account_security import (  # noqa: F401
    MfaRecoveryCode,
    PasswordResetToken,
    SessionLock,
    UserMfa,
)
from app.models.appointment import Appointment, AppointmentStatus  # noqa: F401
from app.models.appointment_request import (  # noqa: F401
    OPEN_REQUEST_STATUSES,
    AppointmentRequest,
    AppointmentRequestStatus,
    RequestPeriod,
)
from app.models.audit_log import AuditAction, AuditLog, AuditResult  # noqa: F401
from app.models.clinic import Clinic  # noqa: F401
from app.models.clinical_care_assignment import ClinicalCareAssignment  # noqa: F401
from app.models.clinical_history import (  # noqa: F401
    AllergySeverity,
    ClinicalHistoryEntry,
    ClinicalHistoryRevision,
    ConditionStatus,
    DatePrecision,
    HistoryCategory,
    HistoryChangeKind,
    HistoryOrigin,
)
from app.models.clinical_result import (  # noqa: F401
    ClinicalResult,
    ClinicalResultCategory,
    ClinicalResultStatus,
)
from app.models.consent import Consent, ConsentStatus, ConsentType  # noqa: F401
from app.models.conversation import Conversation, ConversationStatus, Message  # noqa: F401
from app.models.message_attachment import MessageAttachment, MessageAttachmentKind  # noqa: F401
from app.models.vital_sign import VitalSign  # noqa: F401
from app.models.document import Document  # noqa: F401
from app.models.invitation import Invitation, InvitationStatus  # noqa: F401
from app.models.medical_record import (  # noqa: F401
    PATIENT_READABLE_VISIBILITIES,
    MedicalRecord,
    MedicalRecordAddendum,
    MedicalRecordDraft,
    MedicalRecordRevision,
    MedicalRecordVisibility,
)
from app.models.medication import Medication, MedicationStatus  # noqa: F401
from app.models.notification import Notification  # noqa: F401
from app.models.outbox import OutboxEvent  # noqa: F401
from app.models.patient import Patient  # noqa: F401
from app.models.patient_photo import PatientPhoto, PatientPhotoStatus, StorageDeletion  # noqa: F401
from app.models.staff_photo import StaffPhoto  # noqa: F401
from app.models.reminder import ReminderChannel, ReminderDelivery, ReminderStatus  # noqa: F401
from app.models.scheduling import (  # noqa: F401
    CLINIC_TIME_ZONE,
    AbsenceKind,
    AppointmentType,
    BookingMode,
    BookingSource,
    ClinicBookingSettings,
    ScheduleAbsence,
    ScheduleRule,
    ScheduleRuleType,
    Specialty,
)
from app.models.staff import Staff, StaffRole  # noqa: F401
from app.models.user import User, UserRole  # noqa: F401
from app.models.waitlist import (  # noqa: F401
    WaitlistEntry,
    WaitlistOffer,
    WaitlistOfferStatus,
    WaitlistScope,
    WaitlistStatus,
)

import { api } from '../lib/apiClient'
import type { MedicalRecordCreateRequest, MedicalRecordDraft, MedicalRecordPublic, MedicalRecordRevisionPublic, MedicalRecordUpdateRequest, MedicalRecordView } from '../types/api'

export const medicalRecordsService = {
  list: (patientId: string, signal?: AbortSignal) => api.get<MedicalRecordView[]>(`/api/v1/patients/${patientId}/medical-records`, signal),
  detail: (recordId: string, signal?: AbortSignal) => api.get<MedicalRecordView>(`/api/v1/medical-records/${recordId}`, signal),
  create: (patientId: string, payload: MedicalRecordCreateRequest) => api.post<MedicalRecordPublic>(`/api/v1/patients/${patientId}/medical-records`, payload),
  update: (recordId: string, payload: MedicalRecordUpdateRequest) => api.patch<MedicalRecordPublic>(`/api/v1/medical-records/${recordId}`, payload),
  /** Explicit decision to share the version the professional reviewed. */
  share: (recordId: string, expectedVersion: number) => api.post<MedicalRecordPublic>(`/api/v1/medical-records/${recordId}/share`, { expected_version: expectedVersion }),
  /** Withdraws patient access immediately. */
  unshare: (recordId: string) => api.post<MedicalRecordPublic>(`/api/v1/medical-records/${recordId}/unshare`),
  revisions: (recordId: string, signal?: AbortSignal) => api.get<MedicalRecordRevisionPublic[]>(`/api/v1/medical-records/${recordId}/revisions`, signal),
  /** The author signs the version they reviewed; the note is immutable afterwards. */
  sign: (recordId: string, expectedVersion: number) => api.post<MedicalRecordPublic>(`/api/v1/medical-records/${recordId}/sign`, { expected_version: expectedVersion }),
  /** Correction or addition to a signed note. */
  addAddendum: (recordId: string, content: string) => api.post<MedicalRecordPublic>(`/api/v1/medical-records/${recordId}/addenda`, { content }),
}

/** Autosaved drafts: the server is the only store (nothing clinical is kept in the browser). */
export const medicalRecordDraftsService = {
  /** Opens (or resumes) the caller's draft for this patient and consultation. */
  open: (patientId: string, appointmentId: string | null) =>
    api.post<MedicalRecordDraft>(`/api/v1/patients/${patientId}/medical-record-drafts`, appointmentId ? { appointment_id: appointmentId } : {}),
  /** 409 when `expectedVersion` is stale: the server never overwrites newer text. */
  save: (draftId: string, title: string, content: string, expectedVersion: number) =>
    api.patch<MedicalRecordDraft>(`/api/v1/medical-record-drafts/${draftId}`, { title, content, expected_version: expectedVersion }),
  finalize: (draftId: string, expectedVersion: number, options: { share: boolean; sign: boolean }) =>
    api.post<MedicalRecordPublic>(`/api/v1/medical-record-drafts/${draftId}/finalize`, { expected_version: expectedVersion, share_with_patient: options.share, sign: options.sign }),
  discard: (draftId: string) => api.post<void>(`/api/v1/medical-record-drafts/${draftId}/discard`),
}

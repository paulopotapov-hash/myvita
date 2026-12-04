import { api } from '../lib/apiClient'
import type { VitalSign, VitalSignCreateRequest } from '../types/api'

/** How many measurements the record shows (newest first). */
export const VITAL_SIGNS_SHOWN = 24

export const vitalSignsService = {
  list: (patientId: string, signal?: AbortSignal) =>
    api.get<VitalSign[]>(`/api/v1/patients/${encodeURIComponent(patientId)}/vital-signs?limit=${VITAL_SIGNS_SHOWN}`, signal),
  record: (patientId: string, payload: VitalSignCreateRequest) =>
    api.post<VitalSign>(`/api/v1/patients/${encodeURIComponent(patientId)}/vital-signs`, payload),
}

import { api } from '../lib/apiClient'
import type { AppointmentCreateRequest, AppointmentPublic, AppointmentStatus, AppointmentUpdateRequest, AppointmentView } from '../types/api'

export interface AppointmentListFilters {
  /** Clinic-local days (YYYY-MM-DD), inclusive; both or neither. */
  from?: string
  to?: string
  staffId?: string
  /** Narrows to one patient within the caller's own scope (the chart). */
  patientId?: string
  statuses?: AppointmentStatus[]
  search?: string
  /** "upcoming": from now, soonest first; "past": before now, most recent first. */
  when?: 'upcoming' | 'past'
  page?: number
  pageSize?: number
}

function filterQuery(filters: AppointmentListFilters): string {
  const params = new URLSearchParams({ page: String(filters.page ?? 1), page_size: String(filters.pageSize ?? 100) })
  if (filters.from && filters.to) {
    params.set('from', filters.from)
    params.set('to', filters.to)
  }
  if (filters.staffId) params.set('staff_id', filters.staffId)
  if (filters.patientId) params.set('patient_id', filters.patientId)
  for (const status of filters.statuses ?? []) params.append('status', status)
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.when) params.set('when', filters.when)
  return params.toString()
}

export const appointmentsService = {
  create: (payload: AppointmentCreateRequest) => api.post<AppointmentPublic>('/api/v1/appointments', payload),
  /** No client-side filtering by clinic/patient — the backend scopes this
   * entirely server-side based on the session (patients see only their
   * own; staff/admin see their clinic's). Passing a filter here would be
   * meaningless: the backend doesn't accept one, by design. */
  list: (signal?: AbortSignal) => api.get<AppointmentView[]>('/api/v1/appointments', signal),
  listPage: (page: number, pageSize: number, signal?: AbortSignal) =>
    api.getPage<AppointmentView>(`/api/v1/appointments?page=${page}&page_size=${pageSize}`, signal),
  /** Server-side filters (Hyperspace). They only narrow the list the session may already see. */
  listFiltered: (filters: AppointmentListFilters, signal?: AbortSignal) =>
    api.getPage<AppointmentPublic>(`/api/v1/appointments?${filterQuery(filters)}`, signal),
  /** Global search: appointments whose patient name contains the term, soonest first. */
  search: async (term: string, limit: number, signal?: AbortSignal) =>
    (await api.getPage<AppointmentPublic>(`/api/v1/appointments?${filterQuery({ search: term, pageSize: limit })}`, signal)).items,
  detail: (appointmentId: string, signal?: AbortSignal) =>
    api.get<AppointmentView>(`/api/v1/appointments/${appointmentId}`, signal),
  update: (appointmentId: string, payload: AppointmentUpdateRequest) =>
    api.patch<AppointmentPublic>(`/api/v1/appointments/${appointmentId}`, payload),
  cancel: (appointmentId: string) =>
    api.post<AppointmentPublic>(`/api/v1/appointments/${appointmentId}/cancel`),
}

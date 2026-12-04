import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appointmentsService, type AppointmentListFilters } from '../services/appointments'
import { clinicsService } from '../services/clinics'
import { patientsService, type PatientOrder } from '../services/patients'
import { staffService } from '../services/staff'
import type { AppointmentCreateRequest, AppointmentUpdateRequest, PatientIdentifiersUpdateRequest, PatientUpdateRequest, StaffCreateRequest, StaffRole } from '../types/api'

/** Clinics the caller may see: allowlisted public clinics (only while public
 * registration is on) plus their own. First page only (backend default 50);
 * visibility is decided by the backend, never here. */
export function useClinics() {
  return useQuery({
    queryKey: ['clinics'],
    queryFn: ({ signal }) => clinicsService.list(signal),
    staleTime: 5 * 60_000, // clinic directory changes rarely
  })
}

/** One clinic under the same backend visibility policy (404 when not visible). */
export function useClinic(clinicId: string | null | undefined) {
  return useQuery({
    queryKey: ['clinics', clinicId],
    queryFn: ({ signal }) => clinicsService.get(clinicId as string, signal),
    enabled: Boolean(clinicId),
    staleTime: 5 * 60_000,
    retry: false,
  })
}

/** Own clinic's patient directory — the backend 403s this for the
 * `patient` role, so only call it from staff/admin pages. */
export function usePatients(enabled = true) {
  return useQuery({
    queryKey: ['patients'],
    queryFn: ({ signal }) => patientsService.list(signal),
    enabled,
  })
}

export function usePatientsPage(page: number, pageSize: number, search = '', order: PatientOrder = 'name') {
  return useQuery({
    queryKey: ['patients', 'page', page, pageSize, search.trim(), order],
    queryFn: ({ signal }) => search.trim()
      ? patientsService.search(search.trim(), page, pageSize, signal, order)
      : patientsService.listPage(page, pageSize, signal, order),
    // Keep the current page on screen while the next page or order loads (no flash to a spinner).
    placeholderData: (previous) => previous,
  })
}

export function usePatientSearch(search: string, page = 1, pageSize = 20) {
  const normalized = search.trim()
  return useQuery({
    queryKey: ['patients', 'search', normalized, page, pageSize],
    queryFn: ({ signal }) => patientsService.search(normalized, page, pageSize, signal),
    enabled: normalized.length > 0,
  })
}

export function usePatient(patientId: string) {
  return useQuery({
    queryKey: ['patients', patientId],
    queryFn: ({ signal }) => patientsService.detail(patientId, signal),
    enabled: Boolean(patientId),
  })
}

export function useUpdatePatient(patientId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PatientUpdateRequest) => patientsService.update(patientId, payload),
    onSuccess: (patient) => {
      queryClient.setQueryData(['patients', patientId], patient)
      queryClient.invalidateQueries({ queryKey: ['patients'] })
    },
  })
}

/** Name and masked identifiers of a patient (also for administrative staff and the clinic administrator). */
export function usePatientIdentification(patientId: string) {
  return useQuery({
    queryKey: ['patients', patientId, 'identification'],
    queryFn: ({ signal }) => patientsService.identification(patientId, signal),
    enabled: Boolean(patientId),
  })
}

/** "Mostrar": fetches the full identifiers on demand. Never cached in the query cache. */
export function useRevealIdentifiers(patientId: string) {
  return useMutation({ mutationFn: () => patientsService.revealIdentifiers(patientId) })
}

export function useUpdateIdentifiers(patientId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PatientIdentifiersUpdateRequest) => patientsService.updateIdentifiers(patientId, payload),
    onSuccess: (identification) => {
      queryClient.setQueryData(['patients', patientId, 'identification'], identification)
      queryClient.invalidateQueries({ queryKey: ['patients', patientId] })
    },
  })
}

/** Own clinic's staff directory — open to every authenticated role. */
/** The clinic's staff roster. Not available to patients (the backend answers 404), so pass enabled=false for them. */
export function useStaff(enabled = true) {
  return useQuery({
    queryKey: ['staff'],
    queryFn: ({ signal }) => staffService.list(signal),
    enabled,
  })
}

export function useCreateStaff() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: StaffCreateRequest) => staffService.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useSetStaffActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      active ? staffService.activate(id) : staffService.deactivate(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff'] }),
  })
}

export function useUpdateStaffRole() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, staffRole, specialty }: { id: string; staffRole: StaffRole; specialty?: string }) =>
      staffService.updateRole(id, staffRole, specialty),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff'] }),
  })
}

/** Scoped entirely server-side (own record for patients, own clinic for
 * staff/admin) — see backend/app/modules/appointments/service.py. */
export function useAppointments() {
  return useQuery({
    queryKey: ['appointments'],
    queryFn: ({ signal }) => appointmentsService.list(signal),
  })
}

/** One appointment, e.g. opened from a link (access re-checked by the backend). */
export function useAppointment(appointmentId: string | null) {
  return useQuery({
    queryKey: ['appointments', 'detail', appointmentId],
    queryFn: ({ signal }) => appointmentsService.detail(appointmentId ?? '', signal),
    enabled: Boolean(appointmentId),
    retry: false,
  })
}

export function useAppointmentsPage(page: number, pageSize: number, filters?: AppointmentListFilters) {
  return useQuery({
    queryKey: ['appointments', 'page', page, pageSize, filters],
    queryFn: ({ signal }) => filters ? appointmentsService.listFiltered({ ...filters, page, pageSize }, signal) : appointmentsService.listPage(page, pageSize, signal),
  })
}

export function useCreateAppointment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AppointmentCreateRequest) => appointmentsService.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
    },
  })
}

export function useUpdateAppointment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AppointmentUpdateRequest }) =>
      appointmentsService.update(id, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  })
}

export function useCancelAppointment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => appointmentsService.cancel(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  })
}

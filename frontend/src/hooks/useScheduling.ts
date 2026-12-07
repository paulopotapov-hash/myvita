import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { dayWindows } from '../lib/clinicTime'
import { schedulingService } from '../services/scheduling'
import type { AbsenceKind, AppointmentTypeOption, BookingMode, BookingRequest, BookingSettings, ScheduleRule, Slot, Specialty } from '../types/scheduling'

const KEY = ['scheduling'] as const

export function useSpecialties() {
  return useQuery({ queryKey: [...KEY, 'specialties'], queryFn: ({ signal }) => schedulingService.specialties(signal) })
}
export function useAppointmentTypes() {
  return useQuery({ queryKey: [...KEY, 'types'], queryFn: ({ signal }) => schedulingService.types(signal) })
}
export function useBookingSettings() {
  return useQuery({ queryKey: [...KEY, 'settings'], queryFn: ({ signal }) => schedulingService.settings(signal) })
}
export function useProfessionals(enabled = true) {
  return useQuery({ queryKey: [...KEY, 'professionals'], queryFn: ({ signal }) => schedulingService.professionals(signal), enabled })
}
export function useSchedule(staffId: string) {
  return useQuery({
    queryKey: [...KEY, 'schedule', staffId],
    queryFn: ({ signal }) => schedulingService.schedule(staffId, signal),
    enabled: Boolean(staffId),
  })
}
export function useAgenda(from: string, to: string, staffId?: string) {
  return useQuery({
    queryKey: [...KEY, 'agenda', from, to, staffId ?? 'own'],
    queryFn: ({ signal }) => schedulingService.agenda(from, to, staffId, signal),
  })
}
/** Days asked per request: the server allows up to 31, and earlier windows stay cached. */
export const SLOT_WINDOW_DAYS = 14

/** Free slots over several day windows, read as one list. */
export interface SlotsResult {
  /** Every loaded window's slots, in order; undefined until the first window has loaded. */
  data: Slot[] | undefined
  isLoading: boolean
  isError: boolean
  error: unknown
  refetch: () => Promise<unknown>
}

function useSlotWindows(
  key: readonly unknown[],
  from: string,
  to: string,
  enabled: boolean,
  fetchWindow: (from: string, to: string, signal: AbortSignal) => Promise<Slot[]>,
): SlotsResult {
  // A longer range ("Procurar mais à frente") only adds windows: the ones already loaded
  // keep their cache and stay on screen while the new one loads.
  const windows = enabled && from && to ? dayWindows(from, to, SLOT_WINDOW_DAYS) : []
  const queries = useQueries({
    queries: windows.map(([start, end]) => ({
      queryKey: [...key, start, end],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchWindow(start, end, signal),
    })),
  })
  const loaded: Slot[] = []
  for (const query of queries) {
    if (!query.data) break // in order: never a gap in the days shown
    loaded.push(...query.data)
  }
  const failed = queries.find((query) => query.isError)
  return {
    data: queries.length > 0 && queries[0].data ? loaded : undefined,
    isLoading: queries.some((query) => query.isLoading),
    isError: Boolean(failed),
    error: failed?.error ?? null,
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  }
}

export function useSlots(typeId: string, from: string, to: string, staffId?: string): SlotsResult {
  return useSlotWindows(
    [...KEY, 'slots', typeId, staffId ?? 'any'],
    from,
    to,
    Boolean(typeId),
    (start, end, signal) => schedulingService.slots(typeId, start, end, staffId, signal),
  )
}

export function useBookableProfessionals(typeId: string) {
  return useQuery({
    queryKey: [...KEY, 'bookable', typeId],
    queryFn: ({ signal }) => schedulingService.bookableProfessionals(typeId, signal),
    enabled: Boolean(typeId),
  })
}

export function useKnownProfessionals() {
  return useQuery({ queryKey: [...KEY, 'known'], queryFn: ({ signal }) => schedulingService.knownProfessionals(signal) })
}

/** The patient's booking: on success the appointment lists and the slots are refreshed. */
export function useBook() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (payload: BookingRequest) => schedulingService.book(payload),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: KEY }),
      client.invalidateQueries({ queryKey: ['appointments'] }),
    ]),
  })
}

export function useRescheduleSlots(appointmentId: string, from: string, to: string, professional: 'same' | 'any', enabled = true): SlotsResult {
  return useSlotWindows(
    [...KEY, 'reschedule-slots', appointmentId, professional],
    from,
    to,
    enabled && Boolean(appointmentId),
    (start, end, signal) => schedulingService.rescheduleSlots(appointmentId, start, end, professional, signal),
  )
}

function useRefreshAppointments() {
  const client = useQueryClient()
  return () => Promise.all([
    client.invalidateQueries({ queryKey: KEY }),
    client.invalidateQueries({ queryKey: ['appointments'] }),
    client.invalidateQueries({ queryKey: ['appointment-requests'] }),
  ])
}

/** The patient cancels their own appointment (the server applies the clinic's deadline). */
export function useCancelBooking() {
  const refresh = useRefreshAppointments()
  return useMutation({ mutationFn: (appointmentId: string) => schedulingService.cancelBooking(appointmentId), onSettled: refresh })
}

/** The patient confirms they will come. */
export function useConfirmBooking() {
  const refresh = useRefreshAppointments()
  return useMutation({ mutationFn: (appointmentId: string) => schedulingService.confirmBooking(appointmentId), onSettled: refresh })
}

/** The patient moves their own appointment to a free slot; resolves to the new appointment. */
export function useReschedule() {
  const refresh = useRefreshAppointments()
  return useMutation({
    mutationFn: ({ appointmentId, ...payload }: { appointmentId: string; starts_at: string; staff_id?: string }) =>
      schedulingService.reschedule(appointmentId, payload),
    onSettled: refresh,
  })
}

export type SchedulingChange =
  | { kind: 'createSpecialty'; name: string }
  | { kind: 'updateSpecialty'; id: string; payload: Partial<Pick<Specialty, 'name' | 'active'>> }
  | { kind: 'createType'; payload: { name: string; duration_minutes: number; specialty_id: string; booking_mode: BookingMode } }
  | { kind: 'updateType'; id: string; payload: Partial<Omit<AppointmentTypeOption, 'id'>> }
  | { kind: 'settings'; payload: BookingSettings }
  | { kind: 'professional'; id: string; payload: { specialty_id?: string | null; accepts_new_patients?: boolean } }
  | { kind: 'schedule'; staffId: string; rules: ScheduleRule[] }
  | { kind: 'addAbsence'; payload: { starts_at: string; ends_at: string; kind: AbsenceKind }; staffId?: string }
  | { kind: 'deleteAbsence'; id: string }

/** Every scheduling configuration change; the whole scheduling cache is refreshed afterwards. */
export function useSchedulingChange() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (change: SchedulingChange): Promise<unknown> => {
      switch (change.kind) {
        case 'createSpecialty':
          return schedulingService.createSpecialty(change.name)
        case 'updateSpecialty':
          return schedulingService.updateSpecialty(change.id, change.payload)
        case 'createType':
          return schedulingService.createType(change.payload)
        case 'updateType':
          return schedulingService.updateType(change.id, change.payload)
        case 'settings':
          return schedulingService.updateSettings(change.payload)
        case 'professional':
          return schedulingService.updateProfessional(change.id, change.payload)
        case 'schedule':
          return schedulingService.replaceSchedule(change.staffId, change.rules)
        case 'addAbsence':
          return schedulingService.addAbsence(change.payload, change.staffId)
        case 'deleteAbsence':
          return schedulingService.deleteAbsence(change.id)
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: KEY }),
  })
}

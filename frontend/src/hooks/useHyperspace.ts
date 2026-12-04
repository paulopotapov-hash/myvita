import { useQuery } from '@tanstack/react-query'
import { appointmentRequestsService } from '../services/appointmentRequests'
import { appointmentsService, type AppointmentListFilters } from '../services/appointments'

/**
 * Hyperspace queries. Keys stay under the existing prefixes (['appointments'],
 * ['appointment-requests']) so the mutations that already invalidate those
 * prefixes refresh these views too, and logout's queryClient.clear() removes them.
 */
export function useAppointmentList(filters: AppointmentListFilters, enabled = true) {
  return useQuery({
    queryKey: ['appointments', 'filtered', filters],
    queryFn: ({ signal }) => appointmentsService.listFiltered(filters, signal),
    enabled,
  })
}

/** Total of pending appointment requests the caller may handle (clinic-wide for schedulers, care team for clinicians). */
export function usePendingRequestCount(enabled = true) {
  return useQuery({
    queryKey: ['appointment-requests', 'pending-count'],
    queryFn: async ({ signal }) => (await appointmentRequestsService.list(1, 1, 'pending', signal)).total,
    enabled,
  })
}

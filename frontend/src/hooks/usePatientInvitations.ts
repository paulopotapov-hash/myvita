import { useQuery } from '@tanstack/react-query'
import { invitationsService } from '../services/invitations'

export const INVITATIONS_KEY = ['invitations', 'pending'] as const
const PAGE_SIZE = 20

/** Pending patient invitations of the caller's clinic (backend list, real expiry; tokens never included). */
export function usePendingPatientInvitations(enabled = true) {
  const pending = useQuery({
    queryKey: INVITATIONS_KEY,
    queryFn: ({ signal }) => invitationsService.listPending(1, PAGE_SIZE, signal),
    enabled,
  })
  return { pending, invitations: pending.data?.items.filter((item) => item.role === 'patient') ?? [] }
}

import { api } from '../lib/apiClient'

export interface AuditEvent {
  id: string
  timestamp: string
  action: string
  result: 'success' | 'failure' | 'denied'
  actor_user_id: string | null
  actor_email: string | null
  resource_type: string | null
  resource_id: string | null
  ip_address: string | null
  metadata: Record<string, unknown> | null
}

export interface SecurityAlert {
  rule: string
  description: string
  actor_email: string | null
  actor_user_id: string | null
  count: number
  threshold: number
  window_hours: number
  last_seen: string
}

export interface AuditFilters {
  page: number
  pageSize: number
  result?: AuditEvent['result'] | ''
  action?: string
}

const BASE = '/api/v1/audit-events'

/** Clinic administrator only; the backend scopes everything to the caller's own clinic. */
export const auditEventsService = {
  list: (filters: AuditFilters, signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(filters.page), page_size: String(filters.pageSize) })
    if (filters.result) params.set('result', filters.result)
    if (filters.action?.trim()) params.set('action', filters.action.trim())
    return api.getPage<AuditEvent>(`${BASE}?${params}`, signal)
  },
  alerts: (signal?: AbortSignal) => api.get<SecurityAlert[]>(`${BASE}/alerts`, signal),
  /** A same-origin download link: the browser sends the session cookie; the export is audited. */
  exportUrl: (from: Date, to: Date) => `${BASE}/export?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
}

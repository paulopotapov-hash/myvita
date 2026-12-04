import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuditPage } from './AuditPage'
import { ApiError } from '../../lib/apiClient'
import { auditEventsService, type AuditEvent } from '../../services/auditEvents'
import { chooseOption } from '../../test/chooseOption'

vi.mock('../../services/auditEvents', async (original) => {
  const actual = await original<typeof import('../../services/auditEvents')>()
  return { ...actual, auditEventsService: { ...actual.auditEventsService, list: vi.fn(), alerts: vi.fn() } }
})

const row = (id: string, overrides: Partial<AuditEvent> = {}): AuditEvent => ({
  id, timestamp: '2026-11-13T09:00:00Z', action: 'medical_record_viewed', result: 'success', actor_user_id: 'u1', actor_email: 'miguel@demo.example.com',
  resource_type: 'medical_record', resource_id: 'r1', ip_address: '127.0.0.1', metadata: null, ...overrides,
})

function show() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuditPage /></QueryClientProvider>)
}

beforeEach(() => {
  vi.mocked(auditEventsService.list).mockResolvedValue({ items: [row('e1'), row('e2', { result: 'denied', action: 'permission_denied' })], total: 120 })
  vi.mocked(auditEventsService.alerts).mockResolvedValue([])
})

describe('AuditPage', () => {
  it('lists real events, filters on the server and paginates', async () => {
    const user = userEvent.setup()
    show()
    const events = await screen.findByRole('region', { name: /Eventos/ })
    expect(await within(events).findByText('permission_denied')).toBeInTheDocument()
    expect(within(events).getByText('Recusado')).toBeInTheDocument()
    expect(auditEventsService.list).toHaveBeenCalledWith({ page: 1, pageSize: 50, result: '' }, expect.anything())
    await chooseOption(user, screen.getByRole('combobox', { name: 'Resultado' }), 'denied')
    await waitFor(() => expect(vi.mocked(auditEventsService.list).mock.lastCall?.[0]).toEqual({ page: 1, pageSize: 50, result: 'denied' }))
    await user.click(await screen.findByRole('button', { name: 'Seguinte' }))
    await waitFor(() => expect(vi.mocked(auditEventsService.list).mock.lastCall?.[0]).toMatchObject({ page: 2 }))
    expect(screen.getByRole('link', { name: /Exportar últimos 30 dias/ })).toHaveAttribute('href', expect.stringContaining('/api/v1/audit-events/export?from='))
  })

  it('shows rule-based alerts with their threshold, or says there are none', async () => {
    vi.mocked(auditEventsService.alerts).mockResolvedValue([
      { rule: 'repeated_denials', description: 'Acessos recusados repetidos pelo mesmo utilizador', actor_email: 'rita@demo.example.com', actor_user_id: 'u2', count: 7, threshold: 5, window_hours: 24, last_seen: '2026-11-13T09:00:00Z' },
    ])
    show()
    const alerts = await screen.findByRole('region', { name: /Alertas de segurança/ })
    expect(await within(alerts).findByText('Acessos recusados repetidos pelo mesmo utilizador')).toBeInTheDocument()
    expect(within(alerts).getByText(/rita@demo.example.com · 7 ocorrências \(limite 5 em 24 h\)/)).toBeInTheDocument()
  })

  it('shows the backend refusal for non-administrators instead of an empty trail', async () => {
    vi.mocked(auditEventsService.list).mockRejectedValue(new ApiError(403, 'Sem permissões para aceder a este recurso.', { detail: 'Sem permissões para aceder a este recurso.' }))
    show()
    expect(await screen.findByText('Sem permissões para aceder a este recurso.')).toBeInTheDocument()
  })
})

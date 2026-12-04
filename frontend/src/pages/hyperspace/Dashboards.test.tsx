import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardPage } from '../DashboardPage'
import { appointmentRequestsService } from '../../services/appointmentRequests'
import { appointmentsService } from '../../services/appointments'
import { authService } from '../../services/auth'
import { messagesService } from '../../services/messages'
import { notificationsService } from '../../services/notifications'
import { patientsService } from '../../services/patients'
import { schedulingService } from '../../services/scheduling'
import type { AppointmentPublic, StaffRole } from '../../types/api'
import type { Agenda } from '../../types/scheduling'
import { chooseOption } from '../../test/chooseOption'

vi.mock('../../services/auth')
vi.mock('../../services/appointments')
vi.mock('../../services/appointmentRequests')
vi.mock('../../services/messages')
vi.mock('../../services/notifications')
vi.mock('../../services/patients')
vi.mock('../../services/scheduling')

const AGENDA: Agenda = {
  staff_id: 's1',
  absences: [],
  rules: [],
  appointments: [
    { id: 'a1', patient_id: 'p1', scheduled_at: '2026-11-13T09:00:00Z', ends_at: '2026-11-13T09:30:00Z', status: 'confirmed', patient_name: 'Ana Ferreira', appointment_type: 'Consulta de Medicina Geral', patient_confirmed: true },
    { id: 'a2', patient_id: 'p2', scheduled_at: '2026-11-13T10:00:00Z', ends_at: '2026-11-13T10:30:00Z', status: 'cancelled', patient_name: 'Rui Costa', appointment_type: 'Consulta', patient_confirmed: false },
  ],
}

function row(overrides: Partial<AppointmentPublic>): AppointmentPublic {
  return {
    view: 'staff', id: 'r1', clinic_id: 'c1', patient_id: 'p1', staff_id: 's1', scheduled_at: '2026-11-13T09:00:00Z',
    duration_minutes: 30, status: 'scheduled', reason: null, patient_name: 'Ana Ferreira', staff_name: 'Dr. Miguel Santos', ...overrides,
  }
}

function renderAs(role: 'staff' | 'clinic_admin', staffRole: StaffRole | null) {
  vi.mocked(authService.me).mockResolvedValue({
    id: 'u1', email: 'x@x.pt', full_name: staffRole === 'admin' ? 'Rita Lopes' : 'Dr. Miguel Santos', role, clinic_id: 'c1', staff_role: staffRole, patient_id: null,
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(schedulingService.agenda).mockImplementation(async (from: string, to: string) => (from === to ? AGENDA : { ...AGENDA, appointments: [] }))
  vi.mocked(schedulingService.professionals).mockResolvedValue([{ id: 's1', full_name: 'Dr. Miguel Santos', staff_role: 'doctor', specialty_id: null, accepts_new_patients: true }])
  vi.mocked(notificationsService.unreadCount).mockResolvedValue({ count: 2 })
  vi.mocked(messagesService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(appointmentRequestsService.list).mockResolvedValue({ items: [], total: 4 })
  vi.mocked(patientsService.listPage).mockResolvedValue({ items: [{ id: 'p1', clinic_id: 'c1', full_name: 'Ana Ferreira', is_active: true }], total: 1 })
  vi.mocked(appointmentsService.listFiltered).mockResolvedValue({ items: [row({})], total: 1 })
})

describe('clinician dashboard', () => {
  it("lists today's agenda from the scheduling API with direct, state-free links to the chart", async () => {
    renderAs('staff', 'doctor')
    const today = await screen.findByRole('region', { name: /Consultas de hoje/ })
    const link = await within(today).findByRole('link', { name: 'Ana Ferreira' })
    expect(link).toHaveAttribute('href', '/app/pacientes/p1?consulta=a1')
    expect(within(today).getByText(/presença confirmada pelo paciente/)).toBeInTheDocument()
    // A cancelled appointment is shown but does not invite opening the chart.
    expect(within(today).queryByRole('link', { name: 'Rui Costa' })).not.toBeInTheDocument()
    // Only the confirmed one counts as active.
    expect(within(today).getByRole('heading')).toHaveTextContent('Consultas de hoje1')
    // Opening a chart is a link, never a status mutation.
    expect(appointmentsService.update).not.toHaveBeenCalled()
  })

  it('shows real pending counters and the care team', async () => {
    renderAs('staff', 'doctor')
    const pending = await screen.findByRole('region', { name: 'Pendentes' })
    await waitFor(() => expect(within(pending).getByRole('link', { name: /Notificações por ler\s*2/ })).toBeInTheDocument())
    await waitFor(() => expect(within(pending).getByRole('link', { name: /Pedidos de consulta pendentes\s*4/ })).toBeInTheDocument())
    const team = await screen.findByRole('region', { name: /Os meus pacientes/ })
    expect(await within(team).findByRole('link', { name: 'Ana Ferreira' })).toHaveAttribute('href', '/app/pacientes/p1')
    expect(vi.mocked(appointmentRequestsService.list).mock.calls[0].slice(0, 3)).toEqual([1, 1, 'pending'])
  })

  it('gives physiotherapists their agenda without clinical chart links or a patient list', async () => {
    renderAs('staff', 'physiotherapist')
    const today = await screen.findByRole('region', { name: /Consultas de hoje/ })
    expect(await within(today).findByText('Ana Ferreira')).toBeInTheDocument()
    expect(within(today).queryByRole('link', { name: 'Ana Ferreira' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Os meus pacientes/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Mensagens por ler/ })).not.toBeInTheDocument()
  })
})

describe('reception dashboard', () => {
  it('asks the server for the day, professional and status filters', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'admin')
    expect(await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite), Rita Lopes$/, level: 1 })).toBeInTheDocument()
    expect(screen.getByText(/^Receção · /)).toBeInTheDocument()
    await screen.findByRole('cell', { name: 'Ana Ferreira' })
    const first = vi.mocked(appointmentsService.listFiltered).mock.calls[0][0]
    expect(first).toMatchObject({ statuses: ['scheduled', 'confirmed'], pageSize: 100 })
    expect(first.from).toBe(first.to)

    await chooseOption(user, await screen.findByRole('combobox', { name: 'Profissional' }), 's1')
    await chooseOption(user, screen.getByRole('combobox', { name: 'Estado' }), 'all')
    await waitFor(() => expect(vi.mocked(appointmentsService.listFiltered).mock.lastCall?.[0]).toMatchObject({ staffId: 's1', statuses: undefined }))
    await user.click(screen.getByRole('button', { name: 'Dia seguinte' }))
    await waitFor(() => expect(vi.mocked(appointmentsService.listFiltered).mock.lastCall?.[0].from).not.toBe(first.from))
  })

  it('confirms an appointment through PATCH and cancels only after explicit confirmation', async () => {
    const user = userEvent.setup()
    vi.mocked(appointmentsService.update).mockResolvedValue(row({ status: 'confirmed' }))
    vi.mocked(appointmentsService.cancel).mockResolvedValue(row({ status: 'cancelled' }))
    renderAs('staff', 'admin')
    await screen.findByRole('cell', { name: 'Ana Ferreira' })

    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(appointmentsService.update).toHaveBeenCalledWith('r1', { status: 'confirmed' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Consulta confirmada.')

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(appointmentsService.cancel).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Cancelar consulta' }))
    await waitFor(() => expect(appointmentsService.cancel).toHaveBeenCalledWith('r1'))
  })

  it('shows the backend refusal instead of a fake success', async () => {
    const user = userEvent.setup()
    const { ApiError } = await import('../../lib/apiClient')
    vi.mocked(appointmentsService.update).mockRejectedValue(new ApiError(409, 'Transição de estado inválida.', { detail: 'Transição de estado inválida.' }))
    renderAs('staff', 'admin')
    await screen.findByRole('cell', { name: 'Ana Ferreira' })
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Transição de estado inválida.')
    expect(screen.queryByText('Consulta confirmada.')).not.toBeInTheDocument()
  })

  it('never offers clinical chart links to reception', async () => {
    renderAs('staff', 'admin')
    await screen.findByRole('cell', { name: 'Ana Ferreira' })
    expect(screen.queryByRole('link', { name: 'Ana Ferreira' })).not.toBeInTheDocument()
  })
})

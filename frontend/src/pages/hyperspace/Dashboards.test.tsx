import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardPage } from '../DashboardPage'
import { appointmentRequestsService } from '../../services/appointmentRequests'
import { appointmentsService } from '../../services/appointments'
import { auditEventsService } from '../../services/auditEvents'
import { staffService } from '../../services/staff'
import { authService } from '../../services/auth'
import { messagesService } from '../../services/messages'
import { notificationsService } from '../../services/notifications'
import { patientsService } from '../../services/patients'
import { schedulingService } from '../../services/scheduling'
import type { AppointmentPublic, StaffRole } from '../../types/api'
import type { Agenda } from '../../types/scheduling'
import { chooseOption } from '../../test/chooseOption'
import { addDays, clinicToday } from '../../lib/clinicTime'

vi.mock('../../services/auth')
vi.mock('../../services/appointments')
vi.mock('../../services/appointmentRequests')
vi.mock('../../services/messages')
vi.mock('../../services/notifications')
vi.mock('../../services/patients')
vi.mock('../../services/scheduling')
vi.mock('../../services/auditEvents')
vi.mock('../../services/staff')

// Today and tomorrow in the clinic's calendar (Lisbon is UTC+0 in winter, UTC+1 in summer: 11:00Z is always the same day).
const TODAY = clinicToday()
const TOMORROW = addDays(TODAY, 1)
const AGENDA: Agenda = {
  staff_id: 's1',
  absences: [],
  rules: [{ weekday: 0, start_time: '09:00', end_time: '13:00', valid_from: null, valid_until: null, appointment_type_ids: [] }],
  appointments: [
    { id: 'a1', patient_id: 'p1', scheduled_at: `${TODAY}T11:00:00Z`, ends_at: `${TODAY}T11:30:00Z`, status: 'confirmed', patient_name: 'Ana Ferreira', appointment_type: 'Consulta de Medicina Geral', patient_confirmed: true },
    { id: 'a2', patient_id: 'p2', scheduled_at: `${TODAY}T12:00:00Z`, ends_at: `${TODAY}T12:30:00Z`, status: 'cancelled', patient_name: 'Rui Costa', appointment_type: 'Consulta', patient_confirmed: false },
    { id: 'a3', patient_id: 'p3', scheduled_at: `${TOMORROW}T11:00:00Z`, ends_at: `${TOMORROW}T11:30:00Z`, status: 'scheduled', patient_name: 'Marta Lopes', appointment_type: 'Consulta', patient_confirmed: false },
  ],
}

/** The agenda API answers with what falls between `from` and `to` (clinic days, inclusive). */
function agendaBetween(from: string, to: string): Agenda {
  return { ...AGENDA, appointments: AGENDA.appointments.filter((item) => item.scheduled_at.slice(0, 10) >= from && item.scheduled_at.slice(0, 10) <= to) }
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
  vi.mocked(schedulingService.agenda).mockImplementation(async (from: string, to: string) => agendaBetween(from, to))
  vi.mocked(schedulingService.professionals).mockResolvedValue([{ id: 's1', full_name: 'Dr. Miguel Santos', staff_role: 'doctor', specialty_id: null, accepts_new_patients: true }])
  vi.mocked(notificationsService.unreadCount).mockResolvedValue({ count: 2 })
  vi.mocked(messagesService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(appointmentRequestsService.list).mockResolvedValue({ items: [], total: 4 })
  vi.mocked(patientsService.listPage).mockResolvedValue({ items: [{ id: 'p1', clinic_id: 'c1', full_name: 'Ana Ferreira', is_active: true }], total: 1 })
  vi.mocked(appointmentsService.listFiltered).mockResolvedValue({ items: [row({})], total: 1 })
  vi.mocked(auditEventsService.alerts).mockResolvedValue([])
  vi.mocked(staffService.list).mockResolvedValue([
    { id: 's1', clinic_id: 'c1', user_id: 'u2', full_name: 'Dr. Miguel Santos', email: 'm@x.pt', staff_role: 'doctor', specialty: null, is_active: true, photo_id: 'ph1' },
    { id: 's2', clinic_id: 'c1', user_id: 'u3', full_name: 'Rita Lopes', email: 'r@x.pt', staff_role: 'admin', specialty: null, is_active: false, photo_id: null },
  ] as never)
})

describe('clinician dashboard', () => {
  it("lists today's agenda from the scheduling API with direct, state-free links to the chart", async () => {
    renderAs('staff', 'doctor')
    const today = await screen.findByRole('region', { name: /Consultas de hoje/ })
    const link = await within(today).findByRole('link', { name: 'Ana Ferreira' })
    expect(link).toHaveAttribute('href', '/app/pacientes/p1?consulta=a1')
    expect(within(today).getByText(/presença confirmada pelo paciente/)).toBeInTheDocument()
    // A cancelled appointment is shown but does not invite opening the chart.
    expect(within(today).getByText('Rui Costa')).toBeInTheDocument()
    expect(within(today).queryByRole('link', { name: 'Rui Costa' })).not.toBeInTheDocument()
    // Only the confirmed one counts as active; tomorrow's is in "Próximos dias", not here.
    expect(within(today).getByRole('heading')).toHaveTextContent('Consultas de hoje · 1')
    expect(within(today).queryByText('Marta Lopes')).not.toBeInTheDocument()
    const next = screen.getByRole('region', { name: /Próximos dias/ })
    expect(await within(next).findByRole('link', { name: 'Marta Lopes' })).toHaveAttribute('href', '/app/pacientes/p3?consulta=a3')
    // Opening a chart is a link, never a status mutation.
    expect(appointmentsService.update).not.toHaveBeenCalled()
  })

  it('greets by first name, offers one way to the agenda and shows the week in rings', async () => {
    renderAs('staff', 'doctor')
    expect(await screen.findByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), Dr\. Miguel$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'A minha agenda' })).toHaveAttribute('href', '/app/agenda')
    const activity = screen.getByRole('region', { name: 'A minha atividade' })
    for (const ring of ['Agenda ocupada', 'Presenças confirmadas', 'Feitas hoje']) {
      expect(within(activity).getByText(ring)).toBeInTheDocument()
    }
    expect(screen.getByRole('region', { name: 'Calendário' })).toBeInTheDocument()
  })

  it('lists what waits once, by name, and the care team', async () => {
    vi.mocked(messagesService.list).mockResolvedValue({
      items: [
        { id: 'c1', clinic_id: 'c1', patient_id: 'p1', staff_id: 's1', patient_name: 'Ana Ferreira', staff_name: 'Dr. Miguel Santos', status: 'open', closed_at: null, unread_count: 2, can_reply: true, team: null, last_message_preview: 'Tenho uma dúvida' },
        { id: 'c2', clinic_id: 'c1', patient_id: 'p2', staff_id: 's1', patient_name: 'Rui Costa', staff_name: 'Dr. Miguel Santos', status: 'open', closed_at: null, unread_count: 0, can_reply: true, team: null },
      ],
      total: 2,
    } as never)
    renderAs('staff', 'doctor')
    const pending = await screen.findByRole('region', { name: 'Por tratar' })
    expect(await within(pending).findByRole('link', { name: /Ana Ferreira.*Tenho uma dúvida/ })).toHaveAttribute('href', '/app/mensagens/c1')
    expect(within(pending).queryByText('Rui Costa')).not.toBeInTheDocument()
    await waitFor(() => expect(within(pending).getByRole('link', { name: /4 pedidos de consulta/ })).toHaveAttribute('href', '/app/consultas'))
    // The bell already counts notifications: the home does not repeat it.
    expect(screen.queryByText(/Notificações por ler/)).not.toBeInTheDocument()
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

describe('clinic admin dashboard', () => {
  it("shows the clinic's day in cards, without header buttons that repeat the menu", async () => {
    vi.mocked(appointmentsService.listFiltered).mockResolvedValue({
      items: [row({ id: 'r1', status: 'confirmed' }), row({ id: 'r2', status: 'scheduled', patient_name: 'Rui Costa', scheduled_at: '2026-11-13T10:00:00Z' }), row({ id: 'r3', status: 'completed', patient_name: 'Marta Lopes', scheduled_at: '2026-11-13T08:00:00Z' })],
      total: 3,
    })
    vi.mocked(auditEventsService.alerts).mockResolvedValue([
      { rule: 'r', description: 'Muitas tentativas de login falhadas', actor_email: 'x@x.pt', actor_user_id: null, count: 9, threshold: 5, window_hours: 24, last_seen: '2026-11-13T08:00:00Z' },
    ])
    renderAs('clinic_admin', null)
    expect(await screen.findByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), Dr\. Miguel$/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Gerir equipa' })).toBeInTheDocument() // only in the team card
    expect(screen.queryByRole('link', { name: 'Ver pacientes' })).not.toBeInTheDocument()

    const today = screen.getByRole('region', { name: /Consultas de hoje/ })
    await within(today).findByText('Rui Costa')
    expect(within(today).getAllByRole('listitem').map((item) => item.textContent?.slice(0, 5))).toEqual(['08:00', '09:00', '10:00'])
    expect(within(today).getByRole('heading')).toHaveTextContent('Consultas de hoje · 2')
    const first = vi.mocked(appointmentsService.listFiltered).mock.calls[0][0]
    expect(first.from).toBe(first.to)

    const pending = screen.getByRole('region', { name: 'Por tratar' })
    expect(await within(pending).findByRole('link', { name: /4 pedidos de consulta/ })).toHaveAttribute('href', '/app/consultas')
    expect(within(pending).getByRole('link', { name: /1 alerta de segurança/ })).toHaveAttribute('href', '/app/auditoria')

    const day = screen.getByRole('region', { name: 'A clínica hoje' })
    expect(within(day).getByRole('link', { name: /Confirmadas/ })).toHaveTextContent('1 de 2 por atender')
    expect(within(day).getByRole('link', { name: /Feitas hoje/ })).toHaveTextContent('1 de 3')
    expect(await within(day).findByRole('link', { name: /Acesso ativo/ })).toHaveTextContent('1 de 2 profissionais')

    const team = screen.getByRole('region', { name: /Equipa/ })
    expect(within(team).getByText('Rita Lopes')).toBeInTheDocument()
    expect(within(team).getByText('Acesso desativado')).toBeInTheDocument()
  })
})

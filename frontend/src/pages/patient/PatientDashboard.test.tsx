import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PatientDashboard } from './PatientDashboard'
import { appointmentsService } from '../../services/appointments'
import { clinicalHistoryService } from '../../services/clinicalHistory'
import { clinicalResultsService } from '../../services/clinicalResults'
import { medicationsService } from '../../services/medications'
import { vitalSignsService } from '../../services/vitalSigns'
import { messagesService } from '../../services/messages'
import { notificationsService } from '../../services/notifications'
import { clinicDateKey, clinicToday } from '../../lib/clinicTime'
import { formatMonth, shiftMonth } from '../../lib/monthGrid'
import type {
  AppointmentPatientView,
  ClinicalHistoryPatientView,
  ClinicalResultPatientView,
  ConversationPublic,
  MedicationPatientView,
  NotificationPublic,
} from '../../types/api'

vi.mock('../../services/appointments')
vi.mock('../../services/clinicalHistory')
vi.mock('../../services/clinicalResults')
vi.mock('../../services/medications')
vi.mock('../../services/messages')
vi.mock('../../services/notifications')
vi.mock('../../services/vitalSigns')
vi.mock('../../hooks/useSession', () => ({
  useSession: () => ({
    user: { id: 'u1', email: 'ana@example.pt', full_name: 'Ana Maria Silva', role: 'patient', clinic_id: 'c1', staff_role: null, patient_id: 'p1' },
  }),
}))

const DAY = 86_400_000
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString()

function appointment(id: string, days: number, status: AppointmentPatientView['status'], staff = 'Dra. Rita Sousa', specialty: string | null = 'Cardiologia'): AppointmentPatientView {
  return {
    view: 'patient', id, staff_name: staff, scheduled_at: inDays(days), ends_at: inDays(days + 0.02), duration_minutes: 30, status, reason: null,
    appointment_type: 'Consulta', specialty, location: null, can_change: true, change_until: null, booking_mode: null, patient_confirmed_at: null,
    can_confirm: true, staff_photo_id: null,
  }
}

function conversation(id: string, unread: number, updatedAt: string, staff = 'Dr. Rui', preview = 'Olá'): ConversationPublic {
  return {
    id, clinic_id: null, patient_id: null, staff_id: null, patient_name: 'Ana', staff_name: staff, status: 'waiting_for_patient',
    closed_at: null, unread_count: unread, can_reply: true, team: null, created_at: updatedAt, updated_at: updatedAt,
    last_message_preview: preview, last_message_at: updatedAt, last_message_is_mine: false, staff_photo_id: null,
  }
}

function notification(id: string, overrides: Partial<NotificationPublic>): NotificationPublic {
  return {
    id, title: 'Novo resultado disponível', message: 'Tem um novo resultado.', is_read: false, read_at: null,
    created_at: '2026-10-10T10:00:00Z', target_type: 'result', target_id: null, conversation_target_id: null,
    result_target_id: null, record_target_id: null, ...overrides,
  }
}

function result(id: string, title: string): ClinicalResultPatientView {
  return {
    view: 'patient', id, category: 'laboratory', title, value: '24', unit: 'ng/mL', reference_range: '30 – 100', summary: null,
    result_date: '2026-11-03', document_id: null, author_name: 'Dr. Rui', released_at: '2026-11-04T10:00:00Z',
    corrects_result_id: null, superseded_by_result_id: null,
  }
}

function history(id: string, overrides: Partial<ClinicalHistoryPatientView>): ClinicalHistoryPatientView {
  return {
    view: 'patient', id, category: 'condition', origin: 'professional', confirmed: true, confirmed_at: null, confirmed_by_name: null,
    version: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', can_edit: false,
    name: null, condition_status: null, onset: null, resolved: null, occurred: null, location: null, reaction: null, severity: null, note_text: null,
    ...overrides,
  }
}

function medication(id: string, name: string, status: MedicationPatientView['status'] = 'active'): MedicationPatientView {
  return {
    view: 'patient', id, name, dosage: '1000 UI', route: null, frequency: '1 vez por dia', instructions: 'Ao pequeno-almoço', status,
    start_date: '2026-01-01', end_date: null, origin: 'professional', confirmed: true, created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z', can_edit: false,
  }
}

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><PatientDashboard /></MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(appointmentsService.list).mockResolvedValue([])
  vi.mocked(messagesService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(notificationsService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(clinicalHistoryService.list).mockResolvedValue([])
  vi.mocked(clinicalResultsService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(medicationsService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(vitalSignsService.list).mockResolvedValue([])
})

describe('PatientDashboard', () => {
  it('greets by first name, offers booking and lays out the six cards', async () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), Ana$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Marcar consulta' })).toHaveAttribute('href', '/patient/consultas/marcar')
    for (const name of ['Resultados recentes', 'Mensagens', 'As minhas consultas', 'Calendário', 'A minha atividade', 'Tratamento']) {
      expect(await screen.findByRole('region', { name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('navigation', { name: 'Atalhos' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'As minhas consultas' })).getByText(/Não tem consultas marcadas/)).toBeInTheDocument()
  })

  it('lists the upcoming appointments in order, without past or cancelled ones', async () => {
    vi.mocked(appointmentsService.list).mockResolvedValue([
      appointment('past', -1, 'completed', 'Dr. Passado'),
      appointment('cancelled', 1, 'cancelled', 'Dr. Cancelado'),
      appointment('later', 10, 'scheduled', 'Dr. Mais Tarde', 'Dermatologia'),
      appointment('next', 3, 'confirmed', 'Dra. Rita Sousa', null),
    ])
    renderHome()
    const table = await screen.findByRole('table', { name: 'Próximas consultas' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Dra. Rita Sousa')
    expect(rows[0]).toHaveTextContent('Consulta') // no specialty: the appointment type
    expect(rows[0]).toHaveTextContent('Confirmada')
    expect(rows[1]).toHaveTextContent('Dr. Mais Tarde')
    expect(rows[1]).toHaveTextContent('Dermatologia')
    expect(rows[1]).toHaveTextContent('Agendada')
    expect(within(rows[0]).getByRole('link', { name: 'Dra. Rita Sousa' })).toHaveAttribute('href', '/patient/consultas/next')
    expect(table).not.toHaveTextContent('Dr. Cancelado')
    expect(table).not.toHaveTextContent('Dr. Passado')
  })

  it('opens the calendar on the next appointment day and lists any chosen day', async () => {
    vi.mocked(appointmentsService.list).mockResolvedValue([appointment('next', 3, 'confirmed', 'Dra. Rita Sousa', 'Cardiologia')])
    renderHome()
    const calendar = await screen.findByRole('region', { name: 'Calendário' })
    const nextDay = clinicDateKey(inDays(3))
    expect(within(calendar).getByRole('table', { name: `Calendário de ${formatMonth(nextDay.slice(0, 7))}` })).toBeInTheDocument()
    const marked = within(calendar).getByRole('button', { name: /, 1 consulta$/ })
    expect(marked).toHaveAttribute('aria-pressed', 'true')
    expect(within(calendar).getByRole('link', { name: /Cardiologia.*Dra\. Rita Sousa/ })).toHaveAttribute('href', '/patient/consultas/next')

    const today = within(calendar).queryByRole('button', { current: 'date' })
    if (today) {
      await userEvent.click(today)
      expect(within(calendar).getByText('Hoje: sem consultas')).toBeInTheDocument()
      // A day without appointments shows the next one.
      expect(within(calendar).getByRole('link', { name: /Cardiologia.*Dra\. Rita Sousa/ })).toBeInTheDocument()
    }
    await userEvent.click(within(calendar).getByRole('button', { name: 'Mês seguinte' }))
    const shown = today ? clinicToday().slice(0, 7) : nextDay.slice(0, 7)
    expect(within(calendar).getByRole('table', { name: `Calendário de ${formatMonth(shiftMonth(shown, 1))}` })).toBeInTheDocument()
  })

  it('shows the latest conversations with their unread count, most recent first', async () => {
    vi.mocked(messagesService.list).mockResolvedValue({
      items: [
        conversation('c1', 2, '2026-10-10T10:00:00Z', 'Dr. Rui', 'O relatório está pronto'),
        conversation('c3', 0, '2026-10-11T08:00:00Z', 'Enf. Sara', 'Até amanhã'),
      ],
      total: 2,
    })
    renderHome()
    const card = await screen.findByRole('region', { name: 'Mensagens' })
    const links = await within(card).findAllByRole('link', { name: /Dr\. Rui|Enf\. Sara/ })
    expect(links[0]).toHaveTextContent('Enf. Sara')
    expect(links[1]).toHaveTextContent('Dr. Rui')
    expect(links[1]).toHaveTextContent('2 mensagens novas')
    expect(links[0]).not.toHaveTextContent('novas')
    expect(links[1]).toHaveAttribute('href', '/patient/mensagens/c1')
    const all = within(card).getByRole('link', { name: 'Ver todas' })
    expect(all).toHaveAttribute('href', '/patient/mensagens')
    // "Ver todas" closes the card, after the conversations.
    expect(links[1].compareDocumentPosition(all) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('marks unopened results as new and links to each one', async () => {
    vi.mocked(clinicalResultsService.list).mockResolvedValue({ items: [result('r1', 'Vitamina D'), result('r2', 'Ferritina')], total: 2 })
    vi.mocked(notificationsService.list).mockResolvedValue({ items: [notification('n1', { result_target_id: 'r1' })], total: 1 })
    renderHome()
    const card = await screen.findByRole('region', { name: 'Resultados recentes' })
    const vitamin = await within(card).findByRole('link', { name: /Vitamina D/ })
    expect(vitamin).toHaveAttribute('href', '/patient/resultados?result=r1')
    expect(await within(vitamin).findByText('Novo')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /Ferritina/ })).not.toHaveTextContent('Novo')
  })

  it('shows X-rays and other pictures as images, values as numbers', async () => {
    vi.mocked(clinicalResultsService.list).mockResolvedValue({
      items: [
        { ...result('x1', 'Radiografia do tórax'), category: 'imaging', value: null, unit: null, reference_range: null, document_id: 'd1', document_is_image: true },
        { ...result('x2', 'Relatório de TAC'), category: 'imaging', value: null, unit: null, reference_range: null, summary: 'Sem alterações', document_id: 'd2', document_is_image: false },
        result('r1', 'Vitamina D'),
      ],
      total: 3,
    })
    renderHome()
    const card = await screen.findByRole('region', { name: 'Resultados recentes' })
    const xray = await within(card).findByRole('link', { name: /Radiografia do tórax/ })
    expect(xray.querySelector('img')).toHaveAttribute('src', '/api/v1/documents/d1/download?view=true')
    expect(xray).toHaveTextContent('Imagiologia')
    // A PDF report is never loaded as a picture.
    const report = within(card).getByRole('link', { name: /Relatório de TAC/ })
    expect(report.querySelector('img')).toBeNull()
    expect(report).toHaveTextContent('Sem alterações')
    const vitamin = within(card).getByRole('link', { name: /Vitamina D/ })
    expect(vitamin.querySelector('img')).toBeNull()
    expect(vitamin).toHaveTextContent('24 ng/mL')
  })

  it('shows three results, then the heart-rate trace with the latest value', async () => {
    vi.mocked(vitalSignsService.list).mockResolvedValue([72, 80, 76].map((heart, index) => ({
      id: `v${index}`, measured_at: `2026-11-${String(28 - index).padStart(2, '0')}T09:30:00Z`, heart_rate: heart, systolic: null,
      diastolic: null, oxygen_saturation: null, temperature: null, weight_kg: null, height_cm: null, recorded_by: 'Dr. Miguel Santos',
    })))
    vi.mocked(clinicalResultsService.list).mockResolvedValue({ items: [result('r1', 'Vitamina D')], total: 1 })
    renderHome()
    const card = await screen.findByRole('region', { name: 'Resultados recentes' })
    const heart = await within(card).findByRole('link', { name: /Frequência cardíaca/ })
    expect(heart).toHaveTextContent('Frequência cardíaca: 72 bpm')
    expect(heart).toHaveAttribute('href', '/patient/saude')
    expect(vi.mocked(clinicalResultsService.list).mock.calls[0]).toEqual(expect.arrayContaining([1, 3]))
  })

  it('does not show health warning chips beside the greeting', async () => {
    vi.mocked(clinicalHistoryService.list).mockResolvedValue([
      history('h1', { name: 'Hipotiroidismo', condition_status: 'active' }),
      history('h2', { name: 'Apendicite', condition_status: 'resolved' }),
      history('h3', { category: 'allergy', name: 'Penicilina', severity: 'severe' }),
      history('h4', { category: 'procedure', name: 'Apendicectomia' }),
    ])
    renderHome()
    expect((await screen.findAllByRole('link', { name: 'Marcar consulta' })).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Marcar consulta' })[0]).toHaveAttribute('href', '/patient/consultas/marcar')
    expect(screen.queryByRole('region', { name: 'O meu resumo de saúde' })).not.toBeInTheDocument()
    expect(screen.queryByText('Penicilina')).not.toBeInTheDocument()
    expect(screen.queryByText('Hipotiroidismo')).not.toBeInTheDocument()
  })

  it('shows only the active medication in Tratamento', async () => {
    vi.mocked(medicationsService.list).mockResolvedValue({
      items: [medication('m1', 'Vitamina D'), medication('m2', 'Amoxicilina', 'completed')],
      total: 2,
    })
    renderHome()
    const card = await screen.findByRole('region', { name: 'Tratamento' })
    expect(await within(card).findByText('Vitamina D')).toBeInTheDocument()
    expect(within(card).getByText('1000 UI · 1 vez por dia')).toBeInTheDocument()
    expect(card).not.toHaveTextContent('Amoxicilina')
  })

  it('shows three real percentage rings: analyses in range, confirmed appointments and SpO₂', async () => {
    const byPatient = { ...appointment('a1', 2, 'scheduled'), patient_confirmed_at: '2026-10-10T10:00:00Z' }
    vi.mocked(appointmentsService.list).mockResolvedValue([byPatient, appointment('a2', 3, 'confirmed'), appointment('a3', 4, 'scheduled')])
    vi.mocked(clinicalResultsService.list).mockResolvedValue({
      items: [
        { ...result('r1', 'Vitamina D'), flag: 'low' },
        { ...result('r2', 'Glicemia'), value: '88', reference_range: '70 – 110', flag: null },
        { ...result('r3', 'Vitamina D'), flag: null }, // older value of the same analysis: ignored
      ],
      total: 3,
    })
    vi.mocked(vitalSignsService.list).mockResolvedValue([
      { id: 'v1', measured_at: '2026-11-01T10:00:00Z', heart_rate: 70, systolic: null, diastolic: null, oxygen_saturation: 97, temperature: null, weight_kg: null, height_cm: null, recorded_by: 'Enf. Ana' },
    ])
    renderHome()
    const card = await screen.findByRole('region', { name: 'A minha atividade' })
    expect(await within(card).findByRole('link', { name: 'Análises normais: 50% (1 de 2)' })).toHaveAttribute('href', '/patient/resultados')
    expect(within(card).getByRole('link', { name: 'Consultas confirmadas: 67% (2 de 3)' })).toHaveAttribute('href', '/patient/consultas')
    expect(await within(card).findByRole('link', { name: 'Saturação de O₂: 97% (Última medição)' })).toHaveAttribute('href', '/patient/saude')
  })

  it('shows a dash, not a made-up number, when there is nothing to measure', async () => {
    renderHome()
    const card = await screen.findByRole('region', { name: 'A minha atividade' })
    expect(await within(card).findByRole('link', { name: 'Análises normais: Sem análises' })).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Consultas confirmadas: Sem consultas' })).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Saturação de O₂: Sem medições' })).toBeInTheDocument()
    expect(within(card).getAllByText('—')).toHaveLength(3)
  })

  it('shows a retryable error when appointments fail to load', async () => {
    vi.mocked(appointmentsService.list).mockRejectedValue(new Error('boom'))
    renderHome()
    expect(await screen.findByRole('button', { name: /tentar/i })).toBeInTheDocument()
  })
})

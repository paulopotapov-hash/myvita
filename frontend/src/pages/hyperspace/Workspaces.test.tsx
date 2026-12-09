import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PatientChartRoute } from './ChartWorkspace'
import { EncounterWorkspace } from './EncounterWorkspace'
import { ApiError, NetworkError } from '../../lib/apiClient'
import { appointmentsService } from '../../services/appointments'
import { authService } from '../../services/auth'
import { clinicalHistoryService } from '../../services/clinicalHistory'
import { clinicalResultsService } from '../../services/clinicalResults'
import { documentsService } from '../../services/documents'
import { medicalRecordDraftsService, medicalRecordsService } from '../../services/medicalRecords'
import { medicationsService } from '../../services/medications'
import { patientPhotosService } from '../../services/patientPhotos'
import { patientsService } from '../../services/patients'
import type { AppointmentPublic, ClinicalHistoryStaffView, MedicalRecordDraft, MedicalRecordPublic, PatientPublic, StaffRole } from '../../types/api'

vi.mock('../../services/auth')
vi.mock('../../services/patients')
vi.mock('../../services/appointments')
vi.mock('../../services/clinicalHistory')
vi.mock('../../services/clinicalResults')
vi.mock('../../services/documents')
vi.mock('../../services/medicalRecords')
vi.mock('../../services/medications')
vi.mock('../../services/patientPhotos')
// The legacy administrative page is covered by its own tests; here it is only a marker.
vi.mock('../staff/PatientDetailPage', () => ({ PatientDetailPage: () => <h1>Ficha administrativa</h1>, PatientUpdateForm: () => null }))

function patient(id: string, name: string): PatientPublic {
  return {
    id, clinic_id: 'c1', full_name: name, birth_date: '1991-04-12', phone: null,
    address: { street: null, postal_code: null, locality: null },
    identifiers: { nif: null, niss: null, national_health_number: null }, is_active: true,
  }
}

const allergy: ClinicalHistoryStaffView = {
  view: 'staff', id: 'h1', category: 'allergy', origin: 'professional', confirmed: true, confirmed_at: null, confirmed_by_name: null, version: 1,
  created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-01T10:00:00Z', created_by_name: 'Dr.', hidden: false, hidden_at: null, hidden_reason: null, hidden_by_name: null,
  name: 'Penicilina', condition_status: null, onset: null, resolved: null, occurred: null, location: null, reaction: 'Urticária', severity: 'severe', note_text: null,
}

const appointment: AppointmentPublic = {
  view: 'staff', id: 'a1', clinic_id: 'c1', patient_id: 'p1', staff_id: 's1', scheduled_at: '2026-11-13T09:00:00Z', duration_minutes: 30,
  status: 'confirmed', reason: 'Controlo da tensão', staff_name: 'Dr. Miguel Santos', patient_name: 'Ana Ferreira',
}

const savedRecord: MedicalRecordPublic = {
  view: 'staff', id: 'r9', clinic_id: 'c1', patient_id: 'p1', author_staff_id: 's1', author_name: 'Dr. Miguel Santos', title: 'Consulta de controlo', content: 'TA 128/82.',
  visibility: 'internal', visibility_changed_at: null, visibility_changed_by_name: null, version: 1, created_at: '2026-11-13T09:30:00Z', updated_at: '2026-11-13T09:30:00Z',
}

function draftRow(overrides: Partial<MedicalRecordDraft> = {}): MedicalRecordDraft {
  return { id: 'd1', patient_id: 'p1', appointment_id: null, title: '', content: '', version: 1, created_at: '2026-11-13T09:00:00Z', updated_at: '2026-11-13T09:00:00Z', ...overrides }
}

const LONG = { timeout: 4000 }

function setRole(staffRole: StaffRole) {
  vi.mocked(authService.me).mockResolvedValue({ id: 'u1', email: 'd@x.pt', full_name: 'Dr. Miguel Santos', role: 'staff', clinic_id: 'c1', staff_role: staffRole, patient_id: null })
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/app/pacientes/:id" element={<PatientChartRoute />} />
          <Route path="/app/pacientes/:id/nota" element={<EncounterWorkspace />} />
          <Route path="/app/pacientes/:id/consulta/:appointmentId" element={<EncounterWorkspace />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  setRole('doctor')
  vi.mocked(patientsService.detail).mockImplementation(async (id: string) => patient(id, id === 'p1' ? 'Ana Ferreira' : 'Rui Costa'))
  vi.mocked(clinicalHistoryService.list).mockImplementation(async (id: string) => (id === 'p1' ? [allergy] : []))
  vi.mocked(medicationsService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(medicalRecordsService.list).mockResolvedValue([])
  vi.mocked(clinicalResultsService.list).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(documentsService.listForPatient).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(appointmentsService.listFiltered).mockImplementation(async (filters) => ({ items: filters.patientId === 'p1' ? [appointment] : [], total: filters.patientId === 'p1' ? 1 : 0 }))
  vi.mocked(appointmentsService.detail).mockResolvedValue(appointment)
  vi.mocked(medicalRecordDraftsService.open).mockResolvedValue(draftRow())
  vi.mocked(medicalRecordDraftsService.save).mockImplementation(async (id, title, content, version) => draftRow({ id, title, content, version: version + 1 }))
  vi.mocked(medicalRecordDraftsService.finalize).mockResolvedValue(savedRecord)
  vi.mocked(patientPhotosService.forPatient).mockResolvedValue({ approved: null, pending: null, can_review: false } as never)
})

describe('clinical chart workspace', () => {
  it('shows the header with name and age, the allergies in the summary and the selected appointment, without changing it', async () => {
    renderAt('/app/pacientes/p1?consulta=a1')
    const header = await screen.findByRole('region', { name: 'Paciente ativo' })
    expect(within(header).getByRole('heading', { name: 'Ana Ferreira' })).toBeInTheDocument()
    expect(within(header).getByText(/\d+ anos/)).toBeInTheDocument()
    // Allergies are in the summary (Saúde), no longer as chips in the header.
    expect(within(header).queryByText(/Penicilina/)).not.toBeInTheDocument()
    expect(await screen.findByText(/Penicilina \(grave\)/)).toBeInTheDocument()
    expect(await within(header).findByText(/Motivo: Controlo da tensão/)).toBeInTheDocument()
    expect(within(header).getByRole('link', { name: /Abrir consulta/ })).toHaveAttribute('href', '/app/pacientes/p1/consulta/a1')
    expect(appointmentsService.update).not.toHaveBeenCalled()
    // Scoped appointment list for this patient only (server-side filter).
    await waitFor(() => expect(vi.mocked(appointmentsService.listFiltered).mock.calls.some(([filters]) => filters.patientId === 'p1')).toBe(true))
  })

  it('opens on the summary, with one tab bar, and loads each section only when chosen', async () => {
    const user = userEvent.setup()
    renderAt('/app/pacientes/p1')
    await screen.findByRole('region', { name: 'Paciente ativo' })
    const tabs = screen.getByRole('tablist', { name: 'Secções da ficha' })
    expect(screen.getAllByRole('tablist')).toHaveLength(1)
    expect(within(tabs).getByRole('tab', { name: 'Resumo' })).toHaveAttribute('aria-selected', 'true')
    // The summary reads health first, then what happened lately, then personal data and identification.
    for (const heading of ['Dados pessoais', 'Dados identificativos', 'Saúde', 'Atividade recente']) {
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    }
    const order = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(order.filter((name) => ['Saúde', 'Atividade recente', 'Dados pessoais', 'Dados identificativos'].includes(name ?? '')))
      .toEqual(['Saúde', 'Atividade recente', 'Dados pessoais', 'Dados identificativos'])
    expect(screen.getByText('Data de nascimento')).toBeInTheDocument()
    expect(screen.getByText('Problemas ativos')).toBeInTheDocument()
    expect(documentsService.listForPatient).toHaveBeenCalled() // the recent activity reads documents
    expect(clinicalResultsService.list).toHaveBeenCalled()
    await user.click(within(tabs).getByRole('tab', { name: 'Medicação' }))
    expect(within(tabs).getByRole('tab', { name: 'Medicação' })).toHaveAttribute('aria-selected', 'true')
    expect(within(tabs).getByRole('tab', { name: 'Resumo' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.queryByRole('heading', { name: 'Dados pessoais' })).not.toBeInTheDocument()
  })

  it("never shows the previous patient's data while the next chart loads", async () => {
    const first = renderAt('/app/pacientes/p1')
    await screen.findByRole('region', { name: 'Paciente ativo' })
    expect((await screen.findAllByText(/Penicilina/)).length).toBeGreaterThan(0)
    first.unmount()
    let release: (value: PatientPublic) => void = () => {}
    vi.mocked(patientsService.detail).mockImplementation((id: string) => (id === 'p2' ? new Promise((resolve) => { release = resolve }) : Promise.resolve(patient(id, 'Ana Ferreira'))))
    renderAt('/app/pacientes/p2')
    expect(await screen.findByText('A abrir a ficha…')).toBeInTheDocument()
    expect(screen.queryByText('Ana Ferreira')).not.toBeInTheDocument()
    expect(screen.queryByText(/Penicilina/)).not.toBeInTheDocument()
    release(patient('p2', 'Rui Costa'))
    expect(await screen.findByRole('heading', { name: 'Rui Costa' })).toBeInTheDocument()
    expect(await screen.findByText('Nenhuma registada')).toBeInTheDocument()
  })

  it('reports the backend refusal (no care assignment) instead of an empty chart', async () => {
    vi.mocked(patientsService.detail).mockRejectedValue(new ApiError(403, 'Sem acesso clínico a este paciente.', { detail: 'Sem acesso clínico a este paciente.' }))
    renderAt('/app/pacientes/p3')
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem acesso clínico a este paciente.')
  })

  it('keeps reception on the administrative page, without clinical requests', async () => {
    setRole('admin')
    renderAt('/app/pacientes/p1')
    expect(await screen.findByRole('heading', { name: 'Ficha administrativa' })).toBeInTheDocument()
    expect(clinicalHistoryService.list).not.toHaveBeenCalled()
    expect(medicalRecordsService.list).not.toHaveBeenCalled()
  })
})

describe('consultation workspace', () => {
  it('autosaves the draft on the server after a pause, keeps it across panels and finalizes it as an internal note', async () => {
    const user = userEvent.setup()
    renderAt('/app/pacientes/p1/consulta/a1')
    await user.type(await screen.findByLabelText('Título'), 'Consulta de controlo')
    await user.type(screen.getByLabelText('Conteúdo'), 'TA 128/82.')
    expect(medicalRecordDraftsService.open).toHaveBeenCalledWith('p1', 'a1')
    // One debounced save with the version it was based on, not one request per key.
    await waitFor(() => expect(medicalRecordDraftsService.save).toHaveBeenCalledWith('d1', 'Consulta de controlo', 'TA 128/82.', 1), LONG)
    expect(vi.mocked(medicalRecordDraftsService.save).mock.calls.length).toBeLessThanOrEqual(2)
    expect(await screen.findByText('Rascunho guardado')).toBeInTheDocument()
    // Consult medication and the timeline in the "Ver ficha" side sheet: the draft stays.
    await user.click(screen.getByRole('button', { name: 'Ver ficha' }))
    await user.click(screen.getByRole('tab', { name: 'Medicação' }))
    await user.click(screen.getByRole('tab', { name: 'Linha temporal' }))
    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.getByLabelText('Conteúdo')).toHaveValue('TA 128/82.')

    await user.click(screen.getByRole('button', { name: 'Rever nota' }))
    expect(screen.getByText('Nota interna: o paciente não a vê.')).toBeInTheDocument()
    expect(medicalRecordDraftsService.finalize).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Gravar nota' }))
    const version = vi.mocked(medicalRecordDraftsService.save).mock.calls.length + 1
    await waitFor(() => expect(medicalRecordDraftsService.finalize).toHaveBeenCalledWith('d1', version, { share: false, sign: false }))
    expect(await screen.findByText(/Nota gravada na ficha \(interna, por assinar, versão 1\)/)).toBeInTheDocument()
    // Nothing clinical in browser storage; saving a note does not complete the appointment.
    expect(JSON.stringify(window.localStorage) + JSON.stringify(window.sessionStorage)).not.toContain('TA 128/82')
    expect(appointmentsService.update).not.toHaveBeenCalled()
    expect(medicalRecordsService.create).not.toHaveBeenCalled()
  })

  it('resumes the draft the server already has', async () => {
    vi.mocked(medicalRecordDraftsService.open).mockResolvedValue(draftRow({ title: 'Em curso', content: 'Texto de ontem', version: 7 }))
    renderAt('/app/pacientes/p1/nota')
    expect(await screen.findByLabelText('Título')).toHaveValue('Em curso')
    expect(screen.getByLabelText('Conteúdo')).toHaveValue('Texto de ontem')
    expect(medicalRecordDraftsService.open).toHaveBeenCalledWith('p1', null)
    expect(medicalRecordDraftsService.save).not.toHaveBeenCalled()
  })

  it('never overwrites a newer version: a 409 stops autosave and offers the server copy', async () => {
    const user = userEvent.setup()
    vi.mocked(medicalRecordDraftsService.save).mockRejectedValue(new ApiError(409, 'O rascunho foi alterado noutra janela ou dispositivo.', { detail: 'O rascunho foi alterado noutra janela ou dispositivo.' }))
    renderAt('/app/pacientes/p1/nota')
    await user.type(await screen.findByLabelText('Conteúdo'), 'texto local')
    expect(await screen.findByRole('alert', {}, LONG)).toHaveTextContent('alterado noutra janela')
    const calls = vi.mocked(medicalRecordDraftsService.save).mock.calls.length
    await user.type(screen.getByLabelText('Conteúdo'), ' mais')
    await new Promise((resolve) => setTimeout(resolve, 1800))
    expect(vi.mocked(medicalRecordDraftsService.save).mock.calls.length).toBe(calls) // no blind retries
    vi.mocked(medicalRecordDraftsService.open).mockResolvedValue(draftRow({ content: 'texto do servidor', version: 4 }))
    await user.click(screen.getByRole('button', { name: 'Carregar a versão guardada no servidor' }))
    await waitFor(() => expect(screen.getByLabelText('Conteúdo')).toHaveValue('texto do servidor'))
  }, 15000)

  it('keeps the text after a network failure and saves it when the connection returns', async () => {
    const user = userEvent.setup()
    vi.mocked(medicalRecordDraftsService.save).mockRejectedValueOnce(new NetworkError())
    renderAt('/app/pacientes/p1/nota')
    await user.type(await screen.findByLabelText('Conteúdo'), 'não se perde')
    expect(await screen.findByRole('alert', {}, LONG)).toHaveTextContent('Sem ligação')
    expect(screen.getByLabelText('Conteúdo')).toHaveValue('não se perde')
    // Automatic retry with the same base version (nothing was saved in between).
    await waitFor(() => expect(vi.mocked(medicalRecordDraftsService.save).mock.calls.length).toBe(2), { timeout: 8000 })
    expect(vi.mocked(medicalRecordDraftsService.save).mock.calls[1]).toEqual(['d1', '', 'não se perde', 1])
    expect(await screen.findByText('Rascunho guardado')).toBeInTheDocument()
  }, 15000)

  it('validates before review and keeps the text when the backend refuses the save', async () => {
    const user = userEvent.setup()
    vi.mocked(medicalRecordDraftsService.finalize).mockRejectedValue(new ApiError(403, 'Sem acesso clínico a este paciente.', { detail: 'Sem acesso clínico a este paciente.' }))
    renderAt('/app/pacientes/p1/nota')
    await user.click(await screen.findByRole('button', { name: 'Rever nota' }))
    expect(screen.getByText('Indica um título.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Título'), 'Nota')
    await user.type(screen.getByLabelText('Conteúdo'), 'Texto importante')
    await user.click(screen.getByRole('button', { name: 'Rever nota' }))
    await user.click(screen.getByRole('button', { name: 'Gravar nota' }))
    expect(await screen.findByText('Sem acesso clínico a este paciente.')).toBeInTheDocument()
    expect(screen.queryByText(/Nota gravada/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Voltar a editar' }))
    expect(screen.getByLabelText('Conteúdo')).toHaveValue('Texto importante')
  })

  it('shares with MyChart and signs only when explicitly ticked', async () => {
    const user = userEvent.setup()
    vi.mocked(medicalRecordDraftsService.finalize).mockResolvedValue({ ...savedRecord, visibility: 'shared', status: 'signed' })
    renderAt('/app/pacientes/p1/nota')
    await user.type(await screen.findByLabelText('Título'), 'Resumo')
    await user.type(screen.getByLabelText('Conteúdo'), 'Plano partilhado')
    await user.click(screen.getByRole('checkbox', { name: /Partilhar esta nota com o paciente/ }))
    await user.click(screen.getByRole('checkbox', { name: /Assinar ao gravar/ }))
    await user.click(screen.getByRole('button', { name: 'Rever nota' }))
    expect(screen.getByText('Esta nota vai ficar visível para o paciente no MyChart.')).toBeInTheDocument()
    expect(screen.getByText(/deixa de poder ser editada/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Assinar e gravar nota' }))
    await waitFor(() => expect(medicalRecordDraftsService.finalize).toHaveBeenCalledWith('d1', expect.any(Number), { share: true, sign: true }))
    expect(await screen.findByText(/partilhada com o paciente, assinada/)).toBeInTheDocument()
  })

  it('completes the appointment only through the explicit action', async () => {
    const user = userEvent.setup()
    vi.mocked(appointmentsService.update).mockResolvedValue({ ...appointment, status: 'completed' })
    renderAt('/app/pacientes/p1/consulta/a1')
    await user.click(await screen.findByRole('button', { name: 'Marcar consulta como concluída' }))
    await waitFor(() => expect(appointmentsService.update).toHaveBeenCalledWith('a1', { status: 'completed' }))
    expect(await screen.findByText('Consulta marcada como concluída.')).toBeInTheDocument()
  })

  it('refuses an appointment that belongs to another patient', async () => {
    vi.mocked(appointmentsService.detail).mockResolvedValue({ ...appointment, patient_id: 'p2' })
    renderAt('/app/pacientes/p1/consulta/a1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta consulta não pertence a este paciente.')
  })
})

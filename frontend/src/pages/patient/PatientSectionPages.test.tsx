import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HealthSummaryPage } from './HealthSummaryPage'
import { PatientConsentsPage } from './PatientConsentsPage'
import { PatientDocumentsPage } from './PatientDocumentsPage'
import { PatientMedicationPage } from './PatientMedicationPage'

// One page per section of the patient area: each page has its own title and
// shows only the patient's own data, without the staff-only controls.

const h = vi.hoisted(() => ({
  session: { role: 'patient', staff_role: null, patient_id: 'patient-1' as string | null },
  grantMutate: vi.fn(),
  revokeMutate: vi.fn(),
  requested: [] as string[],
  appointments: [] as unknown[],
  medications: [] as unknown[],
  results: [] as unknown[],
  history: [] as unknown[],
  historyMutate: vi.fn(),
  medicationCreate: vi.fn(),
  vitals: [] as unknown[],
}))

vi.mock('../../hooks/useClinicalHistory', () => ({
  useClinicalHistory: (patientId: string) => {
    h.requested.push(`history:${patientId}`)
    return { data: h.history, isLoading: false, isError: false, refetch: vi.fn() }
  },
  useClinicalHistoryAction: () => ({ mutate: h.historyMutate, isPending: false }),
}))

vi.mock('../../hooks/useSession', () => ({
  useSession: () => ({ user: { id: 'user-1', email: 'ana@example.pt', full_name: 'Ana Silva', clinic_id: 'clinic-1', ...h.session } }),
}))

vi.mock('../../hooks/useClinicData', () => ({
  useAppointments: () => ({ data: h.appointments, isLoading: false, isError: false, refetch: vi.fn() }),
  usePatient: () => ({
    data: { id: 'patient-1', full_name: 'Ana Silva', birth_date: '1991-04-12', identifiers: { nif: null, niss: null, national_health_number: '••••••789' } },
  }),
}))

vi.mock('../../hooks/useOwnClinicName', () => ({ useOwnClinicName: () => 'Clínica Exemplo' }))

vi.mock('../../hooks/useVitalSigns', () => ({
  useVitalSigns: () => ({ data: h.vitals, isLoading: false, isError: false, refetch: vi.fn() }),
  useRecordVitalSigns: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('../../hooks/useClinicalData', () => ({
  useMedications: (patientId: string) => {
    h.requested.push(`medications:${patientId}`)
    return { data: { items: h.medications, total: h.medications.length }, isLoading: false, isError: false, refetch: vi.fn() }
  },
  useCreateMedication: () => ({ mutate: h.medicationCreate, isPending: false }),
  useUpdateMedication: () => ({ mutate: vi.fn(), isPending: false }),
  useDeactivateMedication: () => ({ mutate: vi.fn(), isPending: false }),
  useMedicationAction: () => ({ mutate: vi.fn(), isPending: false }),
  useMedicalRecords: (patientId: string) => {
    h.requested.push(`records:${patientId}`)
    return { data: [], isLoading: false, isError: false, refetch: vi.fn() }
  },
  useMedicalRecordRevisions: () => ({ data: [], isLoading: false }),
  useCreateMedicalRecord: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateMedicalRecord: () => ({ mutate: vi.fn(), isPending: false }),
  useChangeRecordVisibility: () => ({ mutate: vi.fn(), isPending: false }),
  useMedicalRecord: () => ({ data: undefined, isLoading: false, isError: false, error: null }),
}))

vi.mock('../../hooks/useClinicalResults', () => ({
  useClinicalResults: () => ({ data: { items: h.results, total: h.results.length }, isLoading: false, isError: false, refetch: vi.fn() }),
}))

vi.mock('../../hooks/useDocuments', () => ({
  usePatientDocuments: (patientId: string) => {
    h.requested.push(`documents:${patientId}`)
    return { data: { items: [], total: 0 }, isLoading: false, isError: false, refetch: vi.fn() }
  },
  useUploadDocument: () => ({ mutate: vi.fn(), isPending: false }),
  useDownloadDocument: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('../../services/medications', () => ({
  medicationsService: {
    prescription: vi.fn(async () => ({ blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }), filename: null })),
    downloadPrescription: vi.fn(),
  },
}))
vi.mock('../../hooks/useConsents', () => ({
  usePatientConsents: (patientId: string) => {
    h.requested.push(`consents:${patientId}`)
    return {
      data: [{
        view: 'patient', id: 'consent-1', consent_type: 'treatment', purpose: 'Cuidados clínicos', status: 'granted',
        granted_at: '2026-09-24T10:00:00Z', revoked_at: null, created_at: '2026-09-24T10:00:00Z', updated_at: '2026-09-24T10:00:00Z',
      }],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }
  },
  useGrantConsent: () => ({ mutateAsync: h.grantMutate, isPending: false }),
  useRevokeConsent: () => ({ mutateAsync: h.revokeMutate, isPending: false }),
}))

function renderAt(element: React.ReactElement, path = '/patient') {
  return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}>{element}</MemoryRouter></QueryClientProvider>)
}

const medication = (id: string, name: string, status: 'active' | 'completed', canEdit = false) => ({
  view: 'patient', id, name, dosage: '500 mg', route: null, frequency: '8/8h', instructions: null, status,
  origin: canEdit ? 'patient_declared' : 'professional', confirmed: !canEdit, can_edit: canEdit,
  start_date: '2026-09-01', end_date: status === 'active' ? null : '2026-09-10', created_at: '2026-09-01T10:00:00Z', updated_at: '2026-09-01T10:00:00Z',
})

beforeEach(() => {
  h.session = { role: 'patient', staff_role: null, patient_id: 'patient-1' }
  h.grantMutate.mockReset()
  h.revokeMutate.mockReset()
  h.requested = []
  h.appointments = []
  h.medications = []
  h.results = []
  h.history = []
  h.vitals = []
  h.historyMutate.mockReset()
  h.medicationCreate.mockReset()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('Os meus consentimentos', () => {
  it('shows the consents as switches, grouped, and records each change', async () => {
    const user = userEvent.setup()
    h.grantMutate.mockResolvedValue({})
    h.revokeMutate.mockResolvedValue({})
    renderAt(<PatientConsentsPage />, '/patient/consentimentos')
    expect(screen.getByRole('heading', { level: 1, name: 'Os meus consentimentos' })).toBeInTheDocument()
    expect(h.requested).toContain('consents:patient-1')
    // No free-text form: the clinic defines each purpose.
    expect(screen.queryByLabelText('Finalidade')).not.toBeInTheDocument()
    const required = screen.getByRole('region', { name: 'Necessários para seres acompanhado' })
    const optional = screen.getByRole('region', { name: 'Opcionais' })
    const care = within(required).getByRole('switch', { name: 'Cuidados de saúde' })
    expect(care).toHaveAttribute('aria-checked', 'true')
    expect(within(required).getByRole('switch', { name: 'Dados de saúde' })).toHaveAttribute('aria-checked', 'false')

    // Turning on records a consent with the purpose the clinic defined.
    await user.click(within(optional).getByRole('switch', { name: 'Lembretes e mensagens' }))
    expect(h.grantMutate).toHaveBeenCalledWith({ consent_type: 'communications', purpose: 'Lembretes de consultas e mensagens da equipa clínica' })

    // Turning off one the care depends on asks first, and revokes only after confirming.
    await user.click(care)
    const dialog = screen.getByRole('alertdialog', { name: 'Desligar "Cuidados de saúde"?' })
    expect(dialog).toHaveTextContent('histórico')
    expect(h.revokeMutate).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Desligar' }))
    expect(h.revokeMutate).toHaveBeenCalledWith('consent-1')
    expect(await screen.findByRole('status')).toHaveTextContent('Cuidados de saúde: desligado.')

    // The history keeps every record.
    expect(screen.getByText('Histórico (1 registo)')).toBeInTheDocument()
  })

  it('shows an error instead of content when the session has no patient identity', () => {
    h.session = { role: 'patient', staff_role: null, patient_id: null }
    renderAt(<PatientConsentsPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Os meus consentimentos' })).toBeInTheDocument()
    expect(screen.getByText('A sessão não contém uma identidade de paciente válida.')).toBeInTheDocument()
    expect(h.requested).toEqual([])
  })
})

describe('Os meus documentos', () => {
  it('lists the patient documents without upload controls or tabs', () => {
    renderAt(<PatientDocumentsPage />, '/patient/documentos')
    expect(screen.getByRole('heading', { level: 1, name: 'Os meus documentos' })).toBeInTheDocument()
    expect(h.requested).toContain('documents:patient-1')
    expect(screen.queryByRole('form', { name: 'Carregar documento' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })
})

describe('As minhas prescrições', () => {
  it("lets the patient declare medication, change only their unconfirmed declarations and never a professional's", async () => {
    h.medications = [medication('m1', 'Paracetamol', 'active'), medication('m2', 'Ibuprofeno', 'active', true)]
    const user = userEvent.setup()
    URL.createObjectURL = vi.fn(() => 'blob:prescricao')
    URL.revokeObjectURL = vi.fn()
    renderAt(<PatientMedicationPage />, '/patient/prescricoes')
    expect(screen.getByRole('heading', { level: 1, name: 'As minhas prescrições' })).toBeInTheDocument()

    // A prescription can only be read, with its formal document; a declaration has none.
    const prescribed = screen.getByText(/Paracetamol/).closest('li') as HTMLElement
    expect(prescribed).not.toHaveTextContent('Declarado pelo paciente')
    expect(within(prescribed).getAllByRole('button').map((button) => button.textContent)).toEqual(['Ver prescrição'])
    await user.click(within(prescribed).getByRole('button', { name: 'Ver prescrição' }))
    const sheet = screen.getByRole('dialog', { name: 'Prescrição: Paracetamol' })
    expect(await within(sheet).findByTitle('Prescrição: Paracetamol')).toHaveAttribute('src', 'blob:prescricao#navpanes=0&view=FitH')
    expect(within(sheet).getByRole('button', { name: 'Transferir' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Fechar' }))

    const declared = screen.getByText(/Ibuprofeno/).closest('li') as HTMLElement
    expect(declared).toHaveTextContent('Declarado pelo paciente')
    expect(within(declared).queryByRole('button', { name: 'Ver prescrição' })).not.toBeInTheDocument()
    expect(within(declared).getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(within(declared).getByRole('button', { name: 'Apagar' })).toBeInTheDocument()

    // The dose is optional in a declaration; professional-only controls never appear.
    await user.click(screen.getByRole('button', { name: 'Nova declaração' }))
    await user.type(screen.getByLabelText('Medicamento'), 'Vitamina D')
    await user.click(screen.getByRole('button', { name: 'Declarar medicação' }))
    // Dose and start date are optional in a declaration.
    expect(h.medicationCreate).toHaveBeenLastCalledWith({ name: 'Vitamina D' }, expect.any(Object))

    // A partial start date keeps its precision: "2020" stays "2020".
    await user.clear(screen.getByLabelText('Medicamento'))
    await user.type(screen.getByLabelText('Medicamento'), 'Ómega 3')
    await user.type(screen.getByLabelText('Data de início: ano'), '2020')
    await user.click(screen.getByRole('button', { name: 'Declarar medicação' }))
    expect(h.medicationCreate).toHaveBeenLastCalledWith({ name: 'Ómega 3', start_date: '2020' }, expect.any(Object))
    for (const name of ['Confirmar', 'Concluir', 'Descontinuar', 'Ocultar ao paciente']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })
})

describe('Ficha clínica', () => {
  const vital = (id: string, day: string, heart: number, extra: Record<string, number | null> = {}) => ({
    id, measured_at: `${day}T09:30:00Z`, heart_rate: heart, systolic: null, diastolic: null, oxygen_saturation: null,
    temperature: null, weight_kg: null, height_cm: null, recorded_by: 'Dr. Miguel Santos', ...extra,
  })

  it('shows the record as one sheet: identification, vital signs, problems, allergies, prescriptions, vaccines', () => {
    h.medications = [
      { ...medication('m1', 'Levotiroxina', 'active'), dosage: '75 mcg', frequency: '1 vez por dia', prescribed_by: 'Dr. Miguel Santos' },
      medication('m2', 'Amoxicilina', 'completed'),
    ]
    h.history = [
      { view: 'patient', id: 'a1', category: 'allergy', name: 'Penicilina', severity: 'severe', reaction: 'Urticária', confirmed: true, can_edit: false, version: 1 },
      { view: 'patient', id: 'c1', category: 'condition', name: 'Asma', condition_status: 'active', onset: '2010-03', confirmed: false, can_edit: true, version: 1 },
      { view: 'patient', id: 'i1', category: 'immunization', name: 'Tétano', occurred: '2021-06-02', confirmed: true, can_edit: false, version: 1 },
    ]
    h.vitals = [
      vital('v2', '2026-11-30', 74, { systolic: 117, diastolic: 76, weight_kg: 61.6, height_cm: 165, temperature: 36.5 }),
      vital('v1', '2026-10-30', 82),
    ]
    renderAt(<HealthSummaryPage />, '/patient/saude')

    expect(screen.getByRole('heading', { level: 1, name: 'Ficha clínica' })).toBeInTheDocument()
    const sheet = screen.getByRole('article', { name: 'Ficha clínica' })
    expect(sheet).toHaveTextContent('Ana Silva')
    expect(sheet).toHaveTextContent('12/04/1991')
    expect(sheet).toHaveTextContent('N.º de utente••••••789')
    expect(sheet).toHaveTextContent('Clínica Exemplo')

    const vitals = within(sheet).getByRole('region', { name: 'Sinais vitais' })
    expect(within(vitals).getByRole('figure')).toHaveTextContent('74 bpm')
    expect(vitals).toHaveTextContent('82, 74 bpm, da mais antiga para a mais recente')
    expect(vitals).toHaveTextContent('117/76 mmHg')
    expect(vitals).toHaveTextContent('36,5 °C')
    expect(vitals).toHaveTextContent('IMC 22,6')

    const problems = within(sheet).getByRole('region', { name: 'Problemas de saúde' })
    expect(problems).toHaveTextContent('AsmaAtivaDeclarado')
    expect(problems).toHaveTextContent('Desde março 2010')
    expect(within(sheet).getByRole('region', { name: 'Alergias' })).toHaveTextContent('PenicilinaGraveUrticária')
    expect(within(sheet).getByRole('region', { name: 'Vacinas' })).toHaveTextContent('Tétano')

    const prescriptions = within(sheet).getByRole('region', { name: 'Medicação e prescrições' })
    const current = within(prescriptions).getByRole('table', { name: 'Medicação atual' })
    expect(within(current).getByRole('row', { name: /Levotiroxina/ })).toHaveTextContent('75 mcg1 vez por dia01/09/2026Dr. Miguel Santos')
    expect(current).not.toHaveTextContent('Amoxicilina')
    expect(prescriptions).toHaveTextContent('Medicação anterior (1)')

    // Declaring or correcting is one step away, not repeated on the sheet; shared notes stay below.
    expect(screen.getByText('Declarar ou corrigir informação')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registar medição' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Registos clínicos' })).toBeInTheDocument()
    expect(h.requested).toContain('records:patient-1')
  })

  it('says so when there is nothing recorded', () => {
    renderAt(<HealthSummaryPage />, '/patient/saude')
    expect(screen.getByText('Ainda não há medições registadas.')).toBeInTheDocument()
    expect(screen.getByText('Sem medicação ativa.')).toBeInTheDocument()
    expect(screen.getByText('Sem alergias conhecidas.')).toBeInTheDocument()
  })
})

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
  useGrantConsent: () => ({ mutate: h.grantMutate, isPending: false }),
  useRevokeConsent: () => ({ mutate: h.revokeMutate, isPending: false }),
}))

function renderAt(element: React.ReactElement, path = '/patient') {
  return render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>)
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
  h.historyMutate.mockReset()
  h.medicationCreate.mockReset()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('Os meus consentimentos', () => {
  it('lets the patient grant and revoke their own consents (real payload shape)', async () => {
    const user = userEvent.setup()
    renderAt(<PatientConsentsPage />, '/patient/consentimentos')
    expect(screen.getByRole('heading', { level: 1, name: 'Os meus consentimentos' })).toBeInTheDocument()
    expect(h.requested).toContain('consents:patient-1')

    await user.type(screen.getByLabelText('Finalidade'), 'Partilha assistencial')
    await user.click(screen.getByRole('button', { name: 'Conceder' }))
    expect(h.grantMutate).toHaveBeenCalledWith(
      { consent_type: 'treatment', purpose: 'Partilha assistencial' },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    )

    await user.click(screen.getByRole('button', { name: 'Revogar' }))
    expect(screen.getByRole('alertdialog', { name: 'Revogar consentimento?' })).toHaveTextContent('histórico')
    expect(h.revokeMutate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirmar revogação' }))
    expect(h.revokeMutate).toHaveBeenCalledWith('consent-1', expect.objectContaining({ onSuccess: expect.any(Function) }))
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

describe('A minha medicação', () => {
  it("lets the patient declare medication, change only their unconfirmed declarations and never a professional's", async () => {
    h.medications = [medication('m1', 'Paracetamol', 'active'), medication('m2', 'Ibuprofeno', 'active', true)]
    const user = userEvent.setup()
    renderAt(<PatientMedicationPage />, '/patient/medicacao')
    expect(screen.getByRole('heading', { level: 1, name: 'A minha medicação' })).toBeInTheDocument()

    const prescribed = screen.getByText(/Paracetamol/).closest('li') as HTMLElement
    expect(prescribed).not.toHaveTextContent('Declarado pelo paciente')
    expect(within(prescribed).queryByRole('button')).not.toBeInTheDocument()
    const declared = screen.getByText(/Ibuprofeno/).closest('li') as HTMLElement
    expect(declared).toHaveTextContent('Declarado pelo paciente')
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

describe('Resumo de saúde', () => {
  it('summarises medication, allergies, the next appointment and results, then the history by category and the shared records', () => {
    h.medications = [medication('m1', 'Paracetamol', 'active'), medication('m2', 'Amoxicilina', 'completed')]
    h.appointments = [
      { view: 'patient', id: 'a-past', staff_name: 'Dra. Rita Sousa', scheduled_at: '2020-01-01T10:00:00Z', duration_minutes: 30, status: 'scheduled', reason: null },
      { view: 'patient', id: 'a-next', staff_name: 'Dra. Rita Sousa', scheduled_at: '2099-01-01T10:00:00Z', duration_minutes: 30, status: 'confirmed', reason: null },
    ]
    h.results = [{
      view: 'patient', id: 'r1', category: 'laboratory', title: 'Hemograma', value: null, unit: null, reference_range: null, summary: null,
      result_date: '2026-09-20', document_id: null, author_name: 'Dra. Rita Sousa', released_at: '2026-09-21T10:00:00Z',
      corrects_result_id: null, superseded_by_result_id: null,
    }]
    h.history = [
      { view: 'patient', id: 'a1', category: 'allergy', name: 'Penicilina', severity: 'severe', confirmed: true, can_edit: false, version: 1 },
      { view: 'patient', id: 'c1', category: 'condition', name: 'Asma', condition_status: 'active', onset: '2010-03', confirmed: false, can_edit: true, version: 1 },
    ]
    renderAt(<HealthSummaryPage />, '/patient/saude')

    expect(screen.getByRole('heading', { level: 1, name: 'Resumo de saúde' })).toBeInTheDocument()
    const medicationCard = screen.getByRole('region', { name: 'Medicação atual' })
    expect(within(medicationCard).getByText('Paracetamol')).toBeInTheDocument()
    expect(medicationCard).not.toHaveTextContent('Amoxicilina')

    const appointmentCard = screen.getByRole('region', { name: 'Próxima consulta' })
    expect(within(appointmentCard).getByRole('link', { name: 'Ver detalhes' })).toHaveAttribute('href', '/patient/consultas/a-next')

    const resultsCard = screen.getByRole('region', { name: 'Últimos resultados' })
    expect(within(resultsCard).getByRole('link', { name: 'Hemograma' })).toHaveAttribute('href', '/patient/resultados?result=r1')

    const allergyCard = screen.getByRole('region', { name: 'Alergias conhecidas' })
    expect(allergyCard).toHaveTextContent('Penicilina · Grave')

    // Below: every category, in order, with the medication between procedures and allergies.
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings.slice(headings.indexOf('Doenças e problemas de saúde'))).toEqual([
      'Doenças e problemas de saúde', 'Cirurgias e procedimentos', 'Medicação', 'Alergias', 'Vacinas', 'Outras notas', 'Registos clínicos',
    ])
    const conditions = screen.getByRole('region', { name: 'Doenças e problemas de saúde' })
    expect(conditions).toHaveTextContent('Asma')
    expect(conditions).toHaveTextContent('Início março 2010')
    expect(conditions).toHaveTextContent('Declarado pelo paciente')
    expect(within(conditions).getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    const allergies = screen.getByRole('region', { name: 'Alergias' })
    expect(within(allergies).queryByText('Declarado pelo paciente')).not.toBeInTheDocument()
    expect(within(allergies).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ocultar ao paciente' })).not.toBeInTheDocument()

    expect(screen.getByRole('heading', { name: 'Registos clínicos' })).toBeInTheDocument()
    expect(h.requested).toContain('records:patient-1')
    expect(screen.queryByLabelText('Título do registo')).not.toBeInTheDocument()
  })

  it('says so when there is nothing to summarise', () => {
    renderAt(<HealthSummaryPage />, '/patient/saude')
    expect(screen.getByText('Sem medicação ativa.')).toBeInTheDocument()
    expect(screen.getByText('Sem consultas marcadas.')).toBeInTheDocument()
    expect(screen.getByText('Sem resultados disponíveis.')).toBeInTheDocument()
  })
})

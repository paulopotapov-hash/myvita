import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/apiClient'
import { AppointmentsPage } from './AppointmentsPage'

const { pageFilters, appointmentState, cancelMutate, createMutate, updateMutate, patientSearchQuery, sessionState, staffQueryEnabled, linkedDetail } = vi.hoisted(() => ({
  pageFilters: [] as unknown[],
  appointmentState: { rows: [] as Array<Record<string, unknown>> },
  sessionState: { patient: false },
  staffQueryEnabled: [] as Array<boolean | undefined>,
  linkedDetail: { requested: [] as Array<string | null>, data: undefined as unknown },
  cancelMutate: vi.fn(),
  createMutate: vi.fn(),
  updateMutate: vi.fn(),
  patientSearchQuery: vi.fn(),
}))

// The request panel has its own tests (AppointmentRequestsPanel.test.tsx).
vi.mock('../../components/AppointmentRequestsPanel', () => ({ AppointmentRequestsPanel: () => null }))
vi.mock('../../hooks/usePatientPhoto', () => ({ usePatientPhoto: () => ({ data: undefined }) }))
vi.mock('../../hooks/useHyperspace', () => ({ useAppointmentList: () => ({ data: undefined }) }))
vi.mock('../../hooks/useSession', () => ({
  useSession: () => ({
    user: sessionState.patient
      ? { id: 'patient-user-1', email: 'ana@example.pt', full_name: 'Ana', role: 'patient', clinic_id: 'clinic-1', staff_role: null, patient_id: 'patient-1' }
      : { id: 'doctor-1', email: 'doctor@example.pt', full_name: 'Doctor', role: 'staff', clinic_id: 'clinic-1', staff_role: 'doctor', patient_id: null },
  }),
}))

vi.mock('../../hooks/useClinicData', () => ({
  useAppointmentsPage: (_page: number, _size: number, filters?: unknown) => { pageFilters.push(filters); return ({ data: { items: appointmentState.rows, total: appointmentState.rows.length }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }) },
  usePatients: () => ({ data: [{ id: 'patient-1', full_name: 'Ana' }], isLoading: false, isError: false }),
  usePatientSearch: (...args: unknown[]) => patientSearchQuery(...args),
  useStaff: (enabled?: boolean) => {
    staffQueryEnabled.push(enabled)
    return { data: enabled === false ? undefined : [{ id: 'staff-1', full_name: 'Dr. Rui' }], isLoading: false, isError: false }
  },
  useAppointment: (id: string | null) => {
    linkedDetail.requested.push(id)
    return { data: id ? linkedDetail.data : undefined, isLoading: false, isError: false }
  },
  useCreateAppointment: () => ({ mutate: createMutate, isPending: false }),
  useUpdateAppointment: () => ({ mutate: updateMutate, isPending: false }),
  useCancelAppointment: () => ({ mutate: cancelMutate, isPending: false }),
}))

function renderPage(url = '/') {
  return render(<MemoryRouter initialEntries={[url]}><AppointmentsPage /></MemoryRouter>)
}

async function fillAndSubmit() {
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Nova consulta' }))
    await user.type(screen.getByRole('combobox', { name: 'Paciente' }), 'Ana')
  await user.click(screen.getByRole('option', { name: 'Ana' }))
  await user.click(screen.getByRole('combobox', { name: 'Profissional' }))
  await user.click(screen.getByRole('option', { name: 'Dr. Rui' }))
  fireEvent.change(screen.getByLabelText('Data e hora'), { target: { value: '2026-10-20T10:30' } })
  await user.type(screen.getByLabelText('Motivo (opcional)'), 'Consulta anual')
  await user.click(screen.getByRole('button', { name: 'Marcar consulta' }))
}

describe('AppointmentsPage clinical workflow', () => {
  it('opens on what comes next and keeps the past apart, like the patient page', async () => {
    const user = userEvent.setup()
    pageFilters.length = 0
    renderPage()
    const periods = screen.getByRole('group', { name: 'Período' })
    expect(within(periods).getAllByRole('button').map((button) => button.textContent)).toEqual(['Próximas', 'Hoje', 'Amanhã', 'Próximos 7 dias', 'Anteriores'])
    expect(within(periods).getByRole('button', { name: 'Próximas' })).toHaveAttribute('aria-pressed', 'true')
    expect(pageFilters.at(-1)).toMatchObject({ when: 'upcoming' })
    await user.click(within(periods).getByRole('button', { name: 'Anteriores' }))
    expect(pageFilters.at(-1)).toMatchObject({ when: 'past' })
    await user.click(within(periods).getByRole('button', { name: 'Hoje' }))
    expect(pageFilters.at(-1)).not.toHaveProperty('when')
  })

  beforeEach(() => {
    appointmentState.rows = []
    patientSearchQuery.mockImplementation((_search: string, page: number) => ({
      data: {
        items: page === 1
          ? [{ id: 'patient-1', full_name: 'Ana' }]
          : [{ id: 'patient-21', full_name: 'Paciente página 2' }],
        total: 21,
      },
      isLoading: false,
      isError: false,
      isFetching: false,
      error: null,
    }))
    createMutate.mockReset()
    updateMutate.mockReset()
    cancelMutate.mockReset()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('paginates patient search results and preserves the selected patient when changing pages', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Nova consulta' }))
    const search = screen.getByRole('combobox', { name: 'Paciente' })
    await user.type(search, 'Ana')
    await user.click(screen.getByRole('option', { name: 'Ana' }))
    expect(screen.getByText('Paciente selecionado: Ana')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Seguinte' }))
    expect(patientSearchQuery).toHaveBeenLastCalledWith('Ana', 2, 10)
    await user.click(search)
    expect(screen.getByRole('option', { name: 'Ana', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Paciente página 2' })).toBeInTheDocument()
  })

  it('filters appointments by status using a custom keyboard-operated dropdown', async () => {
    appointmentState.rows = [
      { id: 'a1', patient_id: 'patient-1', staff_id: 'staff-1', scheduled_at: '2026-10-20T10:30:00Z', status: 'scheduled', reason: 'Agendada visível' },
      { id: 'a2', patient_id: 'patient-1', staff_id: 'staff-1', scheduled_at: '2026-10-20T11:30:00Z', status: 'cancelled', reason: 'Cancelada visível' },
    ]
    const user = userEvent.setup()
    const { container } = renderPage()
    expect(container.querySelector('select')).toBeNull()
    await user.click(screen.getByRole('combobox', { name: 'Filtrar consultas por estado' }))
    await user.keyboard('{End}{ArrowUp}{Enter}')
    expect(screen.getByText('Cancelada visível')).toBeInTheDocument()
    expect(screen.queryByText('Agendada visível')).not.toBeInTheDocument()
  })

  it('searches and selects a patient with the keyboard, without submitting the form on Enter', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Nova consulta' }))
    const patient = screen.getByRole('combobox', { name: 'Paciente' })
    await user.type(patient, 'Ana')
    expect(patientSearchQuery).toHaveBeenLastCalledWith('Ana', 1, 10)
    await user.keyboard('{Enter}')
    expect(screen.getByText('Paciente selecionado: Ana')).toBeInTheDocument()
    expect(patient).toHaveValue('Ana')
    expect(patient).toHaveAttribute('aria-expanded', 'false')
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('submits the exact appointment create contract including duration and ISO time', async () => {
    await fillAndSubmit()
    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        patient_id: 'patient-1',
        staff_id: 'staff-1',
        duration_minutes: 30,
        reason: 'Consulta anual',
        scheduled_at: '2026-10-20T09:30:00.000Z',
      }),
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    )
  })

  it('exposes only the status actions allowed for each backend state', async () => {
    appointmentState.rows = [{
      id: 'appointment-1', clinic_id: 'clinic-1', patient_id: 'patient-1', staff_id: 'staff-1',
      scheduled_at: '2026-10-20T10:30:00Z', duration_minutes: 30, status: 'scheduled', reason: null,
    }]
    const user = userEvent.setup()
    const rendered = renderPage()
    await user.click(screen.getByRole('button', { name: 'Detalhes' }))
    expect(screen.getByRole('button', { name: 'Cancelar consulta' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Concluir' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar falta' })).not.toBeInTheDocument()

    appointmentState.rows[0].status = 'confirmed'
    rendered.rerender(<MemoryRouter><AppointmentsPage /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: 'Detalhes' }))
    expect(screen.getByRole('button', { name: 'Cancelar consulta' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Concluir' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar falta' })).toBeInTheDocument()
  })

  it('sends the explicit backend status transition after confirmation', async () => {
    appointmentState.rows = [{
      id: 'appointment-1', clinic_id: 'clinic-1', patient_id: 'patient-1', staff_id: 'staff-1',
      scheduled_at: '2026-10-20T10:30:00Z', duration_minutes: 30, status: 'scheduled', reason: null,
    }]
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Detalhes' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    const confirmation = screen.getByRole('alertdialog', { name: 'Confirmar consulta' })
    await user.click(within(confirmation).getByRole('button', { name: 'Confirmar' }))
    expect(updateMutate).toHaveBeenCalledWith(
      { id: 'appointment-1', payload: { status: 'confirmed' } },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    )
  })

  it('shows a backend 409 conflict instead of swallowing it', async () => {
    await fillAndSubmit()
    const options = createMutate.mock.calls.at(-1)?.[1] as
      | { onError: (error: unknown) => void }
      | undefined
    expect(options).toBeDefined()
    act(() => {
      options?.onError(
        new ApiError(409, 'Já existe uma consulta sobreposta.', {
          detail: 'Já existe uma consulta sobreposta.',
        }),
      )
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe uma consulta sobreposta.')
  })

  it('updates and explicitly cancels an existing appointment', async () => {
    appointmentState.rows = [{
      id: 'appointment-1', clinic_id: 'clinic-1', patient_id: 'patient-1', staff_id: 'staff-1',
      scheduled_at: '2026-10-20T10:30:00Z', duration_minutes: 30, status: 'scheduled', reason: 'Consulta anual',
    }]
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Detalhes' }))
    const dialog = screen.getByRole('dialog')
    const duration = dialog.querySelector<HTMLInputElement>('input[type="number"]')
    expect(duration).not.toBeNull()
    await user.clear(duration!)
    await user.type(duration!, '45')
    await user.click(screen.getByRole('button', { name: 'Guardar alterações' }))
    expect(updateMutate).toHaveBeenCalledWith(
      {
        id: 'appointment-1',
        payload: {
          scheduled_at: new Date('2026-10-20T10:30:00Z').toISOString(),
          duration_minutes: 45,
          reason: 'Consulta anual',
        },
      },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    )

    await user.click(screen.getByRole('button', { name: 'Cancelar consulta' }))
    const cancelDialog = screen.getByRole('alertdialog', { name: 'Cancelar consulta' })
    await user.click(within(cancelDialog).getByRole('button', { name: 'Cancelar consulta' }))
    expect(cancelMutate).toHaveBeenCalledWith(
      'appointment-1',
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    )
    const cancelOptions = cancelMutate.mock.calls.at(-1)?.[1] as { onSuccess: () => void }
    act(() => cancelOptions.onSuccess())
    expect(await screen.findByRole('status')).toHaveTextContent('Consulta cancelada.')
  })

  describe('as the patient', () => {
    beforeEach(() => {
      sessionState.patient = true
      staffQueryEnabled.length = 0
    })
    afterEach(() => {
      sessionState.patient = false
    })

    it('names the professional from the patient view, without the staff roster or internal ids', async () => {
      appointmentState.rows = [{
        view: 'patient', id: 'appointment-9', staff_name: 'Dra. Rita Sousa',
        scheduled_at: '2026-10-20T10:30:00Z', duration_minutes: 30, status: 'scheduled', reason: 'Controlo',
      }]
      const user = userEvent.setup()
      renderPage()
      expect(screen.getByText('Com Dra. Rita Sousa')).toBeInTheDocument()
      // The roster endpoint answers 404 to patients, so it is never requested for them.
      expect(staffQueryEnabled).not.toContain(true)
      expect(staffQueryEnabled).toContain(false)
      await user.click(screen.getByRole('button', { name: 'Detalhes' }))
      expect(screen.getByRole('dialog')).toHaveTextContent('Dra. Rita Sousa')
    })
  })

  describe('linked appointment (?consulta=)', () => {
    beforeEach(() => {
      sessionState.patient = true
      linkedDetail.requested.length = 0
      linkedDetail.data = undefined
    })
    afterEach(() => {
      sessionState.patient = false
    })

    it('opens the detail of an appointment on the current page without another request', () => {
      appointmentState.rows = [{
        view: 'patient', id: 'appointment-9', staff_name: 'Dra. Rita Sousa',
        scheduled_at: '2026-10-20T10:30:00Z', duration_minutes: 30, status: 'scheduled', reason: null,
      }]
      renderPage('/?consulta=appointment-9')
      expect(screen.getByRole('dialog')).toHaveTextContent('Dra. Rita Sousa')
      expect(linkedDetail.requested.every((id) => id === null)).toBe(true)
    })

    it('loads a linked appointment that is not on the page, and does nothing when it is not available', () => {
      appointmentState.rows = []
      linkedDetail.data = {
        view: 'patient', id: 'appointment-7', staff_name: 'Enf. Rui Lima',
        scheduled_at: '2026-11-02T09:00:00Z', duration_minutes: 30, status: 'confirmed', reason: null,
      }
      const { unmount } = renderPage('/?consulta=appointment-7')
      expect(linkedDetail.requested).toContain('appointment-7')
      expect(screen.getByRole('dialog')).toHaveTextContent('Enf. Rui Lima')
      unmount()
      linkedDetail.data = undefined
      renderPage('/?consulta=appointment-unknown')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})

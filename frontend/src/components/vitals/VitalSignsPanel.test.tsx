import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VitalSignsPanel } from './VitalSignsPanel'

const h = vi.hoisted(() => ({ rows: [] as unknown[], mutate: vi.fn() }))

vi.mock('../../hooks/useVitalSigns', () => ({
  useVitalSigns: () => ({ data: h.rows, isLoading: false, isError: false, refetch: vi.fn() }),
  useRecordVitalSigns: () => ({ mutate: h.mutate, isPending: false }),
}))

const reading = (id: string, heart: number | null, extra: Record<string, number | null> = {}) => ({
  id, measured_at: '2026-11-30T09:30:00Z', heart_rate: heart, systolic: null, diastolic: null, oxygen_saturation: null,
  temperature: null, weight_kg: null, height_cm: null, recorded_by: 'Enf. Sara Lima', ...extra,
})

describe('VitalSignsPanel', () => {
  beforeEach(() => {
    h.rows = []
    h.mutate.mockReset()
  })

  it('shows the latest value of each measure, even from an older reading', () => {
    h.rows = [reading('v2', 70), reading('v1', 80, { oxygen_saturation: 97 })]
    render(<VitalSignsPanel patientId="p1" />)
    expect(screen.getByRole('figure')).toHaveTextContent('70 bpm')
    expect(screen.getByText('Saturação de O₂').parentElement).toHaveTextContent('97 %')
    expect(screen.getByText('Tensão arterial').parentElement).toHaveTextContent('—')
    expect(screen.queryByRole('button', { name: 'Registar medição' })).not.toBeInTheDocument()
  })

  it('lets the care team record a measurement, sending only what was measured', async () => {
    render(<VitalSignsPanel patientId="p1" canRecord />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Registar medição' }))
    const form = screen.getByRole('form', { name: 'Registar sinais vitais' })
    await user.click(within(form).getByRole('button', { name: 'Guardar medição' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('Indica pelo menos uma medição.')
    expect(h.mutate).not.toHaveBeenCalled()

    await user.type(within(form).getByLabelText('Frequência cardíaca (bpm)'), '72')
    await user.type(within(form).getByLabelText('Tensão sistólica (mmHg)'), '118')
    await user.type(within(form).getByLabelText('Tensão diastólica (mmHg)'), '76')
    await user.type(within(form).getByLabelText('Temperatura (°C)'), '36.6')
    await user.click(within(form).getByRole('button', { name: 'Guardar medição' }))
    const payload = h.mutate.mock.calls[0][0]
    expect(payload).toEqual({ measured_at: expect.any(String), heart_rate: 72, systolic: 118, diastolic: 76, temperature: 36.6 })
    expect(new Date(payload.measured_at).toISOString()).toBe(payload.measured_at)
  })
})

import { describe, expect, it } from 'vitest'
import type { ClinicalResultPatientView, VitalSign } from '../../../types/api'
import { analysesInRange, analysesTone, latestOxygen, oxygenTone, share } from './activityRings'

function result(title: string, overrides: Partial<ClinicalResultPatientView> = {}): ClinicalResultPatientView {
  return {
    view: 'patient', id: title, category: 'laboratory', title, value: '1', unit: null, reference_range: '0 – 2', summary: null,
    result_date: '2026-11-03', document_id: null, author_name: 'Dr. Rui', released_at: '2026-11-04T10:00:00Z', corrects_result_id: null,
    superseded_by_result_id: null, flag: null, ...overrides,
  }
}

const vital = (oxygen: number | null): VitalSign => ({
  id: String(oxygen), measured_at: '2026-11-01T10:00:00Z', heart_rate: null, systolic: null, diastolic: null,
  oxygen_saturation: oxygen, temperature: null, weight_kg: null, height_cm: null, recorded_by: 'Enf.',
})

describe('activity rings', () => {
  it('counts the latest value of each comparable analysis', () => {
    const rows = [
      result('Ferro', { flag: 'high' }),
      result('ferro'), // older value of the same analysis
      result('Glicemia'),
      result('Ecografia', { category: 'imaging' }),
      result('Sem valor', { value: null }),
      result('Sem intervalo', { reference_range: null }),
      result('Corrigida', { superseded_by_result_id: 'x', flag: 'low' }),
    ]
    expect(analysesInRange(rows)).toEqual({ inRange: 1, total: 2 })
  })

  it('takes the newest SpO₂ that was measured', () => {
    expect(latestOxygen([vital(null), vital(93), vital(99)])).toBe(93)
    expect(latestOxygen([])).toBeNull()
  })

  it('has no share without a total, and tones follow the thresholds', () => {
    expect(share(0, 0)).toBeNull()
    expect(share(3, 4)).toBe(75)
    expect([analysesTone(5, 5), analysesTone(3, 5), analysesTone(2, 5)]).toEqual(['good', 'warn', 'alert'])
    expect([oxygenTone(95), oxygenTone(90), oxygenTone(89)]).toEqual(['good', 'warn', 'alert'])
  })
})

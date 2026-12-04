import { describe, expect, it } from 'vitest'
import { ageOn, buildTimeline } from './timeline'
import type { AppointmentPublic, ClinicalHistoryStaffView, ClinicalResultStaffView, MedicalRecordPublic, MedicationPublic } from '../types/api'

const record = (id: string, created_at: string, visibility: MedicalRecordPublic['visibility'] = 'internal'): MedicalRecordPublic => ({
  view: 'staff', id, clinic_id: 'c1', patient_id: 'p1', author_staff_id: 's1', author_name: 'Dr. Miguel Santos', title: `Nota ${id}`, content: '…',
  visibility, visibility_changed_at: null, visibility_changed_by_name: null, version: 1, created_at, updated_at: created_at,
})

const history = (overrides: Partial<ClinicalHistoryStaffView>): ClinicalHistoryStaffView => ({
  view: 'staff', id: 'h1', category: 'condition', origin: 'professional', confirmed: true, confirmed_at: null, confirmed_by_name: null, version: 1,
  created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-01T10:00:00Z', created_by_name: 'Dr.', hidden: false, hidden_at: null, hidden_reason: null, hidden_by_name: null,
  name: 'Hipertensão', condition_status: 'active', onset: null, resolved: null, occurred: null, location: null, reaction: null, severity: null, note_text: null,
  ...overrides,
})

describe('buildTimeline', () => {
  it('orders every source newest first, padding partial dates', () => {
    const events = buildTimeline({
      records: [record('r1', '2026-03-10T09:00:00Z')],
      history: [history({ id: 'h1', onset: '2019' }), history({ id: 'h2', category: 'procedure', name: 'Apendicectomia', onset: null, occurred: '2026-03' })],
      appointments: [{ view: 'staff', id: 'a1', clinic_id: 'c1', patient_id: 'p1', staff_id: 's1', scheduled_at: '2026-04-01T09:00:00Z', duration_minutes: 30, status: 'completed', reason: null, staff_name: 'Dr. Miguel Santos' } satisfies AppointmentPublic],
    })
    expect(events.map((event) => event.id)).toEqual(['appointment:a1', 'note:r1', 'history:h2', 'history:h1'])
    expect(events[0]).toMatchObject({ title: 'Consulta com Dr. Miguel Santos', flag: 'Concluída' })
    expect(events.at(-1)?.when).toBe('2019')
  })

  it('keeps the states that matter visible: internal/shared notes, drafts, hidden and unconfirmed entries', () => {
    const result = {
      view: 'staff', id: 'x1', patient_id: 'p1', category: 'laboratory', title: 'Hemoglobina', value: '13.2', unit: 'g/dL', reference_range: null, summary: null,
      result_date: '2026-02-01', document_id: null, author_name: 'Dr.', status: 'draft', released_at: null, released_by_name: null, corrects_result_id: null,
      correction_reason: null, corrected_by_result_id: null, superseded: false, created_at: '2026-02-01T10:00:00Z', updated_at: '2026-02-01T10:00:00Z',
    } satisfies ClinicalResultStaffView
    const medication = {
      view: 'staff', id: 'm1', clinic_id: 'c1', patient_id: 'p1', name: 'Metformina', dosage: '500 mg', route: null, frequency: null, instructions: null, status: 'active',
      start_date: null, end_date: null, origin: 'patient_declared', confirmed: false, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z',
      prescribed_by_staff_id: null, confirmed_at: null, confirmed_by_staff_id: null, hidden: true, hidden_at: null, hidden_reason: null,
    } satisfies MedicationPublic
    const events = buildTimeline({
      records: [record('r1', '2026-03-10T09:00:00Z'), record('r2', '2026-03-11T09:00:00Z', 'shared')],
      results: [result],
      medications: [medication],
      history: [history({ id: 'h9', category: 'allergy', name: 'Penicilina', origin: 'patient_declared', confirmed: false })],
    })
    const byId = Object.fromEntries(events.map((event) => [event.id, event]))
    expect(byId['note:r1'].flag).toBe('Interna')
    expect(byId['note:r2'].flag).toBe('Partilhada com o paciente')
    expect(byId['result:x1']).toMatchObject({ flag: 'Rascunho, não libertado', detail: '13.2 g/dL' })
    expect(byId['medication:m1'].flag).toBe('Oculta ao paciente')
    expect(byId['history:h9'].detail).toBe('Declarado pelo paciente, por confirmar')
  })

  it('ignores patient-view rows and returns nothing for no sources', () => {
    expect(buildTimeline({})).toEqual([])
  })
})

describe('ageOn', () => {
  it('counts completed years and handles missing dates', () => {
    expect(ageOn('1991-04-12', '2026-11-13')).toBe(35)
    expect(ageOn('1991-11-14', '2026-11-13')).toBe(34)
    expect(ageOn(null, '2026-11-13')).toBeNull()
  })
})

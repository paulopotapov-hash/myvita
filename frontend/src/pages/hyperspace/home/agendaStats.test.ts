import { describe, expect, it } from 'vitest'
import type { AgendaAppointment, ScheduleRule } from '../../../types/scheduling'
import { confirmedShare, hoursLabel, offeredMinutes, perDay, todayProgress, weekOccupancy } from './agendaStats'

function rule(weekday: number, start: string, end: string, extra: Partial<ScheduleRule> = {}): ScheduleRule {
  return { weekday, start_time: start, end_time: end, valid_from: null, valid_until: null, appointment_type_ids: [], ...extra }
}
function appointment(id: string, start: string, minutes: number, status: string, patientConfirmed = false): AgendaAppointment {
  return {
    id, patient_id: 'p1', patient_name: 'Ana', appointment_type: 'Consulta', status, patient_confirmed: patientConfirmed,
    scheduled_at: start, ends_at: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
  }
}

// 2026-12-07 is a Monday (Lisbon is UTC+0 in December).
const MONDAY = '2026-12-07'

describe('agenda numbers on the clinician home', () => {
  it('counts the hours on offer once, even when blocks overlap, and honours their validity', () => {
    const rules = [rule(0, '09:00:00', '12:00:00'), rule(0, '11:00', '13:00'), rule(0, '14:00', '15:00'), rule(1, '09:00', '10:00', { valid_from: '2026-12-15' })]
    expect(offeredMinutes(rules, MONDAY)).toBe(5 * 60) // 09–13 and 14–15
    expect(offeredMinutes(rules, '2026-12-08')).toBe(0) // the Tuesday block only starts on the 15th
    expect(offeredMinutes(rules, '2026-12-15')).toBe(60)
  })

  it('measures the week: booked time (no-shows included, cancellations not) against time on offer', () => {
    const rules = [rule(0, '09:00', '13:00'), rule(2, '09:00', '13:00')]
    const appointments = [
      appointment('a', '2026-12-07T09:00:00Z', 60, 'completed'),
      appointment('b', '2026-12-09T10:00:00Z', 30, 'no_show'),
      appointment('c', '2026-12-09T11:00:00Z', 30, 'cancelled'),
      appointment('d', '2026-12-14T09:00:00Z', 60, 'scheduled'), // next week
    ]
    expect(weekOccupancy(rules, appointments, MONDAY)).toEqual({ booked: 90, offered: 480 })
  })

  it('confirmed means by the clinic or by the patient; progress ignores cancellations', () => {
    const items = [
      appointment('a', '2026-12-09T09:00:00Z', 30, 'confirmed'),
      appointment('b', '2026-12-09T10:00:00Z', 30, 'scheduled', true),
      appointment('c', '2026-12-09T11:00:00Z', 30, 'scheduled'),
      appointment('d', '2026-12-09T12:00:00Z', 30, 'cancelled'),
      appointment('e', '2026-12-09T08:00:00Z', 30, 'completed'),
    ]
    expect(confirmedShare(items)).toEqual({ confirmed: 2, total: 3 })
    expect(todayProgress(items)).toEqual({ done: 1, total: 4 })
    expect(perDay(items, MONDAY).map((entry) => entry.count)).toEqual([0, 0, 4, 0, 0, 0, 0])
  })

  it('writes durations the way people say them', () => {
    expect(hoursLabel(0)).toBe('0 min')
    expect(hoursLabel(45)).toBe('45 min')
    expect(hoursLabel(360)).toBe('6 h')
    expect(hoursLabel(510)).toBe('8 h 30')
  })
})

import type { AppointmentPatientView, ClinicalResultPublic, VitalSign } from '../../../types/api'
import type { RingTone } from '../../../components/dashboard/PercentRing'

/** Results fetched for the rings: the latest analyses are on the first page. */
export const RESULTS_FOR_RINGS = 50

/**
 * The latest value of each analysis that can be compared with its reference range
 * (laboratory, a value and a range, not replaced by a correction), and how many are inside it.
 */
export function analysesInRange(results: ClinicalResultPublic[]): { inRange: number; total: number } {
  const latest = new Map<string, ClinicalResultPublic>()
  for (const result of results) { // newest first
    if (result.category !== 'laboratory' || !result.value || !result.reference_range) continue
    if (result.view === 'patient' && result.superseded_by_result_id) continue
    const key = result.title.trim().toLowerCase()
    if (!latest.has(key)) latest.set(key, result)
  }
  const rows = [...latest.values()]
  return { inRange: rows.filter((row) => !row.flag).length, total: rows.length }
}

/**
 * Upcoming appointments that are confirmed: by the clinic (the "Confirmada" status the patient
 * sees in the list) or by the patient, who confirmed they will attend.
 */
export function confirmedAppointments(upcoming: AppointmentPatientView[]): { confirmed: number; total: number } {
  const confirmed = upcoming.filter((appointment) => appointment.status === 'confirmed' || appointment.patient_confirmed_at)
  return { confirmed: confirmed.length, total: upcoming.length }
}

/** The latest SpO₂ (readings are newest first). */
export function latestOxygen(readings: VitalSign[]): number | null {
  return readings.find((reading) => reading.oxygen_saturation !== null)?.oxygen_saturation ?? null
}

export function share(part: number, total: number): number | null {
  return total === 0 ? null : (part / total) * 100
}

/** All in range is good; one or two out is a warning; more is an alert. */
export function analysesTone(inRange: number, total: number): RingTone {
  const out = total - inRange
  return out === 0 ? 'good' : out <= 2 ? 'warn' : 'alert'
}

export function confirmedTone(confirmed: number, total: number): RingTone {
  return confirmed === total ? 'good' : 'warn'
}

/** 95% or more is normal at rest; 90–94% is low; below 90% calls for a doctor. */
export function oxygenTone(value: number): RingTone {
  return value >= 95 ? 'good' : value >= 90 ? 'warn' : 'alert'
}

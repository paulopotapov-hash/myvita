import { addDays, clinicDateKey, clinicLocalToIso, formatClinicTime } from '../../lib/clinicTime'

export type CalendarView = 'Dia' | 'Semana' | 'Mês'
export const labels: Record<string, string> = { scheduled: 'Agendada', confirmed: 'Confirmada', completed: 'Concluída', cancelled: 'Cancelada', no_show: 'Faltou' }
export function moveMonth(day: string, offset: number) {
  const date = new Date(day.slice(0, 7) + '-01T12:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 10)
}
export function dayBounds(day: string) {
  return [Date.parse(clinicLocalToIso(day + 'T00:00')), Date.parse(clinicLocalToIso(addDays(day, 1) + 'T00:00'))]
}

export function clinicInputValue(iso: string) {
  return clinicDateKey(iso) + 'T' + formatClinicTime(iso)
}

/** Reject skipped or ambiguous wall times; keep an existing booking's exact instant. */
export function resolveClinicInput(value: string, original?: string) {
  if (original && value === clinicInputValue(original)) return new Date(original).toISOString()
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const iso = clinicLocalToIso(value)
  if (clinicInputValue(iso) !== value) return null
  const repeated = [-1, 1].some(offset =>
    clinicInputValue(new Date(Date.parse(iso) + offset * 3_600_000).toISOString()) === value)
  return repeated ? null : iso
}

export const clockError = 'Escolhe uma hora válida e inequívoca no fuso de Lisboa.'

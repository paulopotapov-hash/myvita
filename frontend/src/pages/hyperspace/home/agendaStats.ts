import { addDays, clinicDateKey } from '../../../lib/clinicTime'
import type { AgendaAppointment, ScheduleRule } from '../../../types/scheduling'

/** States that hold a time in the agenda (a no-show still used the slot). */
const HOLDS_TIME = new Set(['scheduled', 'confirmed', 'completed', 'no_show'])

export function isActive(appointment: Pick<AgendaAppointment, 'status'>): boolean {
  return appointment.status === 'scheduled' || appointment.status === 'confirmed'
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + (minutes || 0)
}

/** 0 = Monday … 6 = Sunday, like the schedule rules. */
function weekdayOf(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  return (new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7
}

/** Minutes the professional offers on `day`: the union of that weekday's blocks (overlaps count once). */
export function offeredMinutes(rules: ScheduleRule[], day: string): number {
  const blocks = rules
    .filter((rule) => rule.weekday === weekdayOf(day) && (!rule.valid_from || day >= rule.valid_from) && (!rule.valid_until || day <= rule.valid_until))
    .map((rule) => [minutesOf(rule.start_time), minutesOf(rule.end_time)] as const)
    .sort((a, b) => a[0] - b[0])
  let total = 0
  let reached = -1
  for (const [start, end] of blocks) {
    if (end <= reached) continue
    total += end - Math.max(start, reached)
    reached = end
  }
  return total
}

/** The week's booked time against the time on offer (Monday to Sunday), in minutes. */
export function weekOccupancy(rules: ScheduleRule[], appointments: AgendaAppointment[], monday: string): { booked: number; offered: number } {
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index))
  const offered = days.reduce((sum, day) => sum + offeredMinutes(rules, day), 0)
  const booked = appointments
    .filter((appointment) => HOLDS_TIME.has(appointment.status) && days.includes(clinicDateKey(appointment.scheduled_at)))
    .reduce((sum, appointment) => sum + (Date.parse(appointment.ends_at) - Date.parse(appointment.scheduled_at)) / 60_000, 0)
  return { booked: Math.round(booked), offered }
}

/** Upcoming appointments the clinic or the patient confirmed. */
export function confirmedShare(appointments: AgendaAppointment[]): { confirmed: number; total: number } {
  const active = appointments.filter(isActive)
  return { confirmed: active.filter((appointment) => appointment.status === 'confirmed' || appointment.patient_confirmed).length, total: active.length }
}

/** Today's appointments already completed, out of those not cancelled. */
export function todayProgress(todays: AgendaAppointment[]): { done: number; total: number } {
  const held = todays.filter((appointment) => appointment.status !== 'cancelled')
  return { done: held.filter((appointment) => appointment.status === 'completed').length, total: held.length }
}

/** Appointments (not cancelled) on each day of the week starting `monday`. */
export function perDay(appointments: AgendaAppointment[], monday: string): Array<{ day: string; count: number }> {
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(monday, index)
    return { day, count: appointments.filter((appointment) => appointment.status !== 'cancelled' && clinicDateKey(appointment.scheduled_at) === day).length }
  })
}

/** "8 h 30" / "45 min" / "6 h". */
export function hoursLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`
}

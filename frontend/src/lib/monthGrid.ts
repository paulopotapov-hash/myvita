import { addDays, mondayOf } from './clinicTime'

/**
 * Calendar months on "YYYY-MM" / "YYYY-MM-DD" keys (no time zone involved: the keys are
 * already clinic days, see clinicDateKey).
 */

/** Monday-first weeks covering the month, padded with the neighbouring months' days. */
export function monthGrid(monthKey: string): string[][] {
  const weeks: string[][] = []
  let day = mondayOf(`${monthKey}-01`)
  do {
    const week: string[] = []
    for (let i = 0; i < 7; i += 1) {
      week.push(day)
      day = addDays(day, 1)
    }
    weeks.push(week)
  } while (day.slice(0, 7) === monthKey)
  return weeks
}

/** The month `delta` months away ("2026-12", 1 -> "2027-01"). */
export function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7)
}

const monthFormatter = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortMonthFormatter = new Intl.DateTimeFormat('pt-PT', { month: 'short', timeZone: 'UTC' })
const dayFormatter = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

const noon = (key: string) => new Date(`${key.length === 7 ? `${key}-01` : key}T12:00:00Z`)

/** "dezembro de 2026" */
export function formatMonth(monthKey: string): string {
  return monthFormatter.format(noon(monthKey))
}

/** "dez" (without the trailing dot some engines add) */
export function formatShortMonth(monthKey: string): string {
  return shortMonthFormatter.format(noon(monthKey)).replace('.', '')
}

/** "sexta-feira, 4 de dezembro" for a day key. */
export function formatDayKey(dayKey: string): string {
  return dayFormatter.format(noon(dayKey))
}

const monthFormatter = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', month: 'short' })
const dayNumberFormatter = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: 'numeric' })

/** A small calendar page: the month on top, the day below (like Apple Calendar's icon). */
export function CalendarLeaf({ iso, large = false }: { iso: string; large?: boolean }) {
  const date = new Date(iso)
  return (
    <span aria-hidden="true" className={`flex shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-100 ${large ? 'h-20 w-20' : 'h-14 w-14'}`}>
      <span className={`font-semibold uppercase tracking-wide text-teal-700 ${large ? 'text-sm' : 'text-[0.6875rem]'}`}>{monthFormatter.format(date).replace('.', '')}</span>
      <span className={`font-bold leading-none tracking-tight text-slate-900 ${large ? 'text-4xl' : 'text-2xl'}`}>{dayNumberFormatter.format(date)}</span>
    </span>
  )
}

/** "Hoje", "Amanhã" or "Daqui a N dias" for a future appointment. */
export function daysAwayLabel(iso: string, now: Date = new Date()): string {
  const days = Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)
  return days <= 0 ? 'Hoje' : days === 1 ? 'Amanhã' : `Daqui a ${days} dias`
}

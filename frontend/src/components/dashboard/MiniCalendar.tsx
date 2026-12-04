import { Icon } from '../Icon'
import { formatDayKey, formatMonth, formatShortMonth, monthGrid, shiftMonth } from '../../lib/monthGrid'

const HEADERS = [
  ['S', 'segunda'],
  ['T', 'terça'],
  ['Q', 'quarta'],
  ['Q', 'quinta'],
  ['S', 'sexta'],
  ['S', 'sábado'],
  ['D', 'domingo'],
] as const

const arrowClass = 'flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700 hover:bg-teal-100 lg:h-7 lg:w-7'

/** "‹ Dez 2026 ›": the month shown, abbreviated, with arrows to the previous and next month. */
export function MonthNav({ month, onMonthChange }: { month: string; onMonthChange: (month: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => onMonthChange(shiftMonth(month, -1))} aria-label="Mês anterior" className={arrowClass}>
        <Icon name="back" className="h-3.5 w-3.5" />
      </button>
      <p className="min-w-16 whitespace-nowrap text-center text-sm font-semibold text-slate-900 first-letter:uppercase" aria-live="polite">
        <span aria-hidden="true">{formatShortMonth(month)} {month.slice(0, 4)}</span>
        <span className="sr-only">{formatMonth(month)}</span>
      </p>
      <button type="button" onClick={() => onMonthChange(shiftMonth(month, 1))} aria-label="Mês seguinte" className={arrowClass}>
        <Icon name="forward" className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

/**
 * A month of clinic days. A day with appointments is a filled circle (and says how many in
 * its label); today is outlined; the chosen day gets a ring. Navigation is MonthNav.
 */
export function MiniCalendar({ month, today, selected, counts, onSelect }: {
  month: string // "YYYY-MM"
  today: string // "YYYY-MM-DD"
  selected: string | null
  counts: Record<string, number>
  onSelect: (day: string) => void
}) {
  const weeks = monthGrid(month)
  return (
    <table className="w-full table-fixed border-collapse text-center">
      <caption className="sr-only">Calendário de {formatMonth(month)}</caption>
      <thead>
        <tr>
          {HEADERS.map(([short, long]) => (
            <th key={long} scope="col" className="pb-0.5 text-[11px] font-semibold text-slate-500">
              <abbr title={long} className="no-underline">{short}</abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]}>
            {week.map((day) => {
              const inMonth = day.slice(0, 7) === month
              const count = counts[day] ?? 0
              const isSelected = day === selected
              const isToday = day === today
              const label = `${formatDayKey(day)}${count ? `, ${count === 1 ? '1 consulta' : `${count} consultas`}` : ''}`
              return (
                <td key={day} className="p-0">
                  <button
                    type="button"
                    onClick={() => onSelect(day)}
                    aria-label={label}
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    className={[
                      'mx-auto flex h-10 w-10 items-center justify-center rounded-full text-sm tabular-nums lg:text-xs',
                      weeks.length > 5 ? 'lg:h-5 lg:w-5' : 'lg:h-6 lg:w-6',
                      count > 0
                        ? `font-semibold text-slate-900 ${inMonth ? 'bg-amber-400 hover:bg-amber-300' : 'bg-amber-200 hover:bg-amber-300'}`
                        : inMonth
                          ? 'text-slate-800 hover:bg-slate-100'
                          : 'text-slate-400 hover:bg-slate-100',
                      isToday ? 'font-semibold ring-2 ring-teal-600' : '',
                      isSelected ? 'outline-2 outline-offset-2 outline-teal-700' : '',
                    ].join(' ')}
                  >
                    {Number(day.slice(8))}
                  </button>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

import { DashboardCard } from '../../../components/dashboard/DashboardCard'
import { clinicDateKey } from '../../../lib/clinicTime'
import { formatMonth, formatShortMonth, shiftMonth } from '../../../lib/monthGrid'
import type { AppointmentPatientView } from '../../../types/api'

const MONTHS = 6

function daysUntil(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T12:00:00Z`) - Date.parse(`${fromKey}T12:00:00Z`)) / 86_400_000)
}

/**
 * Real numbers only: completed appointments per month over the last six months, and
 * three counts (appointments this year, days to the next one, unread messages).
 */
export function ActivityCard({ appointments, today, nextDay, unreadMessages, unopenedResults }: {
  appointments: AppointmentPatientView[]
  today: string
  nextDay: string | null
  unreadMessages: number
  unopenedResults: number
}) {
  const thisMonth = today.slice(0, 7)
  const months = Array.from({ length: MONTHS }, (_, index) => shiftMonth(thisMonth, index - MONTHS + 1))
  const completed = appointments.filter((appointment) => appointment.status === 'completed')
  const perMonth = months.map((month) => completed.filter((appointment) => clinicDateKey(appointment.scheduled_at).startsWith(month)).length)
  const highest = Math.max(1, ...perMonth)
  const thisYear = completed.filter((appointment) => clinicDateKey(appointment.scheduled_at).startsWith(today.slice(0, 4))).length
  const days = nextDay ? daysUntil(today, nextDay) : null

  const stats = [
    { label: 'Consultas este ano', value: String(thisYear) },
    { label: 'Próxima consulta', value: days === null ? '—' : days === 0 ? 'Hoje' : days === 1 ? 'Amanhã' : `${days} dias` },
    { label: 'Mensagens por ler', value: String(unreadMessages) },
    { label: 'Resultados por abrir', value: String(unopenedResults) },
  ]

  return (
    <DashboardCard id="home-activity" title="A minha atividade" className="h-full">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <figure className="flex flex-col gap-1">
          <figcaption className="text-xs text-slate-600">Consultas realizadas nos últimos {MONTHS} meses</figcaption>
          <ol className="flex h-[5.5rem] items-end gap-3">
            {months.map((month, index) => {
              const count = perMonth[index]
              return (
                <li key={month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[11px] font-semibold leading-none tabular-nums text-slate-700" aria-hidden="true">{count}</span>
                  <span
                    aria-hidden="true"
                    className={`w-full max-w-8 rounded-t-md ${month === thisMonth ? 'bg-teal-600' : 'bg-teal-300'}`}
                    style={{ height: `${Math.max(4, (count / highest) * 100)}%` }}
                  />
                  <span className="text-[11px] leading-none text-slate-500" aria-hidden="true">{formatShortMonth(month)}</span>
                  <span className="sr-only">{`${formatMonth(month)}: ${count === 1 ? '1 consulta' : `${count} consultas`}`}</span>
                </li>
              )
            })}
          </ol>
        </figure>
        <dl className="grid grid-cols-2 gap-2">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col justify-center rounded-xl bg-slate-50 px-3 py-1.5">
              <dt className="text-[11px] font-medium leading-tight text-slate-600">{stat.label}</dt>
              <dd className="text-base font-bold leading-tight tabular-nums text-slate-900">{stat.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </DashboardCard>
  )
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../Icon'
import { specialtyDot } from '../dashboard/specialtyColor'
import { clinicDateKey, formatClinicTime } from '../../lib/clinicTime'
import { formatDayKey, formatMonth, monthGrid, shiftMonth } from '../../lib/monthGrid'
import type { AppointmentPatientView } from '../../types/api'

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const ARROW = 'inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100'
const WEEKDAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

/**
 * The patient's appointments on a month agenda: each day shows its appointments (time and
 * specialty, coloured by specialty); each one opens the appointment. Opens on the month of
 * `firstDay` (the next appointment, or today).
 */
export function PatientAgenda({ appointments, today, firstDay }: {
  appointments: AppointmentPatientView[]
  today: string // "YYYY-MM-DD"
  firstDay: string
}) {
  const [month, setMonth] = useState(firstDay.slice(0, 7))
  const byDay = useMemo(() => {
    const days: Record<string, AppointmentPatientView[]> = {}
    for (const appointment of appointments) (days[clinicDateKey(appointment.scheduled_at)] ??= []).push(appointment)
    for (const list of Object.values(days)) list.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
    return days
  }, [appointments])
  const weeks = monthGrid(month)
  const inMonth = Object.keys(byDay).filter((day) => day.startsWith(month)).reduce((total, day) => total + byDay[day].length, 0)

  return (
    <section aria-label={`Agenda de ${formatMonth(month)}`} className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior" className={ARROW}>
          <Icon name="back" className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mês seguinte" className={ARROW}>
          <Icon name="forward" className="h-4 w-4" />
        </button>
        <h2 className="ml-1 text-xl font-bold tracking-tight text-slate-900 first-letter:uppercase" aria-live="polite">{formatMonth(month)}</h2>
        {month !== today.slice(0, 7) && (
          <button type="button" onClick={() => setMonth(today.slice(0, 7))} className="ml-auto rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-200">
            Hoje
          </button>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {inMonth === 0 ? 'Sem consultas neste mês.' : inMonth === 1 ? '1 consulta neste mês.' : `${inMonth} consultas neste mês.`}
      </p>
      <table className="w-full table-fixed border-collapse overflow-hidden rounded-2xl ring-1 ring-slate-200">
        <caption className="sr-only">Consultas de {formatMonth(month)}</caption>
        <thead>
          <tr className="bg-slate-50">
            {WEEKDAYS.map((label, index) => (
              <th key={label} scope="col" className="py-2 text-xs font-semibold text-slate-500">
                <abbr title={WEEKDAY_NAMES[index]} className="no-underline">{label}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const items = byDay[day] ?? []
                const outside = day.slice(0, 7) !== month
                const isToday = day === today
                return (
                  <td
                    key={day}
                    aria-label={`${formatDayKey(day)}${items.length ? `, ${items.length === 1 ? '1 consulta' : `${items.length} consultas`}` : ''}`}
                    aria-current={isToday ? 'date' : undefined}
                    className={`h-24 border-t border-l border-slate-200 p-1 align-top first:border-l-0 ${outside ? 'bg-slate-50/70' : 'bg-white'}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${
                        isToday ? 'bg-teal-600 font-semibold text-white' : outside ? 'text-slate-400' : 'text-slate-700'
                      }`}
                    >
                      {Number(day.slice(8))}
                    </span>
                    <ul className="mt-0.5 flex flex-col gap-0.5">
                      {items.map((appointment) => (
                        <li key={appointment.id}>
                          <Link
                            to={`/patient/consultas/${encodeURIComponent(appointment.id)}`}
                            title={`${formatClinicTime(appointment.scheduled_at)} · ${appointment.specialty ?? appointment.appointment_type} · ${appointment.staff_name}`}
                            className={`block rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] leading-tight text-slate-800 hover:bg-slate-200 ${
                              appointment.status === 'cancelled' ? 'line-through opacity-60' : ''
                            }`}
                          >
                            <span className="flex items-center gap-1">
                              <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${specialtyDot(appointment.specialty)}`} />
                              <span className="font-semibold tabular-nums">{formatClinicTime(appointment.scheduled_at)}</span>
                            </span>
                            <span className="hidden truncate sm:block">{appointment.specialty ?? appointment.appointment_type}</span>
                            <span className="sr-only">{` com ${appointment.staff_name}${appointment.status === 'cancelled' ? ', cancelada' : ''}`}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

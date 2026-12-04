import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/Avatar'
import { DashboardCard } from '../../../components/dashboard/DashboardCard'
import { MiniCalendar, MonthNav } from '../../../components/dashboard/MiniCalendar'
import { specialtyBorder } from '../../../components/dashboard/specialtyColor'
import { Icon } from '../../../components/Icon'
import { clinicDateKey, formatClinicShortDay, formatClinicTime } from '../../../lib/clinicTime'
import { staffPhotoImageUrl } from '../../../services/staffPhotos'
import type { AppointmentPatientView } from '../../../types/api'

const SHOWN = 2

/** One appointment as a card: what, when, who; the whole card opens it. */
function AppointmentCard({ appointment, next, className = '' }: {
  appointment: AppointmentPatientView
  next: boolean // shown because the chosen day has none
  className?: string
}) {
  const what = appointment.specialty ?? appointment.appointment_type
  return (
    <li className={className}>
      <Link
        to={`/patient/consultas/${encodeURIComponent(appointment.id)}`}
        className={`flex items-center gap-2 rounded-xl border-l-4 bg-slate-50 py-0.5 pl-2 pr-1.5 hover:bg-slate-100 ${specialtyBorder(appointment.specialty)}`}
      >
        <Avatar
          name={appointment.staff_name}
          size="xs"
          photoUrl={appointment.staff_photo_id ? staffPhotoImageUrl(appointment.staff_photo_id) : null}
        />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13px] font-semibold text-slate-900">{what}</span>
          <span className="block truncate text-[11px] text-slate-500">
            {next && <span className="font-semibold text-teal-700">Próxima · </span>}
            <span className="tabular-nums">{formatClinicShortDay(appointment.scheduled_at)}, {formatClinicTime(appointment.scheduled_at)}</span>
            {' · '}{appointment.staff_name}
          </span>
        </span>
        <Icon name="forward" className="h-4 w-4 shrink-0 text-slate-400" />
      </Link>
    </li>
  )
}

/**
 * The patient's month: days with an appointment are filled circles. Below, the chosen day's
 * appointments as cards; a day without any shows the next one instead ("Próxima").
 * Opens on the next appointment's day (or today when there is none).
 */
export function CalendarCard({ appointments, today, firstDay }: {
  appointments: AppointmentPatientView[] // not cancelled
  today: string
  firstDay: string | null // the next appointment's day
}) {
  const initial = firstDay ?? today
  const [selected, setSelected] = useState(initial)
  const [month, setMonth] = useState(initial.slice(0, 7))

  const byDay = useMemo(() => {
    const days: Record<string, AppointmentPatientView[]> = {}
    for (const appointment of appointments) {
      const key = clinicDateKey(appointment.scheduled_at)
      ;(days[key] ??= []).push(appointment)
    }
    for (const list of Object.values(days)) list.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
    return days
  }, [appointments])
  const counts = Object.fromEntries(Object.entries(byDay).map(([day, list]) => [day, list.length]))
  const dayList = byDay[selected] ?? []
  const upcoming = useMemo(
    () => Object.keys(byDay).filter((day) => day >= today).sort().flatMap((day) => byDay[day]),
    [byDay, today],
  )
  const shown = (dayList.length ? dayList : upcoming).slice(0, SHOWN)
  const dayName = selected === today ? 'Hoje' : formatClinicShortDay(`${selected}T12:00:00Z`)

  return (
    <DashboardCard id="home-calendar" title="Calendário" aside={<MonthNav month={month} onMonthChange={setMonth} />} className="h-full">
      <MiniCalendar
        month={month}
        today={today}
        selected={selected}
        counts={counts}
        onSelect={(day) => {
          setSelected(day)
          if (day.slice(0, 7) !== month) setMonth(day.slice(0, 7))
        }}
      />
      <div className="border-t border-slate-100 pt-2" aria-live="polite">
        <p className="sr-only">
          {dayName}: {dayList.length ? (dayList.length === 1 ? '1 consulta' : `${dayList.length} consultas`) : 'sem consultas'}
        </p>
        {shown.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {shown.map((appointment, index) => (
              <AppointmentCard
                key={appointment.id}
                appointment={appointment}
                next={!dayList.length}
                // A second card only where the screen is tall enough for it without scrolling.
                className={index > 0 ? 'hidden [@media(min-height:900px)]:block' : ''}
              />
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">Sem consultas marcadas.</p>
        )}
      </div>
    </DashboardCard>
  )
}

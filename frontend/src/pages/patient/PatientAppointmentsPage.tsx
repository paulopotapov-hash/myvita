import { useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { AppointmentRequestsPanel } from '../../components/AppointmentRequestsPanel'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { CalendarLeaf, daysAwayLabel } from '../../components/CalendarLeaf'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { FormMessage } from '../../components/FormMessage'
import { Icon } from '../../components/Icon'
import { PatientAgenda } from '../../components/scheduling/PatientAgenda'
import { WaitlistOffersPanel } from '../../components/scheduling/WaitlistOffersPanel'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { useAppointments } from '../../hooks/useClinicData'
import { clinicDateKey, clinicToday, formatClinicDay, formatClinicTime } from '../../lib/clinicTime'
import { isUpcoming } from '../../lib/appointments'
import { toUserMessage } from '../../lib/errorMessages'
import type { AppointmentPatientView } from '../../types/api'

type Tab = 'upcoming' | 'past'
type View = 'list' | 'agenda'

const VIEWS: Array<[View, string, 'menu' | 'calendar']> = [['list', 'Lista', 'menu'], ['agenda', 'Agenda', 'calendar']]

/**
 * "As minhas consultas": upcoming and past appointments, booking, and pending requests.
 * The appointments show as a list (upcoming / past) or on a month agenda; the choice is
 * kept in the address (?vista=agenda), never in browser storage.
 */
export function PatientAppointmentsPage() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('vista') === 'agenda' ? 'agenda' : 'list'
  const setView = (next: View) => setParams((current) => {
    const updated = new URLSearchParams(current)
    if (next === 'agenda') updated.set('vista', 'agenda')
    else updated.delete('vista')
    return updated
  }, { replace: true })
  const requested = (useLocation().state as { requested?: boolean } | null)?.requested === true
  const appointments = useAppointments()
  const [tab, setTab] = useState<Tab>('upcoming')
  const [showCancelled, setShowCancelled] = useState(false)

  // Old links ("?consulta=<id>") open the appointment's own page.
  const legacy = params.get('consulta')
  if (legacy) return <Navigate to={`/patient/consultas/${encodeURIComponent(legacy)}`} replace />

  const now = new Date()
  const own = (appointments.data ?? []).filter((item): item is AppointmentPatientView => item.view === 'patient')
  const visible = own.filter((item) => showCancelled || item.status !== 'cancelled')
  const upcoming = visible.filter((item) => isUpcoming(item, now) || (item.status === 'cancelled' && new Date(item.scheduled_at) > now))
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  const past = visible.filter((item) => !upcoming.includes(item)).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
  const shown = tab === 'upcoming' ? upcoming : past
  const cancelledCount = own.filter((item) => item.status === 'cancelled').length

  const next = upcoming.find((item) => item.status === 'scheduled' || item.status === 'confirmed')

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">As minhas consultas</h1>
          <p className="mt-1 text-base text-slate-500">Marque, confirme ou altere as suas consultas.</p>
        </div>
        <Link
          to="/patient/consultas/marcar"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-slate-900 px-5 text-base font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          <Icon name="calendarPlus" className="h-5 w-5" />
          Marcar consulta
        </Link>
      </div>

      {requested && <FormMessage kind="success">Pedido enviado. A clínica responde na app: confirma ou propõe um horário.</FormMessage>}

      {next && <NextAppointment appointment={next} />}

      <WaitlistOffersPanel />

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {view === 'list' ? (
            <div role="tablist" aria-label="Consultas" className="inline-flex w-fit gap-1 rounded-full bg-slate-100 p-1">
              {([['upcoming', `Próximas (${upcoming.length})`], ['past', 'Passadas']] as Array<[Tab, string]>).map(([key, label]) => (
                <button
                  key={key}
                  id={`appointments-tab-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  aria-controls="appointments-panel"
                  onClick={() => setTab(key)}
                  className={`min-h-10 rounded-full px-5 text-[0.9375rem] font-semibold ${tab === key ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.1)]' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : <span />}
          <div role="group" aria-label="Ver as consultas em" className="inline-flex w-fit gap-1 rounded-full bg-slate-100 p-1">
            {VIEWS.map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-semibold ${view === key ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.1)]' : 'text-slate-600 hover:text-slate-900'}`}
              >
                <Icon name={icon} className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {view === 'agenda' && appointments.data && (
          <PatientAgenda appointments={visible} today={clinicToday(now)} firstDay={next ? clinicDateKey(next.scheduled_at) : clinicToday(now)} />
        )}
        {view === 'agenda' && appointments.isLoading && <LoadingSpinner label="A carregar as consultas…" />}
        {view === 'agenda' && appointments.isError && <ErrorState message={toUserMessage(appointments.error)} onRetry={() => appointments.refetch()} />}
        {view === 'agenda' && cancelledCount > 0 && <ShowCancelled checked={showCancelled} onChange={setShowCancelled} count={cancelledCount} />}

        {view === 'list' && (
        <section id="appointments-panel" role="tabpanel" aria-labelledby={`appointments-tab-${tab}`} className="flex flex-col">
          {appointments.isLoading && <LoadingSpinner label="A carregar as consultas…" />}
          {appointments.isError && <ErrorState message={toUserMessage(appointments.error)} onRetry={() => appointments.refetch()} />}
          {appointments.data && shown.length === 0 && (
            <EmptyState
              title={tab === 'upcoming' ? 'Sem consultas marcadas' : 'Sem consultas passadas'}
              description={tab === 'upcoming' ? 'Quando marcar uma consulta, ela aparece aqui.' : 'As consultas a que já foi aparecem aqui.'}
            />
          )}
          {shown.length > 0 && (
            <ul className="divide-y divide-slate-200/70 border-y border-slate-200/70">
              {shown.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    to={`/patient/consultas/${appointment.id}`}
                    className={`-mx-3 flex items-center gap-4 rounded-2xl px-3 py-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-700 ${appointment.status === 'cancelled' ? 'opacity-60' : ''}`}
                  >
                    <CalendarLeaf iso={appointment.scheduled_at} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold text-slate-900 first-letter:uppercase">{formatClinicDay(appointment.scheduled_at)} · {formatClinicTime(appointment.scheduled_at)}</span>
                      <span className="block truncate text-[0.9375rem] text-slate-500">{appointment.appointment_type} · {appointment.staff_name}</span>
                    </span>
                    <span className="hidden sm:block"><AppointmentStatusBadge status={appointment.status} /></span>
                    <Icon name="forward" className="h-5 w-5 shrink-0 text-slate-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {cancelledCount > 0 && <ShowCancelled checked={showCancelled} onChange={setShowCancelled} count={cancelledCount} />}
        </section>
        )}
      </div>

      <AppointmentRequestsPanel />
    </div>
  )
}

function ShowCancelled({ checked, onChange, count }: { checked: boolean; onChange: (value: boolean) => void; count: number }) {
  return (
    <label className="mt-3 flex min-h-11 w-fit items-center gap-2 text-sm text-slate-600">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-teal-700" />
      Mostrar consultas canceladas ({count})
    </label>
  )
}

/** The next appointment, large, at the top: what a patient most wants to know. */
function NextAppointment({ appointment }: { appointment: AppointmentPatientView }) {
  const when = daysAwayLabel(appointment.scheduled_at)
  return (
    <section aria-labelledby="next-appointment-title" className="flex flex-col gap-4 border-b border-slate-200/70 pb-10">
      <h2 id="next-appointment-title" className="text-sm font-semibold uppercase tracking-wide text-teal-700">Próxima consulta · {when}</h2>
      <div className="flex flex-wrap items-center gap-5">
        <CalendarLeaf iso={appointment.scheduled_at} large />
        <div className="min-w-0 flex-1">
          <p className="text-2xl font-bold tracking-tight text-slate-900 first-letter:uppercase">{formatClinicDay(appointment.scheduled_at)}</p>
          <p className="mt-0.5 text-lg text-slate-700">às {formatClinicTime(appointment.scheduled_at)} · {appointment.duration_minutes} min</p>
          <p className="mt-0.5 text-base text-slate-500">{appointment.appointment_type} com {appointment.staff_name}</p>
        </div>
        <Link
          to={`/patient/consultas/${appointment.id}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-full bg-slate-100 px-5 text-base font-semibold text-slate-900 hover:bg-slate-200"
        >
          Ver detalhes<Icon name="forward" className="h-4 w-4" />
        </Link>
      </div>
    </section>
  )
}

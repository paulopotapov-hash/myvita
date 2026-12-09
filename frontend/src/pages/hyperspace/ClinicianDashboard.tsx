import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { Avatar } from '../../components/Avatar'
import { CardNote, DashboardCard } from '../../components/dashboard/DashboardCard'
import { MiniCalendar, MonthNav } from '../../components/dashboard/MiniCalendar'
import { PercentRing } from '../../components/dashboard/PercentRing'
import { ErrorState } from '../../components/ErrorState'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { PatientAvatar } from '../../components/PatientAvatar'
import { usePatientsPage } from '../../hooks/useClinicData'
import { usePendingRequestCount } from '../../hooks/useHyperspace'
import { useConversations } from '../../hooks/useMessages'
import { useOwnClinicName } from '../../hooks/useOwnClinicName'
import { useAgenda } from '../../hooks/useScheduling'
import { useSession } from '../../hooks/useSession'
import { addDays, clinicDateKey, clinicToday, formatClinicDay, formatClinicShortDay, formatClinicTime, mondayOf } from '../../lib/clinicTime'
import { toUserMessage } from '../../lib/errorMessages'
import { greeting } from '../../lib/greeting'
import { canOpenClinicalChart, hyperspaceProfile, PROFILE_LABELS } from '../../lib/hyperspace'
import { greetingNameOf } from '../../lib/initials'
import { canUseMessaging } from '../../lib/messaging'
import { formatDayKey, shiftMonth } from '../../lib/monthGrid'
import { photoImageUrl } from '../../services/patientPhotos'
import type { AppointmentStatus } from '../../types/api'
import type { AgendaAppointment } from '../../types/scheduling'
import { confirmedTone, share } from '../patient/home/activityRings'
import { confirmedShare, hoursLabel, isActive, perDay, todayProgress, weekOccupancy } from './home/agendaStats'

/** How much each card shows before "Ver agenda": the home fits one 1280×820 screen. */
const TODAY_SHOWN = 4
const NEXT_DAYS_SHOWN = 3
const PER_DAY_SHOWN = 3
const PATIENTS_SHOWN = 4
const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']

function chartLink(appointment: AgendaAppointment) {
  return `/app/pacientes/${appointment.patient_id}?consulta=${appointment.id}`
}

/** The patient's name: a plain link to the chart (it never changes the appointment's state). */
function PatientName({ appointment, chart, className = '' }: { appointment: AgendaAppointment; chart: boolean; className?: string }) {
  const inactive = appointment.status === 'cancelled' || appointment.status === 'no_show'
  return chart && !inactive ? (
    <Link to={chartLink(appointment)} className={`truncate font-semibold text-slate-900 hover:text-teal-700 ${className}`}>{appointment.patient_name}</Link>
  ) : (
    <span className={`truncate font-semibold text-slate-900 ${className}`}>{appointment.patient_name}</span>
  )
}

/** Today's appointments as a table: time, patient, type and state. */
function TodayCard({ todays, isLoading, error, onRetry, chart, hasAbsence }: {
  todays: AgendaAppointment[]
  isLoading: boolean
  error: unknown
  onRetry: () => void
  chart: boolean
  hasAbsence: boolean
}) {
  const active = todays.filter(isActive).length
  return (
    <DashboardCard
      id="home-today"
      title={`Consultas de hoje${isLoading ? '' : ` · ${active}`}`}
      action={{ label: todays.length > TODAY_SHOWN ? `Ver agenda (${todays.length})` : 'Ver agenda', to: '/app/agenda' }}
      className="h-full"
    >
      {isLoading && <CardNote>A carregar…</CardNote>}
      {Boolean(error) && <ErrorState message={toUserMessage(error)} onRetry={onRetry} />}
      {!isLoading && !error && todays.length === 0 && <CardNote>Sem consultas marcadas para hoje.</CardNote>}
      {todays.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-100">
          {todays.slice(0, TODAY_SHOWN).map((appointment) => {
            const inactive = appointment.status === 'cancelled' || appointment.status === 'no_show'
            return (
              <li key={appointment.id} className={`grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 py-1.5 ${inactive ? 'opacity-60' : ''}`}>
                <span className="text-sm font-semibold tabular-nums text-slate-700">{formatClinicTime(appointment.scheduled_at)}</span>
                <span className="flex min-w-0 items-center gap-2.5">
                  {chart && <PatientAvatar patientId={appointment.patient_id} name={appointment.patient_name} size="sm" />}
                  <span className="flex min-w-0 flex-col leading-tight">
                    <PatientName appointment={appointment} chart={chart} className="text-sm" />
                    <span className="truncate text-xs text-slate-500">
                      {appointment.appointment_type} · até {formatClinicTime(appointment.ends_at)}
                      {appointment.patient_confirmed && !inactive && ' · presença confirmada pelo paciente'}
                    </span>
                  </span>
                </span>
                <AppointmentStatusBadge status={appointment.status as AppointmentStatus} />
              </li>
            )
          })}
        </ul>
      )}
      {hasAbsence && <p className="text-xs text-amber-800">Tem ausências registadas hoje: a agenda não aceita marcações nesses períodos.</p>}
    </DashboardCard>
  )
}

/**
 * What waits for the clinician, each once: patient conversations nobody on the team has read
 * (by name) and the appointment requests to answer. The bell already counts notifications.
 */
function PendingCard({ messaging, chart }: { messaging: boolean; chart: boolean }) {
  const conversations = useConversations(1, 20, messaging)
  const requests = usePendingRequestCount(chart)
  const unread = (conversations.data?.items ?? []).filter((conversation) => conversation.unread_count > 0)
  const pendingRequests = requests.data ?? 0
  const loading = (messaging && conversations.isLoading) || (chart && requests.isLoading)
  return (
    <DashboardCard id="home-pending" title="Por tratar" action={messaging ? { label: 'Mensagens', to: '/app/mensagens' } : undefined} className="h-full">
      {loading && <CardNote>A carregar…</CardNote>}
      {conversations.isError && <ErrorState message={toUserMessage(conversations.error)} onRetry={() => conversations.refetch()} />}
      {!loading && unread.length === 0 && pendingRequests === 0 && <CardNote>Nada por tratar. Está tudo em dia.</CardNote>}
      <ul className="flex flex-col gap-1">
        {unread.slice(0, 3).map((conversation) => (
          <li key={conversation.id}>
            <Link to={`/app/mensagens/${conversation.id}`} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 hover:bg-slate-50">
              <Avatar name={conversation.patient_name} size="sm" photoUrl={conversation.patient_photo_id ? photoImageUrl(conversation.patient_photo_id) : null} />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-semibold text-slate-900">{conversation.patient_name}</span>
                <span className="truncate text-xs text-slate-500">{conversation.last_message_preview ?? 'Mensagem nova'}</span>
              </span>
              <span className="rounded-full bg-red-500 px-2 text-xs font-semibold leading-5 text-white" aria-label={`${conversation.unread_count} por ler`}>{conversation.unread_count}</span>
            </Link>
          </li>
        ))}
        {pendingRequests > 0 && (
          <li>
            <Link to="/app/consultas" className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 hover:bg-slate-50">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800" aria-hidden="true">
                <Icon name="calendarPlus" className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
                {pendingRequests === 1 ? '1 pedido de consulta' : `${pendingRequests} pedidos de consulta`}
              </span>
              <Icon name="forward" className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          </li>
        )}
      </ul>
    </DashboardCard>
  )
}

/** The next days (not today), grouped by day: each day once, then its times. */
function NextDaysCard({ appointments, isLoading, chart }: { appointments: AgendaAppointment[]; isLoading: boolean; chart: boolean }) {
  const byDay = new Map<string, AgendaAppointment[]>()
  for (const appointment of appointments.filter(isActive)) {
    const day = clinicDateKey(appointment.scheduled_at)
    byDay.set(day, [...(byDay.get(day) ?? []), appointment])
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))
  const total = days.reduce((sum, [, items]) => sum + items.length, 0)
  return (
    <DashboardCard id="home-next" title={`Próximos dias${isLoading ? '' : ` · ${total}`}`} action={{ label: 'Agenda semanal', to: '/app/agenda' }} className="h-full">
      {isLoading && <CardNote>A carregar…</CardNote>}
      {!isLoading && days.length === 0 && <CardNote>Sem consultas nos próximos 7 dias.</CardNote>}
      <ul className="flex flex-col divide-y divide-slate-100">
        {days.slice(0, NEXT_DAYS_SHOWN).map(([day, items]) => (
          <li key={day} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3 py-1.5">
            <span className="text-sm font-semibold text-slate-700 first-letter:uppercase">{formatClinicShortDay(items[0].scheduled_at)}</span>
            <ul className="flex min-w-0 flex-wrap gap-1.5">
              {items.slice(0, PER_DAY_SHOWN).map((appointment) => (
                <li key={appointment.id} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-2.5 pr-3 text-sm">
                  <span className="tabular-nums text-slate-500">{formatClinicTime(appointment.scheduled_at)}</span>
                  <PatientName appointment={appointment} chart={chart} />
                  {(appointment.status === 'confirmed' || appointment.patient_confirmed) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" title="Confirmada" />}
                </li>
              ))}
              {items.length > PER_DAY_SHOWN && <li className="self-center text-xs font-semibold text-slate-500">+{items.length - PER_DAY_SHOWN}</li>}
            </ul>
          </li>
        ))}
      </ul>
      {days.length > NEXT_DAYS_SHOWN && <CardNote>E mais {days.length - NEXT_DAYS_SHOWN} {days.length - NEXT_DAYS_SHOWN === 1 ? 'dia' : 'dias'} com consultas.</CardNote>}
    </DashboardCard>
  )
}

/**
 * The month of the agenda: days with appointments are filled and the chosen day says how many.
 * The appointments themselves are in "Consultas de hoje" and "Próximos dias", not repeated here.
 */
function CalendarCard({ today }: { today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(today)
  const first = `${month}-01`
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1)
  const agenda = useAgenda(first, last)
  const items = (agenda.data?.appointments ?? []).filter((appointment) => appointment.status !== 'cancelled')
  const counts: Record<string, number> = {}
  for (const appointment of items) {
    const day = clinicDateKey(appointment.scheduled_at)
    counts[day] = (counts[day] ?? 0) + 1
  }
  const ofDay = items.filter((appointment) => clinicDateKey(appointment.scheduled_at) === selected)
  return (
    <DashboardCard id="home-calendar" title="Calendário" aside={<MonthNav month={month} onMonthChange={setMonth} />} className="h-full">
      <MiniCalendar month={month} today={today} selected={selected} counts={counts} onSelect={setSelected} />
      <p className="text-xs font-semibold text-slate-600 first-letter:uppercase" aria-live="polite">
        {formatDayKey(selected)} · {ofDay.length === 0 ? 'sem consultas' : ofDay.length === 1 ? '1 consulta' : `${ofDay.length} consultas`}
      </p>
    </DashboardCard>
  )
}

/** Real numbers only: appointments per day this week, and three rings from the own agenda. */
function ActivityCard({ week, monday, ahead, todays, isLoading }: {
  week: { appointments: AgendaAppointment[]; rules: Parameters<typeof weekOccupancy>[0] } | undefined
  monday: string
  ahead: AgendaAppointment[]
  todays: AgendaAppointment[]
  isLoading: boolean
}) {
  const days = perDay(week?.appointments ?? [], monday)
  const highest = Math.max(1, ...days.map((entry) => entry.count))
  const today = clinicToday()
  const occupancy = weekOccupancy(week?.rules ?? [], week?.appointments ?? [], monday)
  const confirmed = confirmedShare(ahead)
  const progress = todayProgress(todays)
  return (
    <DashboardCard id="home-activity" title="A minha atividade" className="h-full">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <figure className="flex flex-col gap-1">
          <figcaption className="text-xs text-slate-600">Consultas por dia, esta semana</figcaption>
          <ol className="flex h-[4.5rem] items-end gap-3">
            {days.map(({ day, count }, index) => (
              <li key={day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] font-semibold leading-none tabular-nums text-slate-700" aria-hidden="true">{count}</span>
                <span aria-hidden="true" className={`w-full max-w-8 rounded-t-md ${day === today ? 'bg-teal-600' : 'bg-teal-300'}`} style={{ height: `${Math.max(4, (count / highest) * 100)}%` }} />
                <span className="text-[11px] leading-none text-slate-500" aria-hidden="true">{WEEKDAYS[index]}</span>
                <span className="sr-only">{`${formatDayKey(day)}: ${count === 1 ? '1 consulta' : `${count} consultas`}`}</span>
              </li>
            ))}
          </ol>
        </figure>
        <div className="grid grid-cols-3 gap-1">
          <PercentRing
            percent={isLoading ? null : share(occupancy.booked, occupancy.offered)}
            label="Agenda ocupada"
            detail={occupancy.offered ? `${hoursLabel(occupancy.booked)} de ${hoursLabel(occupancy.offered)}` : 'Sem horário'}
            tone={occupancy.offered && occupancy.booked / occupancy.offered >= 0.5 ? 'good' : 'warn'}
            to="/app/agenda"
          />
          <PercentRing
            percent={share(confirmed.confirmed, confirmed.total)}
            label="Presenças confirmadas"
            detail={confirmed.total ? `${confirmed.confirmed} de ${confirmed.total} · 7 dias` : 'Sem consultas'}
            tone={confirmedTone(confirmed.confirmed, confirmed.total)}
            to="/app/consultas"
          />
          <PercentRing
            percent={share(progress.done, progress.total)}
            label="Feitas hoje"
            detail={progress.total ? `${progress.done} de ${progress.total}` : 'Sem consultas'}
            tone="good"
            to="/app/agenda"
          />
        </div>
      </div>
    </DashboardCard>
  )
}

function PatientsCard() {
  const patients = usePatientsPage(1, PATIENTS_SHOWN)
  const total = patients.data?.total
  return (
    <DashboardCard
      id="home-patients"
      title={`Os meus pacientes${total === undefined ? '' : ` · ${total}`}`}
      action={{ label: 'Ver todos', to: '/app/pacientes' }}
      className="h-full"
    >
      {patients.isLoading && <CardNote>A carregar…</CardNote>}
      {patients.isError && <ErrorState message={toUserMessage(patients.error)} onRetry={() => patients.refetch()} />}
      {patients.data && patients.data.items.length === 0 && <CardNote>Sem pacientes atribuídos.</CardNote>}
      <ul className="flex flex-col">
        {patients.data?.items.map((patient) => (
          <li key={patient.id}>
            <Link to={`/app/pacientes/${patient.id}`} className="flex items-center gap-2 rounded-xl px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              <PatientAvatar patientId={patient.id} name={patient.full_name} size="xs" />
              <span className="truncate">{patient.full_name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}

/**
 * Home for doctors, nurses and physiotherapists, built like the patient's home: cards that
 * fit one desktop screen (1280×820). Today's agenda and what waits (once each, no counters
 * the menu already shows), the next days grouped by day with the month beside them, and the
 * week in real numbers. Everything comes from the own agenda (GET /scheduling/agenda), the
 * conversations, the appointment requests and the care team: no placeholder data.
 */
export function ClinicianDashboard() {
  const { user } = useSession()
  const profile = hyperspaceProfile(user)
  const clinicName = useOwnClinicName()
  const today = clinicToday()
  const monday = mondayOf(today)
  const ahead = useAgenda(today, addDays(today, 7))
  const week = useAgenda(monday, addDays(monday, 6))
  const messaging = canUseMessaging(user)
  const chart = canOpenClinicalChart(user)

  if (!user || !profile) return null
  const aheadItems = ahead.data?.appointments ?? []
  const todays = aheadItems.filter((appointment) => clinicDateKey(appointment.scheduled_at) === today)
  const nextDays = aheadItems.filter((appointment) => clinicDateKey(appointment.scheduled_at) > today)
  const hasAbsence = (ahead.data?.absences ?? []).some((absence) => clinicDateKey(absence.starts_at) <= today && clinicDateKey(absence.ends_at) >= today)

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3">
      <PageHeader
        compact
        title={`${greeting(new Date())}, ${greetingNameOf(user.full_name)}`}
        subtitle={[PROFILE_LABELS[profile], clinicName, formatClinicDay(new Date().toISOString())].filter(Boolean).join(' · ')}
        actions={
          <Link to="/app/agenda" className="inline-flex h-11 items-center gap-2 rounded-full bg-amber-400 px-4 text-sm font-semibold text-slate-900 shadow-sm hover:bg-amber-300 lg:h-9">
            <Icon name="calendarPlus" className="h-4 w-4" />
            A minha agenda
          </Link>
        }
      />

      <div className="grid gap-3 lg:grid-cols-12">
        <div className={`min-w-0 ${messaging || chart ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
          <TodayCard todays={todays} isLoading={ahead.isLoading} error={ahead.error} onRetry={() => ahead.refetch()} chart={chart} hasAbsence={hasAbsence} />
        </div>
        {(messaging || chart) && (
          <div className="min-w-0 lg:col-span-4">
            <PendingCard messaging={messaging} chart={chart} />
          </div>
        )}

        <div className="min-w-0 lg:col-span-8">
          <NextDaysCard appointments={nextDays} isLoading={ahead.isLoading} chart={chart} />
        </div>
        <div className="min-w-0 lg:col-span-4">
          <CalendarCard today={today} />
        </div>

        <div className={`min-w-0 ${chart ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
          <ActivityCard week={week.data} monday={monday} ahead={aheadItems} todays={todays} isLoading={week.isLoading} />
        </div>
        {chart && (
          <div className="min-w-0 lg:col-span-4">
            <PatientsCard />
          </div>
        )}
      </div>
    </div>
  )
}

import { Link } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { Icon } from '../../components/Icon'
import { Panel, PanelLink, PanelState } from '../../components/hyperspace/Panel'
import { PatientAvatar } from '../../components/PatientAvatar'
import { headerActionClass, PageHeader } from '../../components/PageHeader'
import { useUnreadNotificationCount } from '../../hooks/useClinicalData'
import { usePatientsPage } from '../../hooks/useClinicData'
import { usePendingRequestCount } from '../../hooks/useHyperspace'
import { useConversations } from '../../hooks/useMessages'
import { useAgenda } from '../../hooks/useScheduling'
import { useSession } from '../../hooks/useSession'
import { addDays, clinicToday, formatClinicDay, formatClinicTime } from '../../lib/clinicTime'
import { canOpenClinicalChart, hyperspaceProfile, PROFILE_LABELS } from '../../lib/hyperspace'
import { greeting } from '../../lib/greeting'
import { canUseMessaging } from '../../lib/messaging'
import type { AppointmentStatus } from '../../types/api'
import type { AgendaAppointment } from '../../types/scheduling'

const UPCOMING_DAYS = 7

/**
 * One agenda row. Opening the chart is a plain link: it never changes the
 * appointment's state (status changes are explicit actions elsewhere).
 */
export function AgendaRow({ appointment, showDay = false, chartLinks }: { appointment: AgendaAppointment; showDay?: boolean; chartLinks: boolean }) {
  const inactive = appointment.status === 'cancelled' || appointment.status === 'no_show'
  return (
    <li className={`grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 px-4 py-3 text-base ${inactive ? 'opacity-60' : ''}`}>
      <span className="tabular-nums text-slate-700">
        {showDay && <span className="block text-xs text-slate-500">{formatClinicDay(appointment.scheduled_at)}</span>}
        {formatClinicTime(appointment.scheduled_at)}
      </span>
      <span className="flex min-w-0 items-center gap-3">
        {chartLinks && <PatientAvatar patientId={appointment.patient_id} name={appointment.patient_name} size="sm" />}
        <span className="min-w-0">
        {chartLinks && !inactive ? (
          <Link to={`/app/pacientes/${appointment.patient_id}?consulta=${appointment.id}`} className="block truncate font-semibold text-slate-900 hover:text-teal-700">
            {appointment.patient_name}
          </Link>
        ) : (
          <span className="block truncate font-semibold text-slate-900">{appointment.patient_name}</span>
        )}
        <span className="block truncate text-xs text-slate-500">
          {appointment.appointment_type} · até {formatClinicTime(appointment.ends_at)}
          {appointment.patient_confirmed && !inactive && ' · presença confirmada pelo paciente'}
        </span>
        </span>
      </span>
      <AppointmentStatusBadge status={appointment.status as AppointmentStatus} />
    </li>
  )
}

function Counter({ label, value, to, isLoading }: { label: string; value: number | undefined; to: string; isLoading: boolean }) {
  return (
    <Link to={to} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-100">
      <span className="text-slate-700">{label}</span>
      <span className={`min-w-7 rounded-full px-2 text-center text-xs font-semibold leading-6 ${value ? 'bg-red-500 text-white' : 'bg-slate-100 text-slate-600'}`}>
        {isLoading ? '…' : (value ?? '—')}
      </span>
    </Link>
  )
}

/**
 * Home for doctors, nurses and physiotherapists: today's agenda and the next
 * days from GET /scheduling/agenda (own agenda), pending work from the real
 * message, notification and appointment-request endpoints, and the care team's
 * patients. Nothing here is computed from demo or placeholder data.
 */
export function ClinicianDashboard() {
  const { user } = useSession()
  const profile = hyperspaceProfile(user)
  const today = clinicToday()
  const agendaToday = useAgenda(today, today)
  const upcoming = useAgenda(addDays(today, 1), addDays(today, UPCOMING_DAYS))
  const messaging = canUseMessaging(user)
  const chart = canOpenClinicalChart(user)
  const conversations = useConversations(1, 20, messaging)
  const notifications = useUnreadNotificationCount()
  const requests = usePendingRequestCount(chart)
  const patients = usePatientsPage(1, 8)

  if (!user || !profile) return null
  const todays = agendaToday.data?.appointments ?? []
  const active = todays.filter((appointment) => appointment.status !== 'cancelled' && appointment.status !== 'no_show')
  const unread = (conversations.data?.items ?? []).filter((conversation) => conversation.unread_count > 0)
  const next = (upcoming.data?.appointments ?? []).filter((appointment) => appointment.status === 'scheduled' || appointment.status === 'confirmed').slice(0, 10)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title={`${greeting(new Date())}, ${user.full_name}`}
        subtitle={`${PROFILE_LABELS[profile]} · ${formatClinicDay(new Date().toISOString())}`}
        actions={
          <Link to="/app/agenda" className={headerActionClass}>
            <Icon name="calendarPlus" className="h-4 w-4" /> Agenda semanal
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Panel title="Consultas de hoje" count={agendaToday.data ? active.length : undefined} action={<PanelLink to="/app/agenda">Ver agenda</PanelLink>}>
            <PanelState
              isLoading={agendaToday.isLoading}
              error={agendaToday.error}
              onRetry={() => agendaToday.refetch()}
              isEmpty={todays.length === 0}
              empty="Sem consultas marcadas para hoje."
            >
              <ul className="divide-y divide-slate-100">
                {todays.map((appointment) => <AgendaRow key={appointment.id} appointment={appointment} chartLinks={chart} />)}
              </ul>
              {(agendaToday.data?.absences.length ?? 0) > 0 && (
                <p className="border-t border-slate-100 px-4 py-2 text-xs text-amber-800">Tem ausências registadas hoje: a agenda não aceita marcações nesses períodos.</p>
              )}
            </PanelState>
          </Panel>

          <Panel title={`Próximos ${UPCOMING_DAYS} dias`} count={upcoming.data ? next.length : undefined}>
            <PanelState
              isLoading={upcoming.isLoading}
              error={upcoming.error}
              onRetry={() => upcoming.refetch()}
              isEmpty={next.length === 0}
              empty="Sem consultas nos próximos dias."
            >
              <ul className="divide-y divide-slate-100">
                {next.map((appointment) => <AgendaRow key={appointment.id} appointment={appointment} showDay chartLinks={chart} />)}
              </ul>
            </PanelState>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Pendentes">
            <div className="divide-y divide-slate-100">
              {messaging && <Counter label="Conversas por ler" value={unread.length} to="/app/mensagens" isLoading={conversations.isLoading} />}
              <Counter label="Notificações por ler" value={notifications.data?.count} to="/app/notificacoes" isLoading={notifications.isLoading} />
              {chart && <Counter label="Pedidos de consulta pendentes" value={requests.data} to="/app/consultas" isLoading={requests.isLoading} />}
            </div>
          </Panel>

          {messaging && (
            <Panel title="Mensagens por ler" action={<PanelLink to="/app/mensagens">Abrir caixa</PanelLink>}>
              <PanelState isLoading={conversations.isLoading} error={conversations.error} onRetry={() => conversations.refetch()} isEmpty={unread.length === 0} empty="Nenhuma conversa por ler.">
                <ul className="divide-y divide-slate-100">
                  {unread.slice(0, 5).map((conversation) => (
                    <li key={conversation.id}>
                      <Link to={`/app/mensagens/${conversation.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-100">
                        <span className="truncate font-medium text-slate-900">{conversation.patient_name}</span>
                        <span className="rounded-full bg-red-500 px-2 text-xs font-semibold leading-5 text-white">{conversation.unread_count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </PanelState>
            </Panel>
          )}

          {chart && (
            <Panel title="Os meus pacientes" count={patients.data?.total} action={<PanelLink to="/app/pacientes">Ver todos</PanelLink>}>
              <PanelState isLoading={patients.isLoading} error={patients.error} onRetry={() => patients.refetch()} isEmpty={(patients.data?.items.length ?? 0) === 0} empty="Sem pacientes atribuídos.">
                <ul className="divide-y divide-slate-100">
                  {patients.data?.items.map((patient) => (
                    <li key={patient.id}>
                      <Link to={`/app/pacientes/${patient.id}`} className="flex items-center gap-3 px-4 py-2.5 text-base font-semibold text-slate-900 hover:bg-slate-100">
                        <PatientAvatar patientId={patient.id} name={patient.full_name} size="sm" />
                        <span className="truncate">{patient.full_name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </PanelState>
            </Panel>
          )}
        </div>
      </div>
    </div>
  )
}

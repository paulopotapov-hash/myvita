import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { Avatar } from '../../components/Avatar'
import { CardNote, DashboardCard } from '../../components/dashboard/DashboardCard'
import { PercentRing } from '../../components/dashboard/PercentRing'
import { ErrorState } from '../../components/ErrorState'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { usePatientsPage, useStaff } from '../../hooks/useClinicData'
import { useAppointmentList, usePendingRequestCount } from '../../hooks/useHyperspace'
import { useOwnClinicName } from '../../hooks/useOwnClinicName'
import { useSession } from '../../hooks/useSession'
import { clinicToday, formatClinicDay, formatClinicTime } from '../../lib/clinicTime'
import { toUserMessage } from '../../lib/errorMessages'
import { greeting } from '../../lib/greeting'
import { greetingNameOf } from '../../lib/initials'
import { STAFF_ROLE_LABELS } from '../../lib/roles'
import { auditEventsService } from '../../services/auditEvents'
import { staffPhotoImageUrl } from '../../services/staffPhotos'
import type { AppointmentPublic, StaffPublic } from '../../types/api'
import { confirmedTone, share } from '../patient/home/activityRings'

/** How much each card shows: the home fits one 1280×820 screen. */
const TODAY_SHOWN = 6
const TEAM_SHOWN = 6

function photoOf(member: StaffPublic | undefined) {
  return member?.photo_id ? staffPhotoImageUrl(member.photo_id) : null
}

/** The clinic's appointments today, by time, with the professional's photo. */
function TodayCard({ appointments, total, staffById, isLoading, error, onRetry }: {
  appointments: AppointmentPublic[]
  total: number
  staffById: Map<string, StaffPublic>
  isLoading: boolean
  error: unknown
  onRetry: () => void
}) {
  const active = appointments.filter((appointment) => appointment.status === 'scheduled' || appointment.status === 'confirmed').length
  return (
    <DashboardCard
      id="admin-today"
      title={`Consultas de hoje${isLoading ? '' : ` · ${active}`}`}
      action={{ label: total > TODAY_SHOWN ? `Ver consultas (${total})` : 'Ver consultas', to: '/app/consultas' }}
      className="h-full"
    >
      {isLoading && <CardNote>A carregar…</CardNote>}
      {Boolean(error) && <ErrorState message={toUserMessage(error)} onRetry={onRetry} />}
      {!isLoading && !error && appointments.length === 0 && <CardNote>Sem consultas marcadas para hoje na clínica.</CardNote>}
      {appointments.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-100">
          {appointments.slice(0, TODAY_SHOWN).map((appointment) => {
            const professional = staffById.get(appointment.staff_id)
            const name = appointment.staff_name ?? professional?.full_name ?? 'Profissional'
            const inactive = appointment.status === 'cancelled' || appointment.status === 'no_show'
            return (
              <li key={appointment.id} className={`grid grid-cols-[3.25rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3 py-1.5 ${inactive ? 'opacity-60' : ''}`}>
                <span className="text-sm font-semibold tabular-nums text-slate-700">{formatClinicTime(appointment.scheduled_at)}</span>
                <span className="truncate text-sm font-semibold text-slate-900">{appointment.patient_name ?? 'Paciente'}</span>
                <span className="flex min-w-0 items-center gap-2 text-sm text-slate-600">
                  <Avatar name={name} size="xs" photoUrl={photoOf(professional)} />
                  <span className="truncate">{name}</span>
                </span>
                <AppointmentStatusBadge status={appointment.status} />
              </li>
            )
          })}
        </ul>
      )}
    </DashboardCard>
  )
}

/** What needs the administrator, each once: requests to answer and security alerts. */
function PendingCard() {
  const requests = usePendingRequestCount()
  const alerts = useQuery({ queryKey: ['audit-events', 'alerts'], queryFn: ({ signal }) => auditEventsService.alerts(signal) })
  const pendingRequests = requests.data ?? 0
  const alertList = alerts.data ?? []
  const loading = requests.isLoading || alerts.isLoading
  return (
    <DashboardCard id="admin-pending" title="Por tratar" className="h-full">
      {loading && <CardNote>A carregar…</CardNote>}
      {alerts.isError && <ErrorState message={toUserMessage(alerts.error)} onRetry={() => alerts.refetch()} />}
      {!loading && pendingRequests === 0 && alertList.length === 0 && <CardNote>Nada por tratar. Está tudo em dia.</CardNote>}
      <ul className="flex flex-col gap-1">
        {pendingRequests > 0 && (
          <li>
            <Link to="/app/consultas" className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-slate-50">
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
        {alertList.length > 0 && (
          <li>
            <Link to="/app/auditoria" className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-slate-50">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700" aria-hidden="true">
                <Icon name="shield" className="h-4 w-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-semibold text-slate-900">
                  {alertList.length === 1 ? '1 alerta de segurança' : `${alertList.length} alertas de segurança`}
                </span>
                <span className="truncate text-xs text-slate-500">{alertList[0].description} · últimas 24 h</span>
              </span>
              <Icon name="forward" className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          </li>
        )}
      </ul>
    </DashboardCard>
  )
}

/** The clinic's day in rings, next to the patients' total. */
function ClinicDayCard({ appointments, staff, patientsTotal, isLoading }: {
  appointments: AppointmentPublic[]
  staff: StaffPublic[]
  patientsTotal: number | undefined
  isLoading: boolean
}) {
  const held = appointments.filter((appointment) => appointment.status !== 'cancelled')
  const upcoming = appointments.filter((appointment) => appointment.status === 'scheduled' || appointment.status === 'confirmed')
  const confirmed = upcoming.filter((appointment) => appointment.status === 'confirmed' || appointment.patient_confirmed_at).length
  const done = held.filter((appointment) => appointment.status === 'completed').length
  const activeStaff = staff.filter((member) => member.is_active).length
  return (
    <DashboardCard id="admin-day" title="A clínica hoje" className="h-full">
      <div className="grid gap-3 md:grid-cols-[minmax(0,0.7fr)_minmax(0,2fr)]">
        {/* The team's size is in the Equipa card: only the patients' total here. */}
        <Link to="/app/pacientes" className="flex flex-col justify-center self-center rounded-xl bg-slate-50 px-3 py-2.5 hover:bg-slate-100">
          <span className="text-xs text-slate-500">Pacientes</span>
          <span className="text-2xl font-semibold tabular-nums text-slate-900">{patientsTotal ?? '—'}</span>
        </Link>
        <div className="grid grid-cols-3 gap-1">
          <PercentRing
            percent={isLoading ? null : share(confirmed, upcoming.length)}
            label="Confirmadas"
            detail={upcoming.length ? `${confirmed} de ${upcoming.length} por atender` : 'Nada por atender'}
            tone={confirmedTone(confirmed, upcoming.length)}
            to="/app/consultas"
          />
          <PercentRing
            percent={isLoading ? null : share(done, held.length)}
            label="Feitas hoje"
            detail={held.length ? `${done} de ${held.length}` : 'Sem consultas'}
            tone="good"
            to="/app/consultas"
          />
          <PercentRing
            percent={isLoading ? null : share(activeStaff, staff.length)}
            label="Acesso ativo"
            detail={staff.length ? `${activeStaff} de ${staff.length} profissionais` : 'Sem equipa'}
            tone={activeStaff === staff.length ? 'good' : 'warn'}
            to="/app/equipa"
          />
        </div>
      </div>
    </DashboardCard>
  )
}

function TeamCard({ staff, isLoading }: { staff: StaffPublic[]; isLoading: boolean }) {
  // Active people first, in the directory's order.
  const shown = [...staff].sort((a, b) => Number(b.is_active) - Number(a.is_active)).slice(0, TEAM_SHOWN)
  return (
    <DashboardCard id="admin-team" title={`Equipa${isLoading ? '' : ` · ${staff.length}`}`} action={{ label: 'Gerir equipa', to: '/app/equipa' }} className="h-full">
      {isLoading && <CardNote>A carregar…</CardNote>}
      {!isLoading && staff.length === 0 && <CardNote>Ainda não há profissionais. Convide o primeiro em Equipa.</CardNote>}
      <ul className="grid grid-cols-2 gap-1">
        {shown.map((member) => (
          <li key={member.id} className={`flex min-w-0 items-center gap-2 px-1.5 py-1 ${member.is_active ? '' : 'opacity-60'}`}>
            <Avatar name={member.full_name} size="sm" photoUrl={photoOf(member)} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-sm font-semibold text-slate-900">{member.full_name}</span>
              <span className="truncate text-xs text-slate-500">{member.is_active ? STAFF_ROLE_LABELS[member.staff_role] : 'Acesso desativado'}</span>
            </span>
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}

/**
 * Home of the clinic administrator, built like the patient's and the clinician's: cards that
 * fit one desktop screen. Today's appointments in the clinic, what waits (requests, security
 * alerts), the day in rings and the team with photos. No buttons that repeat the menu.
 */
export function AdminDashboard() {
  const { user } = useSession()
  const clinicName = useOwnClinicName()
  const today = clinicToday()
  // Totals come from X-Total-Count, not from the length of one loaded page.
  const patients = usePatientsPage(1, 1)
  const staff = useStaff()
  const appointments = useAppointmentList({ from: today, to: today, pageSize: 100 })
  const staffList = staff.data ?? []
  const staffById = new Map(staffList.map((member) => [member.id, member]))
  const todays = [...(appointments.data?.items ?? [])].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3">
      <PageHeader
        compact
        title={`${greeting(new Date())}, ${greetingNameOf(user?.full_name ?? '')}`}
        subtitle={['Administração da clínica', clinicName, formatClinicDay(new Date().toISOString())].filter(Boolean).join(' · ')}
      />
      {staff.isError && <ErrorState message={toUserMessage(staff.error)} onRetry={() => staff.refetch()} />}

      <div className="grid gap-3 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <TodayCard
            appointments={todays}
            total={appointments.data?.total ?? 0}
            staffById={staffById}
            isLoading={appointments.isLoading}
            error={appointments.error}
            onRetry={() => appointments.refetch()}
          />
        </div>
        <div className="min-w-0 lg:col-span-4">
          <PendingCard />
        </div>
        <div className="min-w-0 lg:col-span-6">
          <ClinicDayCard appointments={todays} staff={staffList} patientsTotal={patients.data?.total} isLoading={appointments.isLoading || staff.isLoading} />
        </div>
        <div className="min-w-0 lg:col-span-6">
          <TeamCard staff={staffList} isLoading={staff.isLoading} />
        </div>
      </div>
    </div>
  )
}

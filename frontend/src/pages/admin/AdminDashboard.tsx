import { Link } from 'react-router-dom'
import { EmptyState } from '../../components/EmptyState'
import { Icon, type IconName } from '../../components/Icon'
import { headerActionClass, PageHeader } from '../../components/PageHeader'
import { usePatientsPage, useStaff } from '../../hooks/useClinicData'
import { useAppointmentList } from '../../hooks/useHyperspace'
import { clinicToday, formatClinicDay } from '../../lib/clinicTime'
import { greeting } from '../../lib/greeting'
import { useOwnClinicName } from '../../hooks/useOwnClinicName'
import { useSession } from '../../hooks/useSession'
import { ErrorState } from '../../components/ErrorState'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { toUserMessage } from '../../lib/errorMessages'

export function AdminDashboard() {
  const { user } = useSession()
  const clinicName = useOwnClinicName()
  // Totals come from X-Total-Count, not from the length of one loaded page.
  const patients = usePatientsPage(1, 1)
  const staff = useStaff()
  const today = clinicToday()
  const appointments = useAppointmentList({ from: today, to: today, statuses: ['scheduled', 'confirmed'], pageSize: 1 })
  const firstError = patients.error ?? staff.error ?? appointments.error
  const isLoading = patients.isLoading || staff.isLoading || appointments.isLoading

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title={`${greeting(new Date())}, ${user?.full_name ?? ''}`}
        subtitle={`Administração da clínica · ${clinicName ? `${clinicName} · ` : ''}${formatClinicDay(new Date().toISOString())}`}
        actions={
          <>
            <Link to="/app/equipa" className={headerActionClass}>Gerir equipa</Link>
            <Link to="/app/pacientes" className={headerActionClass}>Ver pacientes</Link>
            <Link to="/app/consultas" className={headerActionClass}>Ver consultas</Link>
          </>
        }
      />

      {isLoading && <LoadingSpinner label="A carregar resumo da clínica…" />}
      {firstError && (
        <ErrorState
          message={toUserMessage(firstError)}
          onRetry={() => {
            patients.refetch()
            staff.refetch()
            appointments.refetch()
          }}
        />
      )}
      {!isLoading && !firstError && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Pacientes" icon="users" value={patients.data?.total} to="/app/pacientes" />
          <StatCard label="Equipa" icon="team" value={staff.data?.length} to="/app/equipa" />
          <StatCard label="Consultas por atender hoje" icon="calendar" value={appointments.data?.total} to="/app/consultas" />
        </div>
      )}
      {!isLoading && !firstError && patients.data?.total === 0 && <EmptyState title="Sem pacientes" description="Ainda não existem pacientes nesta clínica." action={<Link to="/app/pacientes" className="font-medium text-teal-700 hover:underline">Abrir pacientes</Link>} />}

    </div>
  )
}

function StatCard({ label, icon, value, to }: { label: string; icon: IconName; value: number | undefined; to: string }) {
  return (
    <Link to={to} className="flex items-center gap-4 rounded-2xl bg-slate-50 p-5 transition-colors hover:border-teal-300 hover:bg-teal-50/40">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700" aria-hidden="true">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-slate-500">{label}</span>
        <span className="block text-3xl font-semibold text-slate-900">{value ?? '—'}</span>
      </span>
    </Link>
  )
}

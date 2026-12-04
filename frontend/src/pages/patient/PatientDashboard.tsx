import { Link } from 'react-router-dom'
import { ErrorState } from '../../components/ErrorState'
import { Icon } from '../../components/Icon'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { PageHeader } from '../../components/PageHeader'
import { useAppointments } from '../../hooks/useClinicData'
import { useUnreadConversationsCount } from '../../hooks/useMessages'
import { useOwnClinicName } from '../../hooks/useOwnClinicName'
import { useUnopenedResultIds } from '../../hooks/useResultNotifications'
import { useSession } from '../../hooks/useSession'
import { isUpcoming } from '../../lib/appointments'
import { clinicDateKey, clinicToday, formatClinicDay } from '../../lib/clinicTime'
import { toUserMessage } from '../../lib/errorMessages'
import { greeting } from '../../lib/greeting'
import { firstNameOf } from '../../lib/initials'
import type { AppointmentPatientView } from '../../types/api'
import { ActivityCard } from './home/ActivityCard'
import { AppointmentsCard } from './home/AppointmentsCard'
import { CalendarCard } from './home/CalendarCard'
import { MessagesCard } from './home/MessagesCard'
import { RecentResultsCard } from './home/RecentResultsCard'
import { TreatmentCard } from './home/TreatmentCard'

/**
 * Patient home, as a dashboard that fits one desktop screen (the 1280x820 app window):
 * health pills by the greeting; latest results (X-rays as pictures) and messages; the next
 * appointments with a month calendar; activity in real numbers and the active medication.
 * Twelve columns from 1024px (8 + 4); one column below, in reading order.
 */
export function PatientDashboard() {
  const { user } = useSession()
  const patientId = user?.patient_id ?? ''
  const appointments = useAppointments()
  const unreadMessages = useUnreadConversationsCount(true)
  const unopenedResults = useUnopenedResultIds()
  const clinicName = useOwnClinicName()

  const now = new Date()
  const today = clinicToday(now)
  const own = (appointments.data ?? []).filter((item): item is AppointmentPatientView => item.view === 'patient')
  const notCancelled = own.filter((appointment) => appointment.status !== 'cancelled')
  const upcoming = own
    .filter((appointment) => isUpcoming(appointment, now))
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  const nextDay = upcoming[0] ? clinicDateKey(upcoming[0].scheduled_at) : null

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3">
      <PageHeader
        compact
        title={`${greeting(now)}, ${firstNameOf(user?.full_name ?? '')}`}
        subtitle={`${clinicName ? `${clinicName} · ` : ''}${formatClinicDay(now.toISOString())}`}
        actions={
          <>
            <Link
              to="/patient/consultas/marcar"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-amber-400 px-4 text-sm font-semibold text-slate-900 shadow-sm hover:bg-amber-300 lg:h-9"
            >
              <Icon name="calendarPlus" className="h-4 w-4" />
              Marcar consulta
            </Link>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          {patientId && <RecentResultsCard patientId={patientId} unopened={unopenedResults} />}
        </div>
        <div className="min-w-0 lg:col-span-4">
          <MessagesCard />
        </div>

        <div className="min-w-0 lg:col-span-8">
          {appointments.isLoading && <LoadingSpinner label="A carregar as consultas…" />}
          {appointments.isError && <ErrorState message={toUserMessage(appointments.error)} onRetry={() => appointments.refetch()} />}
          {appointments.data && <AppointmentsCard upcoming={upcoming} />}
        </div>
        <div className="min-w-0 lg:col-span-4">
          {appointments.data && <CalendarCard appointments={notCancelled} today={today} firstDay={nextDay} />}
        </div>

        <div className="min-w-0 lg:col-span-8">
          {appointments.data && (
            <ActivityCard
              appointments={own}
              today={today}
              nextDay={nextDay}
              unreadMessages={unreadMessages}
              unopenedResults={unopenedResults.length}
            />
          )}
        </div>
        <div className="min-w-0 lg:col-span-4">
          {patientId && <TreatmentCard patientId={patientId} />}
        </div>
      </div>
    </div>
  )
}

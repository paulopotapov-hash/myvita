import { Link } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../../components/AppointmentStatusBadge'
import { Avatar } from '../../../components/Avatar'
import { CardNote, DashboardCard } from '../../../components/dashboard/DashboardCard'
import { specialtyDot } from '../../../components/dashboard/specialtyColor'
import { formatClinicDate, formatClinicShortDay, formatClinicTime } from '../../../lib/clinicTime'
import { staffPhotoImageUrl } from '../../../services/staffPhotos'
import type { AppointmentPatientView } from '../../../types/api'

const SHOWN = 4

/** The next appointments as a table: professional, specialty, date, time and state. */
export function AppointmentsCard({ upcoming }: { upcoming: AppointmentPatientView[] }) {
  return (
    <DashboardCard
      id="home-appointments"
      title="As minhas consultas"
      action={{ label: upcoming.length > SHOWN ? `Ver todas (${upcoming.length})` : 'Ver todas', to: '/patient/consultas' }}
      className="h-full"
    >
      {upcoming.length === 0 ? (
        <CardNote>
          Não tem consultas marcadas.{' '}
          <Link to="/patient/consultas/marcar" className="font-semibold text-teal-700 hover:text-teal-800">Pedir uma consulta</Link>
        </CardNote>
      ) : (
        <>
        {/* Phones: one card per appointment. */}
        <ul className="flex flex-col gap-2 sm:hidden">
          {upcoming.slice(0, SHOWN).map((appointment) => (
            <li key={appointment.id}>
              <Link
                to={`/patient/consultas/${encodeURIComponent(appointment.id)}`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5 hover:bg-slate-50"
              >
                <Avatar
                  name={appointment.staff_name}
                  photoUrl={appointment.staff_photo_id ? staffPhotoImageUrl(appointment.staff_photo_id) : null}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold text-slate-900">{appointment.staff_name}</span>
                  <span className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${specialtyDot(appointment.specialty)}`} />
                    <span className="truncate">{appointment.specialty ?? appointment.appointment_type}</span>
                  </span>
                  <span className="text-sm tabular-nums text-slate-600">
                    {formatClinicDate(appointment.scheduled_at)} · {formatClinicTime(appointment.scheduled_at)}
                  </span>
                  <AppointmentStatusBadge status={appointment.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {/* From 640px: the table. The professional's name opens the appointment. */}
        <div className="-mx-4 hidden sm:block">
          <table className="w-full table-fixed text-left text-sm">
            <caption className="sr-only">Próximas consultas</caption>
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[23%]" />
              <col className="w-[22%]" />
              <col className="w-[21%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th scope="col" className="px-4 pb-1.5 font-semibold">Profissional</th>
                <th scope="col" className="px-2 pb-1.5 font-semibold">Especialidade</th>
                <th scope="col" className="px-2 pb-1.5 font-semibold">Data e hora</th>
                <th scope="col" className="px-4 pb-1.5 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {upcoming.slice(0, SHOWN).map((appointment) => (
                <tr key={appointment.id} className="hover:bg-slate-50">
                  <td className="px-4 py-1">
                    <Link
                      to={`/patient/consultas/${encodeURIComponent(appointment.id)}`}
                      className="flex min-w-0 items-center gap-2.5 font-medium text-slate-900 hover:text-teal-700"
                    >
                      <Avatar
                        name={appointment.staff_name}
                        size="xs"
                        photoUrl={appointment.staff_photo_id ? staffPhotoImageUrl(appointment.staff_photo_id) : null}
                      />
                      <span className="truncate">{appointment.staff_name}</span>
                    </Link>
                  </td>
                  <td className="px-2 py-1">
                    <span className="flex min-w-0 items-center gap-2 text-slate-700">
                      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${specialtyDot(appointment.specialty)}`} />
                      <span className="truncate">{appointment.specialty ?? appointment.appointment_type}</span>
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 tabular-nums text-slate-700">
                    {formatClinicShortDay(appointment.scheduled_at)}
                    <span className="text-slate-500"> · {formatClinicTime(appointment.scheduled_at)}</span>
                  </td>
                  <td className="px-4 py-1"><AppointmentStatusBadge status={appointment.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </DashboardCard>
  )
}

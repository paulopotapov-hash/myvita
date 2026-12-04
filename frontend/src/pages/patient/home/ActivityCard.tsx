import { DashboardCard } from '../../../components/dashboard/DashboardCard'
import { PercentRing } from '../../../components/dashboard/PercentRing'
import { useClinicalResults } from '../../../hooks/useClinicalResults'
import { useVitalSigns } from '../../../hooks/useVitalSigns'
import { clinicDateKey } from '../../../lib/clinicTime'
import { formatMonth, formatShortMonth, shiftMonth } from '../../../lib/monthGrid'
import type { AppointmentPatientView } from '../../../types/api'
import {
  RESULTS_FOR_RINGS,
  analysesInRange,
  analysesTone,
  confirmedAppointments,
  confirmedTone,
  latestOxygen,
  oxygenTone,
  share,
} from './activityRings'

const MONTHS = 6

/**
 * Real numbers only: completed appointments per month over the last six months, and three
 * rings, each a real proportion that opens its page: analyses within their reference range
 * (latest value of each), upcoming appointments confirmed (by the clinic or the patient), and the latest SpO₂.
 */
export function ActivityCard({ patientId, appointments, upcoming, today }: {
  patientId: string
  appointments: AppointmentPatientView[]
  upcoming: AppointmentPatientView[]
  today: string
}) {
  const results = useClinicalResults(patientId, 1, RESULTS_FOR_RINGS)
  const vitals = useVitalSigns(patientId)
  const thisMonth = today.slice(0, 7)
  const months = Array.from({ length: MONTHS }, (_, index) => shiftMonth(thisMonth, index - MONTHS + 1))
  const completed = appointments.filter((appointment) => appointment.status === 'completed')
  const perMonth = months.map((month) => completed.filter((appointment) => clinicDateKey(appointment.scheduled_at).startsWith(month)).length)
  const highest = Math.max(1, ...perMonth)
  const analyses = analysesInRange(results.data?.items ?? [])
  const attendance = confirmedAppointments(upcoming)
  const oxygen = latestOxygen(vitals.data ?? [])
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
        <div className="grid grid-cols-3 gap-1">
          <PercentRing
            percent={share(analyses.inRange, analyses.total)}
            label="Análises normais"
            detail={analyses.total ? `${analyses.inRange} de ${analyses.total}` : 'Sem análises'}
            tone={analysesTone(analyses.inRange, analyses.total)}
            to="/patient/resultados"
          />
          <PercentRing
            percent={share(attendance.confirmed, attendance.total)}
            label="Consultas confirmadas"
            detail={attendance.total ? `${attendance.confirmed} de ${attendance.total}` : 'Sem consultas'}
            tone={confirmedTone(attendance.confirmed, attendance.total)}
            to="/patient/consultas"
          />
          <PercentRing
            percent={oxygen}
            label="Saturação de O₂"
            detail={oxygen === null ? 'Sem medições' : 'Última medição'}
            tone={oxygen === null ? 'none' : oxygenTone(oxygen)}
            to="/patient/saude"
          />
        </div>
      </div>
    </DashboardCard>
  )
}

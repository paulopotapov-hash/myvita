import type { AppointmentStatus } from '../types/api'

const LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  completed: 'Concluída',
  cancelled: 'Cancelada',
  no_show: 'Faltou',
}

const DOTS: Record<AppointmentStatus, string> = {
  scheduled: 'bg-blue-500',
  confirmed: 'bg-teal-600',
  completed: 'bg-slate-400',
  cancelled: 'bg-red-500',
  no_show: 'bg-amber-500',
}

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-slate-900">
      <span className={`h-2 w-2 shrink-0 rounded-full ${DOTS[status]}`} aria-hidden="true" />
      {LABELS[status]}
    </span>
  )
}

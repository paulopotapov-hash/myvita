import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AppointmentRequestsPanel } from '../../components/AppointmentRequestsPanel'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Panel, PanelLink, PanelState } from '../../components/hyperspace/Panel'
import { headerActionClass, PageHeader } from '../../components/PageHeader'
import { useCancelAppointment, useUpdateAppointment } from '../../hooks/useClinicData'
import { useAppointmentList } from '../../hooks/useHyperspace'
import { useProfessionals } from '../../hooks/useScheduling'
import { useSession } from '../../hooks/useSession'
import { addDays, clinicToday, formatClinicDay, formatClinicTime } from '../../lib/clinicTime'
import { toUserMessage } from '../../lib/errorMessages'
import { greeting } from '../../lib/greeting'
import type { AppointmentPublic, AppointmentStatus } from '../../types/api'
import { ClinicalSelect } from '../../components/ClinicalSelect'

type StatusFilter = 'active' | 'all' | AppointmentStatus

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'active', label: 'Por atender' },
  { value: 'all', label: 'Todas' },
  { value: 'completed', label: 'Concluídas' },
  { value: 'cancelled', label: 'Canceladas' },
  { value: 'no_show', label: 'Faltas' },
]

function statusesFor(filter: StatusFilter): AppointmentStatus[] | undefined {
  if (filter === 'all') return undefined
  if (filter === 'active') return ['scheduled', 'confirmed']
  return [filter]
}

/**
 * Reception (administrative staff, staff_role=admin) and clinic administrators:
 * the clinic's agenda for a day from GET /appointments (server-side day,
 * professional and status filters), the status changes the backend allows
 * (confirm a scheduled appointment, record a no-show, cancel) and the pending
 * appointment requests. No clinical data: the backend gives this role none.
 */
export function ReceptionDashboard() {
  const { user } = useSession()
  const [day, setDay] = useState(clinicToday())
  const [staffId, setStaffId] = useState('')
  const [status, setStatus] = useState<StatusFilter>('active')
  const [toCancel, setToCancel] = useState<AppointmentPublic | null>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const professionals = useProfessionals()
  const agenda = useAppointmentList({ from: day, to: day, staffId: staffId || undefined, statuses: statusesFor(status), pageSize: 100 })
  const update = useUpdateAppointment()
  const cancel = useCancelAppointment()

  if (!user) return null
  const rows = agenda.data?.items ?? []
  const isToday = day === clinicToday()

  function changeStatus(appointment: AppointmentPublic, next: 'confirmed' | 'no_show', done: string) {
    setMessage(null)
    update.mutate(
      { id: appointment.id, payload: { status: next } },
      {
        onSuccess: () => setMessage({ kind: 'ok', text: done }),
        onError: (error) => setMessage({ kind: 'error', text: toUserMessage(error) }),
      },
    )
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title={`${greeting(new Date())}, ${user.full_name}`}
        subtitle={`Receção · ${formatClinicDay(new Date().toISOString())}`}
        actions={
          <>
            <Link to="/app/pacientes" className={headerActionClass}>Pacientes</Link>
            <Link to="/app/consultas" className="inline-flex h-10 items-center rounded-full bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700">Marcar ou reagendar</Link>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={isToday ? 'Agenda da clínica — hoje' : `Agenda da clínica — ${formatClinicDay(`${day}T12:00:00Z`)}`}
          count={agenda.data?.total}
          action={<PanelLink to="/app/agendas">Disponibilidade</PanelLink>}
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2 text-sm">
            <div className="flex items-center gap-1" role="group" aria-label="Dia">
              <button type="button" className="h-8 rounded-lg border border-slate-200 px-2 hover:bg-slate-100" onClick={() => setDay(addDays(day, -1))} aria-label="Dia anterior">‹</button>
              <input type="date" aria-label="Dia" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} className="h-8 rounded-lg border border-slate-200 px-2" />
              <button type="button" className="h-8 rounded-lg border border-slate-200 px-2 hover:bg-slate-100" onClick={() => setDay(addDays(day, 1))} aria-label="Dia seguinte">›</button>
              {!isToday && <button type="button" className="h-8 rounded-lg px-2 text-teal-700 hover:underline" onClick={() => setDay(clinicToday())}>Hoje</button>}
            </div>
            <ClinicalSelect
              label="Profissional"
              hideLabel
              compact
              className="w-56"
              value={staffId}
              onValueChange={setStaffId}
              options={[{ value: '', label: 'Todos os profissionais' }, ...(professionals.data ?? []).map((professional) => ({ value: professional.id, label: professional.full_name }))]}
            />
            <ClinicalSelect
              label="Estado"
              hideLabel
              compact
              className="w-40"
              value={status}
              onValueChange={(value) => setStatus(value as StatusFilter)}
              options={STATUS_FILTERS.map((filter) => ({ value: filter.value, label: filter.label }))}
            />
          </div>
          {message && (
            <p role={message.kind === 'error' ? 'alert' : 'status'} className={`border-b border-slate-100 px-4 py-2 text-sm ${message.kind === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>
              {message.text}
            </p>
          )}
          <PanelState isLoading={agenda.isLoading} error={agenda.error} onRetry={() => agenda.refetch()} isEmpty={rows.length === 0} empty="Sem consultas para os filtros escolhidos.">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Hora</th>
                  <th scope="col" className="px-2 py-2 font-medium">Paciente</th>
                  <th scope="col" className="px-2 py-2 font-medium">Profissional</th>
                  <th scope="col" className="px-2 py-2 font-medium">Estado</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((appointment) => (
                  <tr key={appointment.id}>
                    <td className="px-4 py-2 tabular-nums text-slate-700">{formatClinicTime(appointment.scheduled_at)}</td>
                    <td className="px-2 py-2 font-medium text-slate-900">
                      {appointment.patient_name ?? '—'}
                      {appointment.patient_confirmed_at && <span className="block text-xs font-normal text-slate-500">Presença confirmada pelo paciente</span>}
                    </td>
                    <td className="px-2 py-2 text-slate-700">{appointment.staff_name ?? '—'}</td>
                    <td className="px-2 py-2"><AppointmentStatusBadge status={appointment.status} /></td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        {appointment.status === 'scheduled' && (
                          <button type="button" disabled={update.isPending} onClick={() => changeStatus(appointment, 'confirmed', 'Consulta confirmada.')} className="h-8 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50">
                            Confirmar
                          </button>
                        )}
                        {appointment.status === 'confirmed' && (
                          <button type="button" disabled={update.isPending} onClick={() => changeStatus(appointment, 'no_show', 'Falta registada.')} className="h-8 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50">
                            Registar falta
                          </button>
                        )}
                        {(appointment.status === 'scheduled' || appointment.status === 'confirmed') && (
                          <button type="button" disabled={cancel.isPending} onClick={() => setToCancel(appointment)} className="h-8 rounded-lg border border-slate-200 px-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                            Cancelar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(agenda.data?.total ?? 0) > rows.length && (
              <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">A mostrar {rows.length} de {agenda.data?.total}. Filtra por profissional para ver o resto.</p>
            )}
          </PanelState>
        </Panel>

        <div className="flex flex-col gap-4">
          <AppointmentRequestsPanel />
        </div>
      </div>

      {toCancel && (
        <ConfirmDialog
          title="Cancelar consulta?"
          description={`${toCancel.patient_name ?? 'Paciente'} · ${formatClinicTime(toCancel.scheduled_at)}${toCancel.staff_name ? ` · ${toCancel.staff_name}` : ''}. O paciente é notificado.`}
          confirmLabel="Cancelar consulta"
          isPending={cancel.isPending}
          onCancel={() => setToCancel(null)}
          onConfirm={() => {
            const target = toCancel
            setMessage(null)
            cancel.mutate(target.id, {
              onSuccess: () => {
                setToCancel(null)
                setMessage({ kind: 'ok', text: 'Consulta cancelada.' })
              },
              onError: (error) => {
                setToCancel(null)
                setMessage({ kind: 'error', text: toUserMessage(error) })
              },
            })
          }}
        />
      )}
    </div>
  )
}

import { clinicInputValue, clockError, resolveClinicInput } from '../scheduling/calendarTime'
import { AppointmentRequestsPanel } from '../../components/AppointmentRequestsPanel'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ClinicalSelect } from '../../components/ClinicalSelect'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { Icon } from '../../components/Icon'
import { CalendarLeaf, daysAwayLabel } from '../../components/CalendarLeaf'
import { PatientAvatar } from '../../components/PatientAvatar'
import { Modal } from '../../components/Modal'
import { TextField } from '../../components/TextField'
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid'
import { useAppointment, useAppointmentsPage, useCancelAppointment, useCreateAppointment, usePatientSearch, usePatients, useStaff, useUpdateAppointment } from '../../hooks/useClinicData'
import { useSession } from '../../hooks/useSession'
import { ApiError } from '../../lib/apiClient'
import { toUserMessage } from '../../lib/errorMessages'
import { addDays, clinicToday, formatClinicDay, formatClinicTime } from '../../lib/clinicTime'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useAppointmentList } from '../../hooks/useHyperspace'
import { formatDateTime } from '../../lib/formatDate'
import { appointmentCreateSchema, appointmentUpdateSchema, zodErrorsToRecord } from '../../lib/validation'
import type { AppointmentView, PatientSummary } from '../../types/api'

export function AppointmentsPage() {
  const { user } = useSession()
  const canCreate = user?.role === 'staff' || user?.role === 'clinic_admin'
  const canHandleReason = user?.role === 'staff' && (user.staff_role === 'doctor' || user.staff_role === 'nurse')
  const [page, setPage] = useState(1)
  const pageSize = 20
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentView['status']>('all')
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState<Period>('upcoming')
  const [professional, setProfessional] = useState('')
  const term = useDebouncedValue(search.trim())
  const appointments = useAppointmentsPage(page, pageSize, canCreate ? {
    search: term, staffId: professional, ...periodRange(period),
    statuses: statusFilter === 'all' ? undefined : [statusFilter],
  } : undefined)
  const appointmentRows = appointments.data?.items
  const total = appointments.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))
  // Patients get the professional's name in each appointment; the roster is staff-only.
  const staff = useStaff(user?.role !== 'patient')
  const patients = usePatients(canCreate)
  const [selected, setSelected] = useState<AppointmentView | null>(null)
  // `?consulta=<id>` (e.g. "Ver detalhes" on the patient home) opens that appointment's detail once.
  const [searchParams] = useSearchParams()
  const linkedId = searchParams.get('consulta')
  const linkedOnPage = linkedId ? appointmentRows?.find((appointment) => appointment.id === linkedId) : undefined
  const linkedAppointment = useAppointment(linkedId && appointmentRows && !linkedOnPage ? linkedId : null)
  const openedLink = useRef<string | null>(null)
  useEffect(() => {
    const target = linkedOnPage ?? linkedAppointment.data
    if (!linkedId || !target || openedLink.current === linkedId) return
    openedLink.current = linkedId
    setSelected(target)
  }, [linkedId, linkedOnPage, linkedAppointment.data])
  const [feedback, setFeedback] = useState('')


  const staffNameById = useMemo(() => new Map((staff.data ?? []).map((entry) => [entry.id, entry.full_name])), [staff.data])
  const patientNameById = useMemo(() => new Map((patients.data ?? []).map((entry) => [entry.id, entry.full_name])), [patients.data])
  const visibleAppointments = (appointmentRows ?? []).filter((appointment) => statusFilter === 'all' || appointment.status === statusFilter)

  const showSkeleton = appointments.isLoading
  // In the server's order: upcoming soonest first, past most recent first, a day range by time.
  const sorted = visibleAppointments
  const count = appointments.data ? total : null

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{user?.role === 'patient' ? 'As minhas consultas' : 'Consultas'}</h1>
          <p className="mt-1 h-6 text-base text-slate-500">{count === null ? '' : count === 1 ? '1 consulta' : `${count} consultas`}</p>
        </div>
        {canCreate && <Button onClick={() => setCreating(true)}>Nova consulta</Button>}
      </header>
      {feedback && <p role="status" className="text-sm font-medium text-teal-700">{feedback}</p>}
      {canCreate && <NextAppointmentHero onOpen={setSelected} />}
      <AppointmentRequestsPanel hideWhenEmpty />
      {creating && canCreate && <Modal drawer titleId="create-visit" onClose={() => setCreating(false)}>
        <div className="mb-6 flex items-center justify-between"><h2 id="create-visit" className="text-2xl font-bold tracking-tight">Nova consulta</h2>
          <Button variant="secondary" onClick={() => setCreating(false)}>Fechar</Button></div>
        <CreateAppointmentForm canHandleReason={canHandleReason} onCreated={() => { setCreating(false); setFeedback('Consulta marcada com sucesso.') }} />
      </Modal>}
      <section aria-label="Lista de consultas" className="flex flex-col gap-6">
      {canCreate && (
        <div role="group" aria-label="Período" className="inline-flex w-fit flex-wrap gap-1 rounded-full bg-slate-100 p-1">
          {PERIODS.map((option) => (
            <button key={option.key} type="button" aria-pressed={period === option.key} onClick={() => { setPeriod(option.key); setPage(1) }}
              className={`min-h-10 rounded-full px-5 text-[0.9375rem] font-semibold ${period === option.key ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.1)]' : 'text-slate-600 hover:text-slate-900'}`}>
              {option.label}
            </button>
          ))}
        </div>
      )}
      <div className="grid items-end gap-4 sm:grid-cols-3">
      {canCreate && <>
        <TextField label="Pesquisar paciente" type="search" maxLength={100} placeholder="Nome do paciente" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
        <ClinicalSelect label="Filtrar por profissional" value={professional} onValueChange={value => { setProfessional(value); setPage(1) }}
          options={[{ value: '', label: 'Todos os profissionais' }, ...(staff.data ?? []).map(s => ({value: s.id, label: s.full_name}))]} />
      </>}
      <ClinicalSelect label="Filtrar por estado" ariaLabel="Filtrar consultas por estado" value={statusFilter}
        onValueChange={(value) => { setStatusFilter(value as typeof statusFilter); setPage(1) }}
        options={[
          { value: 'all', label: 'Todos os estados' },
          { value: 'scheduled', label: 'Agendada' },
          { value: 'confirmed', label: 'Confirmada' },
          { value: 'completed', label: 'Concluída' },
          { value: 'cancelled', label: 'Cancelada' },
          { value: 'no_show', label: 'Faltou' },
        ]} />
      </div>

      {/* The list keeps its place while filters refetch: it only dims, nothing jumps. */}
      <div className={`transition-opacity ${appointments.isFetching && !appointments.isLoading ? 'opacity-60' : ''}`} aria-busy={appointments.isFetching}>
        {showSkeleton && <ListSkeleton />}
        {appointments.isError && <ErrorState message={toUserMessage(appointments.error)} onRetry={() => appointments.refetch()} />}
        {appointmentRows && appointmentRows.length === 0 && !appointments.isLoading && (
          <EmptyState title="Sem consultas" description={period !== 'upcoming' || term || professional || statusFilter !== 'all' ? 'Experimenta alterar os filtros.' : 'Ainda não existem consultas para mostrar.'} />
        )}
        {appointmentRows && appointmentRows.length > 0 && visibleAppointments.length === 0 && <EmptyState title="Sem consultas neste estado" description="Experimenta outro filtro." />}
        {sorted.length > 0 && !appointments.isLoading && (
          <ul className="divide-y divide-slate-200/70 border-y border-slate-200/70">
            {sorted.map((appointment) => {
              const staffView = appointment.view === 'patient' ? null : appointment
              const patientName = staffView ? staffView.patient_name ?? patientNameById.get(staffView.patient_id) ?? 'Paciente' : null
              const staffName = appointment.staff_name ?? (staffView ? staffNameById.get(staffView.staff_id) : null) ?? 'Profissional'
              const inactive = appointment.status === 'cancelled' || appointment.status === 'no_show'
              return (
                <li key={appointment.id} onClick={() => setSelected(appointment)} className={`-mx-3 flex cursor-pointer items-center gap-4 rounded-2xl px-3 py-4 hover:bg-slate-50 ${inactive ? 'opacity-60' : ''}`}>
                  <CalendarLeaf iso={appointment.scheduled_at} />
                  {staffView && patientName && canCreate && <span className="hidden sm:block"><PatientAvatar patientId={staffView.patient_id} name={patientName} size="lg" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-slate-900">{patientName ?? `Com ${staffName}`}</span>
                    <span className="block truncate text-[0.9375rem] text-slate-500 first-letter:uppercase">
                      {formatClinicDay(appointment.scheduled_at)} · {formatClinicTime(appointment.scheduled_at)} · {appointment.duration_minutes} min{patientName ? ` · ${staffName}` : ''}
                    </span>
                    {appointment.reason && <span className="block truncate text-sm text-slate-400">{appointment.reason}</span>}
                  </span>
                  <span className="hidden md:block"><AppointmentStatusBadge status={appointment.status} /></span>
                  <button type="button" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold text-teal-700 hover:bg-teal-50" onClick={(event) => { event.stopPropagation(); setSelected(appointment) }}>
                    Detalhes<Icon name="forward" className="h-4 w-4" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {total > pageSize && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button>
            <span className="text-sm text-slate-500">Página {page} de {pages}</span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Seguinte</Button>
          </div>
        )}
      </div>
      </section>
      {selected && (
        <AppointmentDetailDialog
          appointment={appointmentRows?.find((appointment) => appointment.id === selected.id) ?? selected}
          canEdit={canCreate}
          canHandleReason={canHandleReason}
          patientName={selected.view === 'patient' ? 'O próprio paciente' : selected.patient_name ?? patientNameById.get(selected.patient_id) ?? 'Paciente'}
          staffName={selected.view === 'patient' ? selected.staff_name : selected.staff_name ?? staffNameById.get(selected.staff_id) ?? 'Profissional'}
          onClose={() => setSelected(null)}
          onSuccess={(message) => { setFeedback(message); setSelected(null) }}
          onConflict={() => { void appointments.refetch() }}
        />
      )}
    </div>
  )
}

function AppointmentDetailDialog({ appointment, canEdit, canHandleReason, patientName, staffName, onClose, onSuccess, onConflict }: {
  appointment: AppointmentView
  canEdit: boolean
  canHandleReason: boolean
  patientName: string
  staffName: string
  onClose: () => void
  onSuccess: (message: string) => void
  onConflict: () => void
}) {
  const cancelAppointment = useCancelAppointment()
  const updateAppointment = useUpdateAppointment()
  const [duration, setDuration] = useState(String(appointment.duration_minutes))
  const [scheduledAt, setScheduledAt] = useState(() => clinicInputValue(appointment.scheduled_at))
  const [reason, setReason] = useState(appointment.reason ?? '')
  const [message, setMessage] = useState('')
  const [scheduleErrors, setScheduleErrors] = useState<Record<string, string>>({})
  const scheduleFormRef = useFocusFirstInvalid(scheduleErrors)
  const canChangeSchedule = canEdit && (appointment.status === 'scheduled' || appointment.status === 'confirmed')
  const busy = cancelAppointment.isPending || updateAppointment.isPending

  const [confirmation, setConfirmation] = useState<'cancel' | 'confirm' | 'complete' | 'no_show' | null>(null)

  function conflictAwareError(error: unknown) {
    if (error instanceof ApiError && error.status === 409) {
      setMessage(error.detail ?? 'A consulta foi alterada ou existe um conflito. A agenda será atualizada.')
      onConflict()
      return
    }
    setMessage(toUserMessage(error))
  }

  function saveSchedule(event: React.FormEvent) {
    event.preventDefault()
    setMessage('')
    const result = appointmentUpdateSchema.safeParse({ duration_minutes: duration, reason })
    const errors: Record<string, string> = result.success ? {} : zodErrorsToRecord(result.error)
    const instant = resolveClinicInput(scheduledAt, appointment.scheduled_at)
    if (!instant) errors.scheduled_at = clockError
    setScheduleErrors(errors)
    if (!result.success || !instant) return
    updateAppointment.mutate(
      { id: appointment.id, payload: { scheduled_at: instant, duration_minutes: result.data.duration_minutes, ...(canHandleReason ? { reason: result.data.reason || null } : {}) } },
      { onSuccess: () => onSuccess('Consulta atualizada.'), onError: conflictAwareError },
    )
  }

  return (
    <>
      <Modal drawer titleId="appointment-detail-title" onClose={onClose}>
        <div className="flex items-start justify-between gap-4">
          <div><h2 id="appointment-detail-title" className="text-2xl font-bold tracking-tight">Detalhe da consulta</h2><p className="mt-1 text-base text-slate-500">{formatDateTime(appointment.scheduled_at)}</p></div>
          <button type="button" aria-label="Fechar detalhes" onClick={onClose} className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"><Icon name="close" className="h-4 w-4" /></button>
        </div>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><dt className="text-sm text-slate-500">Estado</dt><dd className="mt-1"><AppointmentStatusBadge status={appointment.status} /></dd></div>
          <div><dt className="text-sm text-slate-500">Paciente</dt><dd className="font-medium">{patientName}</dd></div>
          <div><dt className="text-sm text-slate-500">Profissional</dt><dd className="font-medium">{staffName}</dd></div>
        </dl>

        {canChangeSchedule && (
          <form ref={scheduleFormRef} className="mt-5 grid gap-3" onSubmit={saveSchedule} noValidate>
            <TextField label="Data e hora" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} error={scheduleErrors.scheduled_at} />
            <TextField label="Duração (minutos)" type="number" min={5} max={480} value={duration} onChange={(event) => setDuration(event.target.value)} error={scheduleErrors.duration_minutes} />
            {canHandleReason && <TextField label="Motivo" value={reason} onChange={(event) => setReason(event.target.value)} error={scheduleErrors.reason} />}
            <Button type="submit" isLoading={updateAppointment.isPending}>Guardar alterações</Button>
          </form>
        )}

        {canEdit && appointment.status === 'scheduled' && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => setConfirmation('confirm')}>Confirmar</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmation('cancel')}>Cancelar consulta</Button>
          </div>
        )}
        {canEdit && appointment.status === 'confirmed' && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => setConfirmation('complete')}>Concluir</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmation('no_show')}>Marcar falta</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmation('cancel')}>Cancelar consulta</Button>
          </div>
        )}
        {message && <p role="alert" className="mt-3 text-sm text-red-600">{message}</p>}
      </Modal>
      {/* A sibling of the modal, not a child: the modal's Escape handler must not close both. */}
      {confirmation && <ConfirmDialog
        title={confirmation === 'cancel' ? 'Cancelar consulta' : confirmation === 'confirm' ? 'Confirmar consulta' : confirmation === 'complete' ? 'Concluir consulta' : 'Marcar falta'}
        description={confirmation === 'cancel' ? 'A consulta será marcada como cancelada.' : 'Esta alteração de estado ficará registada.'}
        confirmLabel={confirmation === 'cancel' ? 'Cancelar consulta' : confirmation === 'confirm' ? 'Confirmar' : confirmation === 'complete' ? 'Concluir' : 'Marcar falta'}
        isPending={busy}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          setMessage('')
          if (confirmation === 'cancel') {
            cancelAppointment.mutate(appointment.id, { onSuccess: () => onSuccess('Consulta cancelada.'), onError: conflictAwareError })
            return
          }
          const status = confirmation === 'confirm' ? 'confirmed' : confirmation === 'complete' ? 'completed' : 'no_show'
          const successMessage = confirmation === 'confirm' ? 'Consulta confirmada.' : confirmation === 'complete' ? 'Consulta concluída.' : 'Falta registada.'
          updateAppointment.mutate(
            { id: appointment.id, payload: { status } },
            { onSuccess: () => onSuccess(successMessage), onError: conflictAwareError },
          )
        }}
      />}
    </>
  )
}

function CreateAppointmentForm({ canHandleReason, onCreated }: { canHandleReason: boolean; onCreated: () => void }) {
  const createAppointment = useCreateAppointment()
  const staff = useStaff()
  const [patientSearch, setPatientSearch] = useState('')
  const [patientPage, setPatientPage] = useState(1)
  const patientPageSize = 10
  const patients = usePatientSearch(patientSearch, patientPage, patientPageSize)
  const patientResults = patients.data?.items ?? []
  const patientPageCount = Math.max(1, Math.ceil((patients.data?.total ?? 0) / patientPageSize))
  const [form, setForm] = useState({ patient_id: '', staff_id: '', scheduled_at: '', duration_minutes: '30', reason: '' })
  const [selectedPatient, setSelectedPatient] = useState<PatientSummary | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const formRef = useFocusFirstInvalid(fieldErrors)


  function update<K extends keyof typeof form>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    const result = appointmentCreateSchema.safeParse(form)
    if (!result.success) {
      setFieldErrors(zodErrorsToRecord(result.error))
      return
    }
    const instant = resolveClinicInput(result.data.scheduled_at)
    if (!instant) {
      setFieldErrors({ scheduled_at: clockError })
      return
    }
    setFieldErrors({})
    createAppointment.mutate(
      { ...result.data, scheduled_at: instant, ...(canHandleReason && result.data.reason ? { reason: result.data.reason } : {}) },
      {
        onSuccess: () => {
          setForm({ patient_id: '', staff_id: '', scheduled_at: '', duration_minutes: '30', reason: '' })
          setSelectedPatient(null)
          setPatientSearch('')
          onCreated()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fieldErrors) setFieldErrors(error.fieldErrors)
          else setFieldErrors({ _root: toUserMessage(error) })
        },
      },
    )
  }

  return (
    <section>
      <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <ClinicalSelect id="patient" label="Paciente" value={form.patient_id} clearable
            error={fieldErrors.patient_id} loading={patients.isLoading}
            search={{ value: patientSearch, onChange: (value) => { setPatientSearch(value); setPatientPage(1) }, placeholder: 'Escreve o nome do paciente' }}
            emptyMessage={patientSearch.trim() ? 'Não foram encontrados pacientes com esse nome.' : 'Pesquisa primeiro pelo nome…'}
            onValueChange={(patientId) => {
              update('patient_id', patientId)
              setSelectedPatient(patientResults.find((patient) => patient.id === patientId) ?? (selectedPatient?.id === patientId ? selectedPatient : null))
            }}
            options={[
              ...(selectedPatient && !patientResults.some((patient) => patient.id === selectedPatient.id) ? [{ value: selectedPatient.id, label: selectedPatient.full_name }] : []),
              ...patientResults.map((patient) => ({ value: patient.id, label: patient.full_name })),
            ]} />
          {patients.isLoading && <p role="status" className="text-sm text-slate-500">A pesquisar pacientes…</p>}
          {patients.isError && <p role="alert" className="text-sm text-red-600">{toUserMessage(patients.error)}</p>}
          {!patients.isLoading && !patients.isError && patientSearch.trim() && patients.data?.total === 0 && <p className="text-sm text-slate-500">Não foram encontrados pacientes com esse nome.</p>}
          {patients.data && patients.data.total > patientPageSize && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <button type="button" className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-50" disabled={patientPage <= 1 || patients.isFetching} onClick={() => setPatientPage((page) => page - 1)}>Anterior</button>
              <span>Página {patientPage} de {patientPageCount} · {patients.data.total} pacientes</span>
              <button type="button" className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-50" disabled={patientPage >= patientPageCount || patients.isFetching} onClick={() => setPatientPage((page) => page + 1)}>Seguinte</button>
            </div>
          )}
          {selectedPatient && <p className="text-xs text-slate-600">Paciente selecionado: {selectedPatient.full_name}</p>}
        </div>

        <div className="flex flex-col gap-1">
          <ClinicalSelect id="staff" label="Profissional" value={form.staff_id} error={fieldErrors.staff_id}
            onValueChange={(value) => update('staff_id', value)} placeholder="Escolhe um profissional…"
            options={[{ value: '', label: 'Escolhe um profissional…' }, ...(staff.data ?? []).map((entry) => ({ value: entry.id, label: entry.full_name }))]} />
          {staff.isLoading && <p role="status" className="text-sm text-slate-500">A carregar profissionais…</p>}
          {!staff.isLoading && !staff.isError && staff.data?.length === 0 && <p className="text-sm text-slate-500">Não há profissionais ativos para selecionar.</p>}
          {staff.isError && <p role="alert" className="text-sm text-red-600">{toUserMessage(staff.error)}</p>}
        </div>

        <TextField label="Data e hora" type="datetime-local" value={form.scheduled_at} onChange={(event) => update('scheduled_at', event.target.value)} error={fieldErrors.scheduled_at} />
        <TextField label="Duração (minutos)" type="number" min={5} max={480} value={form.duration_minutes} onChange={(event) => update('duration_minutes', event.target.value)} error={fieldErrors.duration_minutes} />
        {canHandleReason && <TextField label="Motivo (opcional)" value={form.reason} onChange={(event) => update('reason', event.target.value)} />}
        <div className="sm:col-span-2">
          {fieldErrors._root && <p role="alert" className="mb-2 text-sm text-red-600">{fieldErrors._root}</p>}

          <Button type="submit" isLoading={createAppointment.isPending}>Marcar consulta</Button>
        </div>
      </form>
    </section>
  )
}


type Period = 'upcoming' | 'today' | 'tomorrow' | 'week' | 'past'

/** Like the patient's page: what comes next first, the past on its own. */
const PERIODS: { key: Period; label: string }[] = [
  { key: 'upcoming', label: 'Próximas' },
  { key: 'today', label: 'Hoje' },
  { key: 'tomorrow', label: 'Amanhã' },
  { key: 'week', label: 'Próximos 7 dias' },
  { key: 'past', label: 'Anteriores' },
]

/** The server-side filter for a period chip (clinic days, inclusive, or before/after now). */
function periodRange(period: Period): { from?: string; to?: string; when?: 'upcoming' | 'past' } {
  const today = clinicToday()
  if (period === 'today') return { from: today, to: today }
  if (period === 'tomorrow') return { from: addDays(today, 1), to: addDays(today, 1) }
  if (period === 'week') return { from: today, to: addDays(today, 6) }
  return { when: period }
}

/** The next scheduled or confirmed appointment, large, like the patient's page. */
function NextAppointmentHero({ onOpen }: { onOpen: (appointment: AppointmentView) => void }) {
  const today = clinicToday()
  const upcoming = useAppointmentList({ from: today, to: addDays(today, 30), statuses: ['scheduled', 'confirmed'], pageSize: 50 })
  const now = new Date().toISOString()
  const next = [...(upcoming.data?.items ?? [])].filter((item) => item.scheduled_at >= now).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0]
  if (!next) return null
  const patientName = next.patient_name ?? 'Paciente'
  return (
    <section aria-labelledby="next-staff-appointment" className="flex flex-col gap-4 border-b border-slate-200/70 pb-8">
      <h2 id="next-staff-appointment" className="text-sm font-semibold uppercase tracking-wide text-teal-700">Próxima consulta · {daysAwayLabel(next.scheduled_at)}</h2>
      <div className="flex flex-wrap items-center gap-5">
        <CalendarLeaf iso={next.scheduled_at} large />
        <PatientAvatar patientId={next.patient_id} name={patientName} size="xl" />
        <div className="min-w-0 flex-1">
          <p className="text-2xl font-bold tracking-tight text-slate-900">{patientName}</p>
          <p className="mt-0.5 text-lg text-slate-700 first-letter:uppercase">{formatClinicDay(next.scheduled_at)} · {formatClinicTime(next.scheduled_at)} · {next.duration_minutes} min</p>
          <p className="mt-0.5 text-base text-slate-500">{[next.staff_name, next.reason].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/app/pacientes/${next.patient_id}?consulta=${next.id}`} className="inline-flex min-h-11 items-center rounded-full bg-slate-900 px-5 text-base font-semibold text-white hover:bg-slate-700">Abrir ficha</Link>
          <button type="button" onClick={() => onOpen(next)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-slate-300 bg-white px-5 text-base font-semibold text-slate-900 hover:bg-slate-50">Detalhes<Icon name="forward" className="h-4 w-4" /></button>
        </div>
      </div>
    </section>
  )
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="animate-pulse">
      <div className="mb-3 h-4 w-40 rounded bg-slate-100" />
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex items-center gap-4 border-b border-slate-100 py-4">
          <div className="h-10 w-14 rounded-lg bg-slate-100" />
          <div className="h-10 w-10 rounded-full bg-slate-100" />
          <div className="flex-1 space-y-2"><div className="h-4 w-1/3 rounded bg-slate-100" /><div className="h-3 w-1/4 rounded bg-slate-100" /></div>
        </div>
      ))}
      <p className="sr-only" role="status">A carregar consultas…</p>
    </div>
  )
}

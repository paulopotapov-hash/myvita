import { useState } from 'react'
import { AgendaCalendar } from './AgendaCalendar'
import { resolveClinicInput, clockError, labels, moveMonth, type CalendarView } from './calendarTime'
import { Modal } from '../../components/Modal'
import { Link } from 'react-router-dom'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorState } from '../../components/ErrorState'
import { FormMessage } from '../../components/FormMessage'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import { useAgenda, useSchedulingChange } from '../../hooks/useScheduling'
import { useSession } from '../../hooks/useSession'
import { canOpenClinicalChart } from '../../lib/hyperspace'
import {
  addDays,


  clinicToday,
  formatClinicDate,
  formatClinicTime,
  mondayOf,

} from '../../lib/clinicTime'
import { toUserMessage } from '../../lib/errorMessages'
import type { Absence, AbsenceKind, AgendaAppointment } from '../../types/scheduling'

export function MyAgendaPage() {
  const { user } = useSession()
  const chartLinks = canOpenClinicalChart(user)
  const [day, setDay] = useState(clinicToday)
  const [view, setView] = useState<CalendarView>('Semana')
  const [details, setDetails] = useState<AgendaAppointment | null>(null)
  const [adding, setAdding] = useState(false)
  const first = view === 'Semana' ? mondayOf(day) : view === 'Mês' ? moveMonth(day, 0) : day
  const last = view === 'Semana' ? addDays(first, 6) : view === 'Mês' ? addDays(moveMonth(day, 1), -1) : day
  const agenda = useAgenda(first, last)
  function navigate(offset: number) {
    setDay(view === 'Mês' ? moveMonth(day, offset) : addDays(day, offset * (view === 'Semana' ? 7 : 1)))
  }
  const change = useSchedulingChange()
  const [form, setForm] = useState({ starts: '', ends: '', kind: 'vacation' as AbsenceKind })
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [removing, setRemoving] = useState<Absence | null>(null)

  function addAbsence(event: React.FormEvent) {
    event.preventDefault()
    setFeedback(null)
    if (!form.starts || !form.ends || form.ends <= form.starts) {
      setFeedback({ kind: 'error', text: 'Indica o início e um fim posterior ao início.' })
      return
    }
    const starts = resolveClinicInput(form.starts)
    const ends = resolveClinicInput(form.ends)
    if (!starts || !ends) {
      setFeedback({ kind: 'error', text: clockError })
      return
    }
    change.mutate(
      { kind: 'addAbsence', payload: { starts_at: starts, ends_at: ends, kind: form.kind } },
      {
        onSuccess: (created) => {
          setAdding(false)
          const conflicts = (created as Absence).conflicting_appointments
          setForm({ starts: '', ends: '', kind: 'vacation' })
          setFeedback({
            kind: 'success',
            text: conflicts > 0
              ? `Ausência registada. Há ${conflicts} consulta(s) marcada(s) nesse período: a clínica tem de as remarcar.`
              : 'Ausência registada.',
          })
        },
        onError: (error) => setFeedback({ kind: 'error', text: toUserMessage(error) }),
      },
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-bold tracking-tight text-slate-900">A minha agenda</h1>
          <p className="text-sm text-slate-500">Hora de Lisboa</p></div>
        <Button variant="secondary" onClick={() => { setAdding(true); setFeedback(null) }}>Bloquear ausência</Button>
      </header>
      <nav aria-label="Calendário" className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => setDay(clinicToday())}>Hoje</Button>
        <button aria-label="Anterior" className="rounded px-3 py-1 text-xl hover:bg-teal-50" onClick={() => navigate(-1)}>‹</button>
        <span aria-live="polite" className="text-sm font-semibold">{formatClinicDate(first+'T12:00Z')}{last !== first && ' – '+formatClinicDate(last+'T12:00Z')}</span>
        <button aria-label="Seguinte" className="rounded px-3 py-1 text-xl hover:bg-teal-50" onClick={() => navigate(1)}>›</button>
        <div className="ml-auto flex rounded-2xl bg-slate-50 p-1">
          {(['Dia', 'Semana', 'Mês'] as const).map(v => <button key={v} aria-pressed={v === view} onClick={() => setView(v)} className={'rounded-lg px-3 py-1 text-sm '+(v === view ? 'bg-teal-50 font-semibold text-teal-700' : 'text-slate-600')}>{v}</button>)}
        </div>
      </nav>
      {agenda.isLoading && <LoadingSpinner label="A carregar a agenda…" />}
      {agenda.isError && <ErrorState message={toUserMessage(agenda.error)} onRetry={() => agenda.refetch()} />}
      {agenda.data && <AgendaCalendar data={agenda.data} first={first} last={last} view={view}
        onDay={value => { setDay(value); setView('Dia') }} onAppointment={setDetails} onAbsence={setRemoving} />}
      {details && <Modal titleId="agenda-details" onClose={() => setDetails(null)}>
        <h2 id="agenda-details" className="text-lg font-semibold">{details.patient_name}</h2>
        <p className="mt-2">{details.appointment_type} · {labels[details.status]}</p>
        <p>{formatClinicDate(details.scheduled_at)} · {formatClinicTime(details.scheduled_at)} – {formatClinicDate(details.ends_at)} {formatClinicTime(details.ends_at)}</p>
        {details.patient_confirmed && <p>Presença confirmada</p>}
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <Link className="text-teal-700" to={'/app/consultas?consulta='+details.id}>Ver consulta</Link>
          {chartLinks && details.status !== 'cancelled' && <Link className="text-teal-700" to={'/app/pacientes/'+details.patient_id+'?consulta='+details.id}>Abrir processo clínico</Link>}
          <Button variant="secondary" onClick={() => setDetails(null)}>Fechar</Button>
        </div>
      </Modal>}
      {adding && <Modal titleId="absence-title" onClose={() => setAdding(false)}>
        <div className="mb-4 flex items-center justify-between"><h2 id="absence-title" className="text-lg font-semibold">Bloquear ausência</h2><Button variant="secondary" onClick={() => setAdding(false)}>Fechar</Button></div>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={addAbsence} noValidate>
          <TextField label="Início" type="datetime-local" required value={form.starts} onChange={(event) => setForm({ ...form, starts: event.target.value })} />
          <TextField label="Fim" type="datetime-local" required value={form.ends} onChange={(event) => setForm({ ...form, ends: event.target.value })} />
          <SelectField label="Motivo" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as AbsenceKind })}>
            <option value="vacation">Férias</option>
            <option value="other">Indisponível</option>
          </SelectField>
          <div className="self-end"><Button type="submit" isLoading={change.isPending}>Bloquear</Button></div>
        </form>
        {feedback && <FormMessage kind={feedback.kind} className="mt-3">{feedback.text}</FormMessage>}
      </Modal>}
      {!adding && feedback && <FormMessage kind={feedback.kind}>{feedback.text}</FormMessage>}

      {removing && (
        <ConfirmDialog
          title="Remover ausência"
          description={formatClinicDate(removing.starts_at)+' '+formatClinicTime(removing.starts_at)+' – '+formatClinicDate(removing.ends_at)+' '+formatClinicTime(removing.ends_at)+'. O período volta a ficar disponível para marcações.'}
          confirmLabel="Remover"
          isPending={change.isPending}
          onCancel={() => setRemoving(null)}
          onConfirm={() =>
            change.mutate({ kind: 'deleteAbsence', id: removing.id }, {
              onSuccess: () => { setRemoving(null); setFeedback({ kind: 'success', text: 'Ausência removida.' }) },
              onError: (error) => { setRemoving(null); setFeedback({ kind: 'error', text: toUserMessage(error) }) },
            })
          }
        />
      )}
    </div>
  )
}

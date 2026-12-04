import { useEffect, useId, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { ErrorState } from '../../components/ErrorState'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { useQueryClient } from '@tanstack/react-query'
import { useAppointment, usePatient, useUpdateAppointment } from '../../hooks/useClinicData'
import { useNoteDraft, type DraftStatus } from '../../hooks/useNoteDraft'
import { useSession } from '../../hooks/useSession'
import { toUserMessage } from '../../lib/errorMessages'
import { formatDateTime } from '../../lib/formatDate'
import { canOpenClinicalChart } from '../../lib/hyperspace'
import type { MedicalRecordView } from '../../types/api'
import { AccessDeniedPage } from '../AccessDeniedPage'
import { FormDrawer } from '../../components/FormDrawer'
import { Icon } from '../../components/Icon'
import { PatientAvatar } from '../../components/PatientAvatar'
import { useClinicalHistory } from '../../hooks/useClinicalHistory'
import { useMedications } from '../../hooks/useClinicalData'
import { CHART_PANELS, type ChartPanel } from '../../lib/chartPanels'
import { ChartPanelContent } from './ChartWorkspace'

const TITLE_MAX = 200
const CONTENT_MAX = 20_000
const REFERENCE_PANELS = CHART_PANELS.filter((panel) => panel.key !== 'consents')

type Step = 'writing' | 'review' | 'saved'

/**
 * /app/pacientes/:id/consulta/:appointmentId (or /nota without an appointment):
 * the note-writing screen. A focused editor with the patient's key facts (allergies,
 * active problems, current medication) above it; the full chart opens in a side
 * sheet ("Ver ficha") over the editor, which stays mounted, so the text is never lost
 * by looking something up.
 *
 * The text is a server-side draft (useNoteDraft): it is autosaved a moment after
 * each pause, survives navigation, a closed window or another device, and is
 * private to its author. Nothing clinical is written to browser storage. A
 * conflicting save from another window is never overwritten: the clinician is
 * told and chooses to load the server's version.
 *
 * Finalizing turns the draft into a clinical note exactly once: internal by
 * default, shared with MyChart only if ticked, optionally signed (internal
 * clinical signature, not a qualified electronic signature), after a review step.
 */
export function EncounterWorkspace() {
  const { user } = useSession()
  const { id = '', appointmentId = null } = useParams()
  if (!canOpenClinicalChart(user)) return <AccessDeniedPage />
  return <Encounter key={`${id}:${appointmentId ?? ''}`} patientId={id} appointmentId={appointmentId} />
}

function Encounter({ patientId, appointmentId }: { patientId: string; appointmentId: string | null }) {
  const patient = usePatient(patientId)
  const appointment = useAppointment(appointmentId)
  const queryClient = useQueryClient()
  const draft = useNoteDraft(patientId, appointmentId)
  const [saving, setSaving] = useState(false)
  const completeAppointment = useUpdateAppointment()
  const [reference, setReference] = useState<ChartPanel>('history')
  const [chartOpen, setChartOpen] = useState(false)
  const { title, content, setTitle, setContent } = draft
  const [share, setShare] = useState(false)
  const [sign, setSign] = useState(false)
  const [step, setStep] = useState<Step>('writing')
  const [errors, setErrors] = useState<{ title?: string; content?: string; root?: string }>({})
  const [saved, setSaved] = useState<MedicalRecordView | null>(null)
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const tabsId = useId()
  // Only text the server has not confirmed yet is at risk when the window closes.
  const dirty = step !== 'saved' && draft.hasUnsavedChanges

  // Closing or reloading the window while an autosave is pending asks first.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const selected = appointment.data && appointment.data.view === 'staff' ? appointment.data : null
  const appointmentMismatch = Boolean(selected && selected.patient_id !== patientId)

  if (patient.isLoading || (appointmentId && appointment.isLoading)) return <LoadingSpinner label="A abrir a consulta…" />
  if (patient.isError || !patient.data) return <ErrorState message={toUserMessage(patient.error)} onRetry={() => patient.refetch()} />
  if (appointmentId && (appointment.isError || appointmentMismatch)) {
    return <ErrorState message={appointmentMismatch ? 'Esta consulta não pertence a este paciente.' : toUserMessage(appointment.error)} />
  }

  function review() {
    const next: typeof errors = {}
    if (!title.trim()) next.title = 'Indica um título.'
    if (!content.trim()) next.content = 'Escreve o conteúdo da nota.'
    setErrors(next)
    if (Object.keys(next).length === 0) setStep('review')
  }

  function save() {
    setErrors({})
    setSaving(true)
    draft
      .finalize({ share, sign })
      .then((record) => {
        setSaved(record)
        setStep('saved')
        void queryClient.invalidateQueries({ queryKey: ['patients', patientId, 'medical-records'] })
      })
      // The backend refused: stay on review with the text intact; nothing is shown as saved.
      .catch((error: unknown) => setErrors({ root: toUserMessage(error) }))
      .finally(() => setSaving(false))
  }

  const chartPath = `/app/pacientes/${patientId}${appointmentId ? `?consulta=${appointmentId}` : ''}`

  const onWriting = step === 'writing' && draft.status !== 'loading' && draft.status !== 'unavailable'

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-16">
      <section aria-label="Consulta em curso" className="flex flex-col gap-4">
        <Link to={chartPath} className="inline-flex w-fit items-center gap-0.5 text-[0.9375rem] font-medium text-teal-700 hover:text-teal-800">
          <Icon name="back" className="h-5 w-5" strokeWidth={2.2} /> Voltar à ficha
        </Link>
        <div className="flex flex-wrap items-center gap-4">
          <PatientAvatar patientId={patientId} name={patient.data.full_name} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900">{appointmentId ? 'Consulta' : 'Nova nota'} · {patient.data.full_name}</h1>
            {selected ? (
              <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] text-slate-500">
                {formatDateTime(selected.scheduled_at)} · {selected.duration_minutes} min <AppointmentStatusBadge status={selected.status} />
                {selected.reason && <span className="truncate">Motivo: {selected.reason}</span>}
              </p>
            ) : (
              <p className="text-[0.9375rem] text-slate-500">Nota clínica sem consulta associada.</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setChartOpen(true)} className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              Ver ficha
            </button>
            {selected && selected.status === 'confirmed' && (
              <button
                type="button"
                disabled={completeAppointment.isPending}
                onClick={() => {
                  setStatusMessage(null)
                  completeAppointment.mutate(
                    { id: selected.id, payload: { status: 'completed' } },
                    {
                      onSuccess: () => setStatusMessage({ kind: 'ok', text: 'Consulta marcada como concluída.' }),
                      onError: (error) => setStatusMessage({ kind: 'error', text: toUserMessage(error) }),
                    },
                  )
                }}
                className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
              >
                Marcar consulta como concluída
              </button>
            )}
          </div>
        </div>
        <KeyFacts patientId={patientId} />
        {statusMessage && (
          <p role={statusMessage.kind === 'error' ? 'alert' : 'status'} className={`text-sm ${statusMessage.kind === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>
            {statusMessage.text}
          </p>
        )}
      </section>

      <section aria-labelledby="note-heading" className="flex min-w-0 flex-col border-t border-slate-200/70 pt-6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="note-heading" className="text-sm font-semibold uppercase tracking-wide text-slate-500">Nota clínica</h2>
          <DraftIndicator status={draft.status} step={step} />
        </div>

        {draft.status === 'loading' && <p role="status" className="py-4 text-base text-slate-500">A abrir o rascunho…</p>}
        {draft.status === 'unavailable' && (
          <ErrorState message={draft.error ?? 'Não foi possível abrir o rascunho.'} onRetry={() => void draft.reload()} />
        )}
        {(draft.status === 'error' || draft.status === 'conflict') && step !== 'saved' && (
          <div role="alert" className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p>{draft.error}</p>
            {draft.status === 'conflict' && (
              <button type="button" className="mt-1 font-medium underline" onClick={() => void draft.reload()}>Carregar a versão guardada no servidor</button>
            )}
          </div>
        )}
        {onWriting && (
          <form
            noValidate
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              review()
            }}
          >
            <label htmlFor="note-title" className="sr-only">Título</label>
            <input
              id="note-title"
              value={title}
              maxLength={TITLE_MAX}
              placeholder="Título"
              onChange={(event) => setTitle(event.target.value)}
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'note-title-error' : undefined}
              className="w-full border-0 bg-transparent py-2 text-2xl font-bold tracking-tight text-slate-900 outline-none placeholder:text-slate-300"
            />
            {errors.title && <span id="note-title-error" className="text-sm text-red-700">{errors.title}</span>}
            <label htmlFor="note-content" className="sr-only">Conteúdo</label>
            <textarea
              id="note-content"
              value={content}
              maxLength={CONTENT_MAX}
              placeholder="Escreve a nota…"
              onChange={(event) => setContent(event.target.value)}
              aria-invalid={Boolean(errors.content)}
              aria-describedby={errors.content ? 'note-content-error' : undefined}
              className="min-h-[22rem] w-full resize-y border-0 bg-transparent py-1 text-[1.0625rem] leading-relaxed text-slate-900 outline-none placeholder:text-slate-300"
            />
            {errors.content && <span id="note-content-error" className="text-sm text-red-700">{errors.content}</span>}
            <div className="mt-2 flex flex-col gap-4 border-t border-slate-200/70 pt-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-col gap-3">
                <label className="flex items-start gap-2.5 text-[0.9375rem] text-slate-800">
                  <input type="checkbox" checked={share} onChange={(event) => setShare(event.target.checked)} className="mt-1 h-4 w-4 accent-teal-700" />
                  <span>
                    Partilhar esta nota com o paciente no MyChart
                    <span className="block text-sm text-slate-500">Por omissão a nota é interna.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-[0.9375rem] text-slate-800">
                  <input type="checkbox" checked={sign} onChange={(event) => setSign(event.target.checked)} className="mt-1 h-4 w-4 accent-teal-700" />
                  <span>
                    Assinar ao gravar
                    <span className="block text-sm text-slate-500">Depois de assinada, só recebe adendas.</span>
                  </span>
                </label>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-xs text-slate-400">{content.length.toLocaleString('pt-PT')} / {CONTENT_MAX.toLocaleString('pt-PT')}</span>
                <button type="submit" className="inline-flex h-11 items-center rounded-full bg-slate-900 px-6 text-base font-semibold text-white hover:bg-slate-700">Rever nota</button>
              </div>
            </div>
          </form>
        )}

        {step === 'review' && (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-2xl font-bold tracking-tight text-slate-900">{title.trim()}</p>
              <p className="mt-3 whitespace-pre-wrap text-[1.0625rem] leading-relaxed text-slate-800">{content.trim()}</p>
            </div>
            <p className={`rounded-xl px-4 py-3 text-sm ${share ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'}`}>
              {share ? 'Esta nota vai ficar visível para o paciente no MyChart.' : 'Nota interna: o paciente não a vê.'}
            </p>
            {sign && <p className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900">Vai ser assinada por ti agora e deixa de poder ser editada.</p>}
            {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStep('writing')} className="inline-flex h-11 items-center rounded-full border border-slate-300 bg-white px-5 text-base font-semibold text-slate-900 hover:bg-slate-50">Voltar a editar</button>
              <button type="button" onClick={save} disabled={saving || draft.status === 'conflict'} className="inline-flex h-11 items-center rounded-full bg-slate-900 px-6 text-base font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
                {saving ? 'A gravar…' : sign ? 'Assinar e gravar nota' : 'Gravar nota'}
              </button>
            </div>
          </div>
        )}

        {step === 'saved' && saved && saved.view === 'staff' && (
          <div className="flex flex-col gap-3" role="status">
            <p className="text-base text-emerald-800">Nota gravada na ficha ({saved.visibility === 'internal' ? 'interna' : 'partilhada com o paciente'}, {saved.status === 'signed' ? 'assinada' : 'por assinar'}, versão {saved.version}).</p>
            <p className="text-xl font-bold tracking-tight text-slate-900">{saved.title}</p>
            <div className="flex flex-wrap gap-2">
              <Link to={`/app/pacientes/${patientId}?tab=notes&record=${saved.id}`} className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50">Ver nas notas</Link>
              <button
                type="button"
                onClick={() => {
                  setShare(false)
                  setSign(false)
                  setSaved(null)
                  setStep('writing')
                  void draft.reload()
                }}
                className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                Nova nota
              </button>
            </div>
          </div>
        )}
      </section>

      {chartOpen && (
        <FormDrawer title={`Ficha de ${patient.data.full_name}`} onClose={() => setChartOpen(false)}>
          <div role="tablist" aria-label="Informação de referência" className="mb-4 flex flex-wrap gap-1 rounded-full bg-slate-100 p-1">
            {REFERENCE_PANELS.map((option) => (
              <button
                key={option.key}
                id={`${tabsId}-${option.key}`}
                type="button"
                role="tab"
                aria-selected={reference === option.key}
                aria-controls={`${tabsId}-panel`}
                onClick={() => setReference(option.key)}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${reference === option.key ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.1)]' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${reference}`} className="min-w-0">
            <ChartPanelContent panel={reference} patientId={patientId} patientName={patient.data.full_name} />
          </div>
        </FormDrawer>
      )}
    </div>
  )
}

/** What a clinician checks while writing: allergies, active problems and current medication. */
function KeyFacts({ patientId }: { patientId: string }) {
  const history = useClinicalHistory(patientId)
  const medications = useMedications(patientId)
  const entries = history.data ?? []
  const allergies = entries.filter((entry) => entry.category === 'allergy')
  const problems = entries.filter((entry) => entry.category === 'condition' && entry.condition_status !== 'resolved')
  const current = (medications.data?.items ?? []).filter((medication) => medication.status === 'active')
  const row = (label: string, value: string) => (
    <div className="grid gap-0.5 py-2 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-[0.9375rem] font-medium text-slate-900">{value}</dd>
    </div>
  )
  if (history.isLoading || medications.isLoading) return null
  return (
    <dl aria-label="Dados-chave do paciente" className="divide-y divide-slate-200/70 border-y border-slate-200/70">
      <div className="grid gap-0.5 py-2 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
        <dt className="text-sm text-slate-500">Alergias</dt>
        <dd className="flex flex-wrap gap-1.5">
          {allergies.length === 0 ? <span className="text-[0.9375rem] font-medium text-slate-900">Nenhuma registada</span> : allergies.map((allergy) => (
            <span key={allergy.id} className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${allergy.severity === 'severe' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}>
              {allergy.name ?? 'Alergia'}
            </span>
          ))}
        </dd>
      </div>
      {row('Problemas ativos', problems.length ? problems.map((entry) => entry.name ?? '—').join(', ') : 'Nenhum')}
      {row('Medicação atual', current.length ? current.map((medication) => `${medication.name}${medication.dosage ? ` ${medication.dosage}` : ''}`).join(', ') : 'Nenhuma')}
    </dl>
  )
}

const DRAFT_LABELS: Record<DraftStatus, string> = {
  loading: 'A abrir o rascunho…',
  unavailable: 'Rascunho indisponível',
  idle: 'Rascunho guardado automaticamente no servidor',
  saving: 'A guardar…',
  saved: 'Rascunho guardado',
  error: 'Por guardar',
  conflict: 'Conflito: não guardado',
}

function DraftIndicator({ status, step }: { status: DraftStatus; step: Step }) {
  const label = step === 'saved' ? 'Gravada' : step === 'review' ? `Revisão antes de gravar · ${DRAFT_LABELS[status]}` : DRAFT_LABELS[status]
  const tone = status === 'error' || status === 'conflict' ? 'text-amber-800' : 'text-slate-500'
  return <span role="status" className={`text-xs ${tone}`}>{label}</span>
}

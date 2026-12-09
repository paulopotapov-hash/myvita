import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { Avatar } from '../../components/Avatar'
import { ClinicalResultsSection } from '../../components/ClinicalResultsSection'
import { ConsentSection } from '../../components/ConsentSection'
import { DocumentsSection } from '../../components/DocumentsSection'
import { ErrorState } from '../../components/ErrorState'
import { Icon } from '../../components/Icon'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { MedicalRecordsSection } from '../../components/MedicalRecordsSection'
import { ClinicalHistorySection } from '../../components/clinicalHistory/ClinicalHistorySection'
import { VitalSignsPanel } from '../../components/vitals/VitalSignsPanel'
import { Panel, PanelState } from '../../components/hyperspace/Panel'
import { useClinicalHistory } from '../../hooks/useClinicalHistory'
import { useMedicalRecords, useMedications } from '../../hooks/useClinicalData'
import { useAppointment, usePatient } from '../../hooks/useClinicData'
import { useClinicalResults } from '../../hooks/useClinicalResults'
import { usePatientDocuments } from '../../hooks/useDocuments'
import { useAppointmentList } from '../../hooks/useHyperspace'
import { usePatientPhoto } from '../../hooks/usePatientPhoto'
import { useSession } from '../../hooks/useSession'
import { clinicToday } from '../../lib/clinicTime'
import { SEVERITY_LABELS } from '../../lib/clinicalHistoryLabels'
import { toUserMessage } from '../../lib/errorMessages'
import { formatDate, formatDateTime } from '../../lib/formatDate'
import { canOpenClinicalChart } from '../../lib/hyperspace'
import { ageOn, buildTimeline, TIMELINE_KIND_LABELS } from '../../lib/timeline'
import { asPanel, CHART_PANELS, type ChartPanel } from '../../lib/chartPanels'
import { photoImageUrl } from '../../services/patientPhotos'
import type { AppointmentPublic, PatientPublic } from '../../types/api'
import { MedicationsSection } from '../staff/MedicationsSection'
import { PatientDetailPage, PatientUpdateForm } from '../staff/PatientDetailPage'
import { FormDrawer } from '../../components/FormDrawer'
import { PatientIdentifiersCard } from '../../components/PatientIdentifiersCard'
import { PhotoReviewCard } from '../../components/patientPhoto/PhotoReviewCard'


const RECENT_LIMIT = 50

/**
 * /app/pacientes/:id — the clinical workspace for doctors and nurses. Other
 * profiles (reception, clinic admin, physiotherapist) keep the administrative
 * patient page, which already shows only what the backend lets them read.
 */
export function PatientChartRoute() {
  const { user } = useSession()
  const { id = '' } = useParams()
  if (!canOpenClinicalChart(user)) return <PatientDetailPage />
  // Keyed by patient: nothing (local state, panel choices) survives a patient change.
  return <ChartWorkspace key={id} patientId={id} />
}

type ChartTab = 'summary' | ChartPanel

const TABS: { key: ChartTab; label: string }[] = [{ key: 'summary', label: 'Resumo' }, ...CHART_PANELS]

function asTab(value: string | null): ChartTab {
  return value === 'summary' ? 'summary' : asPanel(value, 'timeline') === value ? (value as ChartPanel) : 'summary'
}

/**
 * One active patient at a time: a sticky patient banner (photo, identity, age, allergies,
 * alerts, the selected appointment), one tab bar, and the chosen section below. "Resumo"
 * gathers what a clinician checks first. Every query is keyed by the patient id, so a new
 * chart never shows the previous patient's data while it loads. Each section mounts only
 * when chosen (its requests start then). Opening the chart changes no appointment state.
 */
export function ChartWorkspace({ patientId }: { patientId: string }) {
  const [params, setParams] = useSearchParams()
  const appointmentId = params.get('consulta')
  // Deep links from notifications open the right section.
  const linked: ChartTab | null = params.get('record') ? 'notes' : params.get('result') ? 'results' : null
  const tab = linked ?? asTab(params.get('tab') ?? params.get('b'))
  const patient = usePatient(patientId)
  const tabsId = useId()
  // The compact identity in the sticky bar appears once the big header has scrolled away.
  const bannerRef = useRef<HTMLDivElement>(null)
  const [bannerVisible, setBannerVisible] = useState(true)
  const loaded = Boolean(patient.data)
  useEffect(() => {
    const banner = bannerRef.current
    if (!banner || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setBannerVisible(entry.isIntersecting), { rootMargin: '-56px 0px 0px 0px' })
    observer.observe(banner)
    return () => observer.disconnect()
  }, [loaded])

  function choose(next: ChartTab) {
    const query = new URLSearchParams(params)
    query.set('tab', next)
    for (const key of ['a', 'b', 'record', 'result']) query.delete(key)
    setParams(query, { replace: true })
  }

  if (patient.isLoading) return <LoadingSpinner label="A abrir a ficha…" />
  if (patient.isError || !patient.data) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorState message={toUserMessage(patient.error)} onRetry={() => patient.refetch()} />
        <Link to="/app/pacientes" className="mt-3 inline-block text-sm font-medium text-teal-700 hover:underline">Voltar à lista de pacientes</Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      <div ref={bannerRef}>
        <ChartHeader patientId={patientId} name={patient.data.full_name} birthDate={patient.data.birth_date} active={patient.data.is_active} appointmentId={appointmentId} />
      </div>
      {/* Stays on screen while scrolling: who the patient is, and the sections. */}
      <div className="sticky top-14 z-20 -mx-4 border-b border-slate-200 bg-white px-4 md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
        <div className="mx-auto flex w-full max-w-5xl items-end gap-6">
          {!bannerVisible && <ChartIdentity patientId={patientId} name={patient.data.full_name} birthDate={patient.data.birth_date} />}
        <div role="tablist" aria-label="Secções da ficha" className="-mb-px flex min-w-0 flex-1 gap-6 overflow-x-auto pt-3">
          {TABS.map((option) => (
            <button
              key={option.key}
              id={`${tabsId}-${option.key}`}
              type="button"
              role="tab"
              aria-selected={tab === option.key}
              aria-controls={`${tabsId}-panel`}
              onClick={() => choose(option.key)}
              className={`shrink-0 border-b-2 pb-3 pt-1 text-[0.9375rem] ${tab === option.key ? 'border-teal-700 font-semibold text-slate-900' : 'border-transparent font-medium text-slate-500 hover:text-slate-900'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        </div>
      </div>
      <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${tab}`} className="mx-auto w-full max-w-5xl pt-10 pb-16">
        {tab === 'summary' ? (
          <ChartSummary patient={patient.data} onOpen={choose} />
        ) : (
          <ChartPanelContent key={tab} panel={tab} patientId={patientId} patientName={patient.data.full_name} />
        )}
      </div>
    </div>
  )
}

/** Small photo, name and age in the sticky section bar, so the patient is never in doubt. */
function ChartIdentity({ patientId, name, birthDate }: { patientId: string; name: string; birthDate: string | null }) {
  const photo = usePatientPhoto(patientId)
  const approved = photo.data?.approved
  const age = ageOn(birthDate, clinicToday())
  return (
    <p className="animate-bubble-in hidden shrink-0 items-center gap-2.5 pb-2.5 text-sm lg:flex" aria-hidden="true">
      <Avatar name={name} size="sm" photoUrl={approved ? photoImageUrl(approved.id) : null} />
      <span className="font-semibold text-slate-900">{name}</span>
      {age !== null && <span className="text-slate-500">{age} anos</span>}
    </p>
  )
}

function ChartHeader({ patientId, name, birthDate, active, appointmentId }: {
  patientId: string
  name: string
  birthDate: string | null
  active: boolean
  appointmentId: string | null
}) {
  const history = useClinicalHistory(patientId)
  const appointment = useAppointment(appointmentId)
  const photo = usePatientPhoto(patientId)
  const entries = history.data ?? []
  const pending = entries.filter((entry) => entry.origin === 'patient_declared' && !entry.confirmed)
  const age = ageOn(birthDate, clinicToday())
  const selected = appointment.data && appointment.data.view === 'staff' ? appointment.data : null
  const approved = photo.data?.approved

  return (
    <section
      aria-label="Paciente ativo"
      className="pb-6 pt-2"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={name} size="xl" photoUrl={approved ? photoImageUrl(approved.id) : null} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-3xl font-bold tracking-tight text-slate-900">{name}</h1>
            <p className="mt-1 text-base text-slate-500">
              {age !== null ? `${age} anos` : ''}
              {!active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Conta inativa</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={selected ? `/app/pacientes/${patientId}/consulta/${selected.id}` : `/app/pacientes/${patientId}/nota`}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-700"
            >
              <Icon name="note" className="h-4 w-4" /> {selected ? 'Abrir consulta' : 'Nova nota'}
            </Link>
          </div>
        </div>

        {pending.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 font-semibold text-teal-800">
              <Icon name="alert" className="h-4 w-4" /> {pending.length} declaração(ões) do paciente por confirmar
            </span>
        </div>
        )}

        {photo.data?.can_review && photo.data.pending && (
          <PhotoReviewCard name={name} pending={photo.data.pending} />
        )}

        {appointmentId && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
            <span className="font-semibold text-slate-900">Consulta selecionada</span>
            {appointment.isLoading && <span className="text-slate-500">a carregar…</span>}
            {appointment.isError && <span className="text-red-700">{toUserMessage(appointment.error)}</span>}
            {selected && (
              <>
                <span className="text-slate-700">{formatDateTime(selected.scheduled_at)} · {selected.duration_minutes} min</span>
                <AppointmentStatusBadge status={selected.status} />
                {selected.reason && <span className="truncate text-slate-500">Motivo: {selected.reason}</span>}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

/** One line of the patient form: label on the left, value on the right (stacked on phones). */
function FormRow({ label, children, action }: { label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-slate-200/70 py-3.5 sm:grid-cols-[13rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-6">
      <dt className="text-[0.9375rem] text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-base font-medium text-slate-900">{children}</dd>
      {action && <dd className="sm:text-right">{action}</dd>}
    </div>
  )
}

function FormSection({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <div className="flex items-center justify-between gap-3 pb-1">
        <h2 id={headingId} className="text-xl font-bold tracking-tight text-slate-900">{title}</h2>
        {action}
      </div>
      <dl>{children}</dl>
    </section>
  )
}

function SectionLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className="whitespace-nowrap text-sm font-semibold text-teal-700 hover:text-teal-800">{children}</button>
}

/** Comma-joined names, or what a doctor needs to read when there are none. */
function listOrNone(isLoading: boolean, error: unknown, names: string[], none: string): ReactNode {
  if (isLoading) return <span className="font-normal text-slate-500">A carregar…</span>
  if (error) return <span className="font-normal text-red-700">Não foi possível carregar</span>
  if (names.length === 0) return <span className="font-normal text-slate-500">{none}</span>
  return names.join(', ')
}

/**
 * "Resumo": the patient's file as a plain form. What the clinician reads first comes
 * first: the essentials of their health (each line opening its full section) and what
 * happened lately; then personal data and identification. No boxes: section titles and
 * hairlines only.
 */
function ChartSummary({ patient, onOpen }: { patient: PatientPublic; onOpen: (tab: ChartTab) => void }) {
  const patientId = patient.id
  const [editing, setEditing] = useState(false)
  const history = useClinicalHistory(patientId)
  const medications = useMedications(patientId)
  const appointments = useAppointmentList({ patientId, pageSize: RECENT_LIMIT })
  const entries = history.data ?? []
  const problems = entries.filter((entry) => entry.category === 'condition' && entry.condition_status !== 'resolved')
  const allergies = entries.filter((entry) => entry.category === 'allergy')
  const current = (medications.data?.items ?? []).filter((medication) => medication.status === 'active')
  const sorted = [...(appointments.data?.items ?? [])].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  const now = new Date().toISOString()
  const next = sorted.find((appointment) => appointment.scheduled_at >= now && (appointment.status === 'scheduled' || appointment.status === 'confirmed'))
  const last = [...sorted].reverse().find((appointment) => appointment.scheduled_at < now && appointment.status !== 'cancelled')
  const age = ageOn(patient.birth_date, clinicToday())
  const { street, postal_code: postalCode, locality } = patient.address
  const place = [postalCode, locality].filter(Boolean).join(' ')
  const appointmentText = (appointment: AppointmentPublic | undefined, none: string) =>
    appointments.isLoading ? <span className="font-normal text-slate-500">A carregar…</span>
      : !appointment ? <span className="font-normal text-slate-500">{none}</span>
        : <>{formatDateTime(appointment.scheduled_at)}{appointment.staff_name ? <span className="font-normal text-slate-500"> · {appointment.staff_name}</span> : null}</>

  return (
    <div className="flex flex-col gap-12">
      <FormSection title="Saúde">
        <FormRow label="Alergias" action={<SectionLink onClick={() => onOpen('history')}>Histórico</SectionLink>}>
          {listOrNone(history.isLoading, history.error, allergies.map((allergy) => `${allergy.name ?? 'Alergia'}${allergy.severity && allergy.severity !== 'unknown' ? ` (${SEVERITY_LABELS[allergy.severity].toLowerCase()})` : ''}`), 'Nenhuma registada')}
        </FormRow>
        <FormRow label="Problemas ativos" action={<SectionLink onClick={() => onOpen('history')}>Histórico</SectionLink>}>
          {listOrNone(history.isLoading, history.error, problems.map((entry) => `${entry.name ?? '—'}${entry.confirmed ? '' : ' (por confirmar)'}`), 'Nenhum')}
        </FormRow>
        <FormRow label="Medicação atual" action={<SectionLink onClick={() => onOpen('medications')}>Medicação</SectionLink>}>
          {listOrNone(medications.isLoading, medications.error, current.map((medication) => `${medication.name}${medication.dosage ? ` ${medication.dosage}` : ''}`), 'Nenhuma')}
        </FormRow>
        <FormRow label="Próxima consulta" action={<SectionLink onClick={() => onOpen('appointments')}>Consultas</SectionLink>}>
          {appointmentText(next, 'Sem consultas marcadas')}
        </FormRow>
        <FormRow label="Última consulta">{appointmentText(last, 'Nenhuma')}</FormRow>
      </FormSection>

      <ChartTimeline patientId={patientId} limit={5} onViewAll={() => onOpen('timeline')} />

      <FormSection title="Dados pessoais" action={<button type="button" onClick={() => setEditing(true)} className="inline-flex h-9 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50">Editar</button>}>
        <FormRow label="Nome completo">{patient.full_name}</FormRow>
        <FormRow label="Data de nascimento">
          {patient.birth_date ? <>{formatDate(patient.birth_date)}{age !== null && <span className="font-normal text-slate-500"> · {age} anos</span>}</> : <span className="font-normal text-slate-500">Não registada</span>}
        </FormRow>
        <FormRow label="Email">
          {patient.email ? <a href={`mailto:${patient.email}`} className="text-teal-700 hover:text-teal-800">{patient.email}</a> : <span className="font-normal text-slate-500">Não registado</span>}
        </FormRow>
        <FormRow label="Telefone">
          {patient.phone ? <a href={`tel:${patient.phone.replace(/\s+/g, '')}`} className="hover:text-teal-700">{patient.phone}</a> : <span className="font-normal text-slate-500">Não registado</span>}
        </FormRow>
        <FormRow label="Morada">
          {street || place ? <>{street}{street && place ? ', ' : ''}{place}</> : <span className="font-normal text-slate-500">Não registada</span>}
        </FormRow>
        <FormRow label="Estado da conta">{patient.is_active ? 'Ativa' : 'Inativa'}</FormRow>
      </FormSection>

      <PatientIdentifiersCard patientId={patientId} />

      {editing && (
        <FormDrawer title="Editar dados pessoais" onClose={() => setEditing(false)}>
          <PatientUpdateForm patient={patient} onSaved={() => setEditing(false)} className="grid gap-4" />
        </FormDrawer>
      )}
    </div>
  )
}

/** Each panel mounts only when chosen, so its requests start only then (progressive loading). */
export function ChartPanelContent({ panel, patientId, patientName }: { panel: ChartPanel; patientId: string; patientName: string }): ReactNode {
  switch (panel) {
    case 'timeline':
      return <ChartTimeline patientId={patientId} />
    case 'notes':
      return <MedicalRecordsSection patientId={patientId} canWrite />
    case 'history':
      return (
        <div className="flex flex-col gap-6">
          <VitalSignsPanel patientId={patientId} canRecord />
          <ClinicalHistorySection patientId={patientId} mode="staff" />
        </div>
      )
    case 'medications':
      return <MedicationsSection patientId={patientId} canWrite />
    case 'results':
      return <ClinicalResultsSection patientId={patientId} canManage />
    case 'documents':
      return <DocumentsSection patientId={patientId} canManage patientName={patientName} />
    case 'appointments':
      return <ChartAppointments patientId={patientId} />
    case 'consents':
      return <ConsentSection patientId={patientId} />
  }
}

function ChartAppointments({ patientId }: { patientId: string }) {
  const appointments = useAppointmentList({ patientId, pageSize: RECENT_LIMIT })
  const rows = [...(appointments.data?.items ?? [])].sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
  return (
    <Panel title="Consultas" count={appointments.data?.total}>
      <PanelState isLoading={appointments.isLoading} error={appointments.error} onRetry={() => appointments.refetch()} isEmpty={rows.length === 0} empty="Sem consultas.">
        <ul className="divide-y divide-slate-100">
          {rows.map((appointment) => (
            <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
              <span>
                <Link to={`?consulta=${appointment.id}`} className="text-base font-semibold text-slate-900 hover:text-teal-700">{formatDateTime(appointment.scheduled_at)}</Link>
                <span className="block text-sm text-slate-500">{appointment.staff_name ?? ''}{appointment.reason ? ` · ${appointment.reason}` : ''}</span>
              </span>
              <AppointmentStatusBadge status={appointment.status} />
            </li>
          ))}
        </ul>
      </PanelState>
    </Panel>
  )
}


/**
 * Chronological view of everything the clinician may read about the active patient.
 * With `limit` (the summary) it shows the latest events only, without filters.
 */
export function ChartTimeline({ patientId, limit, onViewAll }: { patientId: string; limit?: number; onViewAll?: () => void }) {
  const records = useMedicalRecords(patientId)
  const history = useClinicalHistory(patientId)
  const medications = useMedications(patientId)
  const results = useClinicalResults(patientId, 1, RECENT_LIMIT)
  const documents = usePatientDocuments(patientId, 1, RECENT_LIMIT)
  const appointments = useAppointmentList({ patientId, pageSize: RECENT_LIMIT })
  const sources = [records, history, medications, results, documents, appointments]
  const loading = sources.some((query) => query.isLoading)
  const failed = sources.filter((query) => query.isError)

  const events = useMemo(
    () => buildTimeline({
      records: records.data,
      history: history.data,
      medications: medications.data?.items,
      results: results.data?.items,
      documents: documents.data?.items,
      appointments: appointments.data?.items,
    }),
    [records.data, history.data, medications.data, results.data, documents.data, appointments.data],
  )
  // No type filter here: the chart's tabs (Notas, Histórico, Medicação…) already open each kind.
  // The summary's "Atividade recente" is what already happened: upcoming appointments are in "Saúde".
  const now = new Date().toISOString()
  const visible = limit ? events.filter((event) => event.sortKey <= now).slice(0, limit) : events

  return (
    <Panel
      title={limit ? 'Atividade recente' : 'Linha temporal'}
      count={loading || limit ? undefined : visible.length}
      action={onViewAll && <button type="button" onClick={onViewAll} className="whitespace-nowrap text-sm font-semibold text-teal-700 hover:text-teal-800">Linha temporal completa</button>}
    >
      {failed.length > 0 && (
        <p role="alert" className="border-b border-slate-100 px-4 py-2 text-xs text-red-700">
          Parte da linha temporal não carregou ({failed.length} fonte{failed.length > 1 ? 's' : ''}): {toUserMessage(failed[0].error)}
        </p>
      )}
      <PanelState isLoading={loading && events.length === 0} error={null} isEmpty={visible.length === 0} empty="Sem eventos para mostrar." loadingLabel="A carregar a linha temporal…">
        <ol className="divide-y divide-slate-200/70">
          {visible.map((event) => (
            <li key={event.id} className="grid grid-cols-[8rem_1fr] gap-4 px-5 py-3.5">
              <span className="pt-0.5 text-sm tabular-nums text-slate-500">{event.when}</span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold uppercase tracking-wide text-teal-700">{TIMELINE_KIND_LABELS[event.kind]}</span>
                <span className="block text-base font-semibold text-slate-900">{event.title}</span>
                {event.detail && <span className="block truncate text-sm text-slate-500">{event.detail}</span>}
                {event.flag && <span className="mt-1 inline-block rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-700">{event.flag}</span>}
              </span>
            </li>
          ))}
        </ol>
      </PanelState>
      {loading && events.length > 0 && <p role="status" className="px-4 py-2 text-xs text-slate-500">A carregar o resto…</p>}
    </Panel>
  )
}

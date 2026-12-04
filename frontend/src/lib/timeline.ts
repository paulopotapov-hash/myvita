import { CATEGORY_SINGULAR } from './clinicalHistoryLabels'
import { formatPartialDate } from './partialDate'
import { formatDate, formatDateTime } from './formatDate'
import type {
  AppointmentPublic,
  ClinicalHistoryEntry,
  ClinicalResultPublic,
  DocumentPublic,
  MedicalRecordView,
  MedicationView,
} from '../types/api'

export type TimelineKind = 'note' | 'history' | 'medication' | 'result' | 'appointment' | 'document'

export interface TimelineEvent {
  id: string
  kind: TimelineKind
  /** Sortable key: ISO date or datetime ("2024", "2024-05" and "2024-05-03" partial dates are padded). */
  sortKey: string
  when: string
  title: string
  detail: string | null
  /** e.g. "Interno", "Rascunho", "Oculto ao paciente": the state that matters when reading the event. */
  flag: string | null
}

export const TIMELINE_KIND_LABELS: Record<TimelineKind, string> = {
  note: 'Nota clínica',
  history: 'História clínica',
  medication: 'Medicação',
  result: 'Resultado',
  appointment: 'Consulta',
  document: 'Documento',
}

function padPartial(value: string): string {
  if (/^\d{4}$/.test(value)) return `${value}-01-01`
  if (/^\d{4}-\d{2}$/.test(value)) return `${value}-01`
  return value
}

const APPOINTMENT_STATUS: Record<AppointmentPublic['status'], string> = {
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  completed: 'Concluída',
  cancelled: 'Cancelada',
  no_show: 'Faltou',
}

export interface TimelineSources {
  records?: MedicalRecordView[]
  history?: ClinicalHistoryEntry[]
  medications?: MedicationView[]
  results?: ClinicalResultPublic[]
  appointments?: AppointmentPublic[]
  documents?: DocumentPublic[]
}

/**
 * One chronological list (newest first) of what the backend returned for the
 * active patient. It adds nothing: every event is a row the caller was allowed
 * to read, with the state that matters (internal/shared, draft/released,
 * hidden from the patient) kept visible.
 */
export function buildTimeline(sources: TimelineSources): TimelineEvent[] {
  const events: TimelineEvent[] = []
  for (const record of sources.records ?? []) {
    if (record.view !== 'staff') continue
    events.push({
      id: `note:${record.id}`,
      kind: 'note',
      sortKey: record.created_at,
      when: formatDateTime(record.created_at),
      title: record.title,
      detail: record.author_name,
      flag: record.visibility === 'internal' ? 'Interna' : 'Partilhada com o paciente',
    })
  }
  for (const entry of sources.history ?? []) {
    const date = entry.onset ?? entry.occurred
    events.push({
      id: `history:${entry.id}`,
      kind: 'history',
      sortKey: date ? padPartial(date) : entry.created_at,
      when: date ? (formatPartialDate(date) ?? date) : formatDate(entry.created_at),
      title: `${CATEGORY_SINGULAR[entry.category]}: ${entry.name ?? entry.note_text ?? '—'}`,
      detail: entry.origin === 'patient_declared' && !entry.confirmed ? 'Declarado pelo paciente, por confirmar' : null,
      flag: entry.view === 'staff' && entry.hidden ? 'Oculto ao paciente' : null,
    })
  }
  for (const medication of sources.medications ?? []) {
    const date = medication.start_date
    events.push({
      id: `medication:${medication.id}`,
      kind: 'medication',
      sortKey: date ? padPartial(date) : medication.created_at,
      when: date ? (formatPartialDate(date) ?? date) : formatDate(medication.created_at),
      title: `Início: ${medication.name}${medication.dosage ? ` ${medication.dosage}` : ''}`,
      detail: medication.status === 'active' ? 'Ativa' : medication.status === 'discontinued' ? 'Suspensa' : 'Terminada',
      flag: medication.view === 'staff' && medication.hidden ? 'Oculta ao paciente' : null,
    })
  }
  for (const result of sources.results ?? []) {
    events.push({
      id: `result:${result.id}`,
      kind: 'result',
      sortKey: result.result_date,
      when: formatDate(result.result_date),
      title: result.title,
      detail: [result.value, result.unit].filter(Boolean).join(' ') || result.summary,
      flag: result.view === 'staff' ? (result.status === 'draft' ? 'Rascunho, não libertado' : result.superseded ? 'Substituído por correção' : null) : null,
    })
  }
  for (const appointment of sources.appointments ?? []) {
    events.push({
      id: `appointment:${appointment.id}`,
      kind: 'appointment',
      sortKey: appointment.scheduled_at,
      when: formatDateTime(appointment.scheduled_at),
      title: `Consulta${appointment.staff_name ? ` com ${appointment.staff_name}` : ''}`,
      detail: appointment.reason,
      flag: APPOINTMENT_STATUS[appointment.status],
    })
  }
  for (const document of sources.documents ?? []) {
    events.push({
      id: `document:${document.id}`,
      kind: 'document',
      sortKey: document.created_at,
      when: formatDateTime(document.created_at),
      title: document.title,
      detail: document.uploaded_by_name,
      flag: null,
    })
  }
  return events.sort((a, b) => (a.sortKey === b.sortKey ? a.id.localeCompare(b.id) : b.sortKey.localeCompare(a.sortKey)))
}

/** Completed years at `today` (YYYY-MM-DD), or null without a birth date. */
export function ageOn(birthDate: string | null, today: string): number | null {
  if (!birthDate) return null
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  let age = ty - by
  if (tm < bm || (tm === bm && td < bd)) age -= 1
  return age >= 0 ? age : null
}

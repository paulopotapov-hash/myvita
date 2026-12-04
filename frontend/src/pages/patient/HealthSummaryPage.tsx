import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from '../../components/ErrorState'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { MedicalRecordsSection } from '../../components/MedicalRecordsSection'
import { ClinicalHistorySection } from '../../components/clinicalHistory/ClinicalHistorySection'
import { VitalSignsPanel } from '../../components/vitals/VitalSignsPanel'
import { usePatient } from '../../hooks/useClinicData'
import { useMedications } from '../../hooks/useClinicalData'
import { useClinicalHistory } from '../../hooks/useClinicalHistory'
import { useOwnClinicName } from '../../hooks/useOwnClinicName'
import { SEVERITY_LABELS } from '../../lib/clinicalHistoryLabels'
import { toUserMessage } from '../../lib/errorMessages'
import { formatDate } from '../../lib/formatDate'
import { formatPartialDate } from '../../lib/partialDate'
import type { AllergySeverity, ClinicalHistoryEntry, HistoryCategory, MedicationView } from '../../types/api'
import { PatientSectionPage } from './PatientSectionPage'
import { PrescriptionButton } from '../../components/PrescriptionViewer'

function ageToday(birth: string): number {
  const [year, month, day] = birth.split('-').map(Number)
  const now = new Date()
  return now.getFullYear() - year - (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day) ? 1 : 0)
}

/**
 * "Ficha clínica": the patient's record as one sheet, the way a clinic prints it —
 * identification, vital signs, health problems, allergies, prescriptions, vaccines and
 * procedures. Below it: adding or correcting what the patient declares, and the
 * clinical notes the care team shared.
 */
export function HealthSummaryPage() {
  return (
    <PatientSectionPage title="Ficha clínica" intro="A tua informação clínica nesta clínica, como a equipa a regista." wide>
      {(patientId) => (
        <>
          <RecordSheet patientId={patientId} />
          <details className="group rounded-2xl bg-slate-50 p-5">
            <summary className="cursor-pointer text-base font-semibold text-slate-900">
              Declarar ou corrigir informação
              <span className="block text-sm font-normal text-slate-500">Doenças, alergias, vacinas ou medicação que a equipa ainda não conhece.</span>
            </summary>
            <div className="mt-4">
              <ClinicalHistorySection patientId={patientId} mode="patient" medicationSlot={<MedicationLink />} />
            </div>
          </details>
          <MedicalRecordsSection patientId={patientId} canWrite={false} />
        </>
      )}
    </PatientSectionPage>
  )
}

function MedicationLink() {
  return (
    <section aria-labelledby="history-medication" className="rounded-2xl bg-white p-5">
      <h2 id="history-medication" className="text-base font-semibold text-slate-900">Medicação</h2>
      <Link to="/patient/prescricoes" className="text-sm font-medium text-teal-700 hover:underline">Declarar ou alterar medicação</Link>
    </section>
  )
}

function RecordSheet({ patientId }: { patientId: string }) {
  const patient = usePatient(patientId)
  const clinicName = useOwnClinicName()
  const history = useClinicalHistory(patientId)
  const entries = history.data ?? []
  const of = (category: HistoryCategory) => entries.filter((entry) => entry.category === category)
  const birth = patient.data?.birth_date
  const utente = patient.data?.identifiers.national_health_number

  return (
    <article
      aria-label="Ficha clínica"
      className="flex flex-col gap-7 rounded-2xl bg-white px-6 py-6 shadow-[0_1px_3px_rgba(15,23,42,0.08),0_8px_24px_rgba(15,23,42,0.06)] ring-1 ring-slate-200 sm:px-8"
    >
      <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-teal-700 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-teal-700">Ficha clínica</p>
          <p className="truncate text-2xl font-bold text-slate-900">{patient.data?.full_name ?? '…'}</p>
          <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
            {birth && (
              <div className="flex gap-1"><dt>Data de nascimento</dt><dd className="font-semibold text-slate-900">{formatDate(birth)} ({ageToday(birth)} anos)</dd></div>
            )}
            {utente && <div className="flex gap-1"><dt>N.º de utente</dt><dd className="font-semibold tabular-nums text-slate-900">{utente}</dd></div>}
          </dl>
        </div>
        {clinicName && <p className="text-right text-sm font-semibold text-slate-700">{clinicName}</p>}
      </header>

      <VitalSignsPanel patientId={patientId} />

      {history.isLoading && <LoadingSpinner label="A carregar a ficha…" />}
      {history.isError && <ErrorState message={toUserMessage(history.error)} onRetry={() => history.refetch()} />}
      {history.data && (
        <div className="grid gap-7 md:grid-cols-2">
          <Block id="record-problems" title="Problemas de saúde" empty="Sem problemas de saúde registados." entries={of('condition')}>
            {(entry) => (
              <>
                <Line name={entry.name} tag={entry.condition_status === 'active' ? <Tag tone="amber">Ativa</Tag> : <Tag tone="slate">Resolvida</Tag>} entry={entry} />
                <Detail>
                  {[entry.onset && `Desde ${formatPartialDate(entry.onset)}`, entry.resolved && `resolvida em ${formatPartialDate(entry.resolved)}`].filter(Boolean).join(', ')}
                </Detail>
              </>
            )}
          </Block>
          <Block id="record-allergies" title="Alergias" empty="Sem alergias conhecidas." entries={of('allergy')}>
            {(entry) => (
              <>
                <Line name={entry.name} tag={entry.severity && <SeverityTag severity={entry.severity} />} entry={entry} />
                <Detail>{entry.reaction}</Detail>
              </>
            )}
          </Block>
        </div>
      )}

      <Prescriptions patientId={patientId} />

      {history.data && (
        <div className="grid gap-7 md:grid-cols-2">
          <Block id="record-vaccines" title="Vacinas" empty="Sem vacinas registadas." entries={of('immunization')}>
            {(entry) => (
              <>
                <Line name={entry.name} entry={entry} />
                <Detail>{formatPartialDate(entry.occurred)}</Detail>
              </>
            )}
          </Block>
          <Block id="record-procedures" title="Cirurgias e procedimentos" empty="Sem cirurgias ou procedimentos registados." entries={of('procedure')}>
            {(entry) => (
              <>
                <Line name={entry.name} entry={entry} />
                <Detail>{[formatPartialDate(entry.occurred), entry.location].filter(Boolean).join(' · ')}</Detail>
              </>
            )}
          </Block>
        </div>
      )}

      <footer className="border-t border-slate-200 pt-3 text-xs text-slate-500">
        Informação registada pela equipa clínica{clinicName ? ` de ${clinicName}` : ''}. O que declaraste e ainda não foi confirmado aparece como «Declarado».
      </footer>
    </article>
  )
}

function Block({ id, title, empty, entries, children }: {
  id: string
  title: string
  empty: string
  entries: ClinicalHistoryEntry[]
  children: (entry: ClinicalHistoryEntry) => ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {entries.map((entry) => <li key={entry.id}>{children(entry)}</li>)}
        </ul>
      )}
    </section>
  )
}

function Line({ name, tag, entry }: { name: string | null; tag?: ReactNode; entry: ClinicalHistoryEntry }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
      {name}
      {tag}
      {!entry.confirmed && <Tag tone="slate">Declarado</Tag>}
    </p>
  )
}

function Detail({ children }: { children: ReactNode }) {
  return children ? <p className="text-xs text-slate-500">{children}</p> : null
}

const TONES = {
  red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  teal: 'bg-teal-50 text-teal-800 ring-teal-200',
}

function Tag({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONES[tone]}`}>{children}</span>
}

function SeverityTag({ severity }: { severity: AllergySeverity }) {
  const tone = severity === 'severe' ? 'red' : severity === 'moderate' ? 'amber' : 'slate'
  return <Tag tone={tone}>{SEVERITY_LABELS[severity]}</Tag>
}

/** What the patient takes now, as prescribed (who prescribed it), then the past ones. */
function Prescriptions({ patientId }: { patientId: string }) {
  const medications = useMedications(patientId)
  const items = medications.data?.items ?? []
  const current = items.filter((item) => item.status === 'active')
  const past = items.filter((item) => item.status !== 'active')
  return (
    <section aria-labelledby="record-prescriptions" className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-2 border-b border-slate-200 pb-1.5">
        <h2 id="record-prescriptions" className="text-xs font-bold uppercase tracking-wide text-slate-500">Medicação e prescrições</h2>
        <Link to="/patient/prescricoes" className="text-xs font-semibold text-teal-700 hover:underline">Ver prescrições</Link>
      </div>
      {medications.isLoading && <LoadingSpinner />}
      {medications.isError && <ErrorState message={toUserMessage(medications.error)} onRetry={() => medications.refetch()} />}
      {medications.data && current.length === 0 && <p className="text-sm text-slate-500">Sem medicação ativa.</p>}
      {current.length > 0 && <MedicationTable caption="Medicação atual" items={current} />}
      {past.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">Medicação anterior ({past.length})</summary>
          <div className="mt-2"><MedicationTable caption="Medicação anterior" items={past} /></div>
        </details>
      )}
    </section>
  )
}

function MedicationTable({ caption, items }: { caption: string; items: MedicationView[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <th scope="col" className="py-1.5 pr-3">Medicamento</th>
            <th scope="col" className="py-1.5 pr-3">Dose</th>
            <th scope="col" className="py-1.5 pr-3">Posologia</th>
            <th scope="col" className="py-1.5 pr-3">Desde</th>
            <th scope="col" className="py-1.5">Prescrito por</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => (
            <tr key={item.id} className="align-top">
              <th scope="row" className="py-2 pr-3 font-semibold text-slate-900">
                {item.name}
                {item.instructions && <span className="block text-xs font-normal text-slate-500">{item.instructions}</span>}
              </th>
              <td className="py-2 pr-3 text-slate-700">{item.dosage ?? '—'}</td>
              <td className="py-2 pr-3 text-slate-700">{[item.frequency, item.route].filter(Boolean).join(' · ') || '—'}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-slate-700">
                {formatPartialDate(item.start_date) ?? '—'}
                {item.end_date && <span className="block text-xs text-slate-500">até {formatDate(item.end_date)}</span>}
              </td>
              <td className="py-2 text-slate-700">
                {item.origin === 'professional' ? (
                  <span className="flex flex-col items-start gap-0.5">
                    {item.prescribed_by ?? 'Equipa clínica'}
                    <PrescriptionButton medication={item} compact />
                  </span>
                ) : (
                  <Tag tone="slate">{item.confirmed ? 'Confirmado' : 'Declarado'}</Tag>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

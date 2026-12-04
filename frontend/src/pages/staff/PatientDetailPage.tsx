import { clinicToday } from '../../lib/clinicTime'
import { ageOn } from '../../lib/timeline'
import { useAppointmentList } from '../../hooks/useHyperspace'
import { CalendarLeaf } from '../../components/CalendarLeaf'
import { Avatar } from '../../components/Avatar'
import { PhotoReviewCard } from '../../components/patientPhoto/PhotoReviewCard'
import { usePatientPhoto } from '../../hooks/usePatientPhoto'
import { photoImageUrl } from '../../services/patientPhotos'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ClinicalResultsSection } from '../../components/ClinicalResultsSection'
import { DocumentsSection } from '../../components/DocumentsSection'
import { AppointmentStatusBadge } from '../../components/AppointmentStatusBadge'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { PatientAvatar } from '../../components/PatientAvatar'
import { PatientIdentifiersCard } from '../../components/PatientIdentifiersCard'
import { TextField } from '../../components/TextField'
import { useAppointments, usePatient, usePatientIdentification, useUpdatePatient } from '../../hooks/useClinicData'
import { useSession } from '../../hooks/useSession'
import { formatAddress } from '../../lib/address'
import { ApiError } from '../../lib/apiClient'
import { toUserMessage } from '../../lib/errorMessages'
import { formatDate, formatDateTime } from '../../lib/formatDate'
import { addressSchema, zodErrorsToRecord } from '../../lib/validation'
import type { PatientPublic } from '../../types/api'
import { ConsentSection } from '../../components/ConsentSection'
import { ClinicalHistorySection } from '../../components/clinicalHistory/ClinicalHistorySection'
import { VitalSignsPanel } from '../../components/vitals/VitalSignsPanel'
import { MedicalRecordsSection } from '../../components/MedicalRecordsSection'
import { MedicationsSection } from './MedicationsSection'

/** Phone and address of the patient (care team). Also used in the chart's "Editar" sheet. */
export function PatientUpdateForm({ patient, onSaved, className = 'mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2' }: { patient: PatientPublic; onSaved?: () => void; className?: string }) {
  const update = useUpdatePatient(patient.id)
  const [phone, setPhone] = useState(patient.phone ?? '')
  const [address, setAddress] = useState({
    street: patient.address.street ?? '',
    postal_code: patient.address.postal_code ?? '',
    locality: patient.address.locality ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')

  return (
    <form
      noValidate
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        setMessage('')
        const parsed = addressSchema.safeParse(address)
        if (!parsed.success) {
          setErrors(zodErrorsToRecord(parsed.error))
          return
        }
        setErrors({})
        update.mutate(
          {
            phone: phone.trim() || null,
            address_street: parsed.data.street || null,
            address_postal_code: parsed.data.postal_code || null,
            address_locality: parsed.data.locality || null,
          },
          {
            onSuccess: () => { setMessage('Dados atualizados com sucesso.'); onSaved?.() },
            onError: (error) => {
              const fields = error instanceof ApiError ? error.fieldErrors : null
              if (fields?.address_postal_code) setErrors({ postal_code: fields.address_postal_code })
              setMessage(toUserMessage(error))
            },
          },
        )
      }}
    >
      <TextField label="Telefone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} />
      <TextField label="Rua" value={address.street} onChange={(event) => setAddress({ ...address, street: event.target.value })} error={errors.street} maxLength={200} />
      <TextField label="Código postal" placeholder="0000-000" inputMode="numeric" value={address.postal_code} onChange={(event) => setAddress({ ...address, postal_code: event.target.value })} error={errors.postal_code} maxLength={8} />
      <TextField label="Localidade" value={address.locality} onChange={(event) => setAddress({ ...address, locality: event.target.value })} error={errors.locality} maxLength={100} />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" isLoading={update.isPending}>Guardar dados</Button>
        {message && <p role="status" className="text-sm text-slate-600">{message}</p>}
      </div>
    </form>
  )
}

type PatientSection = 'personal' | 'appointments' | 'records' | 'history' | 'results' | 'medications' | 'documents' | 'consents'

/**
 * Staff patient page. Doctors and nurses get the tabbed clinical file; administrative
 * staff and the clinic administrator only the patient's identification (NIF, NISS,
 * Nº de utente), which they may manage without any clinical access.
 * Patients have one page per section instead (see pages/patient).
 */
export function PatientDetailPage() {
  const { user } = useSession()
  const administrative = user?.role === 'clinic_admin' || (user?.role === 'staff' && user.staff_role === 'admin')
  return administrative ? <AdministrativePatientPage /> : <ClinicalPatientFile />
}

function Breadcrumb({ name }: { name: string }) {
  const location = useLocation()
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
      <Link to={{ pathname: '/app/pacientes', search: location.search }} className="hover:text-teal-700 hover:underline">Voltar à lista de pacientes</Link>
      <span aria-hidden="true"> / </span>
      <span>{name}</span>
    </nav>
  )
}

function AdministrativePatientPage() {
  const { id = '' } = useParams()
  const identification = usePatientIdentification(id)

  if (identification.isLoading) return <LoadingSpinner label="A carregar paciente…" />
  if (identification.isError) {
    return <ErrorState message={toUserMessage(identification.error)} onRetry={() => identification.refetch()} />
  }
  if (!identification.data) return <ErrorState message="Paciente não encontrado ou sem acesso nesta clínica." />

  const card = identification.data
  const age = card.birth_date ? ageOn(card.birth_date, clinicToday()) : null
  const place = [card.address?.postal_code, card.address?.locality].filter(Boolean).join(' ')
  const street = card.address?.street

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-12 pb-16">
      <div className="flex flex-col gap-6">
        <Breadcrumb name={card.full_name} />
        <div className="flex items-center gap-5">
          <PatientAvatar patientId={id} name={card.full_name} size="xl" />
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">{card.full_name}</h1>
            <p className="mt-1 text-base text-slate-500">{[age !== null ? `${age} anos` : null, card.is_active === false ? 'Conta inativa' : 'Conta ativa'].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
      </div>

      <section aria-labelledby="admin-personal">
        <h2 id="admin-personal" className="pb-1 text-xl font-bold tracking-tight text-slate-900">Dados pessoais</h2>
        <dl>
          <AdminRow label="Nome completo">{card.full_name}</AdminRow>
          <AdminRow label="Data de nascimento">{card.birth_date ? <>{formatDate(card.birth_date)}{age !== null && <span className="font-normal text-slate-500"> · {age} anos</span>}</> : <Missing>Não registada</Missing>}</AdminRow>
          <AdminRow label="Email">{card.email ? <a href={`mailto:${card.email}`} className="text-teal-700 hover:text-teal-800">{card.email}</a> : <Missing>Não registado</Missing>}</AdminRow>
          <AdminRow label="Telefone">{card.phone ? <a href={`tel:${card.phone.replace(/\s+/g, '')}`} className="hover:text-teal-700">{card.phone}</a> : <Missing>Não registado</Missing>}</AdminRow>
          <AdminRow label="Morada">{street || place ? <>{street}{street && place ? ', ' : ''}{place}</> : <Missing>Não registada</Missing>}</AdminRow>
          <AdminRow label="Estado da conta">{card.is_active === false ? 'Inativa' : 'Ativa'}</AdminRow>
        </dl>
      </section>

      <PatientIdentifiersCard patientId={id} />

      <AdminAppointments patientId={id} />

      <p className="text-sm text-slate-500">Os dados clínicos (notas, histórico, medicação, resultados) são reservados à equipa clínica.</p>
    </div>
  )
}

function AdminRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-slate-200/70 py-3.5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-baseline sm:gap-6">
      <dt className="text-[0.9375rem] text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-base font-medium text-slate-900">{children}</dd>
    </div>
  )
}

function Missing({ children }: { children: React.ReactNode }) {
  return <span className="font-normal text-slate-500">{children}</span>
}

/** Next and past appointments: administration manages scheduling clinic-wide. */
function AdminAppointments({ patientId }: { patientId: string }) {
  const appointments = useAppointmentList({ patientId, pageSize: 50 })
  const rows = [...(appointments.data?.items ?? [])].sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
  return (
    <section aria-labelledby="admin-appointments">
      <h2 id="admin-appointments" className="pb-1 text-xl font-bold tracking-tight text-slate-900">Consultas</h2>
      {appointments.isLoading && <p className="py-3 text-base text-slate-500">A carregar…</p>}
      {appointments.isError && <ErrorState message={toUserMessage(appointments.error)} onRetry={() => appointments.refetch()} />}
      {appointments.data && rows.length === 0 && <p className="py-3 text-base text-slate-500">Sem consultas.</p>}
      {rows.length > 0 && (
        <ul className="divide-y divide-slate-200/70 border-y border-slate-200/70">
          {rows.slice(0, 8).map((appointment) => (
            <li key={appointment.id} className="flex items-center gap-4 py-3.5">
              <CalendarLeaf iso={appointment.scheduled_at} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold text-slate-900">{formatDateTime(appointment.scheduled_at)}</span>
                <span className="block truncate text-sm text-slate-500">{[appointment.staff_name, appointment.reason].filter(Boolean).join(' · ')}</span>
              </span>
              <AppointmentStatusBadge status={appointment.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ClinicalPatientFile() {
  const { id: routeId = '' } = useParams()
  const { user } = useSession()
  const [activeSection, setActiveSection] = useState<PatientSection>('personal')
  const id = routeId
  const patientQuery = usePatient(id)
  const photo = usePatientPhoto(id)
  const appointments = useAppointments()
  const patient = patientQuery.data
  const patientAppointments = (appointments.data ?? []).filter((item) => item.view === 'staff' && item.patient_id === id)
  const canWriteClinical = user?.role === 'staff' && (user.staff_role === 'doctor' || user.staff_role === 'nurse')
  const canReadClinical = canWriteClinical

  if (patientQuery.isLoading) return <LoadingSpinner label="A carregar paciente…" />
  if (patientQuery.isError) {
    return <ErrorState message={toUserMessage(patientQuery.error)} onRetry={() => patientQuery.refetch()} />
  }
  if (!patient) {
    return <ErrorState message="Paciente não encontrado ou sem acesso nesta clínica." />
  }

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb name={patient.full_name} />

      <div className="flex items-center gap-4">
        <Avatar name={patient.full_name} size="lg" photoUrl={photo.data?.approved ? photoImageUrl(photo.data.approved.id) : null} />
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{patient.full_name}</h1>
          <p className="text-sm text-slate-500">Ficha do paciente</p>
        </div>
      </div>

      {photo.data?.can_review && photo.data.pending && <PhotoReviewCard name={patient.full_name} pending={photo.data.pending} />}

      <nav role="tablist" aria-label="Secções da ficha" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {([
          ['personal', 'Dados pessoais'], ['appointments', 'Consultas'],
          ...(canReadClinical ? [['records', 'Registos clínicos'], ['history', 'Histórico'], ['results', 'Resultados'], ['medications', 'Medicamentos'], ['documents', 'Documentos']] : []),
          ['consents', 'Consentimentos'],
        ] as Array<[typeof activeSection, string]>).map(([key, label]) => (
          <button key={key} id={`patient-tab-${key}`} type="button" role="tab" aria-controls={`patient-panel-${key}`} aria-selected={activeSection === key} onClick={() => setActiveSection(key)} className={`rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-2 ${activeSection === key ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-100'}`}>
            {label}
          </button>
        ))}
      </nav>

      {activeSection === 'personal' && <div id="patient-panel-personal" role="tabpanel" aria-labelledby="patient-tab-personal" className="flex flex-col gap-6"><section className="rounded-2xl bg-slate-50 p-6">
        <h2 className="mb-4 text-lg font-medium">Dados pessoais</h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Data de nascimento" value={patient.birth_date ? formatDate(patient.birth_date) : '—'} />
          <Detail label="Telefone" value={patient.phone ?? '—'} />
          <Detail label="Morada" value={formatAddress(patient.address) ?? '—'} />
          <Detail label="Estado" value={patient.is_active ? 'Ativo' : 'Inativo'} />
        </dl>
        <PatientUpdateForm patient={patient} />
      </section>
      <PatientIdentifiersCard patientId={patient.id} />
      </div>}

      {activeSection === 'appointments' && <section id="patient-panel-appointments" role="tabpanel" aria-labelledby="patient-tab-appointments" className="rounded-2xl bg-slate-50 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-medium">Consultas</h2><Link to="/app/consultas" className="text-sm font-medium text-teal-700 hover:underline">Abrir agenda</Link></div>
        {appointments.isLoading && <LoadingSpinner />}
        {appointments.isError && (
          <ErrorState message={toUserMessage(appointments.error)} onRetry={() => appointments.refetch()} />
        )}
        {appointments.data && patientAppointments.length === 0 && <EmptyState title="Sem consultas" />}
        {patientAppointments.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {patientAppointments.map((appointment) => (
              <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{formatDateTime(appointment.scheduled_at)}</p>
                  <p className="text-sm text-slate-500">{appointment.reason ?? 'Sem motivo indicado'}</p>
                </div>
                <AppointmentStatusBadge status={appointment.status} />
              </li>
            ))}
          </ul>
        )}
      </section>}

      {canReadClinical && activeSection === 'records' && <div id="patient-panel-records" role="tabpanel" aria-labelledby="patient-tab-records"><MedicalRecordsSection patientId={patient.id} canWrite={canWriteClinical} /></div>}
      {canReadClinical && activeSection === 'history' && (
        <div id="patient-panel-history" role="tabpanel" aria-labelledby="patient-tab-history" className="flex flex-col gap-4">
          <p className="text-sm text-slate-600">
            Histórico clínico do paciente. As declarações do paciente ficam por confirmar até as confirmares.{' '}
            A medicação, incluindo a declarada, está no separador{' '}
            <button type="button" className="font-medium text-teal-700 underline" onClick={() => setActiveSection('medications')}>Medicamentos</button>.
          </p>
          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <VitalSignsPanel patientId={patient.id} canRecord={canWriteClinical} />
          </div>
          <ClinicalHistorySection patientId={patient.id} mode="staff" />
        </div>
      )}
      {canReadClinical && activeSection === 'results' && <div id="patient-panel-results" role="tabpanel" aria-labelledby="patient-tab-results"><ClinicalResultsSection patientId={patient.id} canManage={canWriteClinical} /></div>}
      {canReadClinical && activeSection === 'medications' && <div id="patient-panel-medications" role="tabpanel" aria-labelledby="patient-tab-medications"><MedicationsSection patientId={patient.id} canWrite={canWriteClinical} /></div>}
      {canReadClinical && activeSection === 'documents' && <div id="patient-panel-documents" role="tabpanel" aria-labelledby="patient-tab-documents"><DocumentsSection patientId={patient.id} canManage={canWriteClinical} patientName={patient.full_name} /></div>}
      {activeSection === 'consents' && <div id="patient-panel-consents" role="tabpanel" aria-labelledby="patient-tab-consents"><ConsentSection patientId={patient.id} canManage={false} /></div>}
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-sm text-slate-500">{label}</dt><dd className="font-medium text-slate-900">{value}</dd></div>
}

import { useQuery } from '@tanstack/react-query'
import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { StaffPhotoSection } from '../components/staffPhoto/StaffPhotoSection'
import { useMyAvatarUrl } from '../hooks/useMyAvatarUrl'
import { useOwnClinicName } from '../hooks/useOwnClinicName'
import { useSession } from '../hooks/useSession'
import { formatDate } from '../lib/formatDate'
import { hyperspaceProfile, PROFILE_LABELS } from '../lib/hyperspace'
import { api } from '../lib/apiClient'
import type { StaffRole, UserRole } from '../types/api'

const ROLE_LABELS: Record<UserRole, string> = {
  patient: 'Paciente',
  staff: 'Profissional de saúde',
  clinic_admin: 'Administrador da clínica',
}

interface MyStaffProfile {
  staff_id: string | null
  staff_role: StaffRole | null
  specialty: string | null
  license_number: string | null
  member_since: string
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-slate-200/70 py-3.5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-baseline sm:gap-6">
      <dt className="text-[0.9375rem] text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-base font-medium text-slate-900">{children}</dd>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="pb-1 text-xl font-bold tracking-tight text-slate-900">{title}</h2>
      <dl>{children}</dl>
    </section>
  )
}

const none = (text: string) => <span className="font-normal text-slate-500">{text}</span>

/** "O meu perfil" for professionals and clinic admins: a plain form, no boxes. */
export function AccountProfilePage() {
  const { user } = useSession()
  const clinicName = useOwnClinicName()
  const photoUrl = useMyAvatarUrl()
  const staffSide = user?.role === 'staff' || user?.role === 'clinic_admin'
  const profile = useQuery({
    queryKey: ['staff', 'me'],
    queryFn: ({ signal }) => api.get<MyStaffProfile>('/api/v1/staff/me', signal),
    enabled: staffSide,
  })
  if (!user) return null
  const hs = hyperspaceProfile(user)
  const roleLabel = hs ? PROFILE_LABELS[hs] : ROLE_LABELS[user.role]
  const data = profile.data
  const securityPath = user.role === 'patient' ? '/patient/seguranca' : '/app/seguranca'

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-12 pb-16">
      <header className="flex flex-wrap items-center gap-6">
        <Avatar name={user.full_name} size="xl" photoUrl={photoUrl} />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{user.full_name}</h1>
          <p className="mt-1 text-base text-slate-500">{[roleLabel, data?.specialty, clinicName].filter(Boolean).join(' · ')}</p>
        </div>
        <Link to={securityPath} className="inline-flex h-10 items-center rounded-full bg-slate-100 px-5 text-sm font-semibold text-slate-900 hover:bg-slate-200">Segurança</Link>
      </header>

      <Section title="Dados profissionais">
        <Row label="Nome completo">{user.full_name}</Row>
        <Row label="Função">{roleLabel}</Row>
        {staffSide && <Row label="Especialidade">{profile.isLoading ? none('A carregar…') : data?.specialty ?? none('Não registada')}</Row>}
        {staffSide && <Row label="Nº da cédula profissional">{profile.isLoading ? none('A carregar…') : data?.license_number ?? none('Não registado')}</Row>}
        <Row label="Clínica">{clinicName ?? none('—')}</Row>
        {data && <Row label="Na clínica desde">{formatDate(data.member_since)}</Row>}
      </Section>

      <Section title="Conta">
        <Row label="Email"><a href={`mailto:${user.email}`} className="text-teal-700 hover:text-teal-800">{user.email}</a></Row>
        <Row label="Tipo de conta">{ROLE_LABELS[user.role]}</Row>
        <Row label="Verificação em dois passos">{user.mfa_enabled ? 'Ativa' : none(user.mfa_required ? 'Obrigatória, por ativar' : 'Desativada')}</Row>
        {user.idle_lock_minutes ? <Row label="Bloqueio automático">Após {user.idle_lock_minutes} min sem atividade</Row> : null}
      </Section>

      {staffSide && <StaffPhotoSection name={user.full_name} />}
    </div>
  )
}

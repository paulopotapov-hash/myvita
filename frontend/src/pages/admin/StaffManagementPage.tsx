import { useMutation } from '@tanstack/react-query'
import { emailDeliveryNotice } from '../../lib/emailDelivery'
import type { EmailDelivery } from '../../types/api'
import { useState } from 'react'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { TextField } from '../../components/TextField'
import { useSetStaffActive, useStaff, useUpdateStaffRole } from '../../hooks/useClinicData'
import { ApiError } from '../../lib/apiClient'
import { toUserMessage } from '../../lib/errorMessages'
import { staffCreateSchema, zodErrorsToRecord } from '../../lib/validation'
import { invitationsService } from '../../services/invitations'
import { staffPhotoImageUrl } from '../../services/staffPhotos'
import { STAFF_ROLE_LABELS } from '../../lib/roles'
import type { StaffRole } from '../../types/api'
import { ClinicalSelect } from '../../components/ClinicalSelect'
import { Modal } from '../../components/Modal'
import { RowMenu } from '../../components/RowMenu'

const EMPTY_FORM = { full_name: '', email: '', staff_role: 'doctor' as StaffRole, specialty: '' }

export function StaffManagementPage() {
  const staff = useStaff()
  const createStaff = useMutation({ mutationFn: invitationsService.inviteStaff })
  const setStaffActive = useSetStaffActive()
  const updateStaffRole = useUpdateStaffRole()
  const [form, setForm] = useState(EMPTY_FORM)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [invitationLink, setInvitationLink] = useState('')
  const [delivery, setDelivery] = useState<EmailDelivery | null>(null)
  const [inviting, setInviting] = useState(false)

  function update<K extends keyof typeof EMPTY_FORM>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setInvitationLink('')
    const result = staffCreateSchema.safeParse(form)
    if (!result.success) {
      setFieldErrors(zodErrorsToRecord(result.error))
      return
    }
    setFieldErrors({})
    createStaff.mutate(
      { ...result.data, specialty: result.data.specialty || undefined },
      {
        onSuccess: (invitation) => {
          setForm(EMPTY_FORM)
          setInvitationLink(`${window.location.origin}/convite#token=${encodeURIComponent(invitation.token)}`)
          setDelivery(invitation.delivery)
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fieldErrors) {
            setFieldErrors(error.fieldErrors)
          } else {
            setFieldErrors({ _root: toUserMessage(error) })
          }
        },
      },
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Equipa</h1>
        <Button onClick={() => { setInvitationLink(''); setFieldErrors({}); setInviting(true) }}>Convidar profissional</Button>
      </header>

      {inviting && <Modal drawer titleId="invite-staff-title" onClose={() => setInviting(false)}>
        <div className="mb-6 flex items-center justify-between gap-3">
          <h2 id="invite-staff-title" className="text-2xl font-bold tracking-tight text-slate-900">Convidar profissional</h2>
          <Button variant="secondary" onClick={() => setInviting(false)}>Fechar</Button>
        </div>
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <TextField
            label="Nome completo"
            value={form.full_name}
            onChange={(e) => update('full_name', e.target.value)}
            error={fieldErrors.full_name}
          />
          <TextField
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            error={fieldErrors.email}
          />
          <ClinicalSelect
            id="staff_role"
            label="Função"
            value={form.staff_role}
            onValueChange={(value) => update('staff_role', value)}
            options={Object.entries(STAFF_ROLE_LABELS).map(([value, label]) => ({ value, label }))}
          />
          <TextField
            label="Especialidade (opcional)"
            value={form.specialty}
            onChange={(e) => update('specialty', e.target.value)}
          />
          <div>
            {fieldErrors._root && (
              <p role="alert" className="mb-2 text-sm text-red-600">
                {fieldErrors._root}
              </p>
            )}
            {invitationLink && (
              <div className="mb-3 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
                <p className="font-medium">Convite criado. O link é de uso único.</p>
                {delivery && <p className="mt-1">{emailDeliveryNotice(delivery)}</p>}
                <p className="mt-1 break-all select-all">{invitationLink}</p>
              </div>
            )}
            <Button type="submit" isLoading={createStaff.isPending}>
              Criar convite
            </Button>
          </div>
        </form>
      </Modal>}

      <section className="flex flex-col">
        <h2 className="sr-only">Equipa atual</h2>
        {staff.isLoading && <LoadingSpinner />}
        {staff.isError && <ErrorState message={toUserMessage(staff.error)} onRetry={() => staff.refetch()} />}
        {staff.data && staff.data.length === 0 && <EmptyState title="Sem profissionais registados" />}
        {staff.data && staff.data.length > 0 && (
          <ul className="flex flex-col divide-y divide-slate-200/70 border-y border-slate-200/70">
            {staff.data.map((member) => (
              <li key={member.id} className={`flex items-center justify-between gap-3 py-3.5 ${member.is_active ? '' : 'opacity-70'}`}>
                <div className="flex min-w-0 items-center gap-3">
                  {/* The same photo patients see when they book. */}
                  <Avatar name={member.full_name} photoUrl={member.photo_id ? staffPhotoImageUrl(member.photo_id) : null} />
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-slate-900">{member.full_name}</p>
                    <p className="truncate text-sm text-slate-500">{[STAFF_ROLE_LABELS[member.staff_role], member.specialty].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
                <span className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-slate-600">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${member.is_active ? 'bg-teal-500' : 'bg-slate-300'}`} />
                  {member.is_active ? 'Acesso ativo' : 'Acesso desativado'}
                </span>
                <RowMenu label={`Ações: ${member.full_name}`}>
                  <ClinicalSelect
                    id={`role-${member.id}`}
                    label={`Função de ${member.full_name}`}
                    hideLabel
                    compact
                    className="w-full px-1 pb-1"
                    value={member.staff_role}
                    disabled={updateStaffRole.isPending && updateStaffRole.variables?.id === member.id}
                    onValueChange={(value) => updateStaffRole.mutate({
                      id: member.id,
                      staffRole: value as StaffRole,
                      specialty: member.specialty ?? undefined,
                    })}
                    options={Object.entries(STAFF_ROLE_LABELS).map(([value, label]) => ({ value, label }))}
                  />
                  <Button
                    variant="secondary"
                    data-danger={member.is_active ? true : undefined}
                    isLoading={setStaffActive.isPending && setStaffActive.variables?.id === member.id}
                    onClick={() => setStaffActive.mutate({ id: member.id, active: !member.is_active })}
                  >
                    {member.is_active ? 'Desativar' : 'Reativar'}
                  </Button>
                </RowMenu>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { emailDeliveryNotice } from '../lib/emailDelivery'
import type { EmailDelivery } from '../types/api'
import { ApiError } from '../lib/apiClient'
import { toUserMessage } from '../lib/errorMessages'
import { formatDateTime } from '../lib/formatDate'
import { patientInvitationSchema, zodErrorsToRecord } from '../lib/validation'
import { invitationsService } from '../services/invitations'
import { INVITATIONS_KEY, usePendingPatientInvitations } from '../hooks/usePatientInvitations'
import { Button } from './Button'
import { ErrorState } from './ErrorState'
import { LoadingSpinner } from './LoadingSpinner'
import { TextField } from './TextField'

const EMPTY_FORM = { full_name: '', email: '' }

/**
 * Patient onboarding by invitation (clinic admins, doctors, nurses). The
 * backend binds the new account to the caller's clinic; the one-time link is
 * kept only in component state and is never stored or listed again.
 */
export function InvitePatientForm({ onCancel }: { onCancel?: () => void }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(EMPTY_FORM)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [invitationLink, setInvitationLink] = useState('')
  const [delivery, setDelivery] = useState<EmailDelivery | null>(null)
  const [copied, setCopied] = useState(false)
  const invite = useMutation({
    mutationFn: invitationsService.invitePatient,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY }),
  })

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setInvitationLink('')
    setCopied(false)
    const result = patientInvitationSchema.safeParse(form)
    if (!result.success) {
      setFieldErrors(zodErrorsToRecord(result.error))
      return
    }
    setFieldErrors({})
    invite.mutate(result.data, {
      onSuccess: (invitation) => {
        setForm(EMPTY_FORM)
        // Fragment, not query string: browsers never send it to any server or log.
        setInvitationLink(`${window.location.origin}/convite#token=${encodeURIComponent(invitation.token)}`)
        setDelivery(invitation.delivery)
      },
      onError: (error) => {
        setFieldErrors(error instanceof ApiError && error.fieldErrors ? error.fieldErrors : { _root: toUserMessage(error) })
      },
    })
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(invitationLink)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        O paciente recebe um link de uso único para definir a palavra-passe. A conta fica associada a esta clínica.
      </p>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField label="Nome completo" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} error={fieldErrors.full_name} autoComplete="off" />
        <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} error={fieldErrors.email} autoComplete="off" />
        {fieldErrors._root && <p role="alert" className="text-sm text-red-700">{fieldErrors._root}</p>}
        <div className="flex justify-end gap-2">
          {onCancel && <Button variant="secondary" onClick={onCancel}>Cancelar</Button>}
          <Button type="submit" isLoading={invite.isPending}>Criar convite</Button>
        </div>
      </form>

      {invitationLink && (
        <div role="status" className="flex flex-col gap-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">
          <p className="font-medium">Convite criado. O link é de uso único e não volta a ser mostrado.</p>
          {delivery && <p>{emailDeliveryNotice(delivery)}</p>}
          <label htmlFor="patient-invitation-link" className="sr-only">Link do convite</label>
          <input id="patient-invitation-link" readOnly value={invitationLink} className="w-full min-w-0 rounded-lg border border-teal-200 bg-white px-3 py-2 font-mono text-xs" onFocus={(e) => e.target.select()} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={copyLink}>{copied ? 'Copiado' : 'Copiar link'}</Button>
            <Button variant="secondary" onClick={() => setInvitationLink('')}>Fechar</Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Pending patient invitations with their real expiry, and revoke. */
export function PendingPatientInvitations() {
  const queryClient = useQueryClient()
  const [actionError, setActionError] = useState('')
  const { pending, invitations: patientInvitations } = usePendingPatientInvitations()
  const revoke = useMutation({
    mutationFn: invitationsService.revoke,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY }),
  })
  return (
    <div>
      {pending.isLoading && <LoadingSpinner label="A carregar convites…" />}
      {pending.isError && <ErrorState message={toUserMessage(pending.error)} onRetry={() => pending.refetch()} />}
      {pending.isSuccess && patientInvitations.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-600">Não há convites de pacientes pendentes.</p>
      )}
      {actionError && <p role="alert" className="mt-2 text-sm text-red-700">{actionError}</p>}
      {patientInvitations.length > 0 && (
        <ul className="divide-y divide-slate-100" aria-label="Convites pendentes">
          {patientInvitations.map((invitation) => {
            // Compared with the time the list was fetched, so rendering stays pure.
            const expired = new Date(invitation.expires_at).getTime() <= pending.dataUpdatedAt
            return (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-slate-900">{invitation.full_name}</p>
                  <p className="break-words text-sm text-slate-600">{invitation.email}</p>
                  <p className={`text-xs ${expired ? 'text-amber-800' : 'text-slate-500'}`}>
                    {expired ? 'Expirado em ' : 'Expira em '}
                    <time dateTime={invitation.expires_at}>{formatDateTime(invitation.expires_at)}</time>
                  </p>
                </div>
                <Button
                  variant="secondary"
                  isLoading={revoke.isPending && revoke.variables === invitation.id}
                  aria-label={`Revogar convite de ${invitation.full_name}`}
                  onClick={() => {
                    setActionError('')
                    revoke.mutate(invitation.id, { onError: (error) => setActionError(toUserMessage(error)) })
                  }}
                >
                  Revogar
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Both parts together (form and pending list), as a standalone section. */
export function PatientInvitationsPanel() {
  return (
    <section aria-labelledby="patient-invitations-heading" className="flex flex-col gap-5 rounded-2xl bg-slate-50 p-4 sm:p-6">
      <h2 id="patient-invitations-heading" className="text-lg font-semibold text-slate-900">Convidar paciente</h2>
      <InvitePatientForm />
      <div>
        <h3 className="text-sm font-semibold text-slate-800">Convites pendentes</h3>
        <PendingPatientInvitations />
      </div>
    </section>
  )
}

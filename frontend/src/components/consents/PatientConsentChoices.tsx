import { useState } from 'react'
import { useGrantConsent, usePatientConsents, useRevokeConsent } from '../../hooks/useConsents'
import { toUserMessage } from '../../lib/errorMessages'
import { formatDate, formatDateTime } from '../../lib/formatDate'
import type { ConsentType, ConsentView } from '../../types/api'
import { ConfirmDialog } from '../ConfirmDialog'
import { EmptyState } from '../EmptyState'
import { ErrorState } from '../ErrorState'
import { LoadingSpinner } from '../LoadingSpinner'

interface Choice {
  type: ConsentType
  name: string
  description: string
  /** Recorded as the consent's purpose when the patient turns it on. */
  purpose: string
  /** Asked before turning off a consent the care depends on. */
  offWarning?: string
}

const REQUIRED: Choice[] = [
  {
    type: 'treatment',
    name: 'Cuidados de saúde',
    description: 'Permite à equipa da clínica acompanhar-te: consultas, exames e tratamentos.',
    purpose: 'Prestação de cuidados de saúde na clínica',
    offWarning: 'Sem esta autorização a clínica pode deixar de te conseguir prestar cuidados de saúde.',
  },
  {
    type: 'data_processing',
    name: 'Dados de saúde',
    description: 'Permite guardar e usar os teus dados de saúde (resultados, prescrições, ficha clínica) para te acompanhar.',
    purpose: 'Tratamento dos dados de saúde para acompanhamento clínico',
    offWarning: 'Sem esta autorização a clínica pode deixar de conseguir usar os teus dados de saúde para te acompanhar.',
  },
]
const OPTIONAL: Choice[] = [
  {
    type: 'communications',
    name: 'Lembretes e mensagens',
    description: 'Lembretes de consultas e mensagens da equipa clínica.',
    purpose: 'Lembretes de consultas e mensagens da equipa clínica',
  },
  {
    type: 'research',
    name: 'Investigação',
    description: 'Uso dos teus dados em estudos de investigação da clínica.',
    purpose: 'Participação em investigação clínica',
  },
]
const NAMES = Object.fromEntries([...REQUIRED, ...OPTIONAL].map((choice) => [choice.type, choice.name])) as Record<ConsentType, string>

/** The state of one type: its granted records (to revoke them all) and the latest record. */
function stateOf(consents: ConsentView[], type: ConsentType) {
  const ofType = consents.filter((consent) => consent.consent_type === type) // newest first
  const active = ofType.filter((consent) => consent.status === 'granted')
  return { on: active.length > 0, active, latest: ofType[0] ?? null }
}

function Switch({ on, label, disabled, onToggle }: { on: boolean; label: string; disabled: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-teal-600' : 'bg-slate-300'}`}
    >
      <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

/**
 * The patient's own consents as four switches: the two the care depends on, then the optional
 * ones. Turning one on records a new consent; turning it off revokes it (after a confirmation
 * for the required ones). Nothing is ever deleted: the history is kept, folded at the end.
 */
export function PatientConsentChoices({ patientId }: { patientId: string }) {
  const consents = usePatientConsents(patientId)
  const grant = useGrantConsent(patientId)
  const revoke = useRevokeConsent(patientId)
  const [confirming, setConfirming] = useState<Choice | null>(null)
  const [busyType, setBusyType] = useState<ConsentType | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const data = consents.data ?? []

  async function turnOff(choice: Choice) {
    setBusyType(choice.type)
    setError('')
    setMessage('')
    try {
      for (const consent of stateOf(data, choice.type).active) await revoke.mutateAsync(consent.id)
      setMessage(`${choice.name}: desligado. O histórico fica guardado.`)
      setConfirming(null)
    } catch (failure) {
      setError(toUserMessage(failure))
    } finally {
      setBusyType(null)
    }
  }

  async function turnOn(choice: Choice) {
    setBusyType(choice.type)
    setError('')
    setMessage('')
    try {
      await grant.mutateAsync({ consent_type: choice.type, purpose: choice.purpose })
      setMessage(`${choice.name}: ligado.`)
    } catch (failure) {
      setError(toUserMessage(failure))
    } finally {
      setBusyType(null)
    }
  }

  function toggle(choice: Choice) {
    if (!stateOf(data, choice.type).on) void turnOn(choice)
    else if (choice.offWarning) setConfirming(choice)
    else void turnOff(choice)
  }

  function group(title: string, hint: string, choices: Choice[]) {
    return (
      <section aria-label={title} className="flex flex-col gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500">{hint}</p>
        </div>
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {choices.map((choice) => {
            const { on, latest } = stateOf(data, choice.type)
            const since = on ? latest?.granted_at : latest?.revoked_at
            return (
              <li key={choice.type} className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{choice.name}</p>
                  <p className="text-sm text-slate-600">{choice.description}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {on ? 'Ligado' : 'Desligado'}{since ? ` desde ${formatDate(since)}` : ''}
                  </p>
                  {latest?.policy_text && (
                    <details className="mt-2 text-sm text-slate-600">
                      <summary className="cursor-pointer font-medium text-teal-700">Ler o texto completo</summary>
                      <p className="mt-1 whitespace-pre-wrap">{latest.policy_text}</p>
                      {latest.policy_version && <p className="mt-1 text-xs text-slate-500">Versão {latest.policy_version}</p>}
                    </details>
                  )}
                </div>
                <Switch on={on} label={choice.name} disabled={busyType !== null} onToggle={() => toggle(choice)} />
              </li>
            )
          })}
        </ul>
      </section>
    )
  }

  if (consents.isLoading) return <LoadingSpinner label="A carregar consentimentos…" />
  if (consents.isError) return <ErrorState message={toUserMessage(consents.error)} onRetry={() => consents.refetch()} />

  return (
    <div className="flex flex-col gap-6">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p role="status" className={message ? 'text-sm text-teal-700' : 'sr-only'}>{message}</p>
      {group('Necessários para seres acompanhado', 'A clínica precisa destas autorizações para cuidar de ti.', REQUIRED)}
      {group('Opcionais', 'Ligas e desligas quando quiseres.', OPTIONAL)}

      <details className="rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-medium text-slate-900">Histórico ({data.length} {data.length === 1 ? 'registo' : 'registos'})</summary>
        {data.length === 0 ? (
          <EmptyState title="Sem registos" description="Ainda não existem decisões registadas." />
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {data.map((consent) => (
              <li key={consent.id} className="py-3 text-sm">
                <p className="font-medium text-slate-900">{NAMES[consent.consent_type]}</p>
                <p className="text-slate-600">{consent.purpose}</p>
                <p className="text-xs text-slate-500">
                  Concedido em {formatDateTime(consent.granted_at)}{consent.revoked_at ? ` · Revogado em ${formatDateTime(consent.revoked_at)}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </details>

      {confirming && (
        <ConfirmDialog
          title={`Desligar "${confirming.name}"?`}
          description={`${confirming.offWarning} Podes voltar a ligar quando quiseres; o histórico fica guardado.`}
          confirmLabel="Desligar"
          isPending={busyType === confirming.type}
          onCancel={() => setConfirming(null)}
          onConfirm={() => void turnOff(confirming)}
        />
      )}
    </div>
  )
}

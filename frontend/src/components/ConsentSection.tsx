import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { LoadingSpinner } from './LoadingSpinner'
import { usePatientConsents } from '../hooks/useConsents'
import { toUserMessage } from '../lib/errorMessages'
import { formatDateTime } from '../lib/formatDate'
import type { ConsentType } from '../types/api'

const CONSENT_LABELS: Record<ConsentType, string> = {
  treatment: 'Cuidados de saúde',
  data_processing: 'Dados de saúde',
  communications: 'Lembretes e mensagens',
  research: 'Investigação',
}

/**
 * The patient's consent history, read-only, for the care team. The patient decides their own
 * consents in "Os meus consentimentos" (PatientConsentChoices).
 */
export function ConsentSection({ patientId }: { patientId: string }) {
  const consents = usePatientConsents(patientId)
  return (
    <section className="flex flex-col">
      <div className="mb-5">
        <h2 className="text-lg font-medium">Consentimentos</h2>
        <p className="text-sm text-slate-500">Decididos pelo paciente na app. A revogação preserva sempre o registo original.</p>
      </div>
      {consents.isLoading && <LoadingSpinner label="A carregar consentimentos…" />}
      {consents.isError && <ErrorState message={toUserMessage(consents.error)} onRetry={() => consents.refetch()} />}
      {consents.data?.length === 0 && <EmptyState title="Sem consentimentos" description="Ainda não existem decisões registadas." />}
      {consents.data && consents.data.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {consents.data.map((consent) => (
            <li key={consent.id} className="py-4">
              <div className="flex items-center gap-2">
                <p className="font-medium">{CONSENT_LABELS[consent.consent_type]}</p>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${consent.status === 'granted' ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-700'}`}>
                  {consent.status === 'granted' ? 'Concedido' : 'Revogado'}
                </span>
              </div>
              <p className="text-sm text-slate-600">{consent.purpose}</p>
              {consent.policy_version && <p className="mt-1 text-xs text-slate-500">Versão do texto: {consent.policy_version}</p>}
              {consent.policy_text && <details className="mt-2 text-sm text-slate-600"><summary className="cursor-pointer">Texto apresentado</summary><p className="mt-1 whitespace-pre-wrap">{consent.policy_text}</p></details>}
              <p className="mt-1 text-xs text-slate-500">Concedido em {formatDateTime(consent.granted_at)}{consent.revoked_at ? ` · Revogado em ${formatDateTime(consent.revoked_at)}` : ''}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

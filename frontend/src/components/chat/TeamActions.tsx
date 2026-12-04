import { useState } from 'react'
import { useEscalateConversation, useSetConversationStatus } from '../../hooks/useMessages'
import { toUserMessage } from '../../lib/errorMessages'
import { CONVERSATION_STATUS_LABELS, conversationActions } from '../../lib/messaging'
import type { ConversationPublic, ConversationStatus, UserPublic } from '../../types/api'
import { ConfirmDialog } from '../ConfirmDialog'
import { ClinicalSelect } from '../ClinicalSelect'

const TRIAGE_OPTIONS: ConversationStatus[] = ['open', 'waiting_for_patient', 'waiting_for_team']

/**
 * Care-team workflow controls for one conversation: triage state (nurse and
 * doctor), doctor review request (nurse), close and reopen (doctor). Mirrors the
 * backend rules for display only; the backend remains the authority.
 */
export function TeamActions({ conversation, user }: { conversation: ConversationPublic; user: UserPublic }) {
  const actions = conversationActions(user, conversation.status)
  const setStatus = useSetConversationStatus(conversation.id)
  const escalate = useEscalateConversation(conversation.id)
  const [confirmClose, setConfirmClose] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const busy = setStatus.isPending || escalate.isPending
  const onError = (error: unknown) => setFeedback({ tone: 'error', text: toUserMessage(error) })
  const changeStatus = (status: ConversationStatus, text: string) => {
    setFeedback(null)
    setStatus.mutate(status, { onSuccess: () => setFeedback({ tone: 'ok', text }), onError })
  }
  const control = 'h-9 rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-50'

  if (!actions.canTriage && !actions.canReopen) {
    return conversation.team?.closed_by_name ? (
      <p className="text-xs text-slate-600">Encerrada por {conversation.team.closed_by_name}.</p>
    ) : null
  }
  return (
    <section aria-label="Gestão da conversa" className="flex flex-col items-stretch gap-2">
      {actions.canTriage && (
        <ClinicalSelect
          label="Estado"
          hideLabel
          compact
          className="w-full"
          value={conversation.status}
          disabled={busy}
          onValueChange={(value) => changeStatus(value as ConversationStatus, 'Estado atualizado.')}
          options={TRIAGE_OPTIONS.map((option) => ({ value: option, label: CONVERSATION_STATUS_LABELS[option] }))}
        />
      )}
      {actions.canEscalate && !conversation.team?.needs_doctor_review && (
        <button
          type="button"
          className={control}
          disabled={busy}
          onClick={() => {
            setFeedback(null)
            escalate.mutate(undefined, { onSuccess: () => setFeedback({ tone: 'ok', text: 'Revisão médica pedida. Os médicos da equipa foram notificados.' }), onError })
          }}
        >
          {escalate.isPending ? 'A pedir…' : 'Pedir revisão médica'}
        </button>
      )}
      {actions.canClose && <button type="button" className={control} disabled={busy} onClick={() => setConfirmClose(true)}>Encerrar conversa</button>}
      {actions.canReopen && <button type="button" className={control} disabled={busy} onClick={() => changeStatus('open', 'Conversa reaberta.')}>Reabrir conversa</button>}
      {feedback && (
        <p role={feedback.tone === 'ok' ? 'status' : 'alert'} className={`w-full text-xs ${feedback.tone === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>{feedback.text}</p>
      )}
      {confirmClose && (
        <ConfirmDialog
          title="Encerrar conversa"
          description="A conversa fica só de leitura para o paciente e para a equipa. O paciente recebe uma notificação genérica. Pode reabri-la mais tarde."
          confirmLabel="Encerrar"
          isPending={setStatus.isPending}
          onCancel={() => setConfirmClose(false)}
          onConfirm={() => {
            setConfirmClose(false)
            changeStatus('closed', 'Conversa encerrada.')
          }}
        />
      )}
    </section>
  )
}

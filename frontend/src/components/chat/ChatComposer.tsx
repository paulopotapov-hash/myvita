import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useSendAttachment, useSendMessage } from '../../hooks/useMessages'
import { ApiError } from '../../lib/apiClient'
import { toUserMessage } from '../../lib/errorMessages'
import { INACTIVE_CONVERSATION_MESSAGE } from '../../lib/messaging'
import { MESSAGE_MAX_LENGTH } from '../../types/api'
import { Icon } from '../Icon'
import { AttachmentMenu, PendingAttachmentCard } from './ComposerAttachments'
import type { PendingAttachment } from './attachmentRules'
import { formatDuration, useVoiceRecorder } from './useVoiceRecorder'

const MAX_HEIGHT = 160 // about five lines, then the field scrolls

/**
 * Composer fixed at the bottom of the conversation: "+" to attach (photo, file, camera or a
 * record document), a growing text field, and a round button that sends, or records a
 * voice note when there is nothing to send yet (WhatsApp style).
 *
 * `enterToSend` (Hyperspace): Enter sends, Shift+Enter adds a line. Otherwise (MyChart,
 * often on a phone keyboard) Enter adds a line and Ctrl/Cmd+Enter sends. `embedded`
 * places it at the bottom of a chat pane instead of the bottom of the page. `patientId`
 * lets a document of that patient's record be attached. The draft lives in component
 * state only: nothing is written to browser storage.
 */
export function ChatComposer({ conversationId, enterToSend = false, embedded = false, patientId = null }: {
  conversationId: string
  enterToSend?: boolean
  embedded?: boolean
  patientId?: string | null
}) {
  const send = useSendMessage(conversationId)
  const sendAttachment = useSendAttachment(conversationId)
  const voice = useVoiceRecorder()
  const [body, setBody] = useState('')
  const [pending, setPending] = useState<PendingAttachment | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const trimmed = body.trim()
  const previewUrl = pending?.kind === 'file' ? pending.previewUrl : null
  const busy = send.isPending || sendAttachment.isPending
  const recording = voice.state.status === 'recording'
  const recorded = voice.state.status === 'recorded' ? voice.state.note : null

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = `${Math.min(field.scrollHeight, MAX_HEIGHT)}px`
  }, [body])

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (busy) return
    if (recorded) {
      sendAttachment.mutate(
        { kind: 'voice', file: recorded.file, durationSeconds: recorded.durationSeconds, body: '' },
        { onSuccess: () => voice.cancel() },
      )
      return
    }
    if (!trimmed && !pending) {
      setValidationError('Escreva uma mensagem antes de enviar.')
      return
    }
    if (trimmed.length > MESSAGE_MAX_LENGTH) {
      setValidationError(`A mensagem não pode exceder ${MESSAGE_MAX_LENGTH} caracteres.`)
      return
    }
    setValidationError(null)
    if (pending) {
      const sent = () => { setBody(''); setPending(null) }
      if (pending.kind === 'document') sendAttachment.mutate({ kind: 'document', documentId: pending.document.id, body: trimmed }, { onSuccess: sent })
      else sendAttachment.mutate({ kind: 'file', file: pending.file, body: trimmed }, { onSuccess: sent })
      return
    }
    send.mutate(trimmed, { onSuccess: () => setBody('') })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (event.ctrlKey || event.metaKey || (enterToSend && !event.shiftKey)) {
      event.preventDefault()
      submit()
    }
  }
  const failure = send.error ?? sendAttachment.error
  const refused = failure instanceof ApiError && failure.status === 403
  const error = validationError
    ?? (voice.state.status === 'error' ? voice.state.message : null)
    ?? (failure ? (refused ? (failure as ApiError).detail ?? INACTIVE_CONVERSATION_MESSAGE : toUserMessage(failure)) : null)
  // Nothing to send yet: the round button records (it explains itself if the device cannot).
  const showMic = !trimmed && !pending
  const nearLimit = body.length > MESSAGE_MAX_LENGTH - 500

  return (
    <form
      onSubmit={submit}
      aria-label="Enviar mensagem"
      className={embedded
        ? 'shrink-0 bg-[#f0f2f5] px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 lg:px-6'
        : 'sticky bottom-0 z-10 bg-[#f0f2f5] px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5'}
    >
      {error && <p id="message-body-error" role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      {pending && !recorded && <PendingAttachmentCard attachment={pending} onRemove={() => setPending(null)} />}
      {recording || recorded ? (
        <div className="flex items-center gap-2">
          <button type="button" onClick={voice.cancel} aria-label="Apagar a gravação" disabled={busy}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200 disabled:opacity-50">
            <Icon name="trash" className="h-5 w-5" />
          </button>
          <div className="flex min-h-11 flex-1 items-center gap-3 rounded-3xl bg-white px-4 shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]">
            {recording ? (
              <p role="status" className="flex items-center gap-2 text-sm text-slate-700">
                <span aria-hidden="true" className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                <span className="font-semibold tabular-nums">{formatDuration(voice.state.status === 'recording' ? voice.state.seconds : 0)}</span>
                A gravar…
              </p>
            ) : recorded && (
              <>
                <audio controls src={recorded.url} aria-label="Ouvir a gravação antes de enviar" className="h-9 min-w-0 flex-1" />
                <span className="shrink-0 text-xs tabular-nums text-slate-500">{formatDuration(recorded.durationSeconds)}</span>
              </>
            )}
          </div>
          {recording ? (
            <button type="button" onClick={voice.stop} aria-label="Parar a gravação"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-500 text-white shadow-sm hover:bg-red-600">
              <span aria-hidden="true" className="h-3.5 w-3.5 rounded-sm bg-white" />
            </button>
          ) : (
            <button type="submit" aria-label="Enviar mensagem de voz" disabled={busy} aria-busy={busy}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white shadow-sm hover:bg-slate-900 disabled:bg-slate-300">
              <Icon name="send" className="h-5 w-5" />
            </button>
          )}
        </div>
      ) : (
      <div className="flex items-end gap-1.5">
        <AttachmentMenu
          patientId={patientId}
          disabled={busy}
          onPick={(attachment) => { setValidationError(null); setPending(attachment); fieldRef.current?.focus() }}
          onError={setValidationError}
        />
        <label htmlFor="message-body" className="sr-only">Mensagem</label>
        <textarea
          id="message-body"
          ref={fieldRef}
          rows={1}
          value={body}
          placeholder={pending ? 'Adicionar uma legenda' : 'Escreva uma mensagem'}
          onChange={(event) => {
            setBody(event.target.value)
            if (validationError) setValidationError(null)
            if (voice.state.status === 'error') voice.cancel()
          }}
          onKeyDown={onKeyDown}
          maxLength={MESSAGE_MAX_LENGTH}
          aria-invalid={Boolean(error)}
          aria-describedby={[error ? 'message-body-error' : '', nearLimit ? 'message-body-count' : '', enterToSend ? 'message-body-hint' : ''].filter(Boolean).join(' ') || undefined}
          className="min-h-11 flex-1 resize-none rounded-3xl bg-white px-4 py-2.5 text-base text-slate-900 shadow-[0_1px_0.5px_rgba(11,20,26,0.08)] outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-teal-600/30"
        />
        {showMic ? (
          <button
            type="button"
            aria-label="Gravar mensagem de voz"
            onClick={() => { setValidationError(null); void voice.start() }}
            disabled={busy}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white shadow-sm hover:bg-slate-900 disabled:bg-slate-300"
          >
            <Icon name="mic" className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="Enviar"
            disabled={(!trimmed && !pending) || busy}
            aria-busy={busy}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white shadow-sm hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
          >
            <Icon name="send" className="h-5 w-5" />
          </button>
        )}
      </div>
      )}
      {nearLimit && (
        <p id="message-body-count" className="mt-1 text-right text-sm text-slate-600">{body.length}/{MESSAGE_MAX_LENGTH}</p>
      )}
      {enterToSend && <p id="message-body-hint" className="mt-1 hidden text-xs text-slate-500 sm:block">Enter para enviar · Shift+Enter para nova linha</p>}
    </form>
  )
}

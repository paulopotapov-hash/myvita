import { FormDrawer } from '../FormDrawer'
import { formatDate } from '../../lib/formatDate'
import type { MessagePublic } from '../../types/api'
import { MessageAttachmentView } from './MessageAttachmentView'

const GROUPS = [
  { title: 'Fotografias', kinds: ['image'] },
  { title: 'Mensagens de voz', kinds: ['audio'] },
  { title: 'Ficheiros e documentos', kinds: ['file', 'document'] },
] as const

/**
 * Everything sent in the conversation as an attachment, newest first: photos, voice notes,
 * files and record documents. Each opens, plays or downloads in place, or jumps to its message.
 */
export function ConversationFiles({ messages, loading, onClose, onGoTo }: {
  /** Oldest first, as in the thread. */
  messages: MessagePublic[]
  loading: boolean
  onClose: () => void
  onGoTo: (messageId: string) => void
}) {
  const withAttachment = messages.filter((message) => message.attachment).reverse()
  return (
    <FormDrawer title="Fotografias e ficheiros" onClose={onClose}>
      {loading && <p role="status" className="mb-4 text-sm text-slate-500">A carregar mensagens anteriores…</p>}
      {!loading && withAttachment.length === 0 && (
        <p className="text-base text-slate-600">Ainda não há fotografias, mensagens de voz nem ficheiros nesta conversa.</p>
      )}
      <div className="flex flex-col gap-6">
        {GROUPS.map((group) => {
          const items = withAttachment.filter((message) => (group.kinds as readonly string[]).includes(message.attachment!.kind))
          if (items.length === 0) return null
          return (
            <section key={group.title} aria-label={group.title}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
                {group.title} <span className="font-normal">· {items.length}</span>
              </h3>
              <ul className={group.kinds[0] === 'image' ? 'grid grid-cols-2 gap-3' : 'flex flex-col gap-2'}>
                {items.map((message) => (
                  <li key={message.id} className="rounded-xl bg-slate-50 p-2">
                    <MessageAttachmentView conversationId={message.conversation_id} attachment={message.attachment!} />
                    <div className="mt-1 flex items-center justify-between gap-2 px-1 text-xs text-slate-500">
                      <span>{formatDate(message.created_at)} · {message.is_mine ? 'Enviada por si' : message.sender_name}</span>
                      <button type="button" onClick={() => onGoTo(message.id)} className="font-semibold text-teal-700 hover:underline">
                        Ver na conversa
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </FormDrawer>
  )
}

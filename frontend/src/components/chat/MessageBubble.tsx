import type { ReactNode } from 'react'
import { chatTime } from '../../lib/chatFormat'
import { findMatches } from '../../lib/chatSearch'
import { SENDER_ROLE_LABELS } from '../../lib/messaging'
import type { MessagePublic } from '../../types/api'
import { Icon } from '../Icon'
import { MessageAttachmentView } from './MessageAttachmentView'

/** Colours of the chat (WhatsApp-like, in the myVita blue): background, my bubble, theirs. */
export const CHAT_BACKGROUND = 'bg-[#eef1f6]'
const MINE = '#dbe6ff'
const THEIRS = '#ffffff'

/** The text with each match of the search marked. */
function highlighted(text: string, query: string | undefined): ReactNode {
  const ranges = query ? findMatches(text, query) : []
  if (ranges.length === 0) return text
  const parts: ReactNode[] = []
  let at = 0
  for (const [start, end] of ranges) {
    if (start > at) parts.push(text.slice(at, start))
    parts.push(<mark key={start} className="rounded-sm bg-amber-200 px-px text-slate-900">{text.slice(start, end)}</mark>)
    at = end
  }
  parts.push(text.slice(at))
  return parts
}

/**
 * One chat bubble, WhatsApp style: mine on the right in light blue, the others' on the
 * left in white, a small tail on the first bubble of a run, the time tucked into the
 * bottom-right corner. On my messages ✓ means sent and ✓✓ (blue) means read.
 */
export function MessageBubble({ message, showSender, query, current = false }: {
  message: MessagePublic
  /** The conversation search: its matches are marked in the text. */
  query?: string
  /** The search result the user is on: outlined and scrolled to. */
  current?: boolean
  /** First message of a run from the same person: show their name and the bubble's tail. */
  showSender: boolean
  /** Kept for callers; the chat no longer shows avatars next to bubbles. */
  showAvatar?: boolean
}) {
  const own = message.is_mine
  const author = `${message.sender_name} · ${SENDER_ROLE_LABELS[message.sender_role]}`
  const colour = own ? MINE : THEIRS
  return (
    <li id={`message-${message.id}`} className={`animate-bubble-in flex scroll-my-24 ${own ? 'justify-end' : 'justify-start'} ${showSender ? 'mt-2' : ''}`}>
      <article
        aria-label={own ? 'Mensagem enviada por si' : `Mensagem de ${author}`}
        style={{ backgroundColor: colour }}
        aria-current={current || undefined}
        className={`relative min-w-0 max-w-[min(80%,36rem)] rounded-xl px-3 pb-1.5 pt-1.5 text-slate-900 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${current ? 'ring-2 ring-amber-400' : ''} ${
          showSender ? (own ? 'rounded-tr-none' : 'rounded-tl-none') : ''
        }`}
      >
        {showSender && (
          <svg
            aria-hidden="true"
            viewBox="0 0 8 13"
            className={`absolute top-0 h-[13px] w-2 ${own ? '-right-2' : '-left-2 -scale-x-100'}`}
          >
            <path d="M0 0h8L1.5 9.5C1 10.3 0 10 0 9V0z" fill={colour} />
          </svg>
        )}
        {/* 1-to-1 with the patient: their name is in the header. Team members are named. */}
        {!own && showSender && message.sender_role !== 'patient' && <p className="text-sm font-semibold text-teal-700">{author}</p>}
        {message.attachment && <MessageAttachmentView conversationId={message.conversation_id} attachment={message.attachment} />}
        <p className={`whitespace-pre-wrap break-words text-base leading-snug ${message.attachment && !message.body ? 'h-4' : ''}`}>
          {highlighted(message.body, query)}
          {/* Reserve room so the time never overlaps the last line of text. */}
          <span className={`inline-block ${own ? 'w-[4.75rem]' : 'w-12'}`} aria-hidden="true" />
        </p>
        <p className="absolute bottom-1 right-2.5 flex items-center gap-1 text-[0.6875rem] text-slate-500">
          <time dateTime={message.created_at}>{chatTime(message.created_at)}</time>
          {own && (
            <>
              <Icon name={message.read_at ? 'ticks' : 'tick'} className={`h-4 w-4 ${message.read_at ? 'text-sky-500' : 'text-slate-400'}`} strokeWidth={2} />
              <span className="sr-only">{message.read_at ? 'Lida' : 'Enviada'}</span>
            </>
          )}
        </p>
      </article>
    </li>
  )
}

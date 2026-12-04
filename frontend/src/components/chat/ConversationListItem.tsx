import { Link } from 'react-router-dom'
import { listTime } from '../../lib/chatFormat'
import { patientStatusLabel } from '../../lib/messaging'
import { badgeText } from '../../lib/navItems'
import type { ConversationPublic } from '../../types/api'
import { staffPhotoImageUrl } from '../../services/staffPhotos'
import { Avatar } from '../Avatar'

/**
 * One row of the patient's conversation list: initials, name, relative time
 * and an unread indicator. Conversations with unread messages are in bold.
 * (The API does not return the last message, so no preview is shown.)
 */
export function ConversationListItem({ conversation, to }: { conversation: ConversationPublic; to: string }) {
  const unread = conversation.unread_count
  const hasUnread = unread > 0
  return (
    <li>
      <Link to={to} className="group flex items-center gap-3 rounded-2xl px-3 hover:bg-slate-50">
        <Avatar name={conversation.staff_name} size="lg" photoUrl={conversation.staff_photo_id ? staffPhotoImageUrl(conversation.staff_photo_id) : null} />
        <div className="min-w-0 flex-1 border-b border-slate-200/70 py-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className={`truncate text-base ${hasUnread ? 'font-bold' : 'font-semibold'} text-slate-900`}>{conversation.staff_name}</p>
            <time
              dateTime={conversation.updated_at}
              className={`shrink-0 text-sm ${hasUnread ? 'font-semibold text-teal-600' : 'text-slate-500'}`}
            >
              {listTime(conversation.updated_at)}
            </time>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <p className={`truncate text-[0.9375rem] ${hasUnread ? 'font-medium text-slate-900' : 'text-slate-500'}`}>
              {hasUnread ? (unread === 1 ? '1 mensagem nova' : `${unread} mensagens novas`) : `Equipa clínica · ${patientStatusLabel(conversation.status)}`}
            </p>
            {hasUnread && (
              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white" aria-hidden="true">
                {badgeText(unread)}
              </span>
            )}
          </div>
        </div>
      </Link>
    </li>
  )
}

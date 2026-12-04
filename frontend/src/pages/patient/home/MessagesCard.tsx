import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/Avatar'
import { CardNote, DashboardCard } from '../../../components/dashboard/DashboardCard'
import { useConversations } from '../../../hooks/useMessages'
import { staffPhotoImageUrl } from '../../../services/staffPhotos'
import { timeAgo } from '../../../lib/timeAgo'

const SHOWN = 2

/**
 * The latest conversations with the care team, unread ones marked: who, what they last
 * said and when (the time under the name). "Ver todas" sits at the bottom, after the list.
 */
export function MessagesCard() {
  const conversations = useConversations(1, SHOWN)
  const items = [...(conversations.data?.items ?? [])].sort((a, b) =>
    (b.last_message_at ?? b.updated_at).localeCompare(a.last_message_at ?? a.updated_at),
  )
  return (
    <DashboardCard id="home-messages" title="Mensagens" className="relative h-full">
      {conversations.isLoading && <CardNote>A carregar mensagens…</CardNote>}
      {conversations.isError && <CardNote>Não foi possível carregar as mensagens.</CardNote>}
      {conversations.data && items.length === 0 && (
        <CardNote>
          Ainda não tem conversas.{' '}
          <Link to="/patient/mensagens" className="font-semibold text-teal-700 hover:text-teal-800">Escrever à equipa clínica</Link>
        </CardNote>
      )}
      {items.length > 0 && (
        <ul className="-mx-2 -my-1 flex flex-col [&>li:last-child]:pr-20">
          {items.map((conversation) => {
            const unread = conversation.unread_count > 0
            const when = conversation.last_message_at ?? conversation.updated_at
            return (
              <li key={conversation.id}>
                <Link
                  to={`/patient/mensagens/${encodeURIComponent(conversation.id)}`}
                  className="flex items-start gap-3 rounded-xl px-2 py-0.5 hover:bg-slate-50"
                >
                  <Avatar
                    name={conversation.staff_name}
                    size="sm"
                    photoUrl={conversation.staff_photo_id ? staffPhotoImageUrl(conversation.staff_photo_id) : null}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={`truncate text-sm leading-4 ${unread ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}`}>
                      {conversation.staff_name}
                    </span>
                    <time dateTime={when} className="text-[11px] leading-4 text-slate-400">{timeAgo(when)}</time>
                    <span className={`truncate text-xs leading-4 ${unread ? 'text-slate-800' : 'text-slate-500'}`}>
                      {conversation.last_message_is_mine ? 'Você: ' : ''}
                      {conversation.last_message_preview ?? 'Conversa sem mensagens'}
                    </span>
                  </span>
                  {unread && (
                    <span className="min-w-5 shrink-0 self-start rounded-full bg-teal-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                      {conversation.unread_count}
                      <span className="sr-only">{conversation.unread_count === 1 ? ' mensagem nova' : ' mensagens novas'}</span>
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {/* Bottom right, in the space the last row leaves free (pr-20), as in a chat panel. */}
      <Link to="/patient/mensagens" className="absolute bottom-3 right-4 text-sm font-semibold text-teal-700 hover:text-teal-800">
        Ver todas
      </Link>
    </DashboardCard>
  )
}

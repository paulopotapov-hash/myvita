import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/Avatar'
import { CardNote, DashboardCard } from '../../../components/dashboard/DashboardCard'
import { useConversations } from '../../../hooks/useMessages'
import { staffPhotoImageUrl } from '../../../services/staffPhotos'
import { timeAgo } from '../../../lib/timeAgo'

const SHOWN = 3

/** The latest conversations with the care team, unread ones marked. */
export function MessagesCard() {
  const conversations = useConversations(1, SHOWN)
  const items = [...(conversations.data?.items ?? [])].sort((a, b) =>
    (b.last_message_at ?? b.updated_at).localeCompare(a.last_message_at ?? a.updated_at),
  )
  return (
    <DashboardCard id="home-messages" title="Mensagens" action={{ label: 'Ver todas', to: '/patient/mensagens' }} className="h-full">
      {conversations.isLoading && <CardNote>A carregar mensagens…</CardNote>}
      {conversations.isError && <CardNote>Não foi possível carregar as mensagens.</CardNote>}
      {conversations.data && items.length === 0 && (
        <CardNote>
          Ainda não tem conversas.{' '}
          <Link to="/patient/mensagens" className="font-semibold text-teal-700 hover:text-teal-800">Escrever à equipa clínica</Link>
        </CardNote>
      )}
      {items.length > 0 && (
        <ul className="-mx-2 -my-1 flex flex-col">
          {items.map((conversation) => {
            const unread = conversation.unread_count > 0
            const when = conversation.last_message_at ?? conversation.updated_at
            return (
              <li key={conversation.id}>
                <Link
                  to={`/patient/mensagens/${encodeURIComponent(conversation.id)}`}
                  className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-50"
                >
                  <Avatar
                    name={conversation.staff_name}
                    size="sm"
                    photoUrl={conversation.staff_photo_id ? staffPhotoImageUrl(conversation.staff_photo_id) : null}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${unread ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}`}>
                        {conversation.staff_name}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <time dateTime={when} className="text-xs text-slate-500">{timeAgo(when)}</time>
                        {unread && (
                          <span className="min-w-5 rounded-full bg-teal-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                            {conversation.unread_count}
                            <span className="sr-only">{conversation.unread_count === 1 ? ' mensagem nova' : ' mensagens novas'}</span>
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={`truncate text-xs ${unread ? 'text-slate-800' : 'text-slate-500'}`}>
                      {conversation.last_message_is_mine ? 'Você: ' : ''}
                      {conversation.last_message_preview ?? 'Conversa sem mensagens'}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </DashboardCard>
  )
}

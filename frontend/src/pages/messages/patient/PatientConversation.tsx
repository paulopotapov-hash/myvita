import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '../../../components/Button'
import { ChatComposer } from '../../../components/chat/ChatComposer'
import { ChatHeader } from '../../../components/chat/ChatHeader'
import { ChatSearchBar } from '../../../components/chat/ChatSearchBar'
import { ConversationFiles } from '../../../components/chat/ConversationFiles'
import { DateSeparator } from '../../../components/chat/DateSeparator'
import { CHAT_BACKGROUND, MessageBubble } from '../../../components/chat/MessageBubble'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorState } from '../../../components/ErrorState'
import { LoadingSpinner } from '../../../components/LoadingSpinner'
import { useConversationMessages, useMarkConversationRead } from '../../../hooks/useMessages'
import { useSession } from '../../../hooks/useSession'
import { ApiError } from '../../../lib/apiClient'
import { dayKey, daySeparatorLabel } from '../../../lib/chatFormat'
import { findMatches } from '../../../lib/chatSearch'
import { toUserMessage } from '../../../lib/errorMessages'
import { CLOSED_CONVERSATION_MESSAGE, INACTIVE_CONVERSATION_MESSAGE, patientStatusLabel } from '../../../lib/messaging'
import { staffPhotoImageUrl } from '../../../services/staffPhotos'
import type { ConversationStatus, MessagePublic } from '../../../types/api'

const INBOX = '/patient/mensagens'
const BOOK = '/patient/consultas/marcar'

const STATUS_DESCRIPTIONS: Record<ConversationStatus, string> = {
  open: 'A conversa está ativa. A equipa clínica lê e responde às suas mensagens.',
  waiting_for_team: 'A sua mensagem foi enviada à equipa clínica, que responderá assim que possível.',
  waiting_for_patient: 'A equipa clínica respondeu. Pode continuar a conversa.',
  closed: 'A equipa clínica encerrou esta conversa. Pode consultá-la, mas não enviar mensagens. Se precisar, contacte a clínica.',
}

function sameAuthor(a: MessagePublic | undefined, b: MessagePublic | undefined): boolean {
  return Boolean(a && b && a.is_mine === b.is_mine && a.sender_name === b.sender_name && a.sender_role === b.sender_role)
}

/** Patient conversation, chat style: day separators, bubbles, composer fixed at the bottom. */
export function PatientConversation() {
  const { user } = useSession()
  const { conversationId = '' } = useParams()
  const thread = useConversationMessages(conversationId)
  const markRead = useMarkConversationRead(conversationId)
  const endRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState<string | null>(null) // null: the search bar is closed
  const [chosenId, setChosenId] = useState<string | null>(null) // a result picked with ↑/↓
  const [showFiles, setShowFiles] = useState(false)

  const firstPage = thread.data?.pages[0]
  const unreadCount = firstPage?.conversation.unread_count ?? 0
  const total = firstPage?.total ?? 0
  // Mark incoming messages read once per (conversation, message total).
  const attemptedRef = useRef<string | null>(null)
  const { mutate: markReadMutate } = markRead
  useEffect(() => {
    const key = `${conversationId}:${total}`
    if (unreadCount > 0 && attemptedRef.current !== key) {
      attemptedRef.current = key
      markReadMutate()
    }
  }, [conversationId, total, unreadCount, markReadMutate])

  // Pages are newest-first; dedupe (pages shift as new messages arrive) and show oldest-first.
  const seen = new Set<string>()
  const messages: MessagePublic[] = []
  for (const page of thread.data?.pages ?? []) {
    for (const message of page.conversation.messages) {
      if (!seen.has(message.id)) {
        seen.add(message.id)
        messages.push(message)
      }
    }
  }
  messages.reverse()

  // Searching or listing the files covers the whole conversation: load the older pages too.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = thread
  const needsAll = query !== null || showFiles
  useEffect(() => {
    if (needsAll && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [needsAll, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage])
  const loadingAll = needsAll && Boolean(hasNextPage) && !isFetchNextPageError

  const term = query?.trim() ?? ''
  // Messages whose text matches, oldest first. A new search starts at the newest one.
  const matches = term ? messages.filter((message) => findMatches(message.body, term).length > 0).map((message) => message.id) : []
  const currentId = chosenId && matches.includes(chosenId) ? chosenId : (matches[matches.length - 1] ?? null)
  const position = currentId ? matches.indexOf(currentId) : -1
  useEffect(() => {
    if (currentId) document.getElementById(`message-${currentId}`)?.scrollIntoView?.({ block: 'center' })
  }, [currentId])

  const goTo = (messageId: string) => {
    setShowFiles(false)
    document.getElementById(`message-${messageId}`)?.scrollIntoView?.({ block: 'center' })
  }

  // Scroll to the newest message on open and when a new one arrives, never when older history loads.
  const newestId = messages[messages.length - 1]?.id
  useEffect(() => {
    if (newestId) endRef.current?.scrollIntoView?.({ block: 'end' })
  }, [newestId])

  const backLink = (
    <Link to={INBOX} className="text-base font-medium text-teal-800 hover:underline">
      ← Voltar às mensagens
    </Link>
  )
  if (thread.isLoading) return <LoadingSpinner label="A carregar conversa…" />
  if (thread.isError && !firstPage) {
    // 403/404 look identical on purpose: the backend never says whether a conversation that isn't yours exists.
    const inaccessible = thread.error instanceof ApiError && (thread.error.status === 404 || thread.error.status === 403)
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        {backLink}
        {inaccessible ? (
          <EmptyState title="Conversa não encontrada" description="Esta conversa não existe ou não tem acesso a ela." />
        ) : (
          <ErrorState message={toUserMessage(thread.error)} onRetry={() => thread.refetch()} />
        )}
      </div>
    )
  }
  if (!firstPage) return null

  const conversation = firstPage.conversation
  return (
    <div className={`animate-slide-in -mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] min-h-[28rem] flex-col md:-mx-8 lg:-mx-10 ${CHAT_BACKGROUND}`}>
      <ChatHeader
        backTo={INBOX}
        name={conversation.staff_name}
        photoUrl={conversation.staff_photo_id ? staffPhotoImageUrl(conversation.staff_photo_id) : null}
        subtitle={`Equipa clínica · ${patientStatusLabel(conversation.status)}`}
        statusLabel={patientStatusLabel(conversation.status)}
        statusDescription={STATUS_DESCRIPTIONS[conversation.status]}
        onSearch={() => setQuery((value) => value ?? '')}
        onShowFiles={() => setShowFiles(true)}
        bookTo={BOOK}
      />
      {query !== null && (
        <ChatSearchBar
          query={query}
          onQuery={(value) => { setQuery(value); setChosenId(null) }}
          count={matches.length}
          position={position + 1}
          loading={loadingAll}
          onOlder={() => setChosenId(matches[Math.max(0, position - 1)] ?? null)}
          onNewer={() => setChosenId(matches[Math.min(matches.length - 1, position + 1)] ?? null)}
          onClose={() => { setQuery(null); setChosenId(null) }}
        />
      )}
      {showFiles && <ConversationFiles messages={messages} loading={loadingAll} onClose={() => setShowFiles(false)} onGoTo={goTo} />}

      <section aria-labelledby="messages-heading" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3 sm:px-[6%] lg:px-[10%]">
        <h2 id="messages-heading" className="sr-only">Histórico de mensagens</h2>
        {thread.hasNextPage && (
          <div className="flex justify-center">
            <Button variant="secondary" isLoading={thread.isFetchingNextPage} onClick={() => thread.fetchNextPage()}>
              Carregar mensagens anteriores
            </Button>
          </div>
        )}
        {thread.isFetchNextPageError && <p role="alert" className="text-center text-sm text-red-700">{toUserMessage(thread.error)}</p>}
        {messages.length === 0 ? (
          <EmptyState title="Ainda não há mensagens" description="A sua equipa clínica ainda não escreveu nesta conversa." />
        ) : (
          <ol className="flex flex-col gap-1" aria-label="Mensagens">
            {messages.map((message, index) => {
              const previous = messages[index - 1]
              const next = messages[index + 1]
              const newDay = !previous || dayKey(previous.created_at) !== dayKey(message.created_at)
              const lastOfDay = !next || dayKey(next.created_at) !== dayKey(message.created_at)
              return [
                newDay && <DateSeparator key={`day-${message.id}`} label={daySeparatorLabel(message.created_at)} />,
                <MessageBubble
                  key={message.id}
                  message={message}
                  showSender={newDay || !sameAuthor(previous, message)}
                  showAvatar={lastOfDay || !sameAuthor(next, message)}
                  query={term || undefined}
                  current={Boolean(term) && message.id === currentId}
                />,
              ]
            })}
          </ol>
        )}
        <div ref={endRef} />
      </section>

      {conversation.can_reply ? (
        <ChatComposer conversationId={conversation.id} embedded patientId={user?.patient_id ?? null} />
      ) : (
        // Closed, or (M2) nobody on the care team could read a reply. The backend rejects replies too.
        <p role="status" className="shrink-0 bg-[#f0f2f5] px-4 py-3 text-center text-base text-slate-600">
          {conversation.status === 'closed' ? CLOSED_CONVERSATION_MESSAGE : INACTIVE_CONVERSATION_MESSAGE}
        </p>
      )}
    </div>
  )
}

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../../../components/Avatar'
import { ErrorState } from '../../../components/ErrorState'
import { Icon } from '../../../components/Icon'
import { ChatComposer } from '../../../components/chat/ChatComposer'
import { DateSeparator } from '../../../components/chat/DateSeparator'
import { CHAT_BACKGROUND, MessageBubble } from '../../../components/chat/MessageBubble'
import { TeamActions } from '../../../components/chat/TeamActions'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import {
  useConversationInbox,
  useConversationMessages,
  useCreateConversation,
  useMarkConversationRead,
  usePatientContactSearch,
} from '../../../hooks/useMessages'
import { useSession } from '../../../hooks/useSession'
import { ApiError } from '../../../lib/apiClient'
import { dayKey, daySeparatorLabel, listTime } from '../../../lib/chatFormat'
import { toUserMessage } from '../../../lib/errorMessages'
import { canOpenClinicalChart } from '../../../lib/hyperspace'
import { photoImageUrl } from '../../../services/patientPhotos'
import {
  canUseMessaging,
  CLOSED_CONVERSATION_MESSAGE,
  CONVERSATION_STATUS_LABELS,
  INACTIVE_CONVERSATION_MESSAGE,
} from '../../../lib/messaging'
import { badgeText } from '../../../lib/navItems'
import type { ConversationPublic, MessagePublic, UserPublic } from '../../../types/api'

const BASE = '/app/mensagens'
const BOTTOM_SLACK_PX = 80

type InboxFilter = 'all' | 'unread' | 'review'

const FILTERS: { value: InboxFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'unread', label: 'Não lidas' },
  { value: 'review', label: 'Revisão médica' },
]

/**
 * Hyperspace messages, WhatsApp style: the conversation list first; tapping one opens
 * the conversation full screen (with a back arrow to the list) over the existing
 * conversations API. The URL holds the selection (/app/mensagens/:id), so notification links
 * and the browser history keep working. Everything shown comes from the backend,
 * which scopes it to the professional's clinic and current care team; live
 * updates arrive through the shared event stream (useLiveEvents in the shell).
 */
export function StaffMessagesWorkspace() {
  const { user } = useSession()
  const { conversationId = '' } = useParams()
  if (!user) return null
  if (!canUseMessaging(user)) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-slate-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Mensagens não disponíveis para o seu perfil</h1>
        <p className="mt-1 text-sm text-slate-600">As mensagens são trocadas entre pacientes e médicos ou enfermeiros da clínica.</p>
      </div>
    )
  }
  const selected = conversationId || null
  if (selected) {
    return (
      <section
        aria-label="Conversa"
        className={`animate-slide-in -mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] min-h-[28rem] flex-col md:-mx-8 lg:-mx-10 ${CHAT_BACKGROUND}`}
      >
        <ConversationPane key={selected} conversationId={selected} user={user} />
      </section>
    )
  }
  return (
    <div aria-label="Conversas" role="region" className="mx-auto flex w-full max-w-3xl flex-col">
      <Inbox selectedId={null} />
    </div>
  )
}

// --- The conversation list ----------------------------------------------------------------------

function Inbox({ selectedId }: { selectedId: string | null }) {
  const [filter, setFilter] = useState<InboxFilter>('all')
  const [term, setTerm] = useState('')
  const [composing, setComposing] = useState(false)
  const search = useDebouncedValue(term.trim(), 250)
  const inbox = useConversationInbox({ unread: filter === 'unread', needsReview: filter === 'review', search: search || undefined })
  const conversations = useMemo(() => {
    const seen = new Set<string>()
    const rows: ConversationPublic[] = []
    // Pages can shift while new activity arrives: keep the first occurrence only.
    for (const page of inbox.data?.pages ?? []) {
      for (const row of page.items) {
        if (!seen.has(row.id)) {
          seen.add(row.id)
          rows.push(row)
        }
      }
    }
    return rows
  }, [inbox.data])

  return (
    <>
      <div className="flex items-center justify-between gap-3 pb-5">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Mensagens</h1>
        <button
          type="button"
          onClick={() => setComposing((value) => !value)}
          aria-expanded={composing}
          aria-controls="new-conversation"
          className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${composing ? 'bg-slate-100 text-slate-900 hover:bg-slate-200' : 'bg-slate-900 text-white hover:bg-slate-700'}`}
        >
          {composing ? 'Fechar' : 'Nova conversa'}
        </button>
      </div>
      {composing ? (
        <NewConversation onDone={() => setComposing(false)} />
      ) : (
        <>
          <div className="space-y-3 pb-3">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Pesquisar paciente"
                aria-label="Pesquisar conversas por paciente"
                className="h-11 w-full rounded-full bg-slate-100 pl-11 pr-4 text-base text-slate-900 outline-none placeholder:text-slate-500 focus:bg-white focus:ring-2 focus:ring-teal-600/30"
              />
            </div>
            <div role="group" aria-label="Filtrar conversas" className="inline-flex gap-1 rounded-full bg-slate-100 p-1">
              {FILTERS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filter === option.value}
                  onClick={() => setFilter(option.value)}
                  className={`rounded-full px-4 py-1.5 text-sm font-semibold ${filter === option.value ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.1)]' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            {inbox.isLoading && <InboxSkeleton />}
            {inbox.isError && !inbox.data && (
              <div className="p-3"><ErrorState message={toUserMessage(inbox.error)} onRetry={() => inbox.refetch()} /></div>
            )}
            {inbox.isSuccess && conversations.length === 0 && (
              <p className="px-4 py-12 text-center text-base text-slate-500">
                {search
                  ? 'Nenhuma conversa com esse paciente.'
                  : filter === 'unread'
                    ? 'Nenhuma conversa por ler.'
                    : filter === 'review'
                      ? 'Nenhuma conversa à espera de revisão médica.'
                      : 'Ainda não tem conversas. Pode iniciar uma com um paciente que acompanha.'}
              </p>
            )}
            {conversations.length > 0 && (
              <ul aria-label="Lista de conversas" className="-mx-3">
                {conversations.map((conversation) => (
                  <InboxRow key={conversation.id} conversation={conversation} selected={conversation.id === selectedId} />
                ))}
              </ul>
            )}
            {inbox.hasNextPage && (
              <div className="p-3 text-center">
                <button type="button" onClick={() => inbox.fetchNextPage()} disabled={inbox.isFetchingNextPage} className="text-sm font-semibold text-teal-700 hover:text-teal-800 disabled:opacity-50">
                  {inbox.isFetchingNextPage ? 'A carregar…' : 'Carregar mais conversas'}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </>
  )
}

function InboxSkeleton() {
  return (
    <ul aria-label="A carregar conversas" aria-busy="true" className="animate-pulse">
      {[0, 1, 2, 3, 4].map((index) => (
        <li key={index} className="flex items-center gap-3 px-3 py-3">
          <span className="h-12 w-12 rounded-full bg-slate-100" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-1/2 rounded bg-slate-200" />
            <span className="block h-3 w-3/4 rounded bg-slate-100" />
          </span>
        </li>
      ))}
      <li className="sr-only" role="status">A carregar conversas…</li>
    </ul>
  )
}

function InboxRow({ conversation, selected }: { conversation: ConversationPublic; selected: boolean }) {
  const unread = conversation.unread_count
  const when = conversation.last_message_at ?? conversation.updated_at
  const preview = conversation.last_message_preview
    ? `${conversation.last_message_is_mine ? 'Tu: ' : ''}${conversation.last_message_preview}`
    : 'Sem mensagens'
  return (
    <li>
      <Link
        to={`${BASE}/${conversation.id}`}
        aria-current={selected ? 'true' : undefined}
        className={`group flex items-center gap-3 rounded-2xl px-3 ${selected ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
      >
        <Avatar name={conversation.patient_name} size="lg" photoUrl={conversation.patient_photo_id ? photoImageUrl(conversation.patient_photo_id) : null} />
        <span className="min-w-0 flex-1 border-b border-slate-200/70 py-3.5 group-last:border-transparent">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate text-base ${unread > 0 ? 'font-bold' : 'font-semibold'} text-slate-900`}>{conversation.patient_name}</span>
            <time dateTime={when} className={`shrink-0 text-sm ${unread > 0 ? 'font-semibold text-teal-600' : 'text-slate-500'}`}>{listTime(when)}</time>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className={`truncate text-[0.9375rem] ${unread > 0 ? 'font-medium text-slate-900' : 'text-slate-500'}`}>{preview}</span>
            {unread > 0 && (
              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                <span aria-hidden="true">{badgeText(unread)}</span>
                <span className="sr-only">{unread === 1 ? '1 mensagem por ler' : `${unread} mensagens por ler`}</span>
              </span>
            )}
          </span>
          {(conversation.team?.needs_doctor_review || conversation.status === 'closed') && (
            <span className="mt-1 flex gap-1">
              {conversation.team?.needs_doctor_review && <span className="rounded-full bg-amber-100 px-2 text-xs font-semibold text-amber-900">Revisão médica</span>}
              {conversation.status === 'closed' && <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold text-slate-600">Encerrada</span>}
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

/** Clinical staff start a thread with a patient of their care team (the backend enforces it). */
function NewConversation({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const create = useCreateConversation()
  const [term, setTerm] = useState('')
  const search = useDebouncedValue(term.trim(), 250)
  const results = usePatientContactSearch(search)
  const patients = (results.data?.items ?? []).filter((patient) => patient.is_active)

  return (
    <div id="new-conversation" className="flex flex-col">
      <div className="pb-3">
        <label htmlFor="new-conversation-search" className="text-sm font-semibold text-slate-900">Paciente</label>
        <input
          id="new-conversation-search"
          type="search"
          autoFocus
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Nome do paciente"
          className="mt-1.5 h-11 w-full rounded-full bg-slate-100 px-4 text-base text-slate-900 outline-none placeholder:text-slate-500 focus:bg-white focus:ring-2 focus:ring-teal-600/30"
        />
      </div>
      <div>
        {!search && <p className="px-4 py-6 text-sm text-slate-500">Pesquisa um paciente da tua equipa de cuidados.</p>}
        {results.isLoading && <p role="status" className="px-4 py-6 text-sm text-slate-500">A pesquisar pacientes…</p>}
        {results.isError && <div className="p-3"><ErrorState message={toUserMessage(results.error)} onRetry={() => results.refetch()} /></div>}
        {results.isSuccess && patients.length === 0 && <p className="px-4 py-6 text-sm text-slate-500">Nenhum paciente ativo encontrado.</p>}
        {patients.length > 0 && (
          <ul aria-label="Pacientes encontrados">
            {patients.map((patient) => (
              <li key={patient.id} className="flex items-center gap-3 border-b border-slate-200/70 py-3">
                <Avatar name={patient.full_name} />
                <span className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900">{patient.full_name}</span>
                <button
                  type="button"
                  disabled={create.isPending}
                  onClick={() =>
                    create.mutate({ patient_id: patient.id }, {
                      onSuccess: (conversation) => {
                        onDone()
                        navigate(`${BASE}/${conversation.id}`)
                      },
                    })
                  }
                  aria-label={`Iniciar conversa com ${patient.full_name}`}
                  className="h-9 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  Iniciar
                </button>
              </li>
            ))}
          </ul>
        )}
        {create.isError && <p role="alert" className="px-4 py-2 text-sm text-red-700">{toUserMessage(create.error)}</p>}
      </div>
    </div>
  )
}

// --- Right column: the conversation --------------------------------------------------------------

function ConversationPane({ conversationId, user }: { conversationId: string; user: UserPublic }) {
  const thread = useConversationMessages(conversationId)
  const markRead = useMarkConversationRead(conversationId)
  const firstPage = thread.data?.pages[0]
  const unreadCount = firstPage?.conversation.unread_count ?? 0
  const total = firstPage?.total ?? 0

  // Mark incoming messages read once per (conversation, message total): a new incoming
  // message changes the total and triggers it again; a failure is not retried in a loop.
  const attemptedRef = useRef<string | null>(null)
  const { mutate: markReadMutate } = markRead
  useEffect(() => {
    const key = `${conversationId}:${total}`
    if (unreadCount > 0 && attemptedRef.current !== key) {
      attemptedRef.current = key
      markReadMutate()
    }
  }, [conversationId, total, unreadCount, markReadMutate])

  const messages = useMemo(() => {
    const seen = new Set<string>()
    const rows: MessagePublic[] = []
    // Pages are newest-first and shift as messages arrive: dedupe, then show oldest-first.
    for (const page of thread.data?.pages ?? []) {
      for (const row of page.conversation.messages) {
        if (!seen.has(row.id)) {
          seen.add(row.id)
          rows.push(row)
        }
      }
    }
    return rows.reverse()
  }, [thread.data])

  if (thread.isLoading) {
    return <p role="status" className="m-auto rounded-lg bg-white/90 px-4 py-2 text-sm text-slate-600">A carregar conversa…</p>
  }
  if (thread.isError && !firstPage) {
    // 403 and 404 look identical on purpose: nothing is revealed about a conversation that isn't yours.
    const inaccessible = thread.error instanceof ApiError && (thread.error.status === 404 || thread.error.status === 403)
    return (
      <div className="m-auto max-w-sm px-6 text-center">
        <BackLink />
        {inaccessible ? (
          <>
            <h2 className="mt-3 text-base font-semibold text-slate-800">Conversa não encontrada</h2>
            <p className="mt-1 text-sm text-slate-500">Esta conversa não existe ou não tem acesso a ela.</p>
          </>
        ) : (
          <div className="mt-3"><ErrorState message={toUserMessage(thread.error)} onRetry={() => thread.refetch()} /></div>
        )}
      </div>
    )
  }
  if (!firstPage) return null
  const conversation = firstPage.conversation

  return (
    <>
      <PaneHeader conversation={conversation} user={user} />
      <MessageScroller
        messages={messages}
        hasOlder={Boolean(thread.hasNextPage)}
        loadingOlder={thread.isFetchingNextPage}
        olderError={thread.isFetchNextPageError ? toUserMessage(thread.error) : null}
        onLoadOlder={() => thread.fetchNextPage()}
      />
      {conversation.can_reply ? (
        <ChatComposer conversationId={conversation.id} enterToSend embedded patientId={conversation.patient_id} />
      ) : (
        // Closed, or (M2) nobody on the care team could read a reply. The backend rejects replies too.
        <p role="status" className="shrink-0 bg-[#f0f2f5] px-4 py-3 text-center text-sm text-slate-600">
          {conversation.status === 'closed' ? CLOSED_CONVERSATION_MESSAGE : INACTIVE_CONVERSATION_MESSAGE}
        </p>
      )}
    </>
  )
}

function BackLink() {
  return (
    <Link to={BASE} aria-label="Voltar às conversas" className="inline-flex h-10 items-center gap-0.5 rounded-full pl-1 pr-2 text-[1.0625rem] font-medium text-teal-700 hover:bg-slate-100">
      <Icon name="back" className="h-6 w-6" strokeWidth={2.2} />
      <span className="hidden sm:inline">Conversas</span>
    </Link>
  )
}

function PaneHeader({ conversation, user }: { conversation: ConversationPublic; user: UserPublic }) {
  return (
    <header className="relative z-20 shrink-0 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-2 lg:px-4">
        <BackLink />
        <Avatar name={conversation.patient_name} photoUrl={conversation.patient_photo_id ? photoImageUrl(conversation.patient_photo_id) : null} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold text-slate-900">{conversation.patient_name}</h2>
          <p className="truncate text-sm text-slate-500">{CONVERSATION_STATUS_LABELS[conversation.status]} · aberta por {conversation.staff_name}</p>
        </div>
        {conversation.team?.needs_doctor_review && (
          <span className="hidden rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 sm:inline">
            Revisão médica pedida{conversation.team.escalated_by_name ? ` por ${conversation.team.escalated_by_name}` : ''}
          </span>
        )}
        {canOpenClinicalChart(user) && conversation.patient_id && (
          <Link to={`/app/pacientes/${conversation.patient_id}`} className="inline-flex h-9 shrink-0 items-center rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-900 hover:bg-slate-200">
            Ficha clínica
          </Link>
        )}
        {user.role === 'staff' && <ConversationMenu conversation={conversation} user={user} />}
      </div>
    </header>
  )
}

/**
 * "⋯" in the conversation header: the care team's status and actions (triage, doctor
 * review, close/reopen), out of the way like a WhatsApp contact menu. The panel stays
 * mounted while hidden, so a confirmation it opened survives a click outside.
 */
function ConversationMenu({ conversation, user }: { conversation: ConversationPublic; user: UserPublic }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      // Clicks inside the menu, or inside a dialog/listbox it opened (rendered on <body>), keep it open.
      if (containerRef.current?.contains(target) || (target as Element).closest?.('[role="dialog"],[role="alertdialog"],[role="listbox"]')) return
      setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Mais opções"
        aria-expanded={open}
        aria-controls="conversation-team-menu"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
      >
        <Icon name="more" strokeWidth={3} />
      </button>
      <div
        id="conversation-team-menu"
        hidden={!open}
        className="animate-bubble-in absolute right-0 top-full z-30 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_24px_48px_-20px_rgba(32,41,54,0.35)]"
      >
        <p className="text-sm font-semibold text-slate-900">Estado da conversa</p>
        <p className="mb-3 text-sm text-slate-500">{CONVERSATION_STATUS_LABELS[conversation.status]}</p>
        <TeamActions conversation={conversation} user={user} />
      </div>
    </div>
  )
}

/**
 * The message history with "smart" scrolling: opens at the latest message, follows new
 * messages only while the reader is at the bottom (or sent them), and otherwise offers a
 * "new messages" button instead of yanking the reader away from older messages. Loading
 * older history keeps the current position.
 */
function MessageScroller({ messages, hasOlder, loadingOlder, olderError, onLoadOlder }: {
  messages: MessagePublic[]
  hasOlder: boolean
  loadingOlder: boolean
  olderError: string | null
  onLoadOlder: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastIdRef = useRef<string | null>(null)
  const restoreRef = useRef<{ height: number; top: number } | null>(null)
  const [atBottom, setAtBottom] = useState(true)
  const [seenLastId, setSeenLastId] = useState<string | null>(null)
  const last = messages.at(-1) ?? null

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const restore = restoreRef.current
    if (restore) {
      // Older messages were prepended: keep the reader on the same message.
      element.scrollTop = element.scrollHeight - restore.height + restore.top
      restoreRef.current = null
      return
    }
    if (!last) return
    const first = lastIdRef.current === null
    const arrived = !first && last.id !== lastIdRef.current
    lastIdRef.current = last.id
    if (first || (arrived && (atBottom || last.is_mine))) element.scrollTop = element.scrollHeight
  }, [last, atBottom])

  const onScroll = () => {
    const element = scrollRef.current
    if (!element) return
    const bottom = element.scrollHeight - element.scrollTop - element.clientHeight < BOTTOM_SLACK_PX
    setAtBottom(bottom)
    if (bottom && last) setSeenLastId(last.id)
  }
  const unseen = Boolean(last && !atBottom && last.id !== seenLastId && !last.is_mine)

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto px-3 py-3 sm:px-[6%] lg:px-[10%]">
        {hasOlder && (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => {
                const element = scrollRef.current
                if (element) restoreRef.current = { height: element.scrollHeight, top: element.scrollTop }
                onLoadOlder()
              }}
              className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-slate-700 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] hover:bg-slate-50 disabled:opacity-50"
            >
              {loadingOlder ? 'A carregar…' : 'Carregar mensagens anteriores'}
            </button>
          </div>
        )}
        {olderError && <p role="alert" className="mb-3 text-center text-sm text-red-700">{olderError}</p>}
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <h3 className="rounded-lg bg-white/90 px-4 py-2 text-base font-semibold text-slate-800 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">Ainda não há mensagens</h3>
            <p className="mt-2 text-sm text-slate-600">Escreva a primeira mensagem desta conversa.</p>
          </div>
        ) : (
          <ol aria-label="Mensagens" className="flex flex-col gap-1">
            {messages.map((message, index) => {
              const previous = messages[index - 1]
              const next = messages[index + 1]
              const newDay = !previous || dayKey(previous.created_at) !== dayKey(message.created_at)
              const sameAuthor = (other: MessagePublic | undefined) =>
                Boolean(other) && other!.is_mine === message.is_mine && other!.sender_name === message.sender_name
              return (
                <Fragment key={message.id}>
                  {newDay && <DateSeparator label={daySeparatorLabel(message.created_at)} />}
                  <MessageBubble
                    message={message}
                    showSender={newDay || !sameAuthor(previous)}
                    showAvatar={!sameAuthor(next) || (next !== undefined && dayKey(next.created_at) !== dayKey(message.created_at))}
                  />
                </Fragment>
              )
            })}
          </ol>
        )}
      </div>
      {unseen && (
        <button
          type="button"
          onClick={() => {
            const element = scrollRef.current
            if (element) element.scrollTop = element.scrollHeight
          }}
          className="absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-semibold text-teal-700 shadow-lg hover:bg-slate-50"
        >
          Novas mensagens ↓
        </button>
      )}
    </div>
  )
}

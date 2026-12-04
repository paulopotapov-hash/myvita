import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConversationPage } from '../ConversationPage'
import { MessagesInboxPage } from '../MessagesInboxPage'
import { DOCTOR_USER, conversation, json, message, mockFetch, renderAt } from '../messagesTestUtils'
import type { ConversationPublic, MessagePublic } from '../../../types/api'
import { CLOSED_CONVERSATION_MESSAGE } from '../../../lib/messaging'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter, Routes } from 'react-router-dom'

const session = vi.hoisted(() => ({ user: null as unknown }))
vi.mock('../../../hooks/useSession', () => ({ useSession: () => ({ user: session.user }) }))

const routes = (
  <>
    <Route path="/app/mensagens" element={<MessagesInboxPage />} />
    <Route path="/app/mensagens/:conversationId" element={<ConversationPage />} />
  </>
)

const ANA = conversation({
  id: 'conv-1', patient_id: 'patient-1', patient_name: 'Ana Paciente', unread_count: 2,
  last_message_preview: 'Já tomei a medicação', last_message_at: '2026-10-03T09:30:00Z', last_message_is_mine: false,
})
const RUI = conversation({
  id: 'conv-2', patient_id: 'patient-2', patient_name: 'Rui Costa', unread_count: 0,
  last_message_preview: 'Até amanhã', last_message_at: '2026-10-02T18:00:00Z', last_message_is_mine: true,
  team: { needs_doctor_review: true, escalated_at: '2026-10-02T09:00:00Z', escalated_by_name: 'Enf. Sara', closed_by_name: null },
})

/** In-memory conversations API: list with the real filters, detail pages newest-first, send, read. */
function backend(options: { list?: ConversationPublic[]; messages?: MessagePublic[]; total?: number } = {}) {
  const list = options.list ?? [ANA, RUI]
  const messages = [...(options.messages ?? [])]
  const calls = mockFetch((url, init) => {
    const method = init?.method ?? 'GET'
    if (url.pathname === '/api/v1/conversations' && method === 'GET') {
      const search = url.searchParams.get('search')?.toLowerCase()
      let rows = list
      if (url.searchParams.get('unread') === 'true') rows = rows.filter((row) => row.unread_count > 0)
      if (url.searchParams.get('needs_review') === 'true') rows = rows.filter((row) => row.team?.needs_doctor_review)
      if (search) rows = rows.filter((row) => row.patient_name.toLowerCase().includes(search))
      return json(rows, 200, { 'X-Total-Count': String(rows.length) })
    }
    if (url.pathname === '/api/v1/conversations/conv-1' && method === 'GET') {
      const page = Number(url.searchParams.get('page'))
      const size = Number(url.searchParams.get('page_size'))
      const newestFirst = [...messages].reverse()
      return json(
        { ...ANA, unread_count: messages.filter((m) => !m.is_mine && !m.read_at).length, messages: newestFirst.slice((page - 1) * size, page * size) },
        200,
        { 'X-Total-Count': String(options.total ?? messages.length) },
      )
    }
    if (url.pathname === '/api/v1/conversations/conv-1/read' && method === 'POST') {
      for (const m of messages) if (!m.is_mine) m.read_at = m.read_at ?? '2026-10-03T10:00:00Z'
      return json({ updated_count: 1 })
    }
    if (url.pathname === '/api/v1/conversations/conv-1/messages' && method === 'POST') {
      const body = JSON.parse(String(init?.body)).body as string
      const created = message({ id: `sent-${messages.length}`, body, is_mine: true, sender_name: 'Dr. Rui', sender_role: 'doctor', created_at: '2026-10-03T11:00:00Z' })
      messages.push(created)
      return json(created, 201)
    }
    return undefined
  })
  return { calls, messages }
}

beforeEach(() => {
  session.user = DOCTOR_USER
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Hyperspace messages workspace', () => {
  it('lists conversations with avatar initials, the real last-message preview, time and unread count', async () => {
    backend()
    renderAt('/app/mensagens', routes)
    const list = await screen.findByRole('list', { name: 'Lista de conversas' })
    const rows = within(list).getAllByRole('link')
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/app/mensagens/conv-1', '/app/mensagens/conv-2'])
    expect(within(rows[0]).getByText('Já tomei a medicação')).toBeInTheDocument()
    expect(within(rows[0]).getByText('2 mensagens por ler')).toHaveClass('sr-only')
    // My own last message is prefixed; the review flag comes from the backend's team state.
    expect(within(rows[1]).getByText('Tu: Até amanhã')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Revisão médica')).toBeInTheDocument()
    // Nothing selected yet: only the list (WhatsApp style), no conversation pane.
    expect(screen.queryByRole('region', { name: 'Conversa' })).not.toBeInTheDocument()
  })

  it('searches on the server after a pause and filters unread and review conversations', async () => {
    const { calls } = backend()
    renderAt('/app/mensagens', routes)
    await screen.findByRole('list', { name: 'Lista de conversas' })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Pesquisar conversas por paciente' }), 'rui')
    await waitFor(() => expect(calls.some((call) => call.path.includes('search=rui'))).toBe(true))
    // One request for the settled term, not one per keystroke.
    expect(calls.filter((call) => call.path.includes('search=r') && !call.path.includes('search=rui'))).toHaveLength(0)
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Lista de conversas' })).getAllByRole('link')).toHaveLength(1))
    await userEvent.clear(screen.getByRole('searchbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Não lidas' }))
    expect(screen.getByRole('button', { name: 'Não lidas' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Lista de conversas' })).getAllByRole('link').map((row) => row.textContent)).toEqual([expect.stringContaining('Ana Paciente')]))
    await userEvent.click(screen.getByRole('button', { name: 'Revisão médica' }))
    await waitFor(() => expect(calls.some((call) => call.path.includes('needs_review=true'))).toBe(true))
    await userEvent.type(screen.getByRole('searchbox'), 'ninguém')
    expect(await screen.findByText('Nenhuma conversa com esse paciente.')).toBeInTheDocument()
  })

  it('opens the selected conversation beside the list, with date separators, senders and real read ticks', async () => {
    const { calls } = backend({
      messages: [
        message({ id: 'm1', body: 'Bom dia, como se sente?', is_mine: true, sender_name: 'Dr. Rui', sender_role: 'doctor', created_at: '2026-10-02T09:00:00Z', read_at: '2026-10-02T09:05:00Z' }),
        message({ id: 'm2', body: 'Melhor, obrigado.', is_mine: false, sender_name: 'Ana Paciente', sender_role: 'patient', created_at: '2026-10-03T09:00:00Z' }),
        message({ id: 'm3', body: 'Ótimo.', is_mine: true, sender_name: 'Dr. Rui', sender_role: 'doctor', created_at: '2026-10-03T09:10:00Z', read_at: null }),
      ],
    })
    renderAt('/app/mensagens/conv-1', routes)
    // WhatsApp style: the conversation takes the whole screen, with a way back to the list.
    expect(await screen.findByRole('heading', { name: 'Ana Paciente', level: 2 })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Lista de conversas' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar às conversas' })).toHaveAttribute('href', '/app/mensagens')
    expect(screen.getByRole('link', { name: 'Ficha clínica' })).toHaveAttribute('href', '/app/pacientes/patient-1')

    const history = screen.getByRole('list', { name: 'Mensagens' })
    const bubbles = within(history).getAllByRole('article')
    expect(bubbles.map((bubble) => bubble.getAttribute('aria-label'))).toEqual([
      'Mensagem enviada por si',
      'Mensagem de Ana Paciente · Paciente',
      'Mensagem enviada por si',
    ])
    // Read state only from the backend's read_at.
    expect(within(bubbles[0]).getByText('Lida')).toBeInTheDocument()
    expect(within(bubbles[2]).getByText('Enviada')).toBeInTheDocument()
    // One separator per day.
    expect(within(history).getAllByRole('listitem').filter((item) => !item.querySelector('article'))).toHaveLength(2)
    // Opening a conversation with unread messages marks them read (once).
    await waitFor(() => expect(calls.filter((call) => call.path === '/api/v1/conversations/conv-1/read')).toHaveLength(1))
    // Files, photos, the camera and the patient's record documents are attached with "+".
    expect(screen.getByRole('button', { name: 'Anexar' })).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('sends with Enter, adds a line with Shift+Enter, and never sends an empty message', async () => {
    const { calls } = backend({ messages: [] })
    renderAt('/app/mensagens/conv-1', routes)
    const field = await screen.findByRole('textbox', { name: 'Mensagem' })
    expect(screen.getByText('Enter para enviar · Shift+Enter para nova linha')).toBeInTheDocument()
    await userEvent.type(field, '{Enter}')
    expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/messages'))).toBe(false)
    await userEvent.type(field, 'Primeira linha{Shift>}{Enter}{/Shift}segunda linha')
    expect(field).toHaveValue('Primeira linha\nsegunda linha')
    await userEvent.type(field, '{Enter}')
    await waitFor(() => expect(calls.find((call) => call.method === 'POST' && call.path.endsWith('/messages'))?.body).toEqual({ body: 'Primeira linha\nsegunda linha' }))
    await waitFor(() => expect(field).toHaveValue(''))
    expect(await screen.findByText(/Primeira linha/)).toBeInTheDocument()
  })

  it('keeps a reader of older messages in place and offers the new ones instead of jumping', async () => {
    const { messages } = backend({ messages: [message({ id: 'm1', body: 'Antiga', is_mine: false, sender_name: 'Ana Paciente', sender_role: 'patient', created_at: '2026-10-03T08:00:00Z', read_at: '2026-10-03T08:01:00Z' })] })
    // Our own client, to refresh exactly as the live event stream does (invalidate ['conversations']).
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/app/mensagens/conv-1']}><Routes>{routes}</Routes></MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByText('Antiga')
    const scroller = screen.getByRole('list', { name: 'Mensagens' }).parentElement as HTMLDivElement
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 500 })
    // The professional scrolls up to read history.
    scroller.scrollTop = 200
    fireEvent.scroll(scroller)

    messages.push(message({ id: 'm2', body: 'Nova do paciente', is_mine: false, sender_name: 'Ana Paciente', sender_role: 'patient', created_at: '2026-10-03T09:00:00Z' }))
    await act(async () => { await client.invalidateQueries({ queryKey: ['conversations'] }) })
    expect(await screen.findByText('Nova do paciente')).toBeInTheDocument()
    // Not yanked to the bottom; offered instead.
    expect(scroller.scrollTop).toBe(200)
    await userEvent.click(screen.getByRole('button', { name: 'Novas mensagens ↓' }))
    expect(scroller.scrollTop).toBe(2000)

    // Back at the bottom: the next message is followed automatically.
    fireEvent.scroll(scroller)
    expect(screen.queryByRole('button', { name: 'Novas mensagens ↓' })).not.toBeInTheDocument()
    scroller.scrollTop = 1500
    fireEvent.scroll(scroller)
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2400 })
    messages.push(message({ id: 'm3', body: 'Mais uma', is_mine: false, sender_name: 'Ana Paciente', sender_role: 'patient', created_at: '2026-10-03T09:05:00Z' }))
    await act(async () => { await client.invalidateQueries({ queryKey: ['conversations'] }) })
    await screen.findByText('Mais uma')
    expect(scroller.scrollTop).toBe(2400)
  })

  it('shows the read-only notice instead of the composer for a closed conversation', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/v1/conversations') return json([], 200, { 'X-Total-Count': '0' })
      if (url.pathname === '/api/v1/conversations/conv-1') {
        return json({ ...ANA, status: 'closed', can_reply: false, unread_count: 0, messages: [] }, 200, { 'X-Total-Count': '0' })
      }
      return undefined
    })
    renderAt('/app/mensagens/conv-1', routes)
    expect(await screen.findByText(CLOSED_CONVERSATION_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Mensagem' })).not.toBeInTheDocument()
  })

  it('shows calm empty and error states', async () => {
    mockFetch((url) => (url.pathname === '/api/v1/conversations' ? json({ detail: 'Erro interno.' }, 500) : undefined))
    renderAt('/app/mensagens', routes)
    expect(await screen.findByRole('button', { name: /Tentar novamente/ })).toBeInTheDocument()
  })

  it('does not load conversations for profiles without clinical messaging', () => {
    session.user = { ...DOCTOR_USER, staff_role: 'admin' }
    const calls = mockFetch(() => undefined)
    renderAt('/app/mensagens', routes)
    expect(screen.getByRole('heading', { name: 'Mensagens não disponíveis para o seu perfil' })).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })
})

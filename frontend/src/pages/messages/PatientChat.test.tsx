import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConversationPage } from './ConversationPage'
import { MessagesInboxPage } from './MessagesInboxPage'
import { PATIENT_USER, conversation, json, message, mockFetch, renderAt } from './messagesTestUtils'
import type { ConversationPublic, MessagePublic } from '../../types/api'

const session = vi.hoisted(() => ({ user: null as unknown }))
vi.mock('../../hooks/useSession', () => ({ useSession: () => ({ user: session.user }) }))

const routes = (
  <>
    <Route path="/patient/mensagens" element={<MessagesInboxPage />} />
    <Route path="/patient/mensagens/:conversationId" element={<ConversationPage />} />
  </>
)

const today = (hour: number, minute = 0) => {
  const date = new Date()
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}
const yesterday = (hour: number) => {
  const date = new Date()
  date.setDate(date.getDate() - 1)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}

function serveThread(messages: MessagePublic[], overrides: Partial<ConversationPublic> = {}) {
  return mockFetch((url, init) => {
    const method = init?.method ?? 'GET'
    if (url.pathname === '/api/v1/conversations/conv-1' && method === 'GET') {
      return json({ ...conversation(overrides), messages: [...messages].reverse() }, 200, { 'X-Total-Count': String(messages.length) })
    }
    if (url.pathname.endsWith('/read')) return json({ updated_count: 0 })
    return undefined
  })
}

let scrollSpy: ReturnType<typeof vi.fn>
beforeEach(() => {
  session.user = PATIENT_USER
  scrollSpy = vi.fn()
  Element.prototype.scrollIntoView = scrollSpy as unknown as typeof Element.prototype.scrollIntoView
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('patient conversation (chat style)', () => {
  it('separates days, groups a run of messages under one name, and shows ✓ / ✓✓', async () => {
    serveThread([
      message({ id: 'm1', body: 'Bom dia', created_at: yesterday(9) }),
      message({ id: 'm2', body: 'Como se sente?', created_at: yesterday(9) }),
      message({ id: 'm3', body: 'Melhor, obrigado.', sender_name: 'Ana Paciente', sender_role: 'patient', is_mine: true, read_at: today(8), created_at: today(7, 30) }),
      message({ id: 'm4', body: 'Ainda uma dúvida.', sender_name: 'Ana Paciente', sender_role: 'patient', is_mine: true, read_at: null, created_at: today(8, 15) }),
    ])
    renderAt('/patient/mensagens/conv-1', routes)
    const list = await screen.findByRole('list', { name: 'Mensagens' })
    const rows = within(list).getAllByRole('listitem').map((item) => item.textContent ?? '')
    expect(rows[0]).toBe('Ontem')
    expect(rows.indexOf('Hoje')).toBe(3)

    const bubbles = within(list).getAllByRole('article')
    // The team member's name once per run, not on every bubble.
    expect(within(bubbles[0]).getByText('Dr. Rui · Médico(a)')).toBeInTheDocument()
    expect(within(bubbles[1]).queryByText('Dr. Rui · Médico(a)')).not.toBeInTheDocument()
    expect(within(bubbles[2]).getByText('Lida')).toHaveClass('sr-only')
    expect(within(bubbles[3]).getByText('Enviada')).toHaveClass('sr-only')
    expect(within(bubbles[3]).getByText('08:15')).toBeInTheDocument()
  })

  it('has a header with back, name and a ⋮ menu with the conversation state', async () => {
    serveThread([message({ id: 'm1', created_at: today(9) })], { status: 'waiting_for_team' })
    const user = userEvent.setup()
    renderAt('/patient/mensagens/conv-1', routes)
    expect(await screen.findByRole('heading', { level: 1, name: 'Dr. Rui' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar às mensagens' })).toHaveAttribute('href', '/patient/mensagens')
    const more = screen.getByRole('button', { name: 'Mais opções' })
    await user.click(more)
    const panel = screen.getByRole('region', { name: 'Estado da conversa' })
    expect(panel).toHaveTextContent('Enviada à equipa clínica')
    // Patients cannot close a conversation; only the care team can.
    expect(screen.queryByRole('button', { name: /Encerrar/ })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Estado da conversa' })).not.toBeInTheDocument()
    expect(more).toHaveFocus()
  })

  it('scrolls to the newest message and offers a send button with an accessible name', async () => {
    serveThread([message({ id: 'm1', created_at: today(9) })])
    renderAt('/patient/mensagens/conv-1', routes)
    await screen.findByRole('list', { name: 'Mensagens' })
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'end' })
    // Nothing typed yet: the round button records a voice note.
    expect(screen.getByRole('button', { name: 'Gravar mensagem de voz' })).toBeEnabled()
    expect(screen.getByLabelText('Mensagem')).toHaveAttribute('placeholder', 'Escreva uma mensagem')
  })
})

describe('patient conversation list', () => {
  it('shows initials, the relative time and bold unread conversations', async () => {
    mockFetch((url) =>
      url.pathname === '/api/v1/conversations'
        ? json(
            [
              conversation({ id: 'c1', staff_name: 'Rui Costa', unread_count: 3, updated_at: today(9, 5) }),
              conversation({ id: 'c2', staff_name: 'Marta Lima', unread_count: 0, updated_at: yesterday(10) }),
            ],
            200,
            { 'X-Total-Count': '2' },
          )
        : undefined,
    )
    renderAt('/patient/mensagens', routes)
    const unread = await screen.findByRole('link', { name: /Rui Costa/ })
    expect(unread).toHaveTextContent('RC')
    expect(unread).toHaveTextContent('09:05')
    expect(within(unread).getByText('3 mensagens novas')).toHaveClass('font-medium')
    const read = screen.getByRole('link', { name: /Marta Lima/ })
    expect(read).toHaveTextContent('Ontem')
    expect(read).not.toHaveTextContent('mensagens novas')
  })

  it('the ⋮ menu searches the conversation, lists its files and books an appointment', async () => {
    serveThread([
      message({ id: 'm1', body: 'Tenho uma dúvida sobre a medicação.', sender_name: 'Ana Paciente', sender_role: 'patient', is_mine: true, created_at: today(8) }),
      message({ id: 'm2', body: 'Diga.', created_at: today(8, 5) }),
      message({ id: 'm3', body: 'Outra DUVIDA: posso tomar ao jantar?', sender_name: 'Ana Paciente', sender_role: 'patient', is_mine: true, created_at: today(8, 10) }),
      message({ id: 'm4', body: 'Segue o relatório.', created_at: today(9), attachment: { id: 'a1', kind: 'file', filename: 'relatorio.pdf', content_type: 'application/pdf', file_size: 2048, duration_seconds: null } }),
    ])
    const user = userEvent.setup()
    renderAt('/patient/mensagens/conv-1', routes)
    await screen.findByRole('list', { name: 'Mensagens' })

    await user.click(screen.getByRole('button', { name: 'Mais opções' }))
    const menu = screen.getByRole('menu', { name: 'Opções da conversa' })
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Pesquisar', 'Fotografias e ficheiros', 'Marcar consulta'])
    expect(within(menu).getByRole('menuitem', { name: 'Marcar consulta' })).toHaveAttribute('href', '/patient/consultas/marcar')
    expect(within(menu).getByRole('menuitem', { name: 'Pesquisar' })).toHaveFocus()

    // Search ignores case and accents, starts at the newest match and moves with ↑/↓.
    await user.click(within(menu).getByRole('menuitem', { name: 'Pesquisar' }))
    const search = screen.getByRole('search', { name: 'Pesquisar na conversa' })
    await user.type(within(search).getByRole('searchbox'), 'duvida')
    expect(within(search).getByRole('status')).toHaveTextContent('2 de 2')
    const list = screen.getByRole('list', { name: 'Mensagens' })
    expect(Array.from(list.querySelectorAll('mark'), (mark) => mark.textContent)).toEqual(['dúvida', 'DUVIDA'])
    expect(list.querySelector('[aria-current="true"]')).toHaveTextContent('Outra DUVIDA')
    await user.click(within(search).getByRole('button', { name: 'Resultado anterior' }))
    expect(within(search).getByRole('status')).toHaveTextContent('1 de 2')
    expect(list.querySelector('[aria-current="true"]')).toHaveTextContent('Tenho uma dúvida')
    expect(within(search).getByRole('button', { name: 'Resultado anterior' })).toBeDisabled()
    await user.clear(within(search).getByRole('searchbox'))
    await user.type(within(search).getByRole('searchbox'), 'xpto')
    expect(within(search).getByRole('status')).toHaveTextContent('Sem resultados')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    expect(list.querySelector('mark')).toBeNull()

    // Photos and files: what was attached, with a way back to its message.
    await user.click(screen.getByRole('button', { name: 'Mais opções' }))
    await user.click(screen.getByRole('menuitem', { name: 'Fotografias e ficheiros' }))
    const files = screen.getByRole('dialog', { name: 'Fotografias e ficheiros' })
    const group = within(files).getByRole('region', { name: 'Ficheiros e documentos' })
    expect(within(group).getByRole('button', { name: /relatorio\.pdf/ })).toBeInTheDocument()
    scrollSpy.mockClear()
    await user.click(within(group).getByRole('button', { name: 'Ver na conversa' }))
    expect(screen.queryByRole('dialog', { name: 'Fotografias e ficheiros' })).not.toBeInTheDocument()
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'center' })
  })
})

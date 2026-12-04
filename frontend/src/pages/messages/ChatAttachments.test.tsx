import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConversationPage } from './ConversationPage'
import { PATIENT_USER, conversation, json, message, mockFetch, renderAt } from './messagesTestUtils'
import type { MessagePublic } from '../../types/api'

const session = vi.hoisted(() => ({ user: null as unknown }))
vi.mock('../../hooks/useSession', () => ({ useSession: () => ({ user: session.user }) }))

const routes = <Route path="/patient/mensagens/:conversationId" element={<ConversationPage />} />
const sent = (overrides: Partial<MessagePublic>) => message({ id: 'new', is_mine: true, sender_role: 'patient', sender_name: 'Ana Paciente', ...overrides })

function serve(messages: MessagePublic[] = [message({ id: 'm1', created_at: new Date().toISOString() })]) {
  return mockFetch((url, init) => {
    const method = init?.method ?? 'GET'
    if (url.pathname === '/api/v1/conversations/conv-1' && method === 'GET') {
      return json({ ...conversation(), messages }, 200, { 'X-Total-Count': String(messages.length) })
    }
    if (url.pathname.endsWith('/read')) return json({ updated_count: 0 })
    if (url.pathname === '/api/v1/conversations/conv-1/attachments' && method === 'POST') {
      return json(sent({ attachment: { id: 'att-new', kind: 'image', filename: 'x.png', content_type: 'image/png', file_size: 3, duration_seconds: null } }), 201)
    }
    if (url.pathname.startsWith('/api/v1/conversations/conv-1/attachments/')) {
      return new Response(new Blob(['bytes'], { type: 'image/png' }), { status: 200, headers: { 'content-disposition': 'inline; filename="x.png"' } })
    }
    if (url.pathname === '/api/v1/patients/patient-1/documents') {
      return json([{ id: 'doc-1', patient_id: 'patient-1', title: 'Análises de novembro', uploaded_by_name: 'Dr. Rui', original_filename: 'analises.pdf', content_type: 'application/pdf', file_size: 2048, created_at: '2026-11-03T10:00:00Z' }], 200, { 'X-Total-Count': '1' })
    }
    return undefined
  })
}

/** Web Audio as far as the recorder uses it: the microphone's samples arrive through the processor. */
class FakeAudioContext {
  static last: FakeAudioContext | null = null
  sampleRate = 48_000
  state = 'running'
  destination = {}
  processor: { connect: () => void; disconnect: () => void; onaudioprocess: ((event: unknown) => void) | null } | null = null
  close = vi.fn(async () => undefined)
  resume = vi.fn(async () => undefined)
  constructor() { FakeAudioContext.last = this }
  createMediaStreamSource() { return { connect: vi.fn(), disconnect: vi.fn() } }
  createGain() { return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() } }
  createScriptProcessor() {
    this.processor = { connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null }
    return this.processor
  }
  /** `seconds` of sound from the microphone. */
  speak(seconds: number) {
    const samples = new Float32Array(this.sampleRate * seconds).fill(0.25)
    this.processor?.onaudioprocess?.({ inputBuffer: { getChannelData: () => samples } })
  }
}

const track = { stop: vi.fn() }
beforeEach(() => {
  session.user = PATIENT_USER
  Element.prototype.scrollIntoView = vi.fn()
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('AudioContext', FakeAudioContext)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('attachments and voice notes in the chat', () => {
  it('sends a photo with a caption through the + menu', async () => {
    const calls = serve()
    const user = userEvent.setup()
    const { container } = renderAt('/patient/mensagens/conv-1', routes)
    const composer = await screen.findByRole('form', { name: 'Enviar mensagem' })
    await user.click(within(composer).getByRole('button', { name: 'Anexar' }))
    const menu = within(composer).getByRole('menu', { name: 'Anexar' })
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Fotografia ou ficheiro', 'Câmara', 'Documento da ficha'])

    const input = container.querySelector('input[type="file"]:not([capture])') as HTMLInputElement
    await user.upload(input, new File(['png'], 'joelho.png', { type: 'image/png' }))
    expect(within(composer).getByText('joelho.png')).toBeInTheDocument()
    await user.type(within(composer).getByRole('textbox', { name: 'Mensagem' }), 'Está assim')
    await user.click(within(composer).getByRole('button', { name: 'Enviar' }))

    await waitFor(() => expect(calls.some((call) => call.path === '/api/v1/conversations/conv-1/attachments')).toBe(true))
    const upload = calls.find((call) => call.path === '/api/v1/conversations/conv-1/attachments')!.body as Record<string, unknown>
    expect(upload.body).toBe('Está assim')
    expect((upload.file as File).name).toBe('joelho.png')
    await waitFor(() => expect(within(composer).queryByText('joelho.png')).not.toBeInTheDocument())
  })

  it('refuses a file the clinic does not accept, before uploading', async () => {
    const calls = serve()
    const user = userEvent.setup({ applyAccept: false })
    const { container } = renderAt('/patient/mensagens/conv-1', routes)
    const composer = await screen.findByRole('form', { name: 'Enviar mensagem' })
    const input = container.querySelector('input[type="file"]:not([capture])') as HTMLInputElement
    await user.upload(input, new File(['x'], 'notas.txt', { type: 'text/plain' }))
    expect(within(composer).getByRole('alert')).toHaveTextContent('Formato não suportado')
    expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/attachments'))).toBe(false)
  })

  it('attaches a document of the record by reference', async () => {
    const calls = serve()
    const user = userEvent.setup()
    renderAt('/patient/mensagens/conv-1', routes)
    const composer = await screen.findByRole('form', { name: 'Enviar mensagem' })
    await user.click(within(composer).getByRole('button', { name: 'Anexar' }))
    await user.click(within(composer).getByRole('menuitem', { name: 'Documento da ficha' }))
    await user.click(await within(composer).findByRole('button', { name: /Análises de novembro/ }))
    expect(within(composer).getByText('Documento da ficha · 2 KB')).toBeInTheDocument()
    await user.click(within(composer).getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(calls.some((call) => call.path.endsWith('/attachments'))).toBe(true))
    expect(calls.find((call) => call.path.endsWith('/attachments'))!.body).toEqual({ body: '', document_id: 'doc-1' })
  })

  it('records a voice note, lets it be heard, then sends it with its duration', async () => {
    const calls = serve()
    const user = userEvent.setup()
    renderAt('/patient/mensagens/conv-1', routes)
    const composer = await screen.findByRole('form', { name: 'Enviar mensagem' })
    // With nothing typed the round button records; with text it sends.
    await user.click(within(composer).getByRole('button', { name: 'Gravar mensagem de voz' }))
    expect(await within(composer).findByRole('status')).toHaveTextContent('A gravar…')
    act(() => FakeAudioContext.last!.speak(1))
    await user.click(within(composer).getByRole('button', { name: 'Parar a gravação' }))
    expect(track.stop).toHaveBeenCalled() // the microphone is released at once
    expect(FakeAudioContext.last!.close).toHaveBeenCalled()
    expect(within(composer).getByLabelText('Ouvir a gravação antes de enviar')).toBeInTheDocument()
    await user.click(within(composer).getByRole('button', { name: 'Enviar mensagem de voz' }))
    await waitFor(() => expect(calls.some((call) => call.path.endsWith('/attachments'))).toBe(true))
    const upload = calls.find((call) => call.path.endsWith('/attachments'))!.body as Record<string, unknown>
    // WAV, 16 kHz mono 16-bit: plays in every browser and in the desktop app.
    expect((upload.file as File).name).toBe('mensagem-de-voz.wav')
    expect((upload.file as File).type).toBe('audio/wav')
    expect((upload.file as File).size).toBe(44 + 16_000 * 2)
    expect(upload.duration_seconds).toBe('1')
    await waitFor(() => expect(within(composer).getByRole('button', { name: 'Gravar mensagem de voz' })).toBeInTheDocument())
  })

  it('a recording can be thrown away', async () => {
    const calls = serve()
    const user = userEvent.setup()
    renderAt('/patient/mensagens/conv-1', routes)
    const composer = await screen.findByRole('form', { name: 'Enviar mensagem' })
    await user.click(within(composer).getByRole('button', { name: 'Gravar mensagem de voz' }))
    await within(composer).findByRole('status')
    await user.click(within(composer).getByRole('button', { name: 'Apagar a gravação' }))
    expect(within(composer).getByRole('button', { name: 'Gravar mensagem de voz' })).toBeInTheDocument()
    expect(calls.some((call) => call.path.endsWith('/attachments'))).toBe(false)
  })

  it('keeps the mic and explains when this device cannot record', async () => {
    vi.stubGlobal('AudioContext', undefined)
    serve()
    const user = userEvent.setup()
    renderAt('/patient/mensagens/conv-1', routes)
    const composer = await screen.findByRole('form', { name: 'Enviar mensagem' })
    await user.click(within(composer).getByRole('button', { name: 'Gravar mensagem de voz' }))
    expect(within(composer).getByRole('alert')).toHaveTextContent('Este dispositivo não permite gravar mensagens de voz aqui.')
  })

  it('offers the file when a voice note cannot be played on this device', async () => {
    serve([
      message({ id: 'm2', body: '', created_at: new Date().toISOString(), attachment: { id: 'a-voice', kind: 'audio', filename: 'mensagem-de-voz.webm', content_type: 'audio/webm', file_size: 10, duration_seconds: 75 } }),
    ])
    renderAt('/patient/mensagens/conv-1', routes)
    const list = await screen.findByRole('list', { name: 'Mensagens' })
    fireEvent.error(await within(list).findByLabelText('Mensagem de voz, 1:15'))
    expect(within(list).getByText('Não é possível ouvir aqui.')).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: 'Transferir' })).toBeInTheDocument()
  })

  it('shows photos, voice notes and files inside the bubbles', async () => {
    serve([
      message({ id: 'm3', body: '', created_at: new Date().toISOString(), attachment: { id: 'a-file', kind: 'file', filename: 'relatorio.pdf', content_type: 'application/pdf', file_size: 4096, duration_seconds: null } }),
      message({ id: 'm2', body: '', created_at: new Date().toISOString(), attachment: { id: 'a-voice', kind: 'audio', filename: 'mensagem-de-voz.webm', content_type: 'audio/webm', file_size: 10, duration_seconds: 75 } }),
      message({ id: 'm1', body: 'Veja a imagem', created_at: new Date().toISOString(), attachment: { id: 'a-photo', kind: 'image', filename: 'rx.png', content_type: 'image/png', file_size: 10, duration_seconds: null } }),
    ])
    renderAt('/patient/mensagens/conv-1', routes)
    const list = await screen.findByRole('list', { name: 'Mensagens' })
    expect(await within(list).findByRole('img', { name: 'Fotografia: rx.png' })).toHaveAttribute('src', 'blob:preview')
    expect(within(list).getByText('Veja a imagem')).toBeInTheDocument()
    expect(await within(list).findByLabelText('Mensagem de voz, 1:15')).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: /relatorio\.pdf/ })).toHaveTextContent('4 KB')
  })
})

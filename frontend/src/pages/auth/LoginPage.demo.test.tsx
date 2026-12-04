import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/apiClient'
import { authService } from '../../services/auth'
import { localDemo } from '../../services/localDemo'
import type { UserPublic } from '../../types/api'

// The real useLocalDemoMode hook runs; only the HTTP services are mocked.
vi.mock('../../services/auth')
vi.mock('../../services/localDemo', () => ({ localDemo: { status: vi.fn(), select: vi.fn() } }))

const CARDS = [
  { name: 'Dr. Miguel Santos', label: 'Médico · Hyperspace', profile: 'doctor', role: 'staff', home: 'Hyperspace (/app)' },
  { name: 'Ana Ferreira', label: 'Paciente · MyChart', profile: 'patient', role: 'patient', home: 'MyChart (/patient)' },
  { name: 'Sofia Costa', label: 'Administradora · Administração', profile: 'admin', role: 'clinic_admin', home: 'Hyperspace (/app)' },
] as const

async function renderLogin() {
  // Imported after any env stub so the module-level DEV check sees it.
  const { LoginPage } = await import('./LoginPage')
  vi.mocked(authService.me).mockRejectedValue(new ApiError(401, 'unauthorized'))
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app" element={<div>Hyperspace (/app)</div>} />
          <Route path="/patient" element={<div>MyChart (/patient)</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function expectPasswordForm() {
  expect(screen.getByRole('heading', { name: 'Iniciar sessão' })).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
  expect(screen.getByLabelText('Palavra-passe')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
}

function expectNoCards() {
  expect(screen.queryByText('MODO DEMO LOCAL')).not.toBeInTheDocument()
  for (const card of CARDS) expect(screen.queryByText(card.name)).not.toBeInTheDocument()
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  vi.clearAllMocks()
})

describe('LoginPage — local DEMO profiles', () => {
  it('shows the three DEMO cards in a dev build when the backend reports enabled', async () => {
    vi.mocked(localDemo.status).mockResolvedValue({ enabled: true })
    await renderLogin()
    expect(await screen.findByText('MODO DEMO LOCAL')).toBeInTheDocument()
    for (const card of CARDS) {
      expect(screen.getByText(card.name)).toBeInTheDocument()
      expect(screen.getByText(card.label)).toBeInTheDocument()
    }
    expect(screen.queryByLabelText('Palavra-passe')).not.toBeInTheDocument()
  })

  it.each(CARDS)('the $name card selects only the "$profile" profile and opens $home', async (card) => {
    vi.mocked(localDemo.status).mockResolvedValue({ enabled: true })
    vi.mocked(localDemo.select).mockResolvedValue({ id: 'u', email: 'x@demo.example.com', full_name: card.name, role: card.role } as UserPublic)
    await renderLogin()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(card.name) }))
    expect(localDemo.select).toHaveBeenCalledTimes(1)
    expect(vi.mocked(localDemo.select).mock.calls[0][0]).toBe(card.profile)
    expect(await screen.findByText(card.home)).toBeInTheDocument()
  })

  it('keeps the normal password form when the backend reports the switch off', async () => {
    vi.mocked(localDemo.status).mockResolvedValue({ enabled: false })
    await renderLogin()
    await waitFor(expectPasswordForm)
    expectNoCards()
  })

  it('keeps the normal password form when the DEMO endpoint is absent (404)', async () => {
    vi.mocked(localDemo.status).mockRejectedValue(new ApiError(404, 'Not Found'))
    await renderLogin()
    await waitFor(expectPasswordForm, { timeout: 4000 })
    expectNoCards()
  })

  it('never asks the backend nor shows the cards outside a dev build', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(localDemo.status).mockResolvedValue({ enabled: true })
    await renderLogin()
    await waitFor(expectPasswordForm)
    expectNoCards()
    expect(localDemo.status).not.toHaveBeenCalled()
  })
})

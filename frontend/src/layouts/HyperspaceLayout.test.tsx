import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ApiError, SESSION_LOCKED_EVENT } from '../lib/apiClient'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppLayout } from './AppLayout'
import { appointmentsService } from '../services/appointments'
import { authService } from '../services/auth'
import { clinicsService } from '../services/clinics'
import { notificationsService } from '../services/notifications'
import { patientsService } from '../services/patients'
import type { StaffRole, UserPublic } from '../types/api'

vi.mock('../services/auth')
vi.mock('../services/patients')
vi.mock('../services/appointments')
vi.mock('../services/notifications')
vi.mock('../services/clinics')
vi.mock('../hooks/useAuthMutations', () => ({
  useLogout: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
}))

function Where() {
  const location = useLocation()
  return <p data-testid="where">{`${location.pathname}${location.search}`}</p>
}

function renderAs(role: UserPublic['role'], staffRole: StaffRole | null = null, id = 'u1') {
  vi.mocked(authService.me).mockResolvedValue({
    id, email: 'p@x.pt', full_name: 'Dr. Miguel Santos', role, clinic_id: 'c1', staff_role: staffRole, patient_id: null,
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Where />} />
            <Route path="*" element={<Where />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  vi.mocked(notificationsService.unreadCount).mockResolvedValue({ count: 3 })
  vi.mocked(clinicsService.get).mockResolvedValue({ id: 'c1', name: 'Clínica DEMO myVita' } as never)
  vi.mocked(patientsService.search).mockResolvedValue({ items: [{ id: 'p1', clinic_id: 'c1', full_name: 'Ana Ferreira', is_active: true }], total: 1 })
  vi.mocked(appointmentsService.search).mockResolvedValue([
    { view: 'staff', id: 'a1', clinic_id: 'c1', patient_id: 'p1', staff_id: 's1', scheduled_at: '2026-11-13T09:00:00Z', duration_minutes: 30, status: 'scheduled', reason: null, patient_name: 'Ana Ferreira', staff_name: 'Dr. Miguel Santos' },
  ])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Hyperspace shell', () => {
  it('shows the active clinic, the unread notifications and the profile in the account menu', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'doctor')
    expect(await screen.findByText('Clínica DEMO myVita')).toBeInTheDocument()
    expect(await within(screen.getByRole('banner')).findByRole('link', { name: 'Notificações, 3 por ler' })).toHaveAttribute('href', '/app/notificacoes')
    await user.click(screen.getByRole('button', { name: 'Menu da conta' }))
    expect(screen.getByText('Médico')).toBeInTheDocument()
  })

  it('collapses the sidebar and remembers the choice per account only', async () => {
    const user = userEvent.setup()
    const first = renderAs('staff', 'doctor', 'doctor-1')
    const toggle = await screen.findByRole('button', { name: 'Recolher barra lateral' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Expandir barra lateral' })).toHaveAttribute('aria-expanded', 'false')
    expect(window.localStorage.getItem('myvita.hyperspace.sidebar.doctor-1')).toBe('collapsed')
    first.unmount()

    renderAs('staff', 'doctor', 'doctor-1')
    expect(await screen.findByRole('button', { name: 'Expandir barra lateral' })).toBeInTheDocument()
    screen.getByRole('button', { name: 'Expandir barra lateral' })
    // Another account on the same device keeps its own (default) layout.
    document.body.innerHTML = ''
    renderAs('staff', 'nurse', 'nurse-1')
    expect(await screen.findByRole('button', { name: 'Recolher barra lateral' })).toBeInTheDocument()
  })

  it('opens the global search with Ctrl+K and closes it with Escape, returning focus', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'doctor')
    const trigger = await screen.findByRole('button', { name: /Pesquisar/ })
    await user.keyboard('{Control>}k{/Control}')
    const dialog = screen.getByRole('dialog', { name: 'Pesquisa global' })
    expect(within(dialog).getByRole('combobox')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Pesquisa global' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('finds sections locally and patients/appointments on the server after a pause, then opens the chart', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'doctor')
    await user.click(await screen.findByRole('button', { name: /Pesquisar/ }))
    const input = screen.getByRole('combobox')
    await user.type(input, 'a')
    // One letter: no server request, a hint instead.
    expect(patientsService.search).not.toHaveBeenCalled()
    expect(screen.getByText(/pelo menos 2 letras/)).toBeInTheDocument()
    await user.type(input, 'na')
    expect(await screen.findByRole('option', { name: /Ana Ferreira, Pacientes/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Ana Ferreira, Consultas/ })).toBeInTheDocument()
    expect(patientsService.search).toHaveBeenCalledTimes(1)
    expect(vi.mocked(patientsService.search).mock.calls[0].slice(0, 3)).toEqual(['ana', 1, 8])
    // First result is active; Enter opens the clinical chart for a doctor.
    expect(screen.getByRole('option', { name: /Ana Ferreira, Pacientes/ })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/pacientes/p1'))
    expect(screen.queryByRole('dialog', { name: 'Pesquisa global' })).not.toBeInTheDocument()
  })

  it('moves through results with the arrow keys and matches sections without accents', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'doctor')
    await user.click(await screen.findByRole('button', { name: /Pesquisar/ }))
    await user.type(screen.getByRole('combobox'), 'notificacoes')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)) })
    const section = await screen.findByRole('option', { name: /Notificações, Secções/ })
    await user.keyboard('{ArrowDown}{ArrowUp}')
    await user.click(section)
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/notificacoes'))
  })

  it('sends reception to the patient directory instead of the clinical chart', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'admin')
    await user.click(await screen.findByRole('button', { name: /Pesquisar/ }))
    await user.type(screen.getByRole('combobox'), 'ana')
    await user.click(await screen.findByRole('option', { name: /Ana Ferreira, Pacientes/ }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/pacientes?search=Ana%20Ferreira'))
  })

  it('does not query patients for profiles the backend gives no directory (physiotherapist)', async () => {
    const user = userEvent.setup()
    renderAs('staff', 'physiotherapist')
    await user.click(await screen.findByRole('button', { name: /Pesquisar/ }))
    await user.type(screen.getByRole('combobox'), 'ana')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)) })
    expect(patientsService.search).not.toHaveBeenCalled()
    expect(appointmentsService.search).not.toHaveBeenCalled()
  })

  it('shows reception its own sections (agendas, no clinical messaging)', async () => {
    renderAs('staff', 'admin')
    const nav = (await screen.findAllByRole('navigation', { name: 'Navegação principal' }))[0]
    const labels = within(nav).getAllByRole('link').map((link) => link.textContent)
    expect(labels).toEqual(expect.arrayContaining(['Início', 'Agendas', 'Consultas', 'Pacientes', 'Notificações']))
    expect(labels.join(' ')).not.toContain('Mensagens')
    expect(document.title).toBe('Receção · myVita')
  })

  describe('session lock', () => {
    it('locks from the account menu: the workspace is unmounted and unlocking needs the password', async () => {
      const user = userEvent.setup()
      vi.mocked(authService.lock).mockResolvedValue(undefined)
      vi.mocked(authService.unlock).mockRejectedValueOnce(new ApiError(403, 'Palavra-passe incorreta.', { detail: 'Palavra-passe incorreta.' }))
      renderAs('staff', 'doctor')
      await user.click(await screen.findByRole('button', { name: 'Menu da conta' }))
      await user.click(screen.getByRole('button', { name: 'Bloquear sessão' }))
      expect(await screen.findByRole('heading', { name: 'Sessão bloqueada' })).toBeInTheDocument()
      expect(authService.lock).toHaveBeenCalled()
      // Nothing of the workspace remains behind the lock screen.
      expect(screen.queryByTestId('where')).not.toBeInTheDocument()
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
      expect(screen.queryByText('Clínica DEMO myVita')).not.toBeInTheDocument()

      await user.type(screen.getByLabelText('Palavra-passe'), 'errada')
      await user.click(screen.getByRole('button', { name: 'Desbloquear' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Palavra-passe incorreta.')
      expect(screen.getByRole('heading', { name: 'Sessão bloqueada' })).toBeInTheDocument()

      vi.mocked(authService.unlock).mockResolvedValue({ id: 'u1', email: 'p@x.pt', full_name: 'Dr. Miguel Santos', role: 'staff', clinic_id: 'c1', staff_role: 'doctor', patient_id: null, session_locked: false })
      await user.type(screen.getByLabelText('Palavra-passe'), 'certa')
      await user.click(screen.getByRole('button', { name: 'Desbloquear' }))
      expect(await screen.findByTestId('where')).toBeInTheDocument()
      // The server lock is (re)asserted before every unlock attempt.
      expect(vi.mocked(authService.lock).mock.calls.length).toBeGreaterThanOrEqual(3)
    })

    it('shows the lock screen when the server reports the session is locked', async () => {
      renderAs('staff', 'doctor')
      await screen.findByTestId('where')
      act(() => { window.dispatchEvent(new CustomEvent(SESSION_LOCKED_EVENT)) })
      expect(await screen.findByRole('heading', { name: 'Sessão bloqueada' })).toBeInTheDocument()
      expect(screen.queryByTestId('where')).not.toBeInTheDocument()
    })

    it('starts locked when the session probe says so (reload while locked)', async () => {
      vi.mocked(authService.me).mockResolvedValue({ id: 'u1', email: 'p@x.pt', full_name: 'Dr. Miguel Santos', role: 'staff', clinic_id: 'c1', staff_role: 'doctor', patient_id: null, session_locked: true })
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={['/app']}>
            <Routes><Route path="/app" element={<AppLayout />}><Route index element={<Where />} /></Route></Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      )
      expect(await screen.findByRole('heading', { name: 'Sessão bloqueada' })).toBeInTheDocument()
      expect(screen.queryByTestId('where')).not.toBeInTheDocument()
    })

    it("locks after the clinic's inactivity limit and resets the timer on input", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.mocked(authService.lock).mockResolvedValue(undefined)
      vi.mocked(authService.me).mockResolvedValue({ id: 'u1', email: 'p@x.pt', full_name: 'Dr. Miguel Santos', role: 'staff', clinic_id: 'c1', staff_role: 'doctor', patient_id: null, idle_lock_minutes: 1 })
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={['/app']}>
            <Routes><Route path="/app" element={<AppLayout />}><Route index element={<Where />} /></Route></Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      )
      await screen.findByTestId('where')
      await act(async () => { await vi.advanceTimersByTimeAsync(50_000) })
      act(() => { window.dispatchEvent(new Event('keydown')) }) // activity: the minute starts again
      await act(async () => { await vi.advanceTimersByTimeAsync(50_000) })
      expect(screen.getByTestId('where')).toBeInTheDocument()
      await act(async () => { await vi.advanceTimersByTimeAsync(11_000) })
      expect(screen.getByRole('heading', { name: 'Sessão bloqueada' })).toBeInTheDocument()
      expect(authService.lock).toHaveBeenCalledTimes(1)
    })
  })
})

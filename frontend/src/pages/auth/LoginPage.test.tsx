import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LoginPage } from './LoginPage'
import { ApiError } from '../../lib/apiClient'
import { safePostLoginPath } from '../../lib/navigation'
import { authService } from '../../services/auth'

vi.mock('../../services/auth')
vi.mock('../../hooks/useLocalDemoMode', () => ({ useLocalDemoMode: () => false, useLocalDemoStatus: () => ({ isError: false }) }))

function renderLoginPage() {
  vi.mocked(authService.me).mockRejectedValue(new ApiError(401, 'unauthorized'))
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app" element={<div>Área autenticada</div>} />
          <Route path="/patient" element={<div>Área do paciente</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...rendered, queryClient }
}

describe('LoginPage', () => {
  it('renders login without public clinic or patient registration options', () => {
    renderLoginPage()
    expect(screen.getByRole('heading', { name: 'Iniciar sessão' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Palavra-passe')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByText(/registo como clínica/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/registo como paciente/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /regist/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /cria a conta/i })).not.toBeInTheDocument()
  })

  it('only accepts internal protected routes as post-login destinations', () => {
    expect(safePostLoginPath({ from: '/app/pacientes?tab=ativos' }, 'staff')).toBe('/app/pacientes?tab=ativos')
    expect(safePostLoginPath({ from: '/patient/perfil' }, 'patient')).toBe('/patient/perfil')
    expect(safePostLoginPath({ from: '/app/pacientes' }, 'patient')).toBe('/patient')
    expect(safePostLoginPath({ from: '/patient/saude' }, 'clinic_admin')).toBe('/app')
    expect(safePostLoginPath({ from: '//evil.example/phishing' }, 'patient')).toBe('/patient')
    expect(safePostLoginPath({ from: 'https://evil.example/phishing' }, 'staff')).toBe('/app')
    expect(safePostLoginPath({ from: '/login' }, 'staff')).toBe('/app')
    expect(safePostLoginPath({ from: '/app\\evil.example' }, 'staff')).toBe('/app')
  })

  it('shows validation errors for an empty/invalid form without calling the API', async () => {
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Introduz um email válido.')).toBeInTheDocument()
    expect(authService.login).not.toHaveBeenCalled()
  })

  it('submits valid credentials and shows the backend error on failure', async () => {
    vi.mocked(authService.login).mockRejectedValue(
      new ApiError(401, 'Email ou palavra-passe incorretos.', { detail: 'Email ou palavra-passe incorretos.' }),
    )
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText('Email'), 'ana@example.com')
    await user.type(screen.getByLabelText('Palavra-passe'), 'senha-errada')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(authService.login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'senha-errada' })
    expect(await screen.findByText('Email ou palavra-passe incorretos.')).toBeInTheDocument()
  })

  it('redirects a patient to /patient after a successful login', async () => {
    vi.mocked(authService.login).mockResolvedValue({
      id: '1',
      email: 'ana@example.com',
      full_name: 'Ana',
      role: 'patient',
      clinic_id: 'c1',
      staff_role: null,
      patient_id: 'p1',
    })
    const user = userEvent.setup()
    const { queryClient } = renderLoginPage()
    queryClient.setQueryData(['patients'], [{ id: 'previous-tenant-patient' }])

    await user.type(screen.getByLabelText('Email'), 'ana@example.com')
    await user.type(screen.getByLabelText('Palavra-passe'), 'senha-correta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => expect(screen.getByText('Área do paciente')).toBeInTheDocument())
    expect(queryClient.getQueryData(['patients'])).toBeUndefined()
  })

  it('asks for the second factor when login answers with an MFA challenge', async () => {
    vi.mocked(authService.login).mockResolvedValue({ mfa_required: true })
    vi.mocked(authService.verifyMfa).mockResolvedValue({
      id: '2',
      email: 'medica@example.com',
      full_name: 'Médica',
      role: 'staff',
      clinic_id: 'c1',
      staff_role: 'doctor',
      patient_id: null,
      pending_action: null,
    })
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText('Email'), 'medica@example.com')
    await user.type(screen.getByLabelText('Palavra-passe'), 'senha-correta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    // No session yet: still on the login flow, now asking for the code.
    const codeField = await screen.findByLabelText('Código de verificação')
    expect(screen.queryByText('Área autenticada')).not.toBeInTheDocument()
    await user.type(codeField, '123456')
    await user.click(screen.getByRole('button', { name: 'Verificar' }))

    expect(authService.verifyMfa).toHaveBeenCalledWith('123456')
    await waitFor(() => expect(screen.getByText('Área autenticada')).toBeInTheDocument())
  })

  it('shows the backend error for a wrong second-factor code and stays on the code step', async () => {
    vi.mocked(authService.login).mockResolvedValue({ mfa_required: true })
    vi.mocked(authService.verifyMfa).mockRejectedValue(
      new ApiError(401, 'Código de verificação inválido.', { detail: 'Código de verificação inválido.' }),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'medica@example.com')
    await user.type(screen.getByLabelText('Palavra-passe'), 'senha-correta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await user.type(await screen.findByLabelText('Código de verificação'), '000000')
    await user.click(screen.getByRole('button', { name: 'Verificar' }))

    expect(await screen.findByText('Código de verificação inválido.')).toBeInTheDocument()
    expect(screen.getByLabelText('Código de verificação')).toBeInTheDocument()
  })

  it('offers the access recovery page', async () => {
    renderLoginPage()
    expect(await screen.findByRole('link', { name: 'Esqueceste-te da palavra-passe?' })).toHaveAttribute(
      'href',
      '/recuperar-acesso',
    )
  })
})

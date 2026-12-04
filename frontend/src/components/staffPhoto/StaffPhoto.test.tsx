import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UserMenu } from '../UserMenu'
import { StaffPhotoSection } from './StaffPhotoSection'

const h = vi.hoisted(() => ({
  mine: null as unknown,
  remove: vi.fn(),
  role: 'staff' as 'staff' | 'patient',
}))

vi.mock('../../hooks/useStaffPhoto', () => ({
  useMyStaffPhoto: (enabled = true) => ({ data: enabled ? h.mine : undefined, isLoading: false, isError: false }),
  useUploadStaffPhoto: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveStaffPhoto: () => ({ mutate: h.remove, isPending: false }),
}))
vi.mock('../../hooks/usePatientPhoto', () => ({
  useMyPhoto: () => ({ data: undefined }),
}))
vi.mock('../../hooks/useSession', () => ({
  useSession: () => ({ user: { id: 'u1', full_name: 'Miguel Santos', role: h.role } }),
}))

const REQUIREMENTS = ['A cores.']

beforeEach(() => {
  h.mine = { photo: null, requirements: REQUIREMENTS }
  h.remove.mockReset()
  h.role = 'staff'
})

describe('Foto de perfil (profissional)', () => {
  it('offers camera and gallery and shows initials without a photo', () => {
    render(<StaffPhotoSection name="Miguel Santos" />)
    const section = screen.getByRole('region', { name: 'Foto de perfil' })
    expect(within(section).getByRole('button', { name: 'Tirar foto' })).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: 'Escolher da galeria' })).toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument()
    expect(within(section).getByText('MS')).toBeInTheDocument()
  })

  it('shows the photo at once (no approval) and lets the professional remove it', async () => {
    h.mine = { photo: { id: 'sp1', created_at: '2026-12-01T10:00:00Z' }, requirements: REQUIREMENTS }
    const { container } = render(<StaffPhotoSection name="Miguel Santos" />)
    expect(container.querySelector('img')).toHaveAttribute('src', '/api/v1/staff-photos/sp1/image')
    expect(screen.queryByText(/Pendente/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remover foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remover' }))
    expect(h.remove).toHaveBeenCalledWith('sp1', expect.anything())
  })
})

describe('avatar in the header', () => {
  function renderMenu() {
    return render(
      <MemoryRouter>
        <UserMenu name="Miguel Santos" areaLabel="Médico" account={{ profile: '/app/perfil', security: '/app/seguranca' }} onLogout={vi.fn()} logoutLabel="Sair" logoutPending={false} />
      </MemoryRouter>,
    )
  }

  it("is a link to the profile showing the professional's photo", () => {
    h.mine = { photo: { id: 'sp1', created_at: '2026-12-01T10:00:00Z' }, requirements: REQUIREMENTS }
    renderMenu()
    const avatar = screen.getByRole('link', { name: 'O meu perfil' })
    expect(avatar).toHaveAttribute('href', '/app/perfil')
    expect(avatar.querySelector('img')).toHaveAttribute('src', '/api/v1/staff-photos/sp1/image')
  })

  it('keeps the account menu on the button next to it', async () => {
    renderMenu()
    const menu = screen.getByRole('button', { name: 'Menu da conta' })
    await userEvent.click(menu)
    expect(menu).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Segurança' })).toHaveAttribute('href', '/app/seguranca')
  })
})

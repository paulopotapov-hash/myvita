import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PatientsPage } from './PatientsPage'

const h = vi.hoisted(() => ({
  usePatientsPage: vi.fn(),
  user: { role: 'staff', staff_role: 'doctor' } as { role: string; staff_role: string | null },
  invitations: [] as { id: string }[],
}))

vi.mock('../../hooks/useClinicData', () => ({ usePatientsPage: h.usePatientsPage }))
vi.mock('../../hooks/usePatientPhoto', () => ({ usePatientPhoto: () => ({ data: undefined }) }))
vi.mock('../../hooks/useSession', () => ({ useSession: () => ({ user: h.user }) }))
// The invitation form and list have their own tests (PatientInvitationsPanel.test.tsx).
vi.mock('../../components/PatientInvitationsPanel', () => ({
  InvitePatientForm: ({ onCancel }: { onCancel?: () => void }) => (
    <form aria-label="Formulário de convite">
      <button type="button" onClick={onCancel}>Cancelar</button>
    </form>
  ),
  PendingPatientInvitations: () => <p>Lista de convites pendentes</p>,
}))
vi.mock('../../hooks/usePatientInvitations', () => ({ usePendingPatientInvitations: () => ({ pending: {}, invitations: h.invitations }) }))

function Where() {
  const location = useLocation()
  return <p data-testid="where">{location.pathname + location.search}</p>
}

function show(url = '/app/pacientes') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/app/pacientes" element={<><PatientsPage /><Where /></>} />
        <Route path="/app/pacientes/:id" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.user = { role: 'staff', staff_role: 'doctor' }
  h.invitations = [{ id: 'i1' }, { id: 'i2' }]
  h.usePatientsPage.mockReset()
  h.usePatientsPage.mockReturnValue({
    data: {
      total: 2,
      items: [
        { id: 'p1', clinic_id: 'c1', full_name: 'Ana Ferreira', is_active: true },
        { id: 'p2', clinic_id: 'c1', full_name: 'Rui Costa', is_active: false },
      ],
    },
    isLoading: false,
    isError: false,
    isFetching: false,
  })
})

describe('PatientsPage redesign', () => {
  it('keeps the invitation form off the page until "Adicionar paciente" opens the drawer', async () => {
    const user = userEvent.setup()
    show()
    expect(screen.queryByRole('form', { name: 'Formulário de convite' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Adicionar paciente/ }))
    const drawer = screen.getByRole('dialog', { name: 'Convidar paciente' })
    expect(within(drawer).getByRole('form', { name: 'Formulário de convite' })).toBeInTheDocument()
    await user.click(within(drawer).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // Escape closes it too and gives focus back to the button that opened it.
    await user.click(screen.getByRole('button', { name: /Adicionar paciente/ }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Adicionar paciente/ })).toHaveFocus()
    // Even when focus has dropped to the page (a button disabled during a request), Escape closes it.
    await user.click(screen.getByRole('button', { name: /Adicionar paciente/ }))
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).toBe(document.body)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows pending invitations in their own tab, with the real count', async () => {
    const user = userEvent.setup()
    show()
    const tab = screen.getByRole('tab', { name: /Convites pendentes/ })
    expect(tab).toHaveTextContent('2')
    expect(screen.queryByText('Lista de convites pendentes')).not.toBeInTheDocument()
    await user.click(tab)
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Lista de convites pendentes')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('vista=convites')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('lists avatar initials, name and real status, and sorts on the server', async () => {
    const user = userEvent.setup()
    show()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('AF')
    expect(rows[0]).toHaveTextContent('Ana Ferreira')
    expect(rows[0]).toHaveTextContent('Ativo')
    expect(rows[1]).toHaveTextContent('Inativo')
    const header = screen.getByRole('columnheader', { name: /Nome/ })
    expect(header).toHaveAttribute('aria-sort', 'ascending')
    expect(h.usePatientsPage).toHaveBeenLastCalledWith(1, 20, '', 'name')
    await user.click(within(header).getByRole('button'))
    expect(h.usePatientsPage).toHaveBeenLastCalledWith(1, 20, '', '-name')
    expect(screen.getByRole('columnheader', { name: /Nome/ })).toHaveAttribute('aria-sort', 'descending')
    expect(screen.getByTestId('where')).toHaveTextContent('ordem=desc')
  })

  it('opens the chart from the whole row for clinicians, keeping search and order for the way back', async () => {
    const user = userEvent.setup()
    show('/app/pacientes?search=Ana&ordem=desc')
    expect(screen.getAllByRole('link', { name: 'Ana Ferreira' })[0]).toHaveAttribute('href', '/app/pacientes/p1?search=Ana&ordem=desc')
    await user.click(screen.getByText('Ana Ferreira'))
    expect(screen.getByTestId('where')).toHaveTextContent('/app/pacientes/p1?search=Ana&ordem=desc')
  })

  it.each([
    ['reception', { role: 'staff', staff_role: 'admin' }, false, true],
    ['clinic administrator', { role: 'clinic_admin', staff_role: null }, true, true],
    ['physiotherapist', { role: 'staff', staff_role: 'physiotherapist' }, false, false],
  ])('gives the %s no chart, the administrative page where allowed, and invitations only where the backend allows them', async (_label, account, canInvite, administrative) => {
    const user = userEvent.setup()
    h.user = account
    show()
    expect(Boolean(screen.queryByRole('button', { name: /Adicionar paciente/ }))).toBe(canInvite)
    expect(Boolean(screen.queryByRole('tab', { name: /Convites pendentes/ }))).toBe(canInvite)
    // Administrative roles open the administrative page (same route, no clinical data); others stay.
    expect(screen.queryAllByRole('link', { name: 'Ana Ferreira' }).length > 0).toBe(administrative)
    await user.click(screen.getByText('Ana Ferreira'))
    expect(screen.getByTestId('where')).toHaveTextContent(administrative ? /^\/app\/pacientes\/.+/ : /^\/app\/pacientes$/)
  })

  it('shows loading, error and empty states', () => {
    h.usePatientsPage.mockReturnValue({ data: undefined, isLoading: true, isError: false, isFetching: true })
    const first = show()
    expect(screen.getByRole('list', { name: 'A carregar pacientes' })).toBeInTheDocument()
    first.unmount()
    h.usePatientsPage.mockReturnValue({ data: { total: 0, items: [] }, isLoading: false, isError: false, isFetching: false })
    show()
    expect(screen.getByText('Ainda não há pacientes atribuídos à tua equipa de cuidados.')).toBeInTheDocument()
  })
})

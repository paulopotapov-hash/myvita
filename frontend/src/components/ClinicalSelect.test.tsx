import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ClinicalSelect } from './ClinicalSelect'

const options = [
  { value: 'ana', label: 'Ana' },
  { value: 'bruno', label: 'Bruno', disabled: true },
  { value: 'carla', label: 'Carla' },
]

function Example() {
  const [value, setValue] = useState('ana')
  return <><ClinicalSelect label="Profissional" value={value} onValueChange={setValue} options={options} /><button>Seguinte campo</button></>
}

describe('ClinicalSelect', () => {
  it('focuses the field when WebKit does not focus a button on pointer click', async () => {
    const user = userEvent.setup()
    render(<Example />)
    const field = screen.getByRole('combobox')
    // fireEvent does not perform the browser's automatic pointer-focus step.
    fireEvent.click(field)
    expect(field).toHaveFocus()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(field).toHaveTextContent('Carla')
  })

  it('uses an HTML listbox, skips disabled options and commits only on Enter', async () => {
    const user = userEvent.setup()
    const { container } = render(<Example />)
    const field = screen.getByRole('combobox', { name: 'Profissional' })
    expect(container.querySelector('select')).toBeNull()
    await user.tab()
    expect(field).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(field).toHaveTextContent('Ana')
    expect(screen.getByRole('option', { name: 'Ana' })).toHaveAttribute('aria-selected', 'true')
    const activeId = field.getAttribute('aria-activedescendant')!
    expect(document.getElementById(activeId)).toHaveTextContent('Carla')
    expect(screen.getByRole('option', { name: 'Bruno' })).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Enter}')
    expect(field).toHaveTextContent('Carla')
    expect(field).toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('closes with Escape and Tab without changing the selected value or trapping focus', async () => {
    const user = userEvent.setup()
    render(<Example />)
    const field = screen.getByRole('combobox')
    await user.click(field)
    await user.keyboard('{End}{Escape}')
    expect(field).toHaveTextContent('Ana')
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{ArrowDown}{Tab}')
    expect(screen.getByRole('button', { name: 'Seguinte campo' })).toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('supports typeahead and Home/End navigation', async () => {
    const user = userEvent.setup()
    render(<Example />)
    await user.tab()
    await user.keyboard('car{Enter}')
    expect(screen.getByRole('combobox')).toHaveTextContent('Carla')
    await user.keyboard('{Home}{Enter}')
    expect(screen.getByRole('combobox')).toHaveTextContent('Ana')
  })

  it('announces validation errors and keeps disabled fields closed', async () => {
    const user = userEvent.setup()
    render(<ClinicalSelect label="Profissional" value="" options={options} onValueChange={vi.fn()} error="Escolhe um profissional." disabled />)
    const field = screen.getByRole('combobox')
    expect(field).toHaveAccessibleDescription('Escolhe um profissional.')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    await user.click(field)
    expect(field).toHaveAttribute('aria-expanded', 'false')
  })

  it('handles empty search results, selection, clearing and outside clicks', async () => {
    function Search() {
      const [value, setValue] = useState('')
      const [search, setSearch] = useState('')
      return <><ClinicalSelect label="Paciente" value={value} onValueChange={setValue} clearable options={search === 'Ana' || value === 'ana' ? [options[0]] : []}
        search={{ value: search, onChange: setSearch, placeholder: 'Pesquisar' }} emptyMessage="Pesquisa pelo nome." /><button>Fora</button></>
    }
    const user = userEvent.setup()
    render(<Search />)
    const field = screen.getByRole('combobox', { name: 'Paciente' })
    await user.click(field)
    expect(screen.getByRole('status')).toHaveTextContent('Pesquisa pelo nome.')
    await user.type(field, 'Ana')
    await user.click(screen.getByRole('option', { name: 'Ana' }))
    expect(field).toHaveValue('Ana')
    expect(field).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Limpar seleção de paciente' }))
    expect(screen.queryByRole('button', { name: 'Limpar seleção de paciente' })).not.toBeInTheDocument()
    await user.click(field)
    await user.click(screen.getByRole('button', { name: 'Fora' }))
    expect(field).toHaveAttribute('aria-expanded', 'false')
  })
})

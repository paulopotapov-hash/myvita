import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { toUserMessage } from '../../lib/errorMessages'
import { canSearchPatients, patientTarget } from '../../lib/hyperspace'
import type { NavItem } from '../../lib/navItems'
import { appointmentsService } from '../../services/appointments'
import { patientsService } from '../../services/patients'
import type { UserPublic } from '../../types/api'
import { formatDateTime } from '../../lib/formatDate'
import { Icon, type IconName } from '../Icon'

export const MIN_SEARCH_LENGTH = 2
const RESULT_LIMIT = 8

interface Result {
  id: string
  group: 'Secções' | 'Pacientes' | 'Consultas'
  label: string
  detail?: string
  icon: IconName
  to: string
}

function normalise(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Global search (Cmd/Ctrl+K). Sections are matched locally; patients and
 * appointments come from the backend, which scopes every result to the
 * caller's clinic and permissions. Terms are debounced and never logged or
 * stored: they live only in this component's state and in the in-memory
 * query cache, which logout clears.
 */
export function CommandPalette({ user, sections, onClose }: {
  user: Pick<UserPublic, 'role' | 'staff_role'>
  sections: NavItem[]
  onClose: () => void
}) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [term, setTerm] = useState('')
  const [active, setActive] = useState(0)
  const settled = useDebouncedValue(term.trim(), 250)
  const remote = settled.length >= MIN_SEARCH_LENGTH && canSearchPatients(user)

  const patients = useQuery({
    queryKey: ['patients', 'search', settled, 1, RESULT_LIMIT],
    queryFn: ({ signal }) => patientsService.search(settled, 1, RESULT_LIMIT, signal),
    enabled: remote,
  })
  const appointments = useQuery({
    queryKey: ['appointments', 'search', settled],
    queryFn: ({ signal }) => appointmentsService.search(settled, RESULT_LIMIT, signal),
    enabled: remote,
  })

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const results = useMemo<Result[]>(() => {
    const needle = normalise(term.trim())
    const sectionResults: Result[] = sections
      .filter((item) => !needle || normalise(item.label).includes(needle) || normalise(item.pageTitle ?? '').includes(needle))
      .map((item) => ({ id: `s:${item.to}`, group: 'Secções', label: item.pageTitle ?? item.label, icon: item.icon, to: item.to }))
    if (!remote || settled !== term.trim()) return sectionResults
    const patientResults: Result[] = (patients.data?.items ?? []).map((patient) => ({
      id: `p:${patient.id}`,
      group: 'Pacientes',
      label: patient.full_name,
      detail: patient.is_active ? undefined : 'Inativo',
      icon: 'user',
      to: patientTarget(user, patient),
    }))
    const appointmentResults: Result[] = (appointments.data ?? []).map((appointment) => ({
      id: `a:${appointment.id}`,
      group: 'Consultas',
      label: appointment.patient_name ?? 'Consulta',
      detail: `${formatDateTime(appointment.scheduled_at)}${appointment.staff_name ? ` · ${appointment.staff_name}` : ''}`,
      icon: 'calendar',
      to: `/app/consultas?consulta=${appointment.id}`,
    }))
    return [...patientResults, ...appointmentResults, ...sectionResults]
  }, [term, sections, remote, settled, patients.data, appointments.data, user])

  const safeActive = results.length === 0 ? -1 : Math.min(active, results.length - 1)
  const searching = remote && (patients.isFetching || appointments.isFetching || settled !== term.trim())
  const failure = patients.error ?? appointments.error

  function choose(result: Result | undefined) {
    if (!result) return
    onClose()
    navigate(result.to)
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (results.length ? (index + 1) % results.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (results.length ? (index - 1 + results.length) % results.length : 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(results[safeActive])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Tab') {
      // Single-control dialog: keep focus in the search field.
      event.preventDefault()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 px-4 pt-[12vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pesquisa global"
        className="w-full max-w-xl overflow-hidden rounded-2xl bg-slate-50 shadow-xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3">
          <Icon name="search" className="h-5 w-5 text-slate-400" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={safeActive >= 0 ? `${listId}-${safeActive}` : undefined}
            aria-label="Pesquisar pacientes, consultas e secções"
            placeholder="Pesquisar pacientes, consultas e secções"
            autoComplete="off"
            spellCheck={false}
            className="h-12 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
            value={term}
            onChange={(event) => {
              setTerm(event.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
          />
          <kbd className="rounded border border-slate-200 px-1.5 py-0.5 text-xs text-slate-500">Esc</kbd>
        </div>
        <div className="max-h-[60vh] overflow-y-auto py-1">
          <ul id={listId} role="listbox" aria-label="Resultados">
            {results.map((result, index) => {
              const header = index === 0 || results[index - 1].group !== result.group ? result.group : null
              return (
                <li key={result.id} role="presentation">
                  {header && <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500" aria-hidden="true">{header}</p>}
                  <div
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === safeActive}
                    aria-label={`${result.label}, ${result.group}${result.detail ? `, ${result.detail}` : ''}`}
                    className={`mx-1 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm ${index === safeActive ? 'bg-teal-50 text-teal-900' : 'text-slate-700'}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(result)}
                  >
                    <Icon name={result.icon} className="h-4 w-4 shrink-0 text-slate-500" />
                    <span className="flex-1 truncate">{result.label}</span>
                    {result.detail && <span className="truncate text-xs text-slate-500">{result.detail}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
          <div aria-live="polite" className="px-3 py-2 text-sm text-slate-500">
            {searching && 'A pesquisar…'}
            {!searching && failure && <span className="text-red-700">{toUserMessage(failure)}</span>}
            {!searching && !failure && results.length === 0 && 'Sem resultados.'}
            {!searching && !failure && term.trim().length > 0 && term.trim().length < MIN_SEARCH_LENGTH && canSearchPatients(user) && `Escreve pelo menos ${MIN_SEARCH_LENGTH} letras para pesquisar pacientes.`}
          </div>
        </div>
      </div>
    </div>
  )
}

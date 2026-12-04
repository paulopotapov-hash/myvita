import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { PatientAvatar } from '../../components/PatientAvatar'
import { ErrorState } from '../../components/ErrorState'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/Modal'
import { InvitePatientForm, PendingPatientInvitations } from '../../components/PatientInvitationsPanel'
import { usePendingPatientInvitations } from '../../hooks/usePatientInvitations'
import { usePatientsPage } from '../../hooks/useClinicData'
import { useSession } from '../../hooks/useSession'
import { toUserMessage } from '../../lib/errorMessages'
import { canOpenClinicalChart } from '../../lib/hyperspace'
import type { PatientOrder } from '../../services/patients'

/**
 * Wait after the user stops typing before the directory re-queries. The
 * backend applies the search inside the authenticated clinic scope; keeping
 * search, order, page and view in the URL makes back/forward restore them.
 */
const DEBOUNCE_MS = 300
const PAGE_SIZE = 20

type View = 'directory' | 'invitations'

function useFilterComposer() {
  const [params, setParams] = useSearchParams()
  const update = useCallback(
    (next: (current: URLSearchParams) => URLSearchParams) => {
      const nextParams = new URLSearchParams(params.toString())
      next(nextParams)
      setParams(nextParams, { replace: true })
    },
    [params, setParams],
  )
  return { params, update }
}

/**
 * Hyperspace patient directory: name, status and access to the chart, from
 * GET /api/v1/patients (clinic-wide for reception and the clinic administrator,
 * the care team for doctors and nurses). Nothing clinical is listed. Inviting a
 * patient opens a side drawer over the existing invitation API; pending
 * invitations live in their own tab.
 */
export function PatientsPage() {
  const { user } = useSession()
  const navigate = useNavigate()
  const canOpenClinicalRecord = canOpenClinicalChart(user)
  // Clinic admin and administrative staff open the administrative page (identification,
  // account, appointments): the same route, which shows only what they may read.
  const canOpenRecord = canOpenClinicalRecord || user?.role === 'clinic_admin' || (user?.role === 'staff' && user.staff_role === 'admin')
  // Same rule as POST /api/v1/invitations/patients (the backend enforces it).
  const canInvitePatients = user?.role === 'clinic_admin' || canOpenClinicalRecord
  const [inviteOpen, setInviteOpen] = useState(false)

  const { params, update } = useFilterComposer()
  const pageFromUrl = Number(params.get('page'))
  const page = Number.isInteger(pageFromUrl) && pageFromUrl > 0 ? pageFromUrl : 1
  const urlSearch = params.get('search') ?? ''
  const order: PatientOrder = params.get('ordem') === 'desc' ? '-name' : 'name'
  const view: View = canInvitePatients && params.get('vista') === 'convites' ? 'invitations' : 'directory'

  // The URL is the source of truth; the input keeps a local draft while typing.
  const [searchDraft, setSearchDraft] = useState<string | null>(null)
  const searchInput = searchDraft ?? urlSearch
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSearchRef = useRef<string | null>(null)
  useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
  }, [])

  const scheduleDebounce = (value: string) => {
    pendingSearchRef.current = value
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null
      const settledSearch = pendingSearchRef.current ?? ''
      update((next) => {
        if (settledSearch) next.set('search', settledSearch)
        else next.delete('search')
        next.delete('page')
        return next
      })
      setSearchDraft(null)
    }, DEBOUNCE_MS)
  }

  const patients = usePatientsPage(page, PAGE_SIZE, urlSearch, order)
  const pending = usePendingPatientInvitations(canInvitePatients)
  const rows = patients.data?.items
  const total = patients.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const goToPage = (nextPage: number) => {
    update((next) => {
      if (nextPage <= 1) next.delete('page')
      else next.set('page', String(nextPage))
      return next
    })
  }
  const toggleOrder = () => {
    update((next) => {
      if (order === 'name') next.set('ordem', 'desc')
      else next.delete('ordem')
      next.delete('page')
      return next
    })
  }
  const setView = (nextView: View) => {
    update((next) => {
      if (nextView === 'invitations') next.set('vista', 'convites')
      else next.delete('vista')
      return next
    })
  }
  // Coming back from a chart restores the same search, order and page.
  const returnSearch = (() => {
    const next = new URLSearchParams()
    if (page > 1) next.set('page', String(page))
    if (urlSearch) next.set('search', urlSearch)
    if (order === '-name') next.set('ordem', 'desc')
    const text = next.toString()
    return text ? `?${text}` : ''
  })()

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Pacientes</h1>
          <p className="text-sm text-slate-500">
            {canOpenClinicalRecord ? 'Pacientes da tua equipa de cuidados.' : 'Diretório de pacientes da clínica.'}
          </p>
        </div>
        {canInvitePatients && (
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-700"
          >
            <span aria-hidden="true">+</span> Adicionar paciente
          </button>
        )}
      </div>

      {canInvitePatients && (
        <div role="tablist" aria-label="Vistas de pacientes" className="flex gap-1 border-b border-slate-200">
          {([['directory', 'Diretório'], ['invitations', 'Convites pendentes']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`patients-tab-${key}`}
              aria-selected={view === key}
              aria-controls={`patients-panel-${key}`}
              onClick={() => setView(key)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${view === key ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
            >
              {label}
              {key === 'invitations' && pending.invitations.length > 0 && (
                <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-700">{pending.invitations.length}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {view === 'invitations' ? (
        <section id="patients-panel-invitations" role="tabpanel" aria-labelledby="patients-tab-invitations" className="rounded-2xl bg-slate-50">
          <PendingPatientInvitations />
        </section>
      ) : (
        <section
          id="patients-panel-directory"
          role={canInvitePatients ? 'tabpanel' : undefined}
          aria-labelledby={canInvitePatients ? 'patients-tab-directory' : undefined}
          className="flex flex-col rounded-2xl bg-slate-50"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
            <div className="relative w-full max-w-sm">
              <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Pesquisar por nome"
                placeholder="Pesquisar por nome"
                value={searchInput}
                onChange={(event) => {
                  const next = event.target.value
                  setSearchDraft(next)
                  scheduleDebounce(next)
                }}
                maxLength={100}
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm outline-none focus:border-teal-300 focus:bg-white"
              />
            </div>
            {patients.isFetching && !patients.isLoading && <p role="status" className="text-xs text-slate-500">A atualizar…</p>}
            {rows && <p className="ml-auto text-xs text-slate-500">{total === 1 ? '1 paciente' : `${total} pacientes`}</p>}
          </div>

          {patients.isLoading && (
            <ul aria-label="A carregar pacientes" aria-busy="true" className="animate-pulse divide-y divide-slate-100">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <li key={index} className="flex items-center gap-3 px-4 py-3">
                  <span className="h-8 w-8 rounded-full bg-slate-200" />
                  <span className="h-3 w-48 rounded bg-slate-200" />
                </li>
              ))}
              <li className="sr-only" role="status">A carregar…</li>
            </ul>
          )}
          {patients.isError && (
            <div className="p-4"><ErrorState message={toUserMessage(patients.error)} onRetry={() => patients.refetch()} /></div>
          )}
          {rows && rows.length === 0 && (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-slate-700">{urlSearch.trim() ? 'Nenhum paciente encontrado' : 'Sem pacientes'}</p>
              <p className="mt-1 text-sm text-slate-500">
                {urlSearch.trim()
                  ? 'Nenhum paciente corresponde à pesquisa.'
                  : canOpenClinicalRecord
                    ? 'Ainda não há pacientes atribuídos à tua equipa de cuidados.'
                    : 'Ainda não há pacientes registados nesta clínica.'}
              </p>
            </div>
          )}
          {rows && rows.length > 0 && (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr className="border-b border-slate-100">
                  <th scope="col" aria-sort={order === 'name' ? 'ascending' : 'descending'} className="px-4 py-2 font-medium">
                    <button type="button" onClick={toggleOrder} className="inline-flex items-center gap-1 uppercase hover:text-slate-900">
                      Nome <span aria-hidden="true">{order === 'name' ? '↑' : '↓'}</span>
                      <span className="sr-only">{order === 'name' ? ', ordenar de Z a A' : ', ordenar de A a Z'}</span>
                    </button>
                  </th>
                  <th scope="col" className="px-2 py-2 font-medium">Estado</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((patient) => {
                  const chartPath = { pathname: `/app/pacientes/${patient.id}`, search: returnSearch }
                  return (
                    <tr
                      key={patient.id}
                      onClick={canOpenRecord ? () => navigate(chartPath) : undefined}
                      className={canOpenRecord ? 'cursor-pointer hover:bg-slate-50' : ''}
                    >
                      <td className="px-4 py-2">
                        <span className="flex min-w-0 items-center gap-3">
                          {/* Approved photo for whoever may open the chart or the identification (decision of 2026-12-01). */}
                          {canOpenRecord ? <PatientAvatar patientId={patient.id} name={patient.full_name} size="sm" /> : <Avatar name={patient.full_name} size="sm" />}
                          {canOpenRecord ? (
                            <Link to={chartPath} onClick={(event) => event.stopPropagation()} className="break-words font-medium text-slate-900 hover:text-teal-700">{patient.full_name}</Link>
                          ) : (
                            <span className="break-words font-medium text-slate-900">{patient.full_name}</span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${patient.is_active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                          {patient.is_active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {rows && total > PAGE_SIZE && (
            <nav aria-label="Paginação" className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-sm">
              <button type="button" disabled={page === 1 || patients.isFetching} onClick={() => goToPage(page - 1)} className="h-8 rounded-lg border border-slate-200 px-3 disabled:opacity-50">
                Anterior
              </button>
              <p className="text-slate-500">Página {page} de {pageCount} · {total} pacientes</p>
              <button type="button" disabled={page >= pageCount || patients.isFetching} onClick={() => goToPage(page + 1)} className="h-8 rounded-lg border border-slate-200 px-3 disabled:opacity-50">
                Seguinte
              </button>
            </nav>
          )}
        </section>
      )}

      {inviteOpen && (
        <Modal drawer titleId="invite-patient-title" onClose={() => setInviteOpen(false)}>
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 id="invite-patient-title" className="text-base font-semibold text-slate-900">Convidar paciente</h2>
              <button type="button" aria-label="Fechar" onClick={() => setInviteOpen(false)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 pt-4">
              <InvitePatientForm onCancel={() => setInviteOpen(false)} />
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

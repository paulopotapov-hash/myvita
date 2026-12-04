import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Panel, PanelState } from '../../components/hyperspace/Panel'
import { formatDateTime } from '../../lib/formatDate'
import { auditEventsService, type AuditEvent } from '../../services/auditEvents'
import { ClinicalSelect } from '../../components/ClinicalSelect'

const PAGE_SIZE = 50
const RESULT_LABELS: Record<AuditEvent['result'], string> = { success: 'Sucesso', failure: 'Falhou', denied: 'Recusado' }
const RESULT_TONES: Record<AuditEvent['result'], string> = {
  success: 'bg-slate-100 text-slate-700',
  failure: 'bg-amber-50 text-amber-900',
  denied: 'bg-red-50 text-red-800',
}

/**
 * The clinic's audit trail (clinic administrator only): who did what to which
 * resource, and what was refused. Read-only: rows are immutable in the
 * database, carry identifiers only, and every consultation of this page is
 * itself audited by the backend. Alerts come from fixed, explained rules.
 */
export function AuditPage() {
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<AuditEvent['result'] | ''>('')
  const events = useQuery({
    queryKey: ['audit-events', page, result],
    queryFn: ({ signal }) => auditEventsService.list({ page, pageSize: PAGE_SIZE, result }, signal),
  })
  const alerts = useQuery({ queryKey: ['audit-events', 'alerts'], queryFn: ({ signal }) => auditEventsService.alerts(signal) })
  const total = events.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const now = new Date()
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Auditoria</h1>
          <p className="text-sm text-slate-500">Registo imutável das operações desta clínica. A consulta desta página também fica registada.</p>
        </div>
        <a href={auditEventsService.exportUrl(monthAgo, now)} className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
          Exportar últimos 30 dias (CSV)
        </a>
      </div>

      <Panel title="Alertas de segurança (últimas 24 horas)" count={alerts.data?.length}>
        <PanelState isLoading={alerts.isLoading} error={alerts.error} onRetry={() => alerts.refetch()} isEmpty={(alerts.data?.length ?? 0) === 0} empty="Sem alertas: nenhuma regra foi ultrapassada.">
          <ul className="divide-y divide-slate-100">
            {alerts.data?.map((alert) => (
              <li key={`${alert.rule}:${alert.actor_user_id ?? alert.actor_email}`} className="px-4 py-2.5 text-sm">
                <span className="font-medium text-red-800">{alert.description}</span>
                <span className="block text-xs text-slate-600">
                  {alert.actor_email ?? 'Conta desconhecida'} · {alert.count} ocorrências (limite {alert.threshold} em {alert.window_hours} h) · última {formatDateTime(alert.last_seen)}
                </span>
              </li>
            ))}
          </ul>
        </PanelState>
      </Panel>

      <Panel title="Eventos" count={events.data ? total : undefined}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2 text-sm">
          <ClinicalSelect
            label="Resultado"
            hideLabel
            compact
            className="w-48"
            value={result}
            onValueChange={(value) => {
              setResult(value as AuditEvent['result'] | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Todos os resultados' },
              { value: 'success', label: 'Sucesso' },
              { value: 'denied', label: 'Recusados' },
              { value: 'failure', label: 'Falhados' },
            ]}
          />
        </div>
        <PanelState isLoading={events.isLoading} error={events.error} onRetry={() => events.refetch()} isEmpty={(events.data?.items.length ?? 0) === 0} empty="Sem eventos para os filtros escolhidos.">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Quando</th>
                <th scope="col" className="px-2 py-2 font-medium">Quem</th>
                <th scope="col" className="px-2 py-2 font-medium">Ação</th>
                <th scope="col" className="px-2 py-2 font-medium">Recurso</th>
                <th scope="col" className="px-4 py-2 font-medium">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.data?.items.map((event) => (
                <tr key={event.id}>
                  <td className="px-4 py-2 tabular-nums text-slate-700">{formatDateTime(event.timestamp)}</td>
                  <td className="px-2 py-2 text-slate-900">{event.actor_email ?? '—'}</td>
                  <td className="px-2 py-2 font-mono text-xs text-slate-700">{event.action}</td>
                  <td className="px-2 py-2 text-xs text-slate-600">{event.resource_type ?? '—'}</td>
                  <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${RESULT_TONES[event.result]}`}>{RESULT_LABELS[event.result]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </PanelState>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-sm">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-50">Anterior</button>
            <span className="text-slate-600">Página {page} de {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-50">Seguinte</button>
          </div>
        )}
      </Panel>
    </div>
  )
}

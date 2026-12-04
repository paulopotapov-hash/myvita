import { Icon } from './Icon'
import { LoadingSpinner } from './LoadingSpinner'
import { useDownloadResultReport, useResultReport } from '../hooks/useClinicalResults'
import { formatDate, formatDateTime } from '../lib/formatDate'
import { toUserMessage } from '../lib/errorMessages'
import { documentImageUrl } from '../services/documents'
import type { ClinicalResultReport, ResultReportRow } from '../types/api'

function ageOn(birth: string, day: string): number {
  const [by, bm, bd] = birth.split('-').map(Number)
  const [y, m, d] = day.split('-').map(Number)
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="truncate text-sm font-bold text-slate-900">{value}</dd>
    </div>
  )
}

function LabTable({ rows, highlight }: { rows: ResultReportRow[]; highlight: string | null }) {
  const flagged = rows.some((row) => row.flag)
  const notes = rows.filter((row) => row.summary)
  return (
    <>
      <table className="w-full text-left text-sm">
        <caption className="mb-2 text-left text-base font-bold text-slate-900">Resultados</caption>
        <thead>
          <tr className="bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            <th scope="col" className="px-3 py-1.5">Análise</th>
            <th scope="col" className="px-3 py-1.5">Resultado</th>
            <th scope="col" className="px-3 py-1.5">Unidades</th>
            <th scope="col" className="px-3 py-1.5">Valores de referência</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map((row) => (
            <tr key={row.result_id} className={row.result_id === highlight ? 'bg-amber-50' : undefined} aria-current={row.result_id === highlight ? 'true' : undefined}>
              <th scope="row" className="px-3 py-1.5 font-normal text-slate-900">
                {row.title}
                {row.corrects_previous && <span className="text-xs text-slate-500"> (corrigido)</span>}
              </th>
              <td className="whitespace-nowrap px-3 py-1.5">
                {row.flag ? (
                  <span className="font-bold text-rose-700">
                    {row.value} <span className="text-[10px] uppercase">{row.flag === 'low' ? 'baixo' : 'alto'}</span>
                  </span>
                ) : (
                  <span className="font-bold text-slate-900">{row.value ?? 'Ver observações'}</span>
                )}
              </td>
              <td className="px-3 py-1.5 text-slate-500">{row.unit}</td>
              <td className="px-3 py-1.5 text-slate-500">{row.reference_range ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {flagged && <p className="text-[11px] text-slate-500">Valores a vermelho: fora do intervalo de referência do laboratório.</p>}
      {notes.length > 0 && (
        <section className="flex flex-col gap-1">
          <h4 className="text-sm font-bold text-slate-900">Observações</h4>
          {notes.map((row) => <p key={row.result_id} className="text-sm text-slate-800">{row.title}: {row.summary}</p>)}
        </section>
      )}
    </>
  )
}

function Exams({ rows }: { rows: ResultReportRow[] }) {
  return (
    <div className="flex flex-col gap-5">
      {rows.map((row) => (
        <section key={row.result_id} className="flex flex-col gap-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Exame</p>
          <h4 className="-mt-2 text-base font-bold text-slate-900">
            {row.title}
            {row.corrects_previous && <span className="text-xs font-normal text-slate-500"> (corrigido)</span>}
          </h4>
          {row.value && (
            <p className="text-sm text-slate-800">
              Resultado: <strong>{row.value}{row.unit ? ` ${row.unit}` : ''}</strong>
              {row.reference_range ? ` (referência: ${row.reference_range})` : ''}
            </p>
          )}
          {row.summary && (
            <>
              <h5 className="text-sm font-bold text-slate-900">Relatório</h5>
              <p className="whitespace-pre-wrap text-sm text-slate-800">{row.summary}</p>
            </>
          )}
          {row.document_id && row.document_is_image && (
            <figure className="flex flex-col items-center gap-1 pt-1">
              <img
                src={documentImageUrl(row.document_id)}
                alt={`Imagem do exame: ${row.title}`}
                className="max-h-80 w-auto max-w-full border-4 border-slate-950 bg-slate-950 object-contain"
              />
              <figcaption className="text-[11px] text-slate-500">Imagem: {row.title}</figcaption>
            </figure>
          )}
        </section>
      ))}
    </div>
  )
}

/** The report as a sheet of paper, as the clinic's service issued it. */
function Sheet({ report, highlight }: { report: ClinicalResultReport; highlight: string | null }) {
  const contacts = [report.clinic.address, report.clinic.phone && `Tel. ${report.clinic.phone}`, report.clinic.nif && `NIF ${report.clinic.nif}`]
    .filter(Boolean)
    .join(' · ')
  const birth = report.patient.birth_date
  const isLab = report.category === 'laboratory' && report.rows.some((row) => row.value)
  return (
    <article
      aria-label={`${report.title} n.º ${report.number}`}
      className="mx-auto flex w-full max-w-3xl flex-col gap-5 rounded-sm bg-white px-6 py-7 text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12),0_8px_24px_rgba(15,23,42,0.08)] ring-1 ring-slate-200 sm:px-10"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-teal-700 pb-3">
        <div className="min-w-0">
          <p className="text-xl font-bold">{report.clinic.name}</p>
          <p className="text-xs text-slate-500">Serviço de {report.service}</p>
          {contacts && <p className="text-[11px] text-slate-500">{contacts}</p>}
        </div>
        <div className="text-right">
          <h3 className="text-sm font-bold uppercase tracking-wide text-teal-700">{report.title}</h3>
          <p className="text-xs">N.º {report.number}</p>
          <p className="text-[11px] text-slate-500">Emitido em {formatDateTime(report.issued_at)}</p>
        </div>
      </header>

      <dl className="grid grid-cols-1 gap-3 bg-slate-100 px-4 py-3 sm:grid-cols-2">
        <Cell label="Utente" value={report.patient.name} />
        <Cell label={report.category === 'laboratory' ? 'Data da colheita' : 'Data do exame'} value={formatDate(report.clinical_date)} />
        <Cell label="Data de nascimento" value={birth ? `${formatDate(birth)} (${ageOn(birth, report.clinical_date)} anos)` : '—'} />
        <Cell label="Validado em" value={formatDateTime(report.validated_at)} />
      </dl>

      {isLab ? <LabTable rows={report.rows} highlight={highlight} /> : <Exams rows={report.rows} />}

      <footer className="mt-4 flex flex-wrap items-end justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
        <div>
          <p className="text-xs text-slate-800">Resultados validados por {report.validated_by} em {formatDateTime(report.validated_at)}.</p>
          <p>Documento emitido eletronicamente por {report.clinic.name} na plataforma myVita.</p>
        </div>
      </footer>
    </article>
  )
}

/**
 * A released result as the report the clinic issued, with its PDF to download.
 * `highlight` marks one analysis in the table (the one a notification pointed to).
 */
export function ResultReportSheet({ resultId, highlight = null }: { resultId: string; highlight?: string | null }) {
  const report = useResultReport(resultId)
  const download = useDownloadResultReport()
  if (report.isLoading) return <LoadingSpinner label="A abrir o relatório…" />
  if (report.isError || !report.data) {
    return <p role="alert" className="text-sm text-red-700">{toUserMessage(report.error)}</p>
  }
  const fileName = `${report.data.category === 'laboratory' ? 'boletim' : 'relatorio'}-${report.data.clinical_date}.pdf`
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-slate-200/70 p-3 sm:px-6 sm:pb-6 sm:pt-3">
      <div className="flex justify-end">
      <button
        type="button"
        onClick={() => download.mutate({ resultId, fallbackName: fileName })}
        disabled={download.isPending}
        className="inline-flex h-9 items-center gap-2 rounded-full bg-teal-700 px-3.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
      >
        <Icon name="download" className="h-4 w-4" />
        {download.isPending ? 'A preparar o PDF…' : 'Descarregar PDF'}
      </button>
      </div>
      {download.isError && <p role="alert" className="text-sm text-red-700">{toUserMessage(download.error)}</p>}
      <Sheet report={report.data} highlight={highlight} />
    </div>
  )
}

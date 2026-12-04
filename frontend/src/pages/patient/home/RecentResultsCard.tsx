import { Link } from 'react-router-dom'
import { CardNote, DashboardCard } from '../../../components/dashboard/DashboardCard'
import { useClinicalResults } from '../../../hooks/useClinicalResults'
import { useVitalSigns } from '../../../hooks/useVitalSigns'
import { TraceLine } from '../../../components/vitals/VitalSignsPanel'
import { heartRates } from '../../../components/vitals/heartRates'
import { formatDate } from '../../../lib/formatDate'
import { documentImageUrl } from '../../../services/documents'
import type { ClinicalResultCategory, ClinicalResultPublic } from '../../../types/api'

const CATEGORY: Record<ClinicalResultCategory, string> = {
  laboratory: 'Análises',
  imaging: 'Imagiologia',
  pathology: 'Anatomia patológica',
  other: 'Outro',
}
const SHOWN = 3

function NewBadge() {
  return <span className="shrink-0 rounded-full bg-amber-400 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-900">Novo</span>
}

/** An X-ray (or another picture): the image fills the tile, the title sits on top of it. */
function ImageTile({ result, isNew }: { result: ClinicalResultPublic; isNew: boolean }) {
  return (
    <>
      <img
        src={documentImageUrl(result.document_id as string)}
        alt=""
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-105"
      />
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
      <span className="relative mt-auto flex flex-col gap-0.5 p-2.5 text-white">
        <span className="line-clamp-2 text-xs font-semibold leading-snug">{result.title}</span>
        <span className="flex items-center gap-1.5 text-[11px] text-white/80">
          {isNew && <NewBadge />}
          <span className="sr-only">{CATEGORY[result.category]}, </span>
          {formatDate(result.result_date)}
        </span>
      </span>
    </>
  )
}

/** A value (or a text-only result): the value is the headline. */
function ValueTile({ result, isNew }: { result: ClinicalResultPublic; isNew: boolean }) {
  return (
    <span className="flex h-full flex-col gap-1 p-2.5">
      <span className="flex items-start justify-between gap-1">
        <span className="line-clamp-2 text-xs font-semibold leading-snug text-slate-900">{result.title}</span>
        {isNew && <NewBadge />}
      </span>
      {result.value ? (
        <span className="mt-auto text-base font-bold leading-tight tabular-nums text-slate-900">
          {result.value}
          {result.unit && <span className="text-xs font-medium text-slate-500"> {result.unit}</span>}
        </span>
      ) : (
        <span className="mt-auto line-clamp-2 text-xs text-slate-600">{result.summary ?? 'Ver o resultado'}</span>
      )}
      <span className="truncate text-[11px] text-slate-500">
        <span className="sr-only">{CATEGORY[result.category]}, </span>
        {formatDate(result.result_date)}
      </span>
    </span>
  )
}

/**
 * The heart-rate trend, free on the card (no tile): the trace and the latest value,
 * linking to the clinical record. Nothing when there is no reading.
 */
function HeartRate({ patientId }: { patientId: string }) {
  const vitals = useVitalSigns(patientId)
  const values = heartRates(vitals.data ?? [])
  if (values.length === 0) return null
  return (
    <li className="min-w-0">
      <Link to="/patient/saude" className="flex h-[5.5rem] flex-col justify-center gap-1 rounded-xl px-1 hover:opacity-80">
        {values.length > 1 && <TraceLine values={values.slice(-8)} className="h-10 w-full" />}
        <span className="text-xs text-slate-500">
          Frequência cardíaca: <span className="text-base font-bold tabular-nums text-slate-900">{values.at(-1)}</span> bpm
        </span>
      </Link>
    </li>
  )
}

/**
 * The latest released results, newest first, as tiles: X-rays and other pictures show the
 * image itself; values show the number. The unopened ones are marked "Novo". Last, the
 * heart-rate trace.
 */
export function RecentResultsCard({ patientId, unopened }: { patientId: string; unopened: string[] }) {
  const results = useClinicalResults(patientId, 1, SHOWN)
  const items = results.data?.items ?? []
  return (
    <DashboardCard id="recent-results" title="Resultados recentes" action={{ label: 'Ver todos', to: '/patient/resultados' }} className="h-full">
      {results.isLoading && <CardNote>A carregar resultados…</CardNote>}
      {results.isError && <CardNote>Não foi possível carregar os resultados.</CardNote>}
      {results.data && items.length === 0 && <CardNote>Ainda não tem resultados disponíveis.</CardNote>}
      {items.length > 0 && (
        <ul className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
          {items.map((result) => {
            const isNew = unopened.includes(result.id)
            const picture = Boolean(result.document_id && result.document_is_image)
            return (
              <li key={result.id} className="min-w-0">
                <Link
                  to={`/patient/resultados?result=${encodeURIComponent(result.id)}`}
                  className={[
                    'group relative flex h-[5.5rem] flex-col overflow-hidden rounded-xl',
                    picture ? 'bg-slate-900' : 'bg-slate-50 ring-1 ring-slate-200 hover:bg-slate-100',
                  ].join(' ')}
                >
                  {picture ? <ImageTile result={result} isNew={isNew} /> : <ValueTile result={result} isNew={isNew} />}
                </Link>
              </li>
            )
          })}
          <HeartRate patientId={patientId} />
        </ul>
      )}
    </DashboardCard>
  )
}

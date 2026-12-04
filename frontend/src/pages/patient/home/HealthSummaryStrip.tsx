import { Link } from 'react-router-dom'
import { Icon } from '../../../components/Icon'
import { useClinicalHistory } from '../../../hooks/useClinicalHistory'
import type { AllergySeverity, ClinicalHistoryEntry } from '../../../types/api'

const SEVERITY: Record<AllergySeverity, string> = { mild: 'ligeira', moderate: 'moderada', severe: 'grave', unknown: 'gravidade desconhecida' }
const MAX_CHIPS = 2

type Chip = { label: string; detail: string; allergy: boolean }

function chip(entry: ClinicalHistoryEntry): Chip | null {
  if (!entry.name) return null
  if (entry.category === 'condition' && entry.condition_status === 'active') {
    return { label: entry.name, detail: entry.confirmed ? 'Problema ativo' : 'Declarado por si', allergy: false }
  }
  if (entry.category === 'allergy') {
    return { label: entry.name, detail: `Alergia${entry.severity ? ` ${SEVERITY[entry.severity]}` : ''}`, allergy: true }
  }
  return null
}

/**
 * "O meu resumo de saúde" as one line of pills next to the greeting: allergies first,
 * then the active problems. Each pill opens the clinical data.
 */
export function HealthSummaryStrip({ patientId }: { patientId: string }) {
  const history = useClinicalHistory(patientId)
  const chips = (history.data ?? [])
    .map(chip)
    .filter((item) => item !== null)
    .sort((a, b) => Number(b.allergy) - Number(a.allergy))
  if (!history.data || chips.length === 0) return null
  return (
    <section aria-labelledby="health-summary" className="flex min-w-0 items-center gap-2">
      <h2 id="health-summary" className="sr-only">O meu resumo de saúde</h2>
      <ul className="flex min-w-0 flex-wrap items-center gap-2">
        {chips.slice(0, MAX_CHIPS).map((item) => (
          <li key={`${item.detail}-${item.label}`}>
            <Link
              to="/patient/saude"
              title={item.detail}
              className={[
                'inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ring-1 lg:h-9',
                item.allergy ? 'bg-rose-50 text-rose-800 ring-rose-200 hover:bg-rose-100' : 'bg-teal-50 text-teal-800 ring-teal-200 hover:bg-teal-100',
              ].join(' ')}
            >
              <Icon name={item.allergy ? 'alert' : 'clipboard'} className="h-4 w-4 shrink-0" />
              <span className="max-w-36 truncate">{item.label}</span>
              <span className="sr-only">, {item.detail}</span>
            </Link>
          </li>
        ))}
        {chips.length > MAX_CHIPS && (
          <li>
            <Link
              to="/patient/saude"
              className="inline-flex h-11 items-center rounded-full px-3 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 lg:h-9"
              aria-label={`Mais ${chips.length - MAX_CHIPS} nos dados clínicos`}
            >
              +{chips.length - MAX_CHIPS}
            </Link>
          </li>
        )}
      </ul>
    </section>
  )
}

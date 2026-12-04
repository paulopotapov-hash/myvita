import { originLabel } from '../../lib/clinicalHistoryLabels'

/**
 * Only what needs attention: "Declarado pelo paciente" (not yet confirmed) and, for the
 * team, "Oculto ao paciente". A confirmed entry is the normal case and carries no badge.
 */
export function EntryBadges({ confirmed, hidden = false }: { confirmed: boolean; hidden?: boolean }) {
  if (confirmed && !hidden) return null
  return (
    <span className="flex flex-wrap gap-1.5">
      {!confirmed && (
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
          {originLabel({ confirmed })}
        </span>
      )}
      {hidden && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-medium text-white">Oculto ao paciente</span>}
    </span>
  )
}

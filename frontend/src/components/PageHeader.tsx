import type { ReactNode } from 'react'

/**
 * Title of a home page, the same in every area: "Boa tarde, Ana" with a line of context
 * underneath (area, clinic, date) and optional actions on the right.
 */
export function PageHeader({ title, subtitle, actions, compact = false }: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** Smaller title and subtitle, for a dashboard that must fit one screen. */
  compact?: boolean
}) {
  return (
    <div className={`flex flex-wrap justify-between gap-3 ${compact ? 'items-center' : 'items-end'}`}>
      <div className="min-w-0">
        <h1 className={`${compact ? 'text-2xl' : 'text-3xl'} font-bold tracking-tight text-slate-900`}>{title}</h1>
        {subtitle && <p className={compact ? 'text-sm text-slate-500' : 'mt-1 text-base text-slate-500'}>{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Secondary action next to a PageHeader ("Agenda semanal", "Gerir equipa"…). */
export const headerActionClass =
  'inline-flex h-10 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:border-slate-400 hover:bg-slate-50'

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * One card of a home dashboard: a titled section with an optional link (or any control,
 * via `aside`) at the top right. Compact by design: a home fits one desktop screen.
 */
export function DashboardCard({ id, title, action, aside, children, className = '' }: {
  id: string
  title: string
  action?: { label: string; to: string; icon?: ReactNode }
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id={id} className="text-base font-semibold text-slate-900">{title}</h2>
        {aside}
        {action && (
          <Link to={action.to} className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:text-teal-800">
            {action.icon}
            {action.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

/** A muted one-liner for a card with nothing to show. */
export function CardNote({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-500">{children}</p>
}

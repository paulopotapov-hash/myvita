import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from '../ErrorState'
import { toUserMessage } from '../../lib/errorMessages'

/**
 * Dense work panel for Hyperspace: a titled section with an optional count and
 * action, and consistent loading / error / empty states. One query's states are
 * passed in so every panel reports failures the same way.
 */
export function Panel({ title, count, action, children, className = '', bodyClassName = '' }: {
  title: string
  count?: number
  action?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={`flex min-w-0 flex-col ${className}`}>
      <div className="flex min-h-9 items-end justify-between gap-2 border-b border-slate-200 pb-2">
        <h2 id={headingId} className="text-lg font-bold tracking-tight text-slate-900">
          {title}
          {count !== undefined && <span className="ml-2 font-semibold text-slate-400">{count}</span>}
        </h2>
        {action}
      </div>
      <div className={`min-h-0 flex-1 [&>ol>li]:px-0 [&>ul>li]:px-0 ${bodyClassName}`}>{children}</div>
    </section>
  )
}

/** Loading / error / empty states inside a panel body. Renders children only with data. */
export function PanelState({ isLoading, error, onRetry, isEmpty, empty, children, loadingLabel = 'A carregar…' }: {
  isLoading: boolean
  error: unknown
  onRetry?: () => void
  isEmpty: boolean
  empty: string
  children: ReactNode
  loadingLabel?: string
}) {
  if (isLoading) {
    return (
      <p role="status" className="py-5 text-base text-slate-500">
        {loadingLabel}
      </p>
    )
  }
  if (error) {
    return (
      <div className="py-3">
        <ErrorState message={toUserMessage(error)} onRetry={onRetry} />
      </div>
    )
  }
  if (isEmpty) return <p className="py-5 text-base text-slate-500">{empty}</p>
  return <>{children}</>
}

export function PanelLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="whitespace-nowrap text-sm font-semibold text-teal-700 hover:text-teal-800">
      {children}
    </Link>
  )
}

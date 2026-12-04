import { Icon, type IconName } from './Icon'

interface Props {
  title: string
  description?: string
  action?: React.ReactNode
  icon?: IconName
}

/** A quiet empty state: an icon, one line and an optional action. No box around it. */
export function EmptyState({ title, description, action, icon = 'calendar' }: Props) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="mb-1 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-hidden="true">
        <Icon name={icon} className="h-7 w-7" />
      </span>
      <p className="text-lg font-semibold text-slate-900">{title}</p>
      {description && <p className="max-w-sm text-base text-slate-500">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

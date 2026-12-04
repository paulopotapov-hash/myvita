import { Link, NavLink } from 'react-router-dom'
import { badgeText, type NavItem } from '../../lib/navItems'
import { Icon } from '../Icon'
import { Logo } from '../Logo'
import type { BadgeCounts } from '../NavDrawer'

/**
 * Pieces of the signed-in shell shared by the patient portal and Hyperspace, so the three
 * areas (patient, professionals, clinic admin) look and behave the same: the brand with the
 * clinic name, the notifications bell and the collapsible sidebar.
 */

export function ShellBrand({ homePath, product, clinicName, demo }: {
  homePath: string
  /** Shown next to "myVita" (e.g. "Hyperspace" for professionals). */
  product?: string
  clinicName?: string | null
  demo: boolean
}) {
  return (
    <>
      <Link to={homePath} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-1.5 text-[1.0625rem] font-bold tracking-tight text-slate-900">
        <Logo size="header" alt="" />
        <span>myVita</span>
        {product && <span className="hidden font-medium text-slate-500 sm:inline">{product}</span>}
        <span className="sr-only">, página inicial</span>
      </Link>
      {clinicName && (
        <span className="hidden truncate border-l border-slate-200 pl-3 text-sm text-slate-600 md:inline" title="Clínica ativa">
          {clinicName}
        </span>
      )}
      {demo && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">DEMO</span>}
    </>
  )
}

export function NotificationBell({ to, count }: { to: string; count: number }) {
  return (
    <Link
      to={to}
      className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
      aria-label={count > 0 ? `Notificações, ${count} por ler` : 'Notificações'}
    >
      <Icon name="bell" className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-500 px-1 text-center text-[11px] font-semibold leading-5 text-white" aria-hidden="true">
          {badgeText(count)}
        </span>
      )}
    </Link>
  )
}

export function SidebarToggle({ collapsed, onToggle, controls }: { collapsed: boolean; onToggle: () => void; controls: string }) {
  return (
    <button
      type="button"
      className="hidden h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 lg:inline-flex"
      aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
      aria-expanded={!collapsed}
      aria-controls={controls}
      onClick={onToggle}
    >
      <Icon name="sidebar" className="h-5 w-5" />
    </button>
  )
}

/** Desktop sidebar (from 1024px); below that the same sections open in NavDrawer. */
export function Sidebar({ id, items, homePath, badges, collapsed }: {
  id: string
  items: NavItem[]
  homePath: string
  badges: BadgeCounts
  collapsed: boolean
}) {
  return (
    <aside id={id} className={`hidden shrink-0 border-r border-slate-200/70 bg-slate-50 lg:block ${collapsed ? 'w-[4.5rem]' : 'w-64'}`}>
      <nav aria-label="Navegação principal" className="sticky top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto px-3 py-4">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => {
            const count = item.badge ? badges[item.badge] : 0
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === homePath}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `group relative flex h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] ${
                      isActive
                        ? 'bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                        : 'font-medium text-slate-700 hover:bg-slate-200/60 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon name={item.icon} className="h-5 w-5 shrink-0 text-teal-700" />
                  <span className={collapsed ? 'sr-only' : 'flex-1 truncate'}>{item.label}</span>
                  {item.badge && count > 0 && (
                    <span
                      className={collapsed
                        ? 'absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500'
                        : 'min-w-5 rounded-full bg-red-500 px-1.5 text-center text-xs font-semibold leading-5 text-white'}
                    >
                      <span aria-hidden="true">{collapsed ? '' : badgeText(count)}</span>
                      <span className="sr-only">{`, ${count} por ler`}</span>
                    </span>
                  )}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}

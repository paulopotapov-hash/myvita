import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { NavDrawer, type BadgeCounts } from '../components/NavDrawer'
import { NotificationBell, ShellBrand, Sidebar, SidebarToggle } from '../components/shell/ShellParts'
import { UserMenu } from '../components/UserMenu'
import { useLogout } from '../hooks/useAuthMutations'
import { useUnreadNotificationCount } from '../hooks/useClinicalData'
import { useUnreadConversationsCount } from '../hooks/useMessages'
import { useSession } from '../hooks/useSession'
import { useLiveEvents } from '../hooks/useLiveEvents'
import { useLocalDemoMode } from '../hooks/useLocalDemoMode'
import { useOwnClinicName } from '../hooks/useOwnClinicName'
import { useSidebarPreference } from '../hooks/useSidebarPreference'
import { toUserMessage } from '../lib/errorMessages'
import type { Navigation } from '../lib/navItems'
import { usePageTitleAndFocus } from './usePageTitleAndFocus'

const DRAWER_ID = 'mobile-nav'
const DESKTOP_QUERY = '(min-width: 1024px)'

/**
 * Patient portal shell (MyChart). Same look as Hyperspace (components/shell): a fixed
 * header with the menu button (☰), the myVita brand and clinic, notifications and the
 * account avatar; sections open in a drawer on mobile and, from 1024px, in a collapsible
 * sidebar. Only the professional tools (search, session lock) are left out.
 */
export function AuthenticatedLayout({ navigation }: { navigation: Navigation }) {
  const { user } = useSession()
  const demoEnabled = useLocalDemoMode()
  // MyChart receives the same live change events as Hyperspace (appointments, messages, results…).
  useLiveEvents(Boolean(user))
  const navigate = useNavigate()
  const logout = useLogout()
  const unreadNotifications = useUnreadNotificationCount()
  const hasMessages = navigation.items.some((item) => item.badge === 'messages')
  const unreadConversations = useUnreadConversationsCount(hasMessages)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const { items, homePath, account, areaLabel } = navigation
  const clinicName = useOwnClinicName()
  const [collapsed, toggleCollapsed] = useSidebarPreference(user?.id ?? 'anonymous')
  const notificationsPath = items.find((item) => item.badge === 'notifications')?.to

  usePageTitleAndFocus(navigation, mainRef)

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    menuButtonRef.current?.focus()
  }, [])

  // The drawer is a mobile control: close it if the window grows into the sidebar layout.
  useEffect(() => {
    if (!drawerOpen || typeof window.matchMedia !== 'function') return
    const desktop = window.matchMedia(DESKTOP_QUERY)
    const onChange = () => desktop.matches && setDrawerOpen(false)
    desktop.addEventListener?.('change', onChange)
    return () => desktop.removeEventListener?.('change', onChange)
  }, [drawerOpen])

  if (!user) return null

  const badges: BadgeCounts = {
    notifications: unreadNotifications.data?.count ?? 0,
    messages: unreadConversations,
  }
  const anyBadge = items.some((item) => item.badge && badges[item.badge] > 0)
  const logoutLabel = logout.isPending ? 'A sair…' : logout.isError ? 'Tentar sair novamente' : 'Sair'

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-base focus:font-medium focus:text-teal-800 focus:shadow"
        onClick={(event) => {
          event.preventDefault()
          mainRef.current?.focus()
        }}
      >
        Saltar para o conteúdo
      </a>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200/70 bg-white/80 px-2 backdrop-blur-xl backdrop-saturate-150 sm:px-3">
        <button
          ref={menuButtonRef}
          type="button"
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 lg:hidden"
          aria-label="Menu de navegação"
          aria-describedby={anyBadge ? 'menu-news' : undefined}
          aria-expanded={drawerOpen}
          aria-controls={DRAWER_ID}
          onClick={() => setDrawerOpen((open) => !open)}
        >
          <Icon name="menu" className="h-5 w-5" />
          {anyBadge && (
            <>
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" aria-hidden="true" />
              <span id="menu-news" className="sr-only">Tem itens por ler</span>
            </>
          )}
        </button>
        <SidebarToggle collapsed={collapsed} onToggle={toggleCollapsed} controls="patient-sidebar" />
        <ShellBrand homePath={homePath} clinicName={clinicName} demo={demoEnabled === true} />

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {notificationsPath && <NotificationBell to={notificationsPath} count={badges.notifications} />}
          <UserMenu
            name={user.full_name}
            areaLabel={areaLabel}
            account={account}
            onLogout={() => logout.mutate()}
            onSwitchProfile={demoEnabled ? () => logout.mutate(undefined, { onSuccess: () => navigate('/login', { replace: true }) }) : undefined}
            logoutLabel={logoutLabel}
            logoutPending={logout.isPending}
          />
        </div>
      </header>

      {logout.isError && (
        <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p>{toUserMessage(logout.error)}</p>
          <p className="mt-1">A sessão continua ativa neste ecrã. Pode voltar a tentar no menu da conta, em “{logoutLabel}”.</p>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <Sidebar id="patient-sidebar" items={items} homePath={homePath} badges={badges} collapsed={collapsed} />
        <main id="main-content" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 outline-none md:px-8 lg:px-10">
          <Outlet />
        </main>
      </div>

      <NavDrawer id={DRAWER_ID} open={drawerOpen} onClose={closeDrawer} items={items} homePath={homePath} badges={badges} />
    </div>
  )
}

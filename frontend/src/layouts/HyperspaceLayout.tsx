import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { CommandPalette } from '../components/hyperspace/CommandPalette'
import { LockScreen } from '../components/hyperspace/LockScreen'
import { Icon } from '../components/Icon'
import { NavDrawer, type BadgeCounts } from '../components/NavDrawer'
import { NotificationBell, ShellBrand, Sidebar, SidebarToggle } from '../components/shell/ShellParts'
import { UserMenu } from '../components/UserMenu'
import { useLogout } from '../hooks/useAuthMutations'
import { useUnreadNotificationCount } from '../hooks/useClinicalData'
import { useLiveEvents } from '../hooks/useLiveEvents'
import { useLocalDemoMode } from '../hooks/useLocalDemoMode'
import { useUnreadConversationsCount } from '../hooks/useMessages'
import { useOwnClinicName } from '../hooks/useOwnClinicName'
import { useSession } from '../hooks/useSession'
import { useSessionLock } from '../hooks/useSessionLock'
import { useSidebarPreference } from '../hooks/useSidebarPreference'
import { toUserMessage } from '../lib/errorMessages'
import type { Navigation } from '../lib/navItems'
import { usePageTitleAndFocus } from './usePageTitleAndFocus'

const DRAWER_ID = 'hyperspace-mobile-nav'
const DESKTOP_QUERY = '(min-width: 1024px)'

function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
}

/**
 * Hyperspace: the professional shell (doctors, nurses, reception, clinic
 * admins). A collapsible sidebar (remembered per account), a top bar with the
 * global search (Cmd/Ctrl+K), the active clinic, notifications and the account
 * menu, and a full-width work area. Below 1024px the sections open in a drawer.
 * Navigation only decides what is shown; the backend authorises every request.
 */
export function HyperspaceLayout({ navigation }: { navigation: Navigation }) {
  const { user } = useSession()
  const demoEnabled = useLocalDemoMode()
  const navigate = useNavigate()
  const logout = useLogout()
  const clinicName = useOwnClinicName()
  const unreadNotifications = useUnreadNotificationCount()
  const hasMessages = navigation.items.some((item) => item.badge === 'messages')
  const unreadConversations = useUnreadConversationsCount(hasMessages)
  const [collapsed, toggleCollapsed] = useSidebarPreference(user?.id ?? 'anonymous')
  const sessionLock = useSessionLock(user)
  useLiveEvents(Boolean(user) && !sessionLock.locked)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const { items, homePath, account, areaLabel } = navigation

  usePageTitleAndFocus(navigation, mainRef)

  // Cmd+K (macOS) / Ctrl+K (elsewhere) opens the global search from anywhere in Hyperspace.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const closeSearch = useCallback(() => {
    setSearchOpen(false)
    searchButtonRef.current?.focus()
  }, [])

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    menuButtonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!drawerOpen || typeof window.matchMedia !== 'function') return
    const desktop = window.matchMedia(DESKTOP_QUERY)
    const onChange = () => desktop.matches && setDrawerOpen(false)
    desktop.addEventListener?.('change', onChange)
    return () => desktop.removeEventListener?.('change', onChange)
  }, [drawerOpen])

  if (!user) return null
  // Locked: the workspace is unmounted, not hidden. Nothing clinical stays on screen or in memory.
  if (sessionLock.locked) {
    return <LockScreen name={user.full_name} onUnlock={sessionLock.unlock} onLogout={() => logout.mutate()} logoutPending={logout.isPending} demo={demoEnabled === true} />
  }

  const badges: BadgeCounts = {
    notifications: unreadNotifications.data?.count ?? 0,
    messages: unreadConversations,
  }
  const anyBadge = items.some((item) => item.badge && badges[item.badge] > 0)
  const logoutLabel = logout.isPending ? 'A sair…' : logout.isError ? 'Tentar sair novamente' : 'Sair'
  const shortcut = isMac() ? '⌘K' : 'Ctrl K'

  return (
    <div className="hs flex min-h-screen flex-col bg-white text-slate-900">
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
          aria-describedby={anyBadge ? 'hs-menu-news' : undefined}
          aria-expanded={drawerOpen}
          aria-controls={DRAWER_ID}
          onClick={() => setDrawerOpen((open) => !open)}
        >
          <Icon name="menu" className="h-5 w-5" />
          {anyBadge && (
            <>
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" aria-hidden="true" />
              <span id="hs-menu-news" className="sr-only">Tem itens por ler</span>
            </>
          )}
        </button>
        <SidebarToggle collapsed={collapsed} onToggle={toggleCollapsed} controls="hs-sidebar" />
        <ShellBrand homePath={homePath} product="Hyperspace" clinicName={clinicName} demo={demoEnabled === true} />

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <button
            ref={searchButtonRef}
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-slate-100 px-3.5 text-sm text-slate-500 hover:bg-slate-200 sm:w-64"
            aria-keyshortcuts="Meta+K Control+K"
          >
            <Icon name="search" className="h-4 w-4" />
            <span className="hidden flex-1 text-left sm:inline">Pesquisar…</span>
            <span className="sr-only sm:hidden">Pesquisar</span>
            <kbd className="hidden rounded-lg bg-white px-1.5 text-xs text-slate-500 shadow-[0_1px_1px_rgba(0,0,0,0.06)] sm:inline">{shortcut}</kbd>
          </button>
          <NotificationBell to="/app/notificacoes" count={badges.notifications} />
          <UserMenu
            name={user.full_name}
            areaLabel={areaLabel}
            account={account}
            onLogout={() => logout.mutate()}
            onLock={sessionLock.lock}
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
        <Sidebar id="hs-sidebar" items={items} homePath={homePath} badges={badges} collapsed={collapsed} />
        <main id="main-content" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 outline-none md:px-8 lg:px-10">
          <Outlet />
        </main>
      </div>

      <NavDrawer id={DRAWER_ID} open={drawerOpen} onClose={closeDrawer} items={items} homePath={homePath} badges={badges} />
      {searchOpen && <CommandPalette user={user} sections={items} onClose={closeSearch} />}
    </div>
  )
}

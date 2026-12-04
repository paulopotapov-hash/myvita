import { useEffect, useRef, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import type { Navigation } from '../lib/navItems'

/**
 * Shared by the patient (MyChart) and professional (Hyperspace) shells: screen
 * readers get the page name in the document title, and keyboard users land on
 * the new page's content after an in-app navigation instead of back at the top.
 * Not on first load, so the skip link stays the first tab stop.
 */
export function usePageTitleAndFocus(navigation: Navigation, mainRef: RefObject<HTMLElement | null>) {
  const location = useLocation()
  const previousPath = useRef<string | null>(null)
  const { items, homePath, account } = navigation

  useEffect(() => {
    const titled: Array<{ to: string; label: string; pageTitle?: string }> = [...items, { to: account.profile, label: 'Perfil' }, { to: account.security, label: 'Segurança' }]
    const current = titled
      .filter((item) => (item.to === homePath ? location.pathname === homePath : location.pathname.startsWith(item.to)))
      .sort((a, b) => b.to.length - a.to.length)[0]
    document.title = current ? `${current.pageTitle ?? current.label} · myVita` : 'myVita'
    if (previousPath.current !== null && previousPath.current !== location.pathname) mainRef.current?.focus()
    previousPath.current = location.pathname
  }, [location.pathname, items, homePath, account, mainRef])
}

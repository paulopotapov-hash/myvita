import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMyAvatarUrl } from '../hooks/useMyAvatarUrl'
import type { AccountLinks } from '../lib/navItems'
import { Avatar } from './Avatar'
import { Icon } from './Icon'

/**
 * The account corner of the header, the same in every area: tapping the avatar (photo or
 * initials) opens "O meu perfil"; the name and arrow next to it open the account menu
 * (Perfil, Segurança, Bloquear, Sair). The menu is a disclosure
 * (not an ARIA menu): plain links and a button, reachable with Tab, closed with
 * Escape, a tap outside, or after choosing an entry.
 */
export function UserMenu({ name, areaLabel, account, onLogout, onSwitchProfile, onLock, logoutLabel, logoutPending }: {
  name: string
  areaLabel: string
  account: AccountLinks
  onLogout: () => void
  onSwitchProfile?: () => void
  /** Hyperspace: lock the session without ending it. */
  onLock?: () => void
  logoutLabel: string
  logoutPending: boolean
}) {
  // The patient's approved photo or the professional's own photo; initials otherwise.
  const photoUrl = useMyAvatarUrl()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const itemClass = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-base text-slate-700 hover:bg-slate-100 disabled:opacity-60'
  return (
    <div ref={containerRef} className="relative flex items-center">
      <Link
        to={account.profile}
        aria-label="O meu perfil"
        title="O meu perfil"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100"
      >
        <Avatar name={name} photoUrl={photoUrl} />
      </Link>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Menu da conta"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-1.5 text-slate-600 hover:bg-slate-100 lg:px-2"
      >
        <span className="hidden max-w-48 truncate text-sm font-medium text-slate-800 lg:inline">{name}</span>
        <Icon name="chevronDown" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id="account-menu" className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-slate-100 bg-white p-2 shadow-lg">
          <Link to={account.profile} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-100">
            <Avatar name={name} size="lg" photoUrl={photoUrl} />
            <span className="min-w-0">
              <span className="block truncate text-base font-medium text-slate-900">{name}</span>
              <span className="block text-sm text-slate-600">{areaLabel}</span>
            </span>
          </Link>
          <ul className="mt-1 flex flex-col gap-1 border-t border-slate-100 pt-2">
            {onSwitchProfile && <li>
              <button type="button" className={itemClass} disabled={logoutPending} onClick={onSwitchProfile}>
                Trocar de perfil
              </button>
            </li>}
            <li>
              <Link to={account.profile} className={itemClass} onClick={() => setOpen(false)}>
                <Icon name="user" className="h-5 w-5" /> Perfil
              </Link>
            </li>
            <li>
              <Link to={account.security} className={itemClass} onClick={() => setOpen(false)}>
                <Icon name="shield" className="h-5 w-5" /> Segurança
              </Link>
            </li>
            {onLock && <li>
              <button type="button" className={itemClass} onClick={() => { setOpen(false); onLock() }}>
                <Icon name="key" className="h-5 w-5" /> Bloquear sessão
              </button>
            </li>}
            <li>
              <button type="button" className={itemClass} disabled={logoutPending} onClick={onLogout}>
                <Icon name="logout" className="h-5 w-5" /> {logoutLabel}
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  )
}

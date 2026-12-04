import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../Avatar'
import { Icon, type IconName } from '../Icon'

const OPTION = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none'

function Option({ icon, tone, label, onClick, to }: { icon: IconName; tone: string; label: string; onClick?: () => void; to?: string }) {
  const content = (
    <>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone}`}><Icon name={icon} className="h-4 w-4" /></span>
      {label}
    </>
  )
  return to ? (
    <Link role="menuitem" to={to} className={OPTION}>{content}</Link>
  ) : (
    <button type="button" role="menuitem" onClick={onClick} className={OPTION}>{content}</button>
  )
}

/**
 * Conversation header: back, the team member's photo and name, and a ⋮ menu: search the
 * conversation, its photos and files, book an appointment, and (at the bottom) the
 * conversation's state. Patients cannot change or close a conversation (only the care
 * team can), so the state only informs.
 */
export function ChatHeader({ backTo, name, photoUrl, subtitle, statusLabel, statusDescription, onSearch, onShowFiles, bookTo }: {
  backTo: string
  name: string
  photoUrl?: string | null
  subtitle: string
  statusLabel: string
  statusDescription: string
  onSearch: () => void
  onShowFiles: () => void
  bookTo?: string
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
      const at = items.indexOf(document.activeElement as HTMLElement)
      if (items.length === 0) return
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length
      items[next].focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const choose = (action: () => void) => () => {
    setOpen(false)
    action()
  }

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-slate-200/70 bg-white/85 px-2 backdrop-blur-xl lg:px-4">
      <Link
        to={backTo}
        aria-label="Voltar às mensagens"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-teal-700 hover:bg-slate-100"
      >
        <Icon name="back" strokeWidth={2.2} />
      </Link>
      <Avatar name={name} photoUrl={photoUrl} />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-bold text-slate-900">{name}</h1>
        <p className="truncate text-sm text-slate-500">{subtitle}</p>
      </div>
      <div ref={containerRef} className="relative">
        <button
          ref={buttonRef}
          type="button"
          aria-label="Mais opções"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="conversation-options"
          onClick={() => setOpen((value) => !value)}
          className={`inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 ${open ? 'bg-slate-100' : ''}`}
        >
          <Icon name="more" strokeWidth={3} />
        </button>
        {open && (
          <div
            ref={menuRef}
            id="conversation-options"
            role="menu"
            aria-label="Opções da conversa"
            className="absolute right-0 z-30 mt-2 w-72 rounded-2xl bg-white/95 p-1.5 shadow-2xl ring-1 ring-black/5 backdrop-blur-xl"
          >
            <Option icon="search" tone="bg-slate-100 text-slate-700" label="Pesquisar" onClick={choose(onSearch)} />
            <Option icon="image" tone="bg-violet-100 text-violet-700" label="Fotografias e ficheiros" onClick={choose(onShowFiles)} />
            {bookTo && <Option icon="calendarPlus" tone="bg-teal-100 text-teal-700" label="Marcar consulta" to={bookTo} />}
            <section aria-label="Estado da conversa" className="mt-1.5 border-t border-slate-100 px-3 pb-2 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estado da conversa</p>
              <p className="mt-0.5 text-sm font-semibold text-teal-800">{statusLabel}</p>
              <p className="mt-0.5 text-sm text-slate-600">{statusDescription}</p>
            </section>
          </div>
        )}
      </div>
    </header>
  )
}

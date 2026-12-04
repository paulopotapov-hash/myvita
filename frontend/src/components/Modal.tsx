import { createPortal } from 'react-dom'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface Props {
  /** id of the element that names the dialog (its heading). */
  drawer?: boolean
  /** A wider sheet, for a document (a PDF) rather than a form. */
  wide?: boolean
  titleId: string
  onClose: () => void
  children: ReactNode
}

/**
 * Modal dialog: moves focus in, keeps Tab inside, closes on Escape, restores
 * focus to whatever opened it and stops the page behind from scrolling.
 */
export function Modal({ titleId, onClose, children, drawer, wide = false }: Props) {
  const panelRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.focus()

    // Escape is heard on the whole document while the modal is open: focus can drop to
    // <body> (e.g. the submit button disables during a request) and must not trap the user.
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onEscape)
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    panel.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onEscape)
      panel.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      opener?.focus()
    }
  }, [])

  // Rendered on <body>: a transformed or animated ancestor must never trap the overlay.
  return createPortal((
    <div className={'fixed inset-0 flex bg-black/30 backdrop-blur-[2px] ' + (drawer ? 'z-40 justify-end' : 'z-35 items-center justify-center p-4')}>
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={'max-h-full w-full ' + (wide ? 'max-w-3xl' : 'max-w-lg') + ' overflow-y-auto bg-white p-7 shadow-2xl outline-none ' + (drawer ? 'animate-sheet-in h-full' : 'animate-bubble-in rounded-2xl')}
      >
        {children}
      </section>
    </div>
  ), document.body)
}

import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

/**
 * "⋯" on a list row: its actions (Editar, Ocultar ao paciente, Apagar…) open in a small
 * menu instead of a row of buttons. A native <details> disclosure: keyboard and screen
 * readers get it for free; it closes after an action, on Escape and on a click outside.
 * Destructive actions (`data-danger`, e.g. "Apagar", "Desativar") are shown in red.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const details = ref.current
      if (details?.open && !details.contains(event.target as Node)) details.open = false
    }
    function onKeyDown(event: KeyboardEvent) {
      const details = ref.current
      if (event.key === 'Escape' && details?.open) {
        details.open = false
        details.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])
  return (
    <details ref={ref} className="group relative shrink-0">
      <summary
        aria-label={label}
        title={label}
        className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 group-open:bg-slate-100 [&::-webkit-details-marker]:hidden"
      >
        <Icon name="more" strokeWidth={3} className="h-5 w-5" />
      </summary>
      <div
        onClick={(event) => { if ((event.target as HTMLElement).closest('button')?.parentElement === event.currentTarget && ref.current) ref.current.open = false }}
        className="absolute right-0 top-full z-30 mt-1 flex w-64 flex-col rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_24px_48px_-20px_rgba(32,41,54,0.35)] [&>button]:min-h-10 [&>button]:w-full [&>button]:justify-start [&>button]:rounded-xl [&>button]:border-0 [&>button]:bg-transparent [&>button]:text-slate-900 [&>button]:px-3 [&>button]:font-medium [&>button:hover]:bg-slate-100 [&>button[data-danger]]:text-red-600"
      >
        {children}
      </div>
    </details>
  )
}

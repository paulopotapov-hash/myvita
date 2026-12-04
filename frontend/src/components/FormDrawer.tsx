import { useId, type ReactNode } from 'react'
import { Icon } from './Icon'
import { Modal } from './Modal'

/**
 * A section's create/edit form, opened from a button in the section header and shown in
 * a side sheet, so the page itself stays a calm list. Escape, the close button or a
 * successful save closes it (the caller decides when it is open).
 */
export function FormDrawer({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const titleId = useId()
  return (
    <Modal drawer wide={wide} titleId={titleId} onClose={onClose}>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
        <button type="button" aria-label="Fechar" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200">
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>
      {children}
    </Modal>
  )
}

/** A section title with its main action (e.g. "Nova medicação") on the right. */
export function SectionHeader({ id, title, children, action }: { id?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-xl font-bold tracking-tight text-slate-900">{title}</h2>
        {children}
      </div>
      {action}
    </div>
  )
}

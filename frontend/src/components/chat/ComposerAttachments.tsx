import { useEffect, useRef, useState } from 'react'
import { usePatientDocuments } from '../../hooks/useDocuments'
import { formatFileSize } from '../../lib/formatFile'
import type { DocumentPublic } from '../../types/api'
import { Icon } from '../Icon'
import { ACCEPT, checkFile } from './attachmentRules'
import type { PendingAttachment } from './attachmentRules'

/**
 * The "+" of the composer: a photo or file from the device, the camera (on a phone), or a
 * document already in the patient's record (sent by reference, no new copy).
 */
export function AttachmentMenu({ patientId, disabled, onPick, onError }: {
  patientId: string | null
  disabled: boolean
  onPick: (attachment: PendingAttachment) => void
  onError: (message: string) => void
}) {
  const [open, setOpen] = useState<'menu' | 'documents' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(null) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(null) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const chosen = (file: File | undefined) => {
    setOpen(null)
    if (!file) return
    const problem = checkFile(file)
    if (problem) {
      onError(problem)
      return
    }
    onPick({ kind: 'file', file, previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null })
  }

  const option = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-100'
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label="Anexar"
        aria-haspopup="menu"
        aria-expanded={open !== null}
        disabled={disabled}
        onClick={() => setOpen(open ? null : 'menu')}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200 disabled:opacity-50 ${open ? 'bg-slate-200' : ''}`}
      >
        <Icon name="plus" className={`h-6 w-6 transition-transform ${open ? 'rotate-45' : ''}`} />
      </button>
      <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" aria-hidden="true" tabIndex={-1}
        onChange={(event) => { chosen(event.target.files?.[0]); event.target.value = '' }} />
      <input ref={cameraInput} type="file" accept="image/jpeg,image/png" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1}
        onChange={(event) => { chosen(event.target.files?.[0]); event.target.value = '' }} />
      {open === 'menu' && (
        <div role="menu" aria-label="Anexar" className="absolute bottom-full left-0 z-20 mb-2 w-60 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-slate-200">
          <button type="button" role="menuitem" className={option} onClick={() => fileInput.current?.click()}>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-100 text-violet-700"><Icon name="image" className="h-4 w-4" /></span>
            Fotografia ou ficheiro
          </button>
          <button type="button" role="menuitem" className={option} onClick={() => cameraInput.current?.click()}>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-100 text-rose-700"><Icon name="camera" className="h-4 w-4" /></span>
            Câmara
          </button>
          {patientId && (
            <button type="button" role="menuitem" className={option} onClick={() => setOpen('documents')}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-sky-700"><Icon name="file" className="h-4 w-4" /></span>
              Documento da ficha
            </button>
          )}
        </div>
      )}
      {open === 'documents' && patientId && (
        <DocumentPicker patientId={patientId} onPick={(document) => { setOpen(null); onPick({ kind: 'document', document }) }} />
      )}
    </div>
  )
}

function DocumentPicker({ patientId, onPick }: { patientId: string; onPick: (document: DocumentPublic) => void }) {
  const documents = usePatientDocuments(patientId, 1, 50)
  return (
    <div role="dialog" aria-label="Escolher um documento da ficha" className="absolute bottom-full left-0 z-20 mb-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-slate-200">
      <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Documentos da ficha</p>
      {documents.isLoading && <p className="px-3 py-2 text-sm text-slate-500">A carregar…</p>}
      {documents.isError && <p role="alert" className="px-3 py-2 text-sm text-red-700">Não foi possível carregar os documentos.</p>}
      {documents.data?.items.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">Ainda não há documentos na ficha.</p>}
      <ul className="max-h-64 overflow-y-auto">
        {documents.data?.items.map((document) => (
          <li key={document.id}>
            <button type="button" onClick={() => onPick(document)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-100">
              <Icon name="file" className="h-4 w-4 shrink-0 text-slate-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">{document.title}</span>
                <span className="block truncate text-xs text-slate-500">{document.original_filename} · {formatFileSize(document.file_size)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What will be sent with the caption: a photo thumbnail or the file's name, removable. */
export function PendingAttachmentCard({ attachment, onRemove }: { attachment: PendingAttachment; onRemove: () => void }) {
  const name = attachment.kind === 'file' ? attachment.file.name : attachment.document.title
  const detail = attachment.kind === 'file'
    ? formatFileSize(attachment.file.size)
    : `Documento da ficha · ${formatFileSize(attachment.document.file_size)}`
  return (
    <div className="mb-2 flex items-center gap-3 rounded-xl bg-white p-2 shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]">
      {attachment.kind === 'file' && attachment.previewUrl ? (
        <img src={attachment.previewUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700"><Icon name="file" className="h-6 w-6" /></span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900">{name}</span>
        <span className="block text-xs text-slate-500">{detail}</span>
      </span>
      <button type="button" onClick={onRemove} aria-label={`Remover ${name}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
        <Icon name="close" className="h-4 w-4" />
      </button>
    </div>
  )
}

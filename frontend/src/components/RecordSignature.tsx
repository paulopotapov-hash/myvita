import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { toUserMessage } from '../lib/errorMessages'
import { formatDateTime } from '../lib/formatDate'
import { medicalRecordsService } from '../services/medicalRecords'
import type { MedicalRecordView } from '../types/api'
import { Button } from './Button'
import { ConfirmDialog } from './ConfirmDialog'
import { FormDrawer } from './FormDrawer'

/**
 * Signature state and addenda of a clinical note.
 *
 * The signature is the clinic's internal clinical signature (author, server
 * time, content hash) and makes the note immutable. It is not a qualified
 * electronic signature. A signed note is corrected through addenda only.
 * Patients see who signed and the addenda of notes shared with them.
 */
export function RecordSignature({ record, canWrite, signing, onSigningChange, amending, onAmendingChange }: {
  record: MedicalRecordView
  canWrite: boolean
  /** Controlled from the note's "⋯" menu: no inline "Assinar" button or adenda form then. */
  signing?: boolean
  onSigningChange?: (value: boolean) => void
  amending?: boolean
  onAmendingChange?: (value: boolean) => void
}) {
  const client = useQueryClient()
  const fieldId = useId()
  const fromMenu = onSigningChange !== undefined
  const [ownConfirming, setOwnConfirming] = useState(false)
  const confirming = fromMenu ? Boolean(signing) : ownConfirming
  const setConfirming = (value: boolean) => (fromMenu ? onSigningChange?.(value) : setOwnConfirming(value))
  const closeAmend = () => onAmendingChange?.(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const patientId = record.view === 'staff' ? record.patient_id : null
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['medical-records', record.id] })
    if (patientId) return client.invalidateQueries({ queryKey: ['patients', patientId, 'medical-records'] })
    return client.invalidateQueries({ queryKey: ['patients'] })
  }
  const sign = useMutation({
    mutationFn: () => medicalRecordsService.sign(record.id, record.view === 'staff' ? record.version : 1),
    onSuccess: refresh,
    onError: (failure) => setError(toUserMessage(failure)),
    onSettled: () => setConfirming(false),
  })
  const amend = useMutation({
    mutationFn: () => medicalRecordsService.addAddendum(record.id, text.trim()),
    onSuccess: () => {
      setText('')
      closeAmend()
      return refresh()
    },
    onError: (failure) => setError(toUserMessage(failure)),
  })
  const signed = Boolean(record.signed_at)
  const addenda = record.addenda ?? []
  const staff = record.view === 'staff' && canWrite

  return (
    <div className="mt-2 flex flex-col gap-2">
      {signed ? (
        <p className="text-xs text-slate-600">
          <span className="mr-2 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">Assinada</span>
          por {record.signed_by_name} em {formatDateTime(record.signed_at ?? '')} · assinatura clínica interna
        </p>
      ) : (
        staff && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-900">Por assinar</span>
            {!fromMenu && <Button variant="secondary" disabled={sign.isPending} onClick={() => { setError(''); setConfirming(true) }}>Assinar</Button>}
          </p>
        )
      )}
      {addenda.length > 0 && (
        <ul aria-label="Adendas" className="flex flex-col gap-2 border-l-2 border-slate-200 pl-3">
          {addenda.map((addendum) => (
            <li key={addendum.id} className="text-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Adenda · {addendum.author_name} · {formatDateTime(addendum.created_at)}</p>
              <p className="whitespace-pre-wrap text-slate-700">{addendum.content}</p>
            </li>
          ))}
        </ul>
      )}
      {signed && staff && !fromMenu && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            if (text.trim()) amend.mutate()
          }}
        >
          <label htmlFor={fieldId} className="text-xs font-medium text-slate-700">Nova adenda (a nota assinada não é alterada)</label>
          <textarea id={fieldId} value={text} maxLength={20000} onChange={(event) => setText(event.target.value)} className="min-h-16 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div><Button type="submit" variant="secondary" disabled={amend.isPending || !text.trim()}>{amend.isPending ? 'A gravar…' : 'Acrescentar adenda'}</Button></div>
        </form>
      )}
      {signed && staff && fromMenu && amending && (
        <FormDrawer title="Nova adenda" onClose={() => { if (!amend.isPending) closeAmend() }}>
          <p className="mb-4 text-sm text-slate-500">A nota assinada não é alterada: a adenda fica registada por baixo dela.</p>
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            if (text.trim()) amend.mutate()
          }}
        >
          <label htmlFor={fieldId} className="text-xs font-medium text-slate-700">Nova adenda (a nota assinada não é alterada)</label>
          <textarea id={fieldId} value={text} maxLength={20000} onChange={(event) => setText(event.target.value)} className="min-h-16 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div><Button type="submit" variant="secondary" disabled={amend.isPending || !text.trim()}>{amend.isPending ? 'A gravar…' : 'Acrescentar adenda'}</Button></div>
        </form>
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </FormDrawer>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {confirming && (
        <ConfirmDialog
          title="Assinar esta nota?"
          description="Depois de assinada, a nota deixa de poder ser editada. Correções futuras são feitas por adenda."
          confirmLabel="Assinar nota"
          isPending={sign.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => sign.mutate()}
        />
      )}
    </div>
  )
}

import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from './Button'
import { FormDrawer } from './FormDrawer'
import { Icon } from './Icon'
import { LoadingSpinner } from './LoadingSpinner'
import { useObjectUrl } from '../hooks/useObjectUrl'
import { toUserMessage } from '../lib/errorMessages'
import { medicationsService } from '../services/medications'
import type { MedicationFields } from '../types/api'

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

/** The prescription's PDF in a side sheet, with a download. */
function PrescriptionSheet({ medication, onClose }: { medication: MedicationFields; onClose: () => void }) {
  const file = useQuery({
    queryKey: ['medications', medication.id, 'prescription'],
    queryFn: async ({ signal }) => (await medicationsService.prescription(medication.id, signal)).blob,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  })
  const url = useObjectUrl(file.data)
  const download = useMutation({
    mutationFn: async () => {
      const { blob, filename } = await medicationsService.downloadPrescription(medication.id)
      save(blob, filename ?? 'prescricao.pdf')
    },
  })
  return (
    <FormDrawer title={`Prescrição: ${medication.name}`} onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-500">{medication.prescribed_by ? `Prescrita por ${medication.prescribed_by}` : 'Prescrição da equipa clínica'}</p>
          <Button variant="secondary" onClick={() => download.mutate()} isLoading={download.isPending} disabled={download.isPending}>
            <Icon name="download" className="h-4 w-4" />Transferir
          </Button>
        </div>
        {download.isError && <p role="alert" className="text-sm text-red-700">{toUserMessage(download.error)}</p>}
        {file.isLoading && <LoadingSpinner label="A abrir a prescrição…" />}
        {file.isError && <p role="alert" className="text-sm text-red-700">{toUserMessage(file.error)}</p>}
        {url && (
          <div className="rounded-xl bg-slate-200/70 p-3">
            <iframe src={`${url}#navpanes=0&view=FitH`} title={`Prescrição: ${medication.name}`} className="h-[78vh] w-full rounded-sm bg-white" />
          </div>
        )}
      </div>
    </FormDrawer>
  )
}

/**
 * "Ver prescrição" for a medication the care team prescribed: the formal document the
 * clinic issues (a patient's own declaration has none).
 */
export function PrescriptionButton({ medication, compact = false }: { medication: MedicationFields; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  if (medication.origin !== 'professional') return null
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={compact
          ? 'inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline'
          : 'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-teal-50 px-3 text-sm font-semibold text-teal-800 hover:bg-teal-100'}
      >
        <Icon name="file" className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        {compact ? 'Ver' : 'Ver prescrição'}
        {compact && <span className="sr-only">{` a prescrição de ${medication.name}`}</span>}
      </button>
      {open && <PrescriptionSheet medication={medication} onClose={() => setOpen(false)} />}
    </>
  )
}

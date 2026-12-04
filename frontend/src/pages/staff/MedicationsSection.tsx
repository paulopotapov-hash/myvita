import { useState } from 'react'
import { Button } from '../../components/Button'
import { FormDrawer, SectionHeader } from '../../components/FormDrawer'
import { RowMenu } from '../../components/RowMenu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { FormMessage } from '../../components/FormMessage'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { ReasonDialog } from '../../components/ReasonDialog'
import { TextAreaField } from '../../components/TextAreaField'
import { TextField } from '../../components/TextField'
import { EntryBadges } from '../../components/clinicalHistory/EntryBadges'
import { PartialDateField } from '../../components/clinicalHistory/PartialDateField'
import {
  useCreateMedication,
  useDeactivateMedication,
  useMedicationAction,
  useMedications,
  useUpdateMedication,
} from '../../hooks/useClinicalData'
import { formErrorsFrom, toUserMessage } from '../../lib/errorMessages'
import { formatDate } from '../../lib/formatDate'
import { formatPartialDate } from '../../lib/partialDate'
import {
  EMPTY_MEDICATION_FORM,
  medicationToForm,
  toCreatePayload,
  toUpdatePayload,
} from '../../lib/medicationPayloads'
import { declaredMedicationFormSchema, medicationFormSchema, zodErrorsToRecord } from '../../lib/validation'
import type { MedicationFormValues } from '../../lib/validation'
import type { MedicationFields, MedicationStatus, MedicationView } from '../../types/api'
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid'
import { PrescriptionButton } from '../../components/PrescriptionViewer'

const FORM_FIELDS = ['name', 'dosage', 'route', 'frequency', 'instructions', 'start_date', 'end_date'] as const

const STATUS_LABELS: Record<MedicationStatus, string> = {
  active: 'Ativa',
  completed: 'Concluída',
  discontinued: 'Descontinuada',
}

const FINISH_COPY = {
  completed: {
    confirm: 'Marcar esta medicação como concluída? Deixa de poder ser editada.',
    success: 'Medicação concluída.',
  },
  discontinued: {
    confirm: 'Descontinuar esta medicação? Deixa de poder ser editada.',
    success: 'Medicação descontinuada.',
  },
} as const

type Dialog =
  | { kind: 'confirm'; medication: MedicationView }
  | { kind: 'hide'; medication: MedicationView }
  | { kind: 'remove'; medication: MedicationView }

interface Props {
  patientId: string
  /** Doctor or nurse on the care team: prescribe, edit, finish, confirm, hide, delete. */
  canWrite: boolean
  /** The patient's own page: declare medication and change their unconfirmed declarations. */
  canDeclare?: boolean
  /** The section's heading (the patient's page calls it "Prescrições e medicação"). */
  title?: string
}

/**
 * Medication of one patient, current first ("sem fim = atual") then the history.
 * Each item shows whether a professional confirmed it or the patient declared it.
 */
export function MedicationsSection({ patientId, canWrite, canDeclare = false, title = 'Medicação' }: Props) {
  const medications = useMedications(patientId)
  const create = useCreateMedication(patientId)
  const update = useUpdateMedication(patientId)
  const deactivate = useDeactivateMedication(patientId)
  const action = useMedicationAction(patientId)
  const [editing, setEditing] = useState<MedicationFields | null>(null)
  const [form, setForm] = useState<MedicationFormValues>(EMPTY_MEDICATION_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const formRef = useFocusFirstInvalid(errors)
  const [success, setSuccess] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [dialogError, setDialogError] = useState('')
  const [dose, setDose] = useState('')
  const [startDate, setStartDate] = useState('')
  const declaring = !canWrite && canDeclare
  const showForm = canWrite || canDeclare
  const [formOpen, setFormOpen] = useState(false)

  const saving = create.isPending || (editing !== null && update.isPending)
  const busy = create.isPending || update.isPending || deactivate.isPending || action.isPending

  function setField(key: keyof MedicationFormValues, value: string) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function resetForm() {
    setFormOpen(false)
    setEditing(null)
    setForm(EMPTY_MEDICATION_FORM)
    setErrors({})
  }

  function startEdit(medication: MedicationFields) {
    setEditing(medication)
    setForm(medicationToForm(medication))
    setErrors({})
    setSuccess('')
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setSuccess('')
    const result = (declaring ? declaredMedicationFormSchema : medicationFormSchema).safeParse(form)
    if (!result.success) {
      setErrors(zodErrorsToRecord(result.error))
      return
    }
    setErrors({})
    const onError = (error: unknown) => setErrors(formErrorsFrom(error, FORM_FIELDS))

    if (editing) {
      const payload = toUpdatePayload(result.data, editing)
      if (Object.keys(payload).length === 0) {
        setErrors({ _root: 'Não há alterações para guardar.' })
        return
      }
      update.mutate(
        { id: editing.id, payload },
        {
          onSuccess: () => {
            resetForm()
            setSuccess('Medicação atualizada.')
          },
          onError,
        },
      )
      return
    }
    create.mutate(toCreatePayload(result.data), {
      onSuccess: () => {
        resetForm()
        setSuccess(
          declaring
            ? 'Medicação declarada. Fica como «Declarado pelo paciente» até a equipa clínica a confirmar.'
            : 'Medicação adicionada.',
        )
      },
      onError,
    })
  }

  function finish(medication: MedicationFields, outcome: keyof typeof FINISH_COPY) {
    if (busy) return
    if (!window.confirm(`${FINISH_COPY[outcome].confirm} (${medication.name})`)) return
    setSuccess('')
    setErrors({})
    const options = {
      onSuccess: () => {
        if (editing?.id === medication.id) resetForm()
        setSuccess(FINISH_COPY[outcome].success)
      },
      onError: (error: unknown) => setErrors({ _root: toUserMessage(error) }),
    }
    if (outcome === 'completed') update.mutate({ id: medication.id, payload: { status: 'completed' } }, options)
    else deactivate.mutate(medication.id, options)
  }

  function openDialog(next: Dialog) {
    setSuccess('')
    setErrors({})
    setDialogError('')
    setDose(next.medication.dosage ?? '')
    setStartDate('')
    setDialog(next)
  }

  function runAction(variables: Parameters<typeof action.mutate>[0], message: string) {
    action.mutate(variables, {
      onSuccess: () => {
        setDialog(null)
        if (editing?.id === variables.id) resetForm()
        setSuccess(message)
      },
      onError: (error) => {
        if (dialog) setDialogError(toUserMessage(error))
        else setErrors({ _root: toUserMessage(error) })
      },
    })
  }

  const items = medications.data?.items ?? []
  const total = medications.data?.total ?? 0
  const current = items.filter((medication) => medication.status === 'active')
  const past = items.filter((medication) => medication.status !== 'active')

  function renderItem(medication: MedicationView) {
    const hidden = medication.view === 'staff' && medication.hidden
    const ownDeclaration = medication.view === 'patient' && medication.can_edit
    return (
      <li key={medication.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p id={`medication-${medication.id}`} className="font-medium">
              {medication.name}{medication.dosage ? ` · ${medication.dosage}` : ''}
            </p>
            {/* Active vs ended is already said by the "Atual" / "Histórico" groups; only discontinued is worth a word. */}
            {medication.status === 'discontinued' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{STATUS_LABELS[medication.status]}</span>}
            <EntryBadges confirmed={medication.confirmed} hidden={hidden} />
          </div>
          <p className="text-sm text-slate-500">
            {medication.start_date ? `Início ${formatPartialDate(medication.start_date)}` : 'Início não indicado'}
            {medication.end_date && ` · Fim ${formatDate(medication.end_date)}`}
            {medication.route && ` · Via ${medication.route}`}
            {medication.frequency && ` · ${medication.frequency}`}
            {medication.prescribed_by && ` · Prescrito por ${medication.prescribed_by}`}
          </p>
          {medication.instructions && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{medication.instructions}</p>}
          {medication.origin === 'professional' && <div className="mt-2"><PrescriptionButton medication={medication} /></div>}
          {medication.view === 'staff' && medication.hidden && medication.hidden_reason && (
            <p className="mt-1 text-sm text-slate-600">Motivo para ocultar: {medication.hidden_reason}</p>
          )}
        </div>
        {canWrite && (
          <RowMenu label={`Ações: ${medication.name}`}>
            {medication.status === 'active' && (
              <>
                <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => startEdit(medication)}>Editar</Button>
                <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} isLoading={update.isPending && update.variables?.id === medication.id && update.variables.payload.status === 'completed'} onClick={() => finish(medication, 'completed')}>Concluir</Button>
                <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} isLoading={deactivate.isPending && deactivate.variables === medication.id} onClick={() => finish(medication, 'discontinued')}>Descontinuar</Button>
              </>
            )}
            {!medication.confirmed && (
              <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => openDialog({ kind: 'confirm', medication })}>Confirmar</Button>
            )}
            {hidden ? (
              <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => runAction({ kind: 'show', id: medication.id }, 'A medicação voltou a estar visível para o paciente.')}>Mostrar ao paciente</Button>
            ) : (
              <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => openDialog({ kind: 'hide', medication })}>Ocultar ao paciente</Button>
            )}
            <Button data-danger variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => openDialog({ kind: 'remove', medication })}>Apagar</Button>
          </RowMenu>
        )}
        {declaring && ownDeclaration && (
          <RowMenu label={`Ações: ${medication.name}`}>
            <Button variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => startEdit(medication)}>Editar</Button>
            <Button data-danger variant="secondary" aria-describedby={`medication-${medication.id}`} disabled={busy} onClick={() => openDialog({ kind: 'remove', medication })}>Apagar</Button>
          </RowMenu>
        )}
      </li>
    )
  }

  return (
    <section aria-labelledby="medications-title" className="flex flex-col">
      <SectionHeader id="medications-title" title={title} action={showForm && (
        <Button onClick={() => { resetForm(); setSuccess(''); setFormOpen(true) }}>{declaring ? 'Nova declaração' : 'Nova medicação'}</Button>
      )} />
      {showForm && (formOpen || editing !== null) && (
        <FormDrawer title={editing ? `Editar ${editing.name}` : declaring ? 'Declarar medicação' : 'Nova medicação'} onClose={resetForm}>
        <form id="declarar-medicacao" ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
          {declaring && !editing && (
            <p className="text-sm text-slate-500">
              Regista medicação que tomas e que a equipa clínica ainda não conhece. Fica como «Declarado pelo paciente» até ser confirmada.
            </p>
          )}
          <TextField label="Medicamento" required value={form.name} onChange={(event) => setField('name', event.target.value)} error={errors.name} maxLength={200} />
          <TextField label={declaring ? 'Dosagem (opcional)' : 'Dosagem'} required={!declaring} value={form.dosage} onChange={(event) => setField('dosage', event.target.value)} error={errors.dosage} maxLength={200} />
          <TextField label="Via de administração (opcional)" value={form.route} onChange={(event) => setField('route', event.target.value)} error={errors.route} maxLength={100} />
          <TextField label="Frequência (opcional)" value={form.frequency} onChange={(event) => setField('frequency', event.target.value)} error={errors.frequency} maxLength={100} />
          {declaring ? (
            <PartialDateField label="Data de início" value={form.start_date} onChange={(value) => setField('start_date', value)} error={errors.start_date} />
          ) : (
            <TextField label="Data de início" required type="date" value={form.start_date} onChange={(event) => setField('start_date', event.target.value)} error={errors.start_date} />
          )}
          <TextField label="Data de fim (opcional)" type="date" value={form.end_date} onChange={(event) => setField('end_date', event.target.value)} error={errors.end_date} />
          <div>
            <TextAreaField label="Instruções (opcional)" value={form.instructions} onChange={(event) => setField('instructions', event.target.value)} error={errors.instructions} maxLength={2000} />
          </div>
          {errors._root && <FormMessage kind="error">{errors._root}</FormMessage>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={saving} disabled={busy}>
              {editing ? 'Guardar alterações' : declaring ? 'Declarar medicação' : 'Adicionar medicação'}
            </Button>
            {editing && (
              <Button variant="secondary" disabled={busy} onClick={resetForm}>
                Cancelar edição
              </Button>
            )}
          </div>
        </form>
        </FormDrawer>
      )}
      {errors._root && !(showForm && (formOpen || editing !== null)) && <FormMessage kind="error" className="mb-3">{errors._root}</FormMessage>}
      {success && <FormMessage kind="success" className="mb-3">{success}</FormMessage>}

      {medications.isLoading && <LoadingSpinner />}
      {medications.isError && <ErrorState message={toUserMessage(medications.error)} onRetry={() => medications.refetch()} />}
      {medications.data && items.length === 0 && (
        <EmptyState title="Sem medicação" description={canWrite ? 'Usa «Nova medicação» para adicionar a primeira.' : undefined} />
      )}
      {current.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold text-slate-700">Atual</h3>
          <ul aria-label="Medicação atual" className="divide-y divide-slate-100">{current.map(renderItem)}</ul>
        </>
      )}
      {past.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-semibold text-slate-700">Histórico</h3>
          <ul aria-label="Histórico de medicação" className="divide-y divide-slate-100">{past.map(renderItem)}</ul>
        </>
      )}
      {total > items.length && (
        <p className="mt-3 text-sm text-slate-500">A mostrar as {items.length} medicações mais recentes de {total}.</p>
      )}

      {dialog?.kind === 'confirm' && (
        <ConfirmDialog
          title="Confirmar medicação"
          description={`Confirmas «${dialog.medication.name}», declarada pelo paciente? Podes completar a dosagem.`}
          confirmLabel="Confirmar"
          isPending={action.isPending}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            runAction(
              { kind: 'confirm', id: dialog.medication.id, dosage: dose.trim() || undefined, startDate: startDate || undefined },
              'Medicação confirmada.',
            )
          }
        >
          <div className="mt-4 flex flex-col gap-3">
            <TextField label="Dosagem (opcional)" value={dose} maxLength={200} onChange={(event) => setDose(event.target.value)} />
            {/* The patient may have given only "2020" or "março 2020", or no date at all. */}
            {(dialog.medication.start_date?.length ?? 0) !== 10 && (
              <TextField
                label={`Data de início completa (opcional)${dialog.medication.start_date ? `, declarada: ${formatPartialDate(dialog.medication.start_date)}` : ''}`}
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            )}
          </div>
          {dialogError && <p role="alert" className="mt-3 text-sm text-red-600">{dialogError}</p>}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'hide' && (
        <ReasonDialog
          title="Ocultar ao paciente"
          description={`«${dialog.medication.name}» deixa de aparecer ao paciente até a voltares a mostrar. O motivo fica registado.`}
          confirmLabel="Ocultar"
          reasonLabel="Motivo"
          isPending={action.isPending}
          error={dialogError}
          onCancel={() => setDialog(null)}
          onConfirm={(reason) => runAction({ kind: 'hide', id: dialog.medication.id, reason }, 'Medicação ocultada ao paciente.')}
        />
      )}
      {dialog?.kind === 'remove' && (
        <ReasonDialog
          title={declaring ? 'Apagar declaração' : 'Apagar medicação'}
          description={`«${dialog.medication.name}» deixa de aparecer na lista. A remoção fica registada.`}
          confirmLabel="Apagar"
          reasonLabel={canWrite ? 'Motivo' : undefined}
          isPending={action.isPending}
          error={dialogError}
          onCancel={() => setDialog(null)}
          onConfirm={(reason) => runAction({ kind: 'remove', id: dialog.medication.id, reason: reason || undefined }, 'Medicação apagada.')}
        />
      )}
    </section>
  )
}

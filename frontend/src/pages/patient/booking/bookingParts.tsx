import { useEffect, useRef, useState } from 'react'
import { Avatar } from '../../../components/Avatar'
import { Button } from '../../../components/Button'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorState } from '../../../components/ErrorState'
import { FormDrawer } from '../../../components/FormDrawer'
import { FormMessage } from '../../../components/FormMessage'
import { Icon } from '../../../components/Icon'
import { LoadingSpinner } from '../../../components/LoadingSpinner'
import { TextAreaField } from '../../../components/TextAreaField'
import { clinicDateKey, formatClinicDay, formatClinicShortDay, formatClinicTime } from '../../../lib/clinicTime'
import type { SlotsResult } from '../../../hooks/useScheduling'
import { toUserMessage } from '../../../lib/errorMessages'
import { staffPhotoImageUrl } from '../../../services/staffPhotos'
import type { AppointmentTypeOption, KnownProfessional, Slot } from '../../../types/scheduling'

/** Days shown per professional before "Mais horários". */
const DAYS_SHOWN = 3

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-10 rounded-full border px-4 text-sm font-medium ${selected ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'}`}
    >
      {children}
    </button>
  )
}

export interface TypeOption {
  id: string
  label: string
  /** "30 minutos · Dermatologia". */
  detail: string
  byRequest: boolean
}

/**
 * "Tipo de consulta" as one field that opens the list (instead of every type on the page).
 * Closes on a choice, on Escape (back to the field) and on a click outside.
 */
export function TypePicker({ options, selectedId, onChoose }: { options: TypeOption[]; selectedId: string; onChoose: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selected = options.find((item) => item.id === selectedId) ?? null
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls="booking-type-list"
        aria-label={`Tipo de consulta: ${selected ? selected.label : 'por escolher'}`}
        onClick={() => setOpen((current) => !current)}
        className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border bg-white px-4 py-2 text-left ${open ? 'border-teal-600' : 'border-slate-200 hover:border-teal-300'}`}
      >
        <span className="min-w-0">
          <span className={`block truncate font-medium ${selected ? 'text-slate-900' : 'text-slate-500'}`}>{selected ? selected.label : 'Escolhe o tipo de consulta'}</span>
          {selected && <span className="block text-sm text-slate-500">{selected.detail}{selected.byRequest ? ' · por pedido' : ''}</span>}
        </span>
        <Icon name="chevronDown" className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul id="booking-type-list" aria-label="Tipos de consulta" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
          {options.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selectedId}
                onClick={() => { onChoose(item.id); setOpen(false); triggerRef.current?.focus() }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left ${item.id === selectedId ? 'bg-teal-50' : 'hover:bg-slate-50'}`}
              >
                <span className="min-w-0">
                  <span className="block font-medium text-slate-900">{item.label}</span>
                  <span className="block text-sm text-slate-500">{item.detail}</span>
                </span>
                {item.byRequest && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Por pedido</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function photoUrl(photoId: string | null | undefined) {
  return photoId ? staffPhotoImageUrl(photoId) : null
}

const slotWhen = (slot: Slot) => `${formatClinicDay(slot.starts_at)}, ${formatClinicTime(slot.starts_at)}`

/**
 * "Com quem já conheces": the professionals the patient last saw, each with the next free
 * slot (one tap, then the confirmation) and a way to see all their times.
 */
export function KnownProfessionals({ items, onBook, onMore }: {
  items: KnownProfessional[]
  onBook: (item: KnownProfessional, slot: Slot) => void
  onMore: (item: KnownProfessional) => void
}) {
  return (
    <section aria-labelledby="booking-known" className="flex flex-col gap-3">
      <h2 id="booking-known" className="text-lg font-semibold text-slate-900">Com quem já conheces</h2>
      {/* A row to swipe on a phone, a grid from tablet up. */}
      <ul className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
        {items.map((item) => (
          <li key={item.staff_id} className="flex w-64 shrink-0 snap-start flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:w-auto">
            <div className="flex items-center gap-3">
              <Avatar name={item.full_name} photoUrl={photoUrl(item.photo_id)} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{item.full_name}</p>
                <p className="truncate text-sm text-slate-500">{item.specialty ?? item.appointment_type}</p>
              </div>
            </div>
            {item.next_slot ? (
              <button
                type="button"
                onClick={() => onBook(item, item.next_slot as Slot)}
                aria-label={`Marcar com ${item.full_name}: ${slotWhen(item.next_slot)}`}
                className="flex flex-col items-start rounded-xl bg-teal-50 px-3 py-2 text-left hover:bg-teal-100"
              >
                <span className="text-xs text-teal-800">Próxima vaga</span>
                <span className="text-sm font-semibold text-teal-900 first-letter:uppercase">{slotWhen(item.next_slot)}</span>
              </button>
            ) : (
              <p className="text-sm text-slate-500">{item.booking_mode === 'request' ? 'Marcada por pedido: a clínica propõe o horário.' : 'Sem vagas nas próximas semanas.'}</p>
            )}
            <button type="button" onClick={() => onMore(item)} className="self-start text-sm font-medium text-teal-700 underline-offset-2 hover:underline">
              {item.booking_mode === 'request' ? 'Pedir consulta' : 'Outros horários'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Free slots as one card per professional, each with its next days and times. */
export function SlotsByProfessional({ slots, known, photos, onSelect, onMore }: {
  slots: SlotsResult
  /** Professionals the patient already saw (marked on their card). */
  known: Set<string>
  photos: Map<string, string | null>
  onSelect: (slot: Slot) => void
  onMore?: () => void
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const byStaff = new Map<string, { name: string; days: Map<string, Slot[]> }>()
  for (const slot of slots.data ?? []) {
    const card = byStaff.get(slot.staff_id) ?? { name: slot.staff_name, days: new Map<string, Slot[]>() }
    const day = clinicDateKey(slot.starts_at)
    card.days.set(day, [...(card.days.get(day) ?? []), slot])
    byStaff.set(slot.staff_id, card)
  }
  return (
    <div className="flex flex-col gap-3">
      {slots.isLoading && <LoadingSpinner label="A procurar horários livres…" />}
      {slots.isError && <ErrorState message={toUserMessage(slots.error)} onRetry={() => slots.refetch()} />}
      {slots.data && slots.data.length === 0 && !slots.isLoading && <EmptyState title="Sem horários livres nestes dias" description={onMore ? 'Procura mais à frente.' : undefined} />}
      <ul className="flex flex-col gap-3">
        {[...byStaff.entries()].map(([staffId, card]) => {
          const days = [...card.days.values()]
          const open = expanded.has(staffId)
          return (
            <li key={staffId} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center gap-3">
                <Avatar name={card.name} size="sm" photoUrl={photoUrl(photos.get(staffId))} />
                <p className="font-semibold text-slate-900">{card.name}</p>
                {known.has(staffId) && <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Já tiveste consulta</span>}
              </div>
              <div className="flex flex-col gap-3">
                {(open ? days : days.slice(0, DAYS_SHOWN)).map((daySlots) => (
                  <div key={daySlots[0].starts_at} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                    <h3 className="w-24 shrink-0 pt-2 text-sm font-medium text-slate-600 first-letter:uppercase">{formatClinicShortDay(daySlots[0].starts_at)}</h3>
                    <ul className="flex flex-wrap gap-2">
                      {daySlots.map((slot) => (
                        <li key={slot.starts_at}>
                          <button
                            type="button"
                            aria-label={`${slotWhen(slot)}, ${card.name}`}
                            onClick={() => onSelect(slot)}
                            className="min-h-10 min-w-16 rounded-lg border border-teal-200 bg-white px-3 text-sm font-medium text-teal-800 hover:bg-teal-50"
                          >
                            {formatClinicTime(slot.starts_at)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {days.length > DAYS_SHOWN && (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setExpanded((current) => {
                    const next = new Set(current)
                    if (open) next.delete(staffId)
                    else next.add(staffId)
                    return next
                  })}
                  className="mt-3 text-sm font-medium text-teal-700 underline-offset-2 hover:underline"
                >
                  {open ? 'Ver menos dias' : days.length - DAYS_SHOWN === 1 ? 'Ver mais 1 dia' : `Ver mais ${days.length - DAYS_SHOWN} dias`}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {onMore && slots.data && !slots.isLoading && <Button variant="secondary" onClick={onMore}>Procurar mais à frente</Button>}
    </div>
  )
}

/** The chosen slot, the reason and the clinic's rules, then "Confirmar marcação". */
export function ConfirmBookingDrawer({ type, specialty, slot, address, deadlineHours, isPending, error, onConfirm, onClose }: {
  type: AppointmentTypeOption
  specialty: string | null
  slot: Slot
  address: string | null
  deadlineHours: number | null
  isPending: boolean
  error: string
  onConfirm: (reason: string) => void
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  return (
    <FormDrawer title="Confirmar marcação" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <dl className="grid gap-2 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-slate-500">Consulta</dt><dd className="font-medium">{type.name} ({type.duration_minutes} min)</dd>
          {specialty && (<><dt className="text-slate-500">Especialidade</dt><dd className="font-medium">{specialty}</dd></>)}
          <dt className="text-slate-500">Profissional</dt><dd className="font-medium">{slot.staff_name}</dd>
          <dt className="text-slate-500">Data</dt><dd className="font-medium first-letter:uppercase">{formatClinicDay(slot.starts_at)}</dd>
          <dt className="text-slate-500">Hora</dt><dd className="font-medium">{formatClinicTime(slot.starts_at)}–{formatClinicTime(slot.ends_at)}</dd>
          <dt className="text-slate-500">Local</dt><dd className="font-medium">{address ?? 'Na clínica'}</dd>
        </dl>
        <TextAreaField label="Motivo da consulta (opcional)" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
        {deadlineHours !== null && <p className="text-sm text-slate-500">Podes cancelar ou remarcar na app até {deadlineHours} horas antes.</p>}
        <Button isLoading={isPending} onClick={() => onConfirm(reason.trim())}>Confirmar marcação</Button>
      </div>
    </FormDrawer>
  )
}

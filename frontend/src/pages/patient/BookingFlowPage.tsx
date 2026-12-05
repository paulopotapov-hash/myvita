import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { FormMessage } from '../../components/FormMessage'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { RequestPreferencesForm } from '../../components/scheduling/RequestPreferencesForm'
import {
  useAppointmentTypes,
  useBook,
  useBookableProfessionals,
  useBookingSettings,
  useKnownProfessionals,
  useSlots,
  useSpecialties,
} from '../../hooks/useScheduling'
import { ApiError } from '../../lib/apiClient'
import { addDays, clinicToday } from '../../lib/clinicTime'
import { toUserMessage } from '../../lib/errorMessages'
import { appointmentRequestsService } from '../../services/appointmentRequests'
import type { AppointmentRequestCreate } from '../../types/api'
import type { AppointmentTypeOption, Slot } from '../../types/scheduling'
import { Chip, ConfirmBookingDrawer, KnownProfessionals, SlotsByProfessional, TypePicker } from './booking/bookingParts'

const WINDOW_DAYS = 14
const ANY = ''

/**
 * "Marcar consulta" on one page: the professionals the patient already saw, each with the
 * next free slot; the type of consultation; then the free slots of every professional
 * (or one), as cards. A time opens the confirmation. A "Só por pedido" type asks for the
 * patient's preferences instead and the clinic proposes a time. The choice lives in the
 * address (?tipo=&profissional=), so it can be linked and survives a reload. Nothing is
 * shown as booked until the server confirms it.
 */
export function BookingFlowPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const typeId = params.get('tipo') ?? ''
  const staffId = params.get('profissional') ?? ANY
  const types = useAppointmentTypes()
  const specialties = useSpecialties()
  const settings = useBookingSettings()
  const known = useKnownProfessionals()
  const book = useBook()
  const queryClient = useQueryClient()
  const ask = useMutation({
    mutationFn: (payload: AppointmentRequestCreate) => appointmentRequestsService.create(payload),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['appointment-requests'] }),
  })
  const today = clinicToday()
  const [windowEnd, setWindowEnd] = useState(() => addDays(today, WINDOW_DAYS - 1))
  const [chosen, setChosen] = useState<{ type: AppointmentTypeOption; slot: Slot } | null>(null)
  const [error, setError] = useState('')

  const activeTypes = [...(types.data ?? [])].filter((item) => item.active).sort((a, b) => a.name.localeCompare(b.name, 'pt'))
  const type = activeTypes.find((item) => item.id === typeId) ?? null
  const byRequest = type?.booking_mode === 'request'
  const specialtyName = new Map((specialties.data ?? []).map((item) => [item.id, item.name]))
  const repeatedNames = new Set(activeTypes.map((item) => item.name).filter((name, index, all) => all.indexOf(name) !== index))
  const professionals = useBookableProfessionals(type?.id ?? '')
  const slots = useSlots(type && !byRequest ? type.id : '', today, windowEnd, staffId || undefined)
  const horizonEnd = settings.data ? addDays(today, settings.data.booking_horizon_days) : today
  const knownIds = new Set((professionals.data ?? []).filter((item) => item.known).map((item) => item.id))
  const photos = new Map((professionals.data ?? []).map((item) => [item.id, item.photo_id ?? null]))

  function choose(nextType: string, nextStaff = ANY) {
    const next = new URLSearchParams()
    if (nextType) next.set('tipo', nextType)
    if (nextStaff) next.set('profissional', nextStaff)
    setParams(next, { replace: true })
    setWindowEnd(addDays(today, WINDOW_DAYS - 1))
    setError('')
  }

  function confirm(reason: string) {
    if (!chosen) return
    setError('')
    const { type: bookedType, slot } = chosen
    book.mutate(
      { appointment_type_id: bookedType.id, staff_id: slot.staff_id, starts_at: slot.starts_at, ...(reason ? { reason } : {}) },
      {
        onSuccess: (appointment) => navigate(`/patient/consultas/${appointment.id}`, { state: { booked: true } }),
        onError: (failure) => {
          if (failure instanceof ApiError && failure.status === 409) {
            // Taken between showing and confirming: back to fresh slots.
            setChosen(null)
            setError(failure.detail ?? 'Este horário já não está disponível. Escolhe outro.')
            void slots.refetch()
            void known.refetch()
          } else {
            setError(toUserMessage(failure))
          }
        },
      },
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Marcar consulta</h1>
        <Link to="/patient/consultas" className="text-sm font-medium text-slate-600 underline">Voltar às consultas</Link>
      </div>
      {error && !chosen && <FormMessage kind="error">{error}</FormMessage>}

      {known.data && known.data.length > 0 && (
        <KnownProfessionals
          items={known.data}
          onBook={(item, slot) => {
            const option = activeTypes.find((candidate) => candidate.id === item.appointment_type_id)
            if (option) { setError(''); setChosen({ type: option, slot }) }
          }}
          onMore={(item) => choose(item.appointment_type_id, item.staff_id)}
        />
      )}

      <section aria-labelledby="booking-type" className="flex flex-col gap-3">
        <h2 id="booking-type" className="text-lg font-semibold text-slate-900">Tipo de consulta</h2>
        {types.isLoading && <LoadingSpinner />}
        {types.isError && <ErrorState message={toUserMessage(types.error)} onRetry={() => types.refetch()} />}
        {types.data && activeTypes.length === 0 && <EmptyState title="Ainda não há consultas para marcar online" description="Contacta a clínica." />}
        {activeTypes.length > 0 && (
          <TypePicker
            selectedId={typeId}
            onChoose={(id) => choose(id)}
            options={activeTypes.map((item) => ({
              id: item.id,
              label: repeatedNames.has(item.name) ? `${item.name} · ${specialtyName.get(item.specialty_id) ?? ''}` : item.name,
              // The specialty only when the name does not already say it ("Consulta de Dermatologia").
              detail: [
                `${item.duration_minutes} minutos`,
                item.name.toLowerCase().includes((specialtyName.get(item.specialty_id) ?? '').toLowerCase()) ? null : specialtyName.get(item.specialty_id),
              ].filter(Boolean).join(' · '),
              byRequest: item.booking_mode === 'request',
            }))}
          />
        )}
      </section>

      {type && (
        <section aria-labelledby="booking-when" className="flex flex-col gap-3">
          <h2 id="booking-when" className="text-lg font-semibold text-slate-900">{byRequest ? 'Pedido de consulta' : 'Horários livres'}</h2>
          {professionals.isError && <ErrorState message={toUserMessage(professionals.error)} onRetry={() => professionals.refetch()} />}
          {professionals.data && professionals.data.length === 0 && !byRequest && (
            <EmptyState title="Sem profissionais disponíveis para esta consulta" description="Contacta a clínica ou escolhe outro tipo de consulta." />
          )}
          {professionals.data && professionals.data.length > 1 && (
            <div role="group" aria-label="Profissional" className="flex flex-wrap gap-2">
              <Chip selected={!staffId} onClick={() => choose(type.id)}>{byRequest ? 'Qualquer profissional' : 'Todos'}</Chip>
              {professionals.data.map((item) => (
                <Chip key={item.id} selected={staffId === item.id} onClick={() => choose(type.id, item.id)}>{item.full_name}</Chip>
              ))}
            </div>
          )}
          {byRequest ? (
            <>
              <p className="text-sm text-slate-600">Indicas quando te dá jeito e a clínica confirma ou propõe um horário, aqui na app.</p>
              <RequestPreferencesForm
                maxDate={settings.data ? horizonEnd : undefined}
                submitLabel="Enviar pedido"
                isPending={ask.isPending}
                onSubmit={(values) => {
                  setError('')
                  ask.mutate(
                    { appointment_type_id: type.id, ...(staffId ? { staff_id: staffId } : {}), ...values },
                    {
                      onSuccess: () => navigate('/patient/consultas', { state: { requested: true } }),
                      onError: (failure) => setError(toUserMessage(failure)),
                    },
                  )
                }}
              />
            </>
          ) : (professionals.data?.length ?? 0) > 0 && (
            <SlotsByProfessional
              slots={slots}
              known={knownIds}
              photos={photos}
              onSelect={(slot) => { setError(''); setChosen({ type, slot }) }}
              onMore={windowEnd < horizonEnd ? () => setWindowEnd((current) => (addDays(current, WINDOW_DAYS) > horizonEnd ? horizonEnd : addDays(current, WINDOW_DAYS))) : undefined}
            />
          )}
        </section>
      )}

      {chosen && (
        <ConfirmBookingDrawer
          type={chosen.type}
          specialty={specialtyName.get(chosen.type.specialty_id) ?? null}
          slot={chosen.slot}
          address={settings.data?.clinic_address ?? null}
          deadlineHours={settings.data?.cancellation_deadline_hours ?? null}
          isPending={book.isPending}
          error={error}
          onConfirm={confirm}
          onClose={() => { setChosen(null); setError('') }}
        />
      )}
    </div>
  )
}

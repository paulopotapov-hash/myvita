import { useId, useState } from 'react'
import { Button } from '../Button'
import { ErrorState } from '../ErrorState'
import { FormDrawer } from '../FormDrawer'
import { LoadingSpinner } from '../LoadingSpinner'
import { TextField } from '../TextField'
import { useRecordVitalSigns, useVitalSigns } from '../../hooks/useVitalSigns'
import { toUserMessage } from '../../lib/errorMessages'
import { formatDate } from '../../lib/formatDate'
import type { VitalSign, VitalSignCreateRequest } from '../../types/api'
import { heartRates } from './heartRates'

const decimal = (value: number, digits = 1) =>
  value.toLocaleString('pt-PT', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** The latest value of one measure, with when it was taken (readings are newest first). */
function latest<K extends keyof VitalSign>(rows: VitalSign[], key: K): { value: NonNullable<VitalSign[K]>; row: VitalSign } | null {
  const row = rows.find((item) => item[key] !== null)
  return row ? { value: row[key] as NonNullable<VitalSign[K]>, row } : null
}

/** The trace itself: one vertex per reading, blue to red like a monitor. */
export function TraceLine({ values, className = 'h-24 w-full' }: { values: number[]; className?: string }) {
  const gradient = useId()
  const width = 320
  const height = 96
  const low = Math.min(...values) - 4
  const high = Math.max(...values) + 4
  const points = values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
    const y = height - ((value - low) / Math.max(1, high - low)) * height
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <svg viewBox={`-4 -4 ${width + 8} ${height + 8}`} className={className} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="55%" stopColor="#a855f7" />
          <stop offset="100%" stopColor="#ef4444" />
        </linearGradient>
      </defs>
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={`url(#${gradient})`}
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/** The heart-rate trend on a dark panel, with the latest value. Real readings only. */
function HeartTrace({ readings }: { readings: VitalSign[] }) {
  const values = heartRates(readings)
  const current = values.at(-1)
  return (
    <figure className="flex h-full flex-col justify-between gap-3 rounded-2xl bg-slate-900 p-4 text-white">
      <div className="flex items-baseline justify-between gap-3">
        <figcaption className="text-sm font-medium text-slate-300">Frequência cardíaca</figcaption>
        {current !== undefined && (
          <p className="text-3xl font-bold tabular-nums">
            {current} <span className="text-sm font-medium text-slate-300">bpm</span>
          </p>
        )}
      </div>
      {values.length > 1 ? (
        <TraceLine values={values} />
      ) : (
        <p className="text-xs text-slate-400">A tendência aparece a partir da segunda medição.</p>
      )}
      {values.length > 1 && (
        <p className="text-xs text-slate-400">
          Últimas {values.length} medições · mín. {Math.min(...values)} · máx. {Math.max(...values)} bpm
          <span className="sr-only">: {values.join(', ')} bpm, da mais antiga para a mais recente</span>
        </p>
      )}
    </figure>
  )
}

function Tile({ label, value, unit, note }: { label: string; value: string | null; unit: string; note?: string }) {
  return (
    <div className="flex flex-col justify-center rounded-2xl bg-slate-50 px-4 py-3">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="text-xl font-bold tabular-nums text-slate-900">
        {value ?? '—'} {value && <span className="text-xs font-medium text-slate-500">{unit}</span>}
        {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
      </dd>
    </div>
  )
}

/**
 * Vital signs of the clinical record: heart-rate trace, then blood pressure, SpO2,
 * temperature and weight (with BMI). The care team can record a new measurement.
 */
export function VitalSignsPanel({ patientId, canRecord = false }: { patientId: string; canRecord?: boolean }) {
  const vitals = useVitalSigns(patientId)
  const [recording, setRecording] = useState(false)
  const rows = vitals.data ?? []
  const pressure = latest(rows, 'systolic')
  const oxygen = latest(rows, 'oxygen_saturation')
  const temperature = latest(rows, 'temperature')
  const weight = latest(rows, 'weight_kg')
  const height = latest(rows, 'height_cm')
  const bmi = weight && height ? weight.value / (height.value / 100) ** 2 : null
  const last = rows[0]

  return (
    <section aria-labelledby="record-vitals" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="record-vitals" className="text-lg font-bold text-slate-900">Sinais vitais</h2>
          {last && <p className="text-xs text-slate-500">Última medição a {formatDate(last.measured_at)} · {last.recorded_by}</p>}
        </div>
        {canRecord && <Button variant="secondary" onClick={() => setRecording(true)}>Registar medição</Button>}
      </div>
      {vitals.isLoading && <LoadingSpinner label="A carregar sinais vitais…" />}
      {vitals.isError && <ErrorState message={toUserMessage(vitals.error)} onRetry={() => vitals.refetch()} />}
      {vitals.data && rows.length === 0 && <p className="text-sm text-slate-500">Ainda não há medições registadas.</p>}
      {rows.length > 0 && (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          {rows.some((row) => row.heart_rate !== null) ? <HeartTrace readings={rows} /> : <div />}
          <dl className="grid grid-cols-2 gap-3">
            <Tile label="Tensão arterial" value={pressure ? `${pressure.row.systolic}/${pressure.row.diastolic}` : null} unit="mmHg" />
            <Tile label="Saturação de O₂" value={oxygen ? String(oxygen.value) : null} unit="%" />
            <Tile label="Temperatura" value={temperature ? decimal(temperature.value) : null} unit="°C" />
            <Tile
              label="Peso"
              value={weight ? decimal(weight.value) : null}
              unit="kg"
              note={bmi ? `IMC ${decimal(bmi)}` : undefined}
            />
          </dl>
        </div>
      )}
      {recording && <RecordForm patientId={patientId} onClose={() => setRecording(false)} />}
    </section>
  )
}

const FIELDS = [
  { key: 'heart_rate', label: 'Frequência cardíaca (bpm)', step: '1' },
  { key: 'systolic', label: 'Tensão sistólica (mmHg)', step: '1' },
  { key: 'diastolic', label: 'Tensão diastólica (mmHg)', step: '1' },
  { key: 'oxygen_saturation', label: 'Saturação de O₂ (%)', step: '1' },
  { key: 'temperature', label: 'Temperatura (°C)', step: '0.1' },
  { key: 'weight_kg', label: 'Peso (kg)', step: '0.1' },
  { key: 'height_cm', label: 'Altura (cm)', step: '1' },
] as const

type MeasureKey = (typeof FIELDS)[number]['key']

/** Local "YYYY-MM-DDTHH:mm" for a datetime-local input. */
function localNow(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function RecordForm({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const record = useRecordVitalSigns(patientId)
  const [measuredAt, setMeasuredAt] = useState(localNow)
  const [values, setValues] = useState<Record<MeasureKey, string>>(
    () => Object.fromEntries(FIELDS.map((field) => [field.key, ''])) as Record<MeasureKey, string>,
  )
  const [error, setError] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const payload: VitalSignCreateRequest = { measured_at: new Date(measuredAt).toISOString() }
    for (const field of FIELDS) {
      const raw = values[field.key].trim().replace(',', '.')
      if (raw) payload[field.key] = Number(raw)
    }
    if (FIELDS.every((field) => payload[field.key] === undefined)) {
      setError('Indica pelo menos uma medição.')
      return
    }
    setError('')
    record.mutate(payload, { onSuccess: onClose, onError: (failure) => setError(toUserMessage(failure)) })
  }

  return (
    <FormDrawer title="Registar sinais vitais" onClose={() => { if (!record.isPending) onClose() }}>
      <form className="flex flex-col gap-4" onSubmit={submit} aria-label="Registar sinais vitais" noValidate>
        <TextField label="Data e hora da medição" type="datetime-local" required value={measuredAt} onChange={(event) => setMeasuredAt(event.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map((field) => (
            <TextField
              key={field.key}
              label={field.label}
              type="number"
              inputMode="decimal"
              step={field.step}
              value={values[field.key]}
              disabled={record.isPending}
              onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
            />
          ))}
        </div>
        <p className="text-xs text-slate-500">Preenche só o que mediste. Uma medição errada corrige-se registando outra.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div>
          <Button type="submit" isLoading={record.isPending} disabled={record.isPending}>Guardar medição</Button>
        </div>
      </form>
    </FormDrawer>
  )
}

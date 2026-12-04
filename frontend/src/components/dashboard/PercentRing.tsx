import { Link } from 'react-router-dom'

const TONES = {
  good: 'text-teal-600',
  warn: 'text-amber-500',
  alert: 'text-rose-600',
  none: 'text-slate-300',
} as const
export type RingTone = keyof typeof TONES

const RADIUS = 26
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/**
 * A real proportion as a ring (e.g. 6 of 7 analyses within range): the percentage in the
 * middle, what it measures below. The whole ring opens the page with the details.
 * `percent` null shows a dash (nothing to measure yet).
 */
export function PercentRing({ percent, label, detail, tone, to }: {
  percent: number | null
  label: string
  detail: string
  tone: RingTone
  to: string
}) {
  const value = percent === null ? 0 : Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <Link
      to={to}
      aria-label={percent === null ? `${label}: ${detail}` : `${label}: ${value}% (${detail})`}
      className="group flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-1 text-center hover:bg-slate-50">
      <span className="relative h-14 w-14 shrink-0">
        <svg viewBox="0 0 64 64" className={`h-14 w-14 -rotate-90 ${TONES[percent === null ? 'none' : tone]}`} aria-hidden="true">
          <circle cx="32" cy="32" r={RADIUS} fill="none" className="stroke-slate-100" strokeWidth="7" />
          {percent !== null && (
            <circle
              cx="32"
              cy="32"
              r={RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${(value / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            />
          )}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums text-slate-900" aria-hidden="true">
          {percent === null ? '—' : `${value}%`}
        </span>
      </span>
      <span className="text-[11px] font-semibold leading-tight text-slate-800" aria-hidden="true">{label}</span>
      <span className="text-[11px] leading-tight text-slate-500" aria-hidden="true">{detail}</span>
    </Link>
  )
}

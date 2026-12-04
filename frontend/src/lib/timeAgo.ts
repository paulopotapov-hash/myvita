const relative = new Intl.RelativeTimeFormat('pt-PT', { numeric: 'auto' })

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['minute', 60],
  ['hour', 60],
  ['day', 24],
  ['week', 7],
  ['month', 4.345],
  ['year', 12],
]

/** "agora", "há 5 minutos", "há 3 horas", "ontem", "há 2 semanas"… */
export function timeAgo(iso: string, now: Date = new Date()): string {
  let value = (new Date(iso).getTime() - now.getTime()) / 60_000 // minutes, negative in the past
  if (Math.abs(value) < 1) return 'agora'
  for (let i = 0; i < STEPS.length; i += 1) {
    const [unit] = STEPS[i]
    const next = STEPS[i + 1]
    if (!next || Math.abs(value) < next[1]) return relative.format(Math.round(value), unit)
    value /= next[1]
  }
  return relative.format(Math.round(value), 'year')
}

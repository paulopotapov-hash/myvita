/** A stable colour per specialty name, so the same specialty always looks the same. */
const TONES = [
  { dot: 'bg-teal-500', border: 'border-teal-300' },
  { dot: 'bg-amber-500', border: 'border-amber-300' },
  { dot: 'bg-rose-500', border: 'border-rose-300' },
  { dot: 'bg-violet-500', border: 'border-violet-300' },
  { dot: 'bg-emerald-500', border: 'border-emerald-300' },
  { dot: 'bg-sky-500', border: 'border-sky-300' },
  { dot: 'bg-orange-500', border: 'border-orange-300' },
  { dot: 'bg-fuchsia-500', border: 'border-fuchsia-300' },
] as const
const NONE = { dot: 'bg-slate-400', border: 'border-slate-300' }

function tone(name: string | null | undefined): { dot: string; border: string } {
  if (!name) return NONE
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TONES[hash % TONES.length]
}

export function specialtyDot(name: string | null | undefined): string {
  return tone(name).dot
}

export function specialtyBorder(name: string | null | undefined): string {
  return tone(name).border
}

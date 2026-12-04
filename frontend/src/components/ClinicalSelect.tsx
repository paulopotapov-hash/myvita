import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

export interface ClinicalOption {
  value: string
  label: string
  disabled?: boolean
}

interface Props {
  id?: string
  label: string
  ariaLabel?: string
  value: string
  options: ClinicalOption[]
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  clearable?: boolean
  error?: string
  className?: string
  /** Results stay owned by the caller, including server search and pagination. */
  search?: { value: string; onChange: (value: string) => void; placeholder: string }
  loading?: boolean
  emptyMessage?: string
  /** Keeps the label for assistive technology only (toolbars and table cells). */
  hideLabel?: boolean
  /** Shorter field for dense toolbars. */
  compact?: boolean
  required?: boolean
}

/** Select-only or editable ARIA combobox. Focus stays on the field while
 * aria-activedescendant identifies the highlighted listbox option. */
export function ClinicalSelect({ id, label, ariaLabel, value, options, onValueChange, placeholder = 'Seleciona…', disabled, clearable, error, className = '', search, loading, emptyMessage = 'Sem opções disponíveis.', hideLabel, compact, required }: Props) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const listId = `${fieldId}-options`
  const labelId = `${fieldId}-label`
  const errorId = `${fieldId}-error`
  const rootRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLInputElement | HTMLButtonElement>(null)
  const activeRef = useRef<HTMLLIElement>(null)
  const typeahead = useRef({ text: '', time: 0 })
  const [open, setOpen] = useState(false)
  const [activeValue, setActiveValue] = useState<string | null>(null)
  const [placement, setPlacement] = useState({ above: false, height: 256 })
  const selected = options.find((option) => option.value === value)
  const enabled = options.filter((option) => !option.disabled)
  const active = open ? enabled.find((option) => option.value === activeValue) ?? enabled[0] : undefined
  const activeIndex = active ? options.indexOf(active) : -1
  const expanded = open && !disabled

  function show(edge?: 'first' | 'last') {
    if (disabled) return
    const target = edge === 'last' ? enabled.at(-1) : edge === 'first' ? enabled[0] : enabled.find((option) => option.value === value) ?? enabled[0]
    setActiveValue(target?.value ?? null)
    setOpen(true)
  }

  function choose(option: ClinicalOption) {
    if (option.disabled) return
    onValueChange(option.value)
    setOpen(false)
    fieldRef.current?.focus()
  }

  useEffect(() => {
    if (!expanded) return
    function outside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [expanded])

  useLayoutEffect(() => {
    if (!expanded) return
    function position() {
      const rect = fieldRef.current?.getBoundingClientRect()
      if (!rect) return
      const below = window.innerHeight - rect.bottom - 12
      const above = rect.top - 12
      const placeAbove = below < 200 && above > below
      setPlacement({ above: placeAbove, height: Math.max(80, Math.min(256, placeAbove ? above : below)) })
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [expanded])

  useEffect(() => {
    if (expanded) activeRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [expanded, active?.value])

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLButtonElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    } else if (event.key === 'Tab') {
      setOpen(false)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!expanded) show(event.key === 'ArrowUp' && !selected ? 'last' : undefined)
      else {
        const index = enabled.findIndex((option) => option.value === active?.value)
        const next = Math.max(0, Math.min(enabled.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
        setActiveValue(enabled[next]?.value ?? null)
      }
    } else if (!search && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault()
      show(event.key === 'Home' ? 'first' : 'last')
    } else if (event.key === 'Enter' || (!search && event.key === ' ')) {
      event.preventDefault()
      if (expanded && active) choose(active)
      else show()
    } else if (!search && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const now = event.timeStamp
      const text = (now - typeahead.current.time < 700 ? typeahead.current.text : '') + event.key.toLocaleLowerCase('pt')
      typeahead.current = { text, time: now }
      const match = enabled.find((option) => option.label.toLocaleLowerCase('pt').startsWith(text))
      setOpen(true)
      if (match) setActiveValue(match.value)
    }
  }

  const fieldClass = `w-full rounded-xl border bg-white ${compact ? 'h-9 py-1 pl-3 pr-8 text-sm' : 'py-2.5 pl-3.5 pr-10 text-base'} text-left text-slate-900 outline-none hover:border-slate-300 focus-visible:border-teal-600 focus-visible:ring-4 focus-visible:ring-teal-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 ${error ? 'border-red-400' : 'border-slate-200'}`
  const accessibility = {
    id: fieldId,
    role: 'combobox' as const,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabel ? undefined : labelId,
    'aria-expanded': expanded,
    'aria-controls': expanded ? listId : undefined,
    'aria-haspopup': 'listbox' as const,
    'aria-activedescendant': expanded && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined,
    'aria-invalid': Boolean(error),
    'aria-required': required || undefined,
    'aria-describedby': error ? errorId : undefined,
    disabled,
    onKeyDown,
    className: fieldClass,
  }

  return (
    <div ref={rootRef} className={`flex min-w-0 flex-col gap-1 ${className}`} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
    }}>
      <label id={labelId} htmlFor={fieldId} className={hideLabel ? 'sr-only' : 'text-sm font-semibold text-slate-900'}>{label}</label>
      <div className="relative">
        {search ? (
          <input {...accessibility} ref={(node) => { fieldRef.current = node }} type="text" autoComplete="off"
            aria-autocomplete="list" value={expanded ? search.value : selected?.label ?? search.value}
            placeholder={search.placeholder} maxLength={100}
            onFocus={() => show()} onClick={() => { if (!expanded) show() }}
            onChange={(event) => { search.onChange(event.target.value); setActiveValue(null); setOpen(true) }} />
        ) : (
          <button {...accessibility} ref={(node) => { fieldRef.current = node }} type="button" onClick={() => {
            // WebKit on macOS does not focus buttons on pointer clicks.
            fieldRef.current?.focus()
            if (expanded) setOpen(false)
            else show()
          }}>
            <span className={`block truncate ${selected ? '' : 'text-slate-500'}`}>{selected?.label ?? placeholder}</span>
          </button>
        )}
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={`pointer-events-none absolute ${compact ? 'right-2 top-2' : 'right-3 top-3'} h-4 w-4 text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`}><path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {expanded && (
          <div className={`absolute ${compact ? 'left-0 min-w-full w-max max-w-xs' : 'inset-x-0'} z-50 rounded-2xl bg-slate-50 p-1 shadow-lg ${placement.above ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
            <ul id={listId} role="listbox" aria-labelledby={labelId} aria-busy={loading || undefined} className="overflow-y-auto overscroll-contain" style={{ maxHeight: placement.height }}>
              {options.map((option, index) => (
                <li key={option.value} id={`${listId}-${index}`} data-value={option.value} role="option" aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
                  ref={active?.value === option.value ? activeRef : undefined}
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerMove={() => { if (!option.disabled) setActiveValue(option.value) }} onClick={() => choose(option)}
                  className={`flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${option.disabled ? 'cursor-not-allowed text-slate-400' : active?.value === option.value ? 'bg-teal-50 text-teal-900' : 'text-slate-700 hover:bg-teal-50'} ${option.value === value ? 'font-medium' : ''}`}>
                  <span className="min-w-0 break-words">{option.label}</span>
                  {option.value === value && <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0 text-teal-700"><path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                </li>
              ))}
            </ul>
            {options.length === 0 && <p role="status" className="px-3 py-3 text-sm text-slate-500">{loading ? 'A carregar…' : emptyMessage}</p>}
          </div>
        )}
      </div>
      {clearable && value && <button type="button" disabled={disabled} onClick={() => onValueChange('')} className="self-start rounded text-xs text-teal-700 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50">Limpar seleção de {label.toLocaleLowerCase('pt')}</button>}
      {error && <p id={errorId} role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  )
}

import { useEffect, useRef } from 'react'
import { Icon } from '../Icon'

/**
 * Search inside the conversation, under its header (WhatsApp style): matches are
 * highlighted in the bubbles; ↑ goes to an older match, ↓ to a newer one. Enter goes up,
 * Shift+Enter down, Escape closes.
 */
export function ChatSearchBar({ query, onQuery, count, position, loading, onOlder, onNewer, onClose }: {
  query: string
  onQuery: (value: string) => void
  count: number
  /** 1-based position of the current match, counted from the oldest. */
  position: number
  loading: boolean
  onOlder: () => void
  onNewer: () => void
  onClose: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { field.current?.focus() }, [])
  const searching = query.trim().length > 0
  const round = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent'

  return (
    <div role="search" aria-label="Pesquisar na conversa" className="z-10 flex shrink-0 items-center gap-1.5 border-b border-slate-200/70 bg-white px-3 py-2 lg:px-4">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-slate-100 px-3">
        <Icon name="search" className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="sr-only">Pesquisar mensagens</span>
        <input
          ref={field}
          type="search"
          value={query}
          placeholder="Pesquisar mensagens"
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            } else if (event.key === 'Enter') {
              event.preventDefault()
              if (event.shiftKey) onNewer()
              else onOlder()
            }
          }}
          className="h-9 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {searching && (
        <p role="status" className="shrink-0 px-1 text-sm tabular-nums text-slate-500">
          {loading ? 'A procurar…' : count === 0 ? 'Sem resultados' : `${position} de ${count}`}
        </p>
      )}
      <button type="button" aria-label="Resultado anterior" onClick={onOlder} disabled={count === 0 || position <= 1} className={round}>
        <Icon name="chevronUp" className="h-5 w-5" />
      </button>
      <button type="button" aria-label="Resultado seguinte" onClick={onNewer} disabled={count === 0 || position >= count} className={round}>
        <Icon name="chevronDown" className="h-5 w-5" />
      </button>
      <button type="button" aria-label="Fechar a pesquisa" onClick={onClose} className={round}>
        <Icon name="close" className="h-5 w-5" />
      </button>
    </div>
  )
}

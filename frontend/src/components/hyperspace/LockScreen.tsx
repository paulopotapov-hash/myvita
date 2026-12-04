import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../lib/apiClient'
import { toUserMessage } from '../../lib/errorMessages'
import { Logo } from '../Logo'

/**
 * Shown INSTEAD of the workspace while the session is locked: nothing clinical
 * is rendered or kept in memory behind it. Unlocking re-authenticates against
 * the server; "Terminar sessão" is always available.
 */
export function LockScreen({ name, onUnlock, onLogout, logoutPending, demo = false }: {
  name: string
  onUnlock: (password: string) => Promise<void>
  onLogout: () => void
  logoutPending: boolean
  /** Local DEMO accounts have no usable password: the way back is to end the session and pick the profile again. */
  demo?: boolean
}) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <main className="hs flex min-h-screen items-center justify-center bg-slate-50 px-4" aria-labelledby="lock-title">
      <form
        className="w-full max-w-sm rounded-2xl bg-slate-50 p-6 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault()
          if (!password) return
          setError('')
          setPending(true)
          onUnlock(password)
            .catch((failure: unknown) => {
              setPassword('')
              // 401: the session ended (too many attempts or expired); the session boundary takes over.
              setError(failure instanceof ApiError && failure.status === 401 ? 'A sessão terminou. Inicia sessão novamente.' : toUserMessage(failure))
            })
            .finally(() => setPending(false))
        }}
      >
        <p className="flex items-center gap-2 text-base font-semibold text-slate-900"><Logo size="header" alt="" /> myVita <span className="font-normal text-teal-700">Hyperspace</span></p>
        <h1 id="lock-title" className="mt-4 text-lg font-semibold text-slate-900">Sessão bloqueada</h1>
        <p className="mt-1 text-sm text-slate-600">{name}, confirma a tua palavra-passe para continuar. O trabalho já guardado no servidor mantém-se.</p>
        <label htmlFor="lock-password" className="mt-4 block text-sm font-medium text-slate-700">Palavra-passe</label>
        <input
          id="lock-password"
          ref={inputRef}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3"
        />
        {demo && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Modo DEMO: as contas fictícias não têm palavra-passe. Termina a sessão e escolhe o perfil de novo.</p>}
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={onLogout} disabled={logoutPending} className="text-sm font-medium text-slate-600 hover:underline">Terminar sessão</button>
          <button type="submit" disabled={pending || !password} className="inline-flex h-9 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
            {pending ? 'A verificar…' : 'Desbloquear'}
          </button>
        </div>
      </form>
    </main>
  )
}

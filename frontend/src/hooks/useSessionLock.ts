import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { SESSION_LOCKED_EVENT } from '../lib/apiClient'
import { authService } from '../services/auth'
import type { UserPublic } from '../types/api'
import { SESSION_QUERY_KEY } from './useSession'

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
const KEEP = new Set<unknown>(['session', 'local-demo-mode'])

/**
 * Session lock for the professional area.
 *
 * Locked means locked on the SERVER (every request answers 423 until the user
 * re-authenticates); this hook only reflects that state and asks for it: on the
 * "Bloquear sessão" action, after the clinic's inactivity limit without input,
 * or when any request reports the session is locked (another tab locked it).
 * On lock, every cached clinical query is dropped so nothing stays behind the
 * lock screen; server-side drafts are untouched and resume after unlock.
 */
export function useSessionLock(user: UserPublic | null) {
  const queryClient = useQueryClient()
  const [lockedLocally, setLockedLocally] = useState(false)
  const locked = Boolean(user) && (lockedLocally || user?.session_locked === true)
  const minutes = user?.idle_lock_minutes ?? null

  const dropClinicalCache = useCallback(() => {
    queryClient.removeQueries({ predicate: (query) => !KEEP.has(query.queryKey[0]) })
  }, [queryClient])

  const lock = useCallback(() => {
    setLockedLocally(true)
    dropClinicalCache()
    // If the request fails (offline), the screen is still locked; the server lock is retried on unlock's probe.
    authService.lock().catch(() => undefined)
  }, [dropClinicalCache])

  // Another tab or the server says this session is locked.
  useEffect(() => {
    const onLocked = () => {
      setLockedLocally(true)
      dropClinicalCache()
    }
    window.addEventListener(SESSION_LOCKED_EVENT, onLocked)
    return () => window.removeEventListener(SESSION_LOCKED_EVENT, onLocked)
  }, [dropClinicalCache])

  // Inactivity: no pointer or keyboard input for the clinic's limit.
  useEffect(() => {
    if (!user || locked || !minutes) return
    let timer = window.setTimeout(lock, minutes * 60_000)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(lock, minutes * 60_000)
    }
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, reset, { passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, reset)
    }
  }, [user, locked, minutes, lock])

  const unlock = useCallback(async (password: string) => {
    // Make sure the server holds the lock before lifting it: if the lock request was lost
    // (offline), unlocking must still require the password, never succeed by default.
    await authService.lock()
    const unlocked = await authService.unlock(password)
    queryClient.setQueryData(SESSION_QUERY_KEY, unlocked)
    setLockedLocally(false)
    await queryClient.invalidateQueries({ predicate: (query) => !KEEP.has(query.queryKey[0]) })
  }, [queryClient])

  return { locked, lock, unlock }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/apiClient'
import { toUserMessage } from '../lib/errorMessages'
import { medicalRecordDraftsService } from '../services/medicalRecords'
import type { MedicalRecordPublic } from '../types/api'

export type DraftStatus = 'loading' | 'unavailable' | 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

export const AUTOSAVE_DELAY_MS = 1500
export const AUTOSAVE_RETRY_MS = 5000

interface Stored {
  id: string
  version: number
  title: string
  content: string
}

/**
 * Server-side autosave of a clinical note draft.
 *
 * - The draft is opened (or resumed) on the server; nothing is kept in browser storage.
 * - Edits are debounced; one save is in flight at a time and each states the version it
 *   was based on. A 409 means another window saved newer text: autosave stops and the
 *   caller offers to load the server's version. Nothing is overwritten silently.
 * - A failed save (network) keeps the text on screen and is retried automatically.
 * - `flush()` saves pending edits now (before finalizing).
 */
export function useNoteDraft(patientId: string, appointmentId: string | null) {
  const [title, setTitleState] = useState('')
  const [content, setContentState] = useState('')
  const [status, setStatus] = useState<DraftStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const saveRef = useRef<() => Promise<boolean>>(async () => false)
  const stored = useRef<Stored | null>(null)
  const latest = useRef({ title: '', content: '' })
  const inFlight = useRef<Promise<boolean> | null>(null)
  const timer = useRef<number | null>(null)
  const alive = useRef(true)

  const load = useCallback(async () => {
    try {
      const draft = await medicalRecordDraftsService.open(patientId, appointmentId)
      if (!alive.current) return
      stored.current = { id: draft.id, version: draft.version, title: draft.title, content: draft.content }
      latest.current = { title: draft.title, content: draft.content }
      setTitleState(draft.title)
      setContentState(draft.content)
      setPending(false)
      setError(null)
      setStatus(draft.title || draft.content ? 'saved' : 'idle')
    } catch (failure) {
      if (!alive.current) return
      setError(toUserMessage(failure))
      setStatus('unavailable')
    }
  }, [patientId, appointmentId])

  useEffect(() => {
    alive.current = true
    // Deferred to a microtask: the effect itself only starts the request.
    void Promise.resolve().then(load)
    return () => {
      alive.current = false
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [load])

  const dirty = useCallback(() => {
    const saved = stored.current
    return saved !== null && (saved.title !== latest.current.title || saved.content !== latest.current.content)
  }, [])

  const schedule = useCallback((delay: number, run: () => void) => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(run, delay)
  }, [])

  /** Saves the latest text if it differs from what the server has. Resolves to whether the server is up to date. */
  const save = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) {
      await inFlight.current
    }
    const saved = stored.current
    if (!saved) return false
    if (!dirty()) return true
    const sending = { ...latest.current }
    setStatus('saving')
    const attempt = (async () => {
      try {
        const draft = await medicalRecordDraftsService.save(saved.id, sending.title, sending.content, saved.version)
        stored.current = { id: draft.id, version: draft.version, title: sending.title, content: sending.content }
        if (!alive.current) return true
        setError(null)
        if (dirty()) schedule(AUTOSAVE_DELAY_MS, () => void saveRef.current())
        else {
          setPending(false)
          setStatus('saved')
        }
        return !dirty()
      } catch (failure) {
        if (!alive.current) return false
        if (failure instanceof ApiError && failure.status === 409) {
          setStatus('conflict')
          setError(toUserMessage(failure))
        } else if (failure instanceof ApiError && failure.status < 500 && failure.status !== 429) {
          // Refused (permissions, session, validation): retrying the same request cannot help.
          setStatus('error')
          setError(toUserMessage(failure))
        } else {
          setStatus('error')
          setError('Sem ligação: o texto mantém-se neste ecrã e volta a ser guardado automaticamente.')
          schedule(AUTOSAVE_RETRY_MS, () => void saveRef.current())
        }
        return false
      } finally {
        inFlight.current = null
      }
    })()
    inFlight.current = attempt
    return attempt
  }, [dirty, schedule])

  useEffect(() => {
    saveRef.current = save
  }, [save])

  const reload = useCallback(async () => {
    setStatus('loading')
    setError(null)
    await load()
  }, [load])

  const edit = useCallback((next: { title?: string; content?: string }) => {
    latest.current = { ...latest.current, ...next }
    if (next.title !== undefined) setTitleState(next.title)
    if (next.content !== undefined) setContentState(next.content)
    setPending(true)
    if (stored.current && status !== 'conflict') schedule(AUTOSAVE_DELAY_MS, () => void save())
  }, [save, schedule, status])

  const finalize = useCallback(async (options: { share: boolean; sign: boolean }): Promise<MedicalRecordPublic> => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    const upToDate = await save()
    const saved = stored.current
    if (!saved || !upToDate) throw new Error('O rascunho ainda não está guardado no servidor. Tenta novamente.')
    return medicalRecordDraftsService.finalize(saved.id, saved.version, options)
  }, [save])

  const discard = useCallback(async () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    const saved = stored.current
    if (saved) await medicalRecordDraftsService.discard(saved.id)
    stored.current = null
    await reload()
  }, [reload])

  return {
    title,
    content,
    setTitle: (value: string) => edit({ title: value }),
    setContent: (value: string) => edit({ content: value }),
    status,
    error,
    /** Text on screen that the server has not confirmed yet. */
    hasUnsavedChanges: pending || status === 'saving' || status === 'error' || status === 'conflict',
    /** Drops local edits and loads what the server has (after a conflict). */
    reload,
    finalize,
    discard,
  }
}

import { useCallback, useSyncExternalStore } from 'react'

/** One object URL per blob, shared by everything showing it; revoked when the last one goes. */
const urls = new Map<Blob, { url: string; users: number }>()

/**
 * A `blob:` URL for a blob (a photo, voice note or PDF fetched with the session), for as
 * long as a component shows it. Safe when React mounts a component twice (development) or
 * the blob was already cached: the URL is made on subscribe and revoked on the last unsubscribe.
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const subscribe = useCallback((notify: () => void) => {
    if (!blob) return () => undefined
    const entry = urls.get(blob)
    if (entry) entry.users += 1
    else urls.set(blob, { url: URL.createObjectURL(blob), users: 1 })
    notify()
    return () => {
      const current = urls.get(blob)
      if (!current) return
      current.users -= 1
      if (current.users === 0) {
        URL.revokeObjectURL(current.url)
        urls.delete(blob)
      }
    }
  }, [blob])
  return useSyncExternalStore(subscribe, () => (blob ? urls.get(blob)?.url ?? null : null))
}

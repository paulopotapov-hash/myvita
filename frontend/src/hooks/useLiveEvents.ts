import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

export const EVENTS_STREAM_URL = '/api/v1/events/stream'

/** Cache prefixes refreshed for each server topic (the event carries no data, only what changed). */
export const TOPIC_QUERY_KEYS: Record<string, readonly (readonly string[])[]> = {
  appointments: [['appointments'], ['scheduling'], ['appointment-requests'], ['waitlist']],
  conversations: [['conversations']],
  results: [['results'], ['patients']],
  medical_records: [['medical-records'], ['patients']],
  documents: [['patients']],
  patients: [['patients'], ['patient-photos']],
  notifications: [],
}

/**
 * Live updates between MyChart and Hyperspace.
 *
 * Subscribes to the caller's own change events (Server-Sent Events over the
 * transactional outbox). Each event names a topic; the matching cached queries
 * are invalidated and re-read through the normal, authorised API. The browser
 * reconnects by itself and resumes from the last event id, so a dropped
 * connection misses nothing and repeats nothing. Disabled while the session is
 * locked; a locked or ended session makes the server close the stream.
 */
export function useLiveEvents(enabled: boolean) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return
    const source = new EventSource(EVENTS_STREAM_URL, { withCredentials: true })
    const onChange = (message: MessageEvent<string>) => {
      let topic = ''
      try {
        topic = (JSON.parse(message.data) as { topic?: string }).topic ?? ''
      } catch {
        return
      }
      // Every change may have produced a notification: keep the badges honest.
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      for (const queryKey of TOPIC_QUERY_KEYS[topic] ?? []) void queryClient.invalidateQueries({ queryKey })
    }
    source.addEventListener('change', onChange as EventListener)
    return () => {
      source.removeEventListener('change', onChange as EventListener)
      source.close()
    }
  }, [enabled, queryClient])
}

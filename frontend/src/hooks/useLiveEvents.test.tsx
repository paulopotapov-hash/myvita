import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EVENTS_STREAM_URL, useLiveEvents } from './useLiveEvents'

class FakeEventSource {
  static instances: FakeEventSource[] = []
  listeners = new Map<string, EventListener>()
  closed = false
  url: string
  options: EventSourceInit | undefined
  constructor(url: string, options?: EventSourceInit) {
    this.url = url
    this.options = options
    FakeEventSource.instances.push(this)
  }
  addEventListener(name: string, listener: EventListener) { this.listeners.set(name, listener) }
  removeEventListener(name: string) { this.listeners.delete(name) }
  close() { this.closed = true }
  emit(data: string) { this.listeners.get('change')?.(new MessageEvent('change', { data })) }
}

function setup(enabled: boolean) {
  const queryClient = new QueryClient()
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  const view = renderHook(({ on }: { on: boolean }) => useLiveEvents(on), { wrapper, initialProps: { on: enabled } })
  return { invalidate, view }
}

beforeEach(() => {
  FakeEventSource.instances = []
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => vi.unstubAllGlobals())

describe('useLiveEvents', () => {
  it('subscribes with credentials and refreshes only the caches of the announced topic', () => {
    const { invalidate } = setup(true)
    const source = FakeEventSource.instances[0]
    expect(source.url).toBe(EVENTS_STREAM_URL)
    expect(source.options).toEqual({ withCredentials: true })
    source.emit(JSON.stringify({ topic: 'appointments', resource_id: 'a1' }))
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0])
    expect(keys).toEqual(['notifications', 'appointments', 'scheduling', 'appointment-requests', 'waitlist'])
    expect(keys).not.toContain('conversations')
  })

  it('ignores malformed or unknown events without touching clinical caches', () => {
    const { invalidate } = setup(true)
    FakeEventSource.instances[0].emit('not json')
    expect(invalidate).not.toHaveBeenCalled()
    FakeEventSource.instances[0].emit(JSON.stringify({ topic: 'something-new' }))
    expect(invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0])).toEqual(['notifications'])
  })

  it('does not connect while disabled and closes the stream when the session locks', () => {
    const { view } = setup(false)
    expect(FakeEventSource.instances).toHaveLength(0)
    view.rerender({ on: true })
    expect(FakeEventSource.instances).toHaveLength(1)
    view.rerender({ on: false })
    expect(FakeEventSource.instances[0].closed).toBe(true)
  })
})

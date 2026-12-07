import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRescheduleSlots, useSlots } from './useScheduling'

const { service } = vi.hoisted(() => ({
  service: { slots: vi.fn(), rescheduleSlots: vi.fn() },
}))
vi.mock('../services/scheduling', () => ({ schedulingService: service }))

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

/** One slot on the first day of each window asked for, so the order can be checked. */
function slotOn(from: string) {
  return [{ starts_at: `${from}T10:00:00Z`, ends_at: `${from}T10:30:00Z`, staff_id: 's1', staff_name: 'Dra. Rita' }]
}

describe('free slots in day windows', () => {
  beforeEach(() => {
    service.slots.mockReset().mockImplementation((_type: string, from: string) => Promise.resolve(slotOn(from)))
    service.rescheduleSlots.mockReset().mockImplementation((_id: string, from: string) => Promise.resolve(slotOn(from)))
  })

  it('never asks the server for more than 14 days at once, and reads the windows as one list', async () => {
    // 42 days: one request for all of them would be refused (the server allows 31).
    const { result } = renderHook(() => useSlots('t1', '2026-12-07', '2027-01-17'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(service.slots.mock.calls.map((call) => [call[1], call[2]])).toEqual([
      ['2026-12-07', '2026-12-20'],
      ['2026-12-21', '2027-01-03'],
      ['2027-01-04', '2027-01-17'],
    ])
    expect(result.current.data?.map((slot) => slot.starts_at.slice(0, 10))).toEqual(['2026-12-07', '2026-12-21', '2027-01-04'])
  })

  it('looking further ahead only asks for the new days and keeps the loaded ones on screen', async () => {
    const { result, rerender } = renderHook(({ to }) => useSlots('t1', '2026-12-07', to, 's1'), {
      wrapper,
      initialProps: { to: '2026-12-20' },
    })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    let answer: (slots: unknown) => void = () => {}
    service.slots.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    rerender({ to: '2027-01-03' })
    // While the new window loads, the first one is still shown.
    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toHaveLength(1)
    answer(slotOn('2026-12-21'))
    await waitFor(() => expect(result.current.data).toHaveLength(2))
    expect(service.slots).toHaveBeenCalledTimes(2)
    expect(service.slots.mock.calls[1]).toEqual(['t1', '2026-12-21', '2027-01-03', 's1', expect.anything()])
  })

  it('reports a failed window and asks for nothing without a type', async () => {
    service.slots.mockImplementation((_type: string, from: string) =>
      from === '2026-12-21' ? Promise.reject(new Error('falhou')) : Promise.resolve(slotOn(from)))
    const { result } = renderHook(() => useSlots('t1', '2026-12-07', '2027-01-03'), { wrapper })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data?.map((slot) => slot.starts_at.slice(0, 10))).toEqual(['2026-12-07'])

    service.slots.mockClear()
    const none = renderHook(() => useSlots('', '2026-12-07', '2026-12-20'), { wrapper })
    expect(none.result.current.data).toBeUndefined()
    expect(service.slots).not.toHaveBeenCalled()
  })

  it('does the same for rescheduling, and only once enabled', async () => {
    const off = renderHook(() => useRescheduleSlots('a1', '2026-12-07', '2027-01-17', 'same', false), { wrapper })
    expect(off.result.current.data).toBeUndefined()
    expect(service.rescheduleSlots).not.toHaveBeenCalled()

    const { result } = renderHook(() => useRescheduleSlots('a1', '2026-12-07', '2027-01-17', 'any'), { wrapper })
    await waitFor(() => expect(result.current.data).toHaveLength(3))
    expect(service.rescheduleSlots.mock.calls.map((call) => [call[1], call[2], call[3]])).toEqual([
      ['2026-12-07', '2026-12-20', 'any'],
      ['2026-12-21', '2027-01-03', 'any'],
      ['2027-01-04', '2027-01-17', 'any'],
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { formatMonth, formatShortMonth, monthGrid, shiftMonth } from './monthGrid'

describe('monthGrid', () => {
  it('covers December 2026 in Monday-first weeks', () => {
    const weeks = monthGrid('2026-12')
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toBe('2026-11-30') // Monday before the 1st (a Tuesday)
    expect(weeks[0][1]).toBe('2026-12-01')
    expect(weeks[4][6]).toBe('2027-01-03')
    expect(weeks.every((week) => week.length === 7)).toBe(true)
  })

  it('adds a sixth week when the month needs it', () => {
    const weeks = monthGrid('2026-08') // starts on a Saturday, 31 days
    expect(weeks).toHaveLength(6)
    expect(weeks[5]).toContain('2026-08-31')
  })

  it('does not add an empty week when the month ends on a Sunday', () => {
    const weeks = monthGrid('2026-05') // 31 May 2026 is a Sunday
    expect(weeks.at(-1)?.at(-1)).toBe('2026-05-31')
  })
})

describe('month helpers', () => {
  it('shifts across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })

  it('formats in Portuguese', () => {
    expect(formatMonth('2026-12')).toBe('dezembro de 2026')
    expect(formatShortMonth('2026-12')).toBe('dez')
  })
})

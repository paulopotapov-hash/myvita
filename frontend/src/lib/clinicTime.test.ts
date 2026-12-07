import { describe, expect, it } from 'vitest'
import { addDays, clinicDateKey, dayWindows, clinicLocalToIso, formatClinicShortDay, formatClinicTime, mondayOf } from './clinicTime'

describe('clinic time (Europe/Lisbon)', () => {
  it('cuts a range of days into windows of at most the given size', () => {
    expect(dayWindows('2026-12-07', '2026-12-20', 14)).toEqual([['2026-12-07', '2026-12-20']])
    expect(dayWindows('2026-12-07', '2026-12-25', 14)).toEqual([['2026-12-07', '2026-12-20'], ['2026-12-21', '2026-12-25']])
    expect(dayWindows('2026-12-30', '2027-01-02', 2)).toEqual([['2026-12-30', '2026-12-31'], ['2027-01-01', '2027-01-02']])
    expect(dayWindows('2026-12-07', '2026-12-07', 14)).toEqual([['2026-12-07', '2026-12-07']])
    expect(dayWindows('2026-12-08', '2026-12-07', 14)).toEqual([])
  })

  it('writes a short day in Lisbon time: weekday, day and month, no dots', () => {
    expect(formatClinicShortDay('2026-12-08T14:00:00Z')).toBe('ter, 8 dez')
    // 23:30 UTC on 31 July is already 1 August in Lisbon (WEST, UTC+1).
    expect(formatClinicShortDay('2026-07-31T23:30:00Z')).toBe('sáb, 1 ago')
  })

  it('turns Lisbon wall-clock times into instants across daylight saving', () => {
    expect(clinicLocalToIso('2027-03-26T09:00')).toBe('2027-03-26T09:00:00.000Z') // WET, UTC+0
    expect(clinicLocalToIso('2027-04-02T09:00')).toBe('2027-04-02T08:00:00.000Z') // WEST, UTC+1
    expect(clinicLocalToIso('2027-10-29T23:30')).toBe('2027-10-29T22:30:00.000Z')
  })

  it('shows instants in Lisbon time whatever the browser time zone is', () => {
    expect(formatClinicTime('2027-04-02T08:00:00Z')).toBe('09:00')
    expect(clinicDateKey('2027-04-01T23:30:00Z')).toBe('2027-04-02')
  })

  it('does calendar arithmetic on date keys', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01')
    expect(mondayOf('2027-04-04')).toBe('2027-03-29')
    expect(mondayOf('2027-03-29')).toBe('2027-03-29')
  })
})

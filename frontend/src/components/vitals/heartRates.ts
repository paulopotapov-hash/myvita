import type { VitalSign } from '../../types/api'

/** The heart-rate readings, oldest first (the API sends newest first). */
export function heartRates(readings: VitalSign[]): number[] {
  return readings.filter((row) => row.heart_rate !== null).map((row) => row.heart_rate as number).reverse()
}

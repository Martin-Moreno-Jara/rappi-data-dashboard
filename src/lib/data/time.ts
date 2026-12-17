import type { Granularity } from './types'

// Bogota is a fixed UTC-5 (no daylight saving). Never rely on the machine's timezone:
// Vercel servers run in UTC.
const BOGOTA_OFFSET_MS = -5 * 3_600_000
export const HOUR_MS = 3_600_000
export const DAY_MS = 86_400_000

export const GRANULARITY_MS: Record<Granularity, number> = {
  '10s': 10_000,
  '1m': 60_000,
  '10m': 600_000,
  '1h': HOUR_MS,
  '1d': DAY_MS,
}

const NEXT: Record<Granularity, Granularity | null> = {
  '1d': '1h',
  '1h': '10m',
  '10m': '10s',
  '1m': '10s',
  '10s': null,
}

export function nextGranularity(g: Granularity): Granularity | null {
  return NEXT[g]
}

/** Epoch ms of `hour`:00 Bogota time on `date` ('YYYY-MM-DD'). */
export function bogotaMs(date: string, hour = 0): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d, hour) - BOGOTA_OFFSET_MS
}

export function bogotaParts(ms: number): { date: string; hour: number; minute: number; second: number } {
  const d = new Date(ms + BOGOTA_OFFSET_MS) // shifted so the UTC getters read Bogota time
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  }
}

/** From the start of `from` to the end of `to` (end-exclusive). */
export function dayRange(from: string, to: string): { start: number; end: number } {
  return { start: bogotaMs(from), end: bogotaMs(to) + DAY_MS }
}

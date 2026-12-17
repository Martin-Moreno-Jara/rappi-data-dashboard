import { DAY_MS } from './time'
import type { Dataset } from './types'

const MIN_LEVEL = 500_000 // ignore the ramp-up, where percentages mean little
const WINDOW_SLOTS = 30 // 5 minutes of 10 s readings
const MIN_DROP = -0.2 // a fall of at least 20%...
const MIN_EXTRA_DROP = -0.2 // ...and 20 points worse than the typical drop at that time of day
const MIN_OTHER_DAYS = 3
const RECOVERY = 0.95 // of the typical level at that time of day

export interface Incident {
  start: number
  valueBefore: number
  min: number
  minAt: number
  /** Negative fraction: -0.72 means -72%. */
  dropPct: number
  recoveredAt: number | null
  endReason: 'recovered' | 'gap' | 'end'
}

const cache = new WeakMap<Dataset, Incident[]>()

export function detectIncidents(ds: Dataset): Incident[] {
  const hit = cache.get(ds)
  if (hit) return hit
  const result = compute(ds)
  cache.set(ds, result)
  return result
}

/** Incidents whose start falls in [start, end). */
export function getIncidents(ds: Dataset, start: number, end: number): Incident[] {
  return detectIncidents(ds).filter((i) => i.start >= start && i.start < end)
}

function compute(ds: Dataset): Incident[] {
  const { values } = ds
  const n = values.length
  const slotsPerDay = DAY_MS / ds.stepMs
  const days = Math.ceil(n / slotsPerDay)

  // Drop over the next 5 minutes, as a fraction of the current value.
  const drop5: (number | null)[] = new Array(n).fill(null)
  for (let i = 0; i < n; i++) {
    const v = values[i]
    if (!v) continue // null or 0
    let low = Infinity
    for (let j = i + 1; j <= i + WINDOW_SLOTS && j < n; j++) {
      const w = values[j]
      if (w !== null && w < low) low = w
    }
    if (low !== Infinity) drop5[i] = (low - v) / v
  }

  // Median of `arr` at the same time of day on the OTHER days (null if too few).
  const typical = (arr: (number | null)[], i: number): number | null => {
    const day = Math.floor(i / slotsPerDay)
    const slot = i % slotsPerDay
    const others: number[] = []
    for (let d = 0; d < days; d++) {
      const x = d === day ? null : arr[d * slotsPerDay + slot]
      if (x !== null && x !== undefined) others.push(x)
    }
    if (others.length < MIN_OTHER_DAYS) return null
    others.sort((a, b) => a - b)
    const mid = others.length >> 1
    return others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2
  }

  const found: Incident[] = []
  let i = 0
  while (i < n) {
    const v = values[i]
    const d = drop5[i]
    if (v === null || v < MIN_LEVEL || d === null || d > MIN_DROP) {
      i++
      continue
    }
    const normal = typical(drop5, i)
    if (normal === null || d - normal > MIN_EXTRA_DROP) {
      i++
      continue
    }

    // Lowest point in the next 5 minutes, then walk on until recovery, a gap or the end.
    // A relapse before recovery stays part of this incident.
    let min = Infinity
    let minIdx = i
    for (let j = i; j <= i + WINDOW_SLOTS && j < n; j++) {
      const w = values[j]
      if (w !== null && w < min) {
        min = w
        minIdx = j
      }
    }
    let recovered: number | null = null
    let k = minIdx + 1
    while (k < n && values[k] !== null) {
      const x = values[k]!
      const t = typical(values, k)
      if (t !== null && x >= RECOVERY * t) {
        recovered = k
        break
      }
      if (x < min) {
        min = x
        minIdx = k
      }
      k++
    }

    found.push({
      start: ds.start + i * ds.stepMs,
      valueBefore: v,
      min,
      minAt: ds.start + minIdx * ds.stepMs,
      dropPct: (min - v) / v,
      recoveredAt: recovered === null ? null : ds.start + recovered * ds.stepMs,
      endReason: recovered !== null ? 'recovered' : k < n ? 'gap' : 'end',
    })
    i = k + 1
  }
  return found
}

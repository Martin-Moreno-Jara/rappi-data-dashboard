import { DAY_MS, GRANULARITY_MS, HOUR_MS } from './time'
import type { Dataset, Granularity, Metric } from './types'

/** Coverage only counts readings expected between 06:00 and 24:00 local time. */
const MONITOR_START_HOUR = 6
const INCOMPLETE_BELOW = 0.95

export interface SeriesQuery {
  start: number
  end: number
  hourFrom: number
  hourTo: number
  granularity: Granularity
  metric: Metric
}

export interface Bucket {
  start: number
  end: number
  /** The field selected by `query.metric`. null = no data in this bucket. */
  value: number | null
  peak: number | null
  peakAt: number | null
  avg: number | null
  min: number | null
  netChange: number | null
  largestDrop: number | null
  /** Non-null readings in the bucket (after the hour filter). */
  count: number
  /** Readings that should exist in the monitored window, after the hour filter. */
  expected: number
  coverage: number
  incomplete: boolean
}

export function getSeries(ds: Dataset, q: SeriesQuery): Bucket[] {
  const { hourFrom, hourTo } = q
  if (!Number.isInteger(hourFrom) || !Number.isInteger(hourTo) || hourFrom < 0 || hourTo > 24 || hourFrom >= hourTo) {
    throw new RangeError(`Invalid hour window ${hourFrom}-${hourTo}: need integers with 0 <= from < to <= 24`)
  }
  const g = GRANULARITY_MS[q.granularity]
  const slotsPerHour = HOUR_MS / ds.stepMs
  const slotsPerDay = DAY_MS / ds.stepMs

  // The data spans whole days from `ds.start`, even if the last day stops early.
  const dataEnd = ds.start + Math.ceil((ds.values.length * ds.stepMs) / DAY_MS) * DAY_MS
  const lo = Math.max(q.start, ds.start)
  const hi = Math.min(q.end, dataEnd)
  if (lo >= hi) return []

  const buckets: Bucket[] = []
  for (let bs = ds.start + Math.floor((lo - ds.start) / g) * g; bs < hi; bs += g) {
    if (g < DAY_MS) {
      const hour = Math.floor(((bs - ds.start) % DAY_MS) / HOUR_MS)
      if (hour < hourFrom || hour >= hourTo) continue
    }
    buckets.push(makeBucket(ds, bs, bs + g, q, slotsPerHour, slotsPerDay))
  }
  return buckets
}

function makeBucket(
  ds: Dataset,
  start: number,
  end: number,
  q: SeriesQuery,
  slotsPerHour: number,
  slotsPerDay: number,
): Bucket {
  const i0 = (start - ds.start) / ds.stepMs
  const i1 = (end - ds.start) / ds.stepMs

  let count = 0
  let inWindow = 0
  let expected = 0
  let sum = 0
  let peak = -Infinity
  let peakIdx = -1
  let min = Infinity
  let first: number | null = null
  let last: number | null = null
  let largestDrop = 0
  let prev: number | null = null // previous slot's value, only if that slot was included and non-null

  for (let i = i0; i < i1; i++) {
    const hour = Math.floor((i % slotsPerDay) / slotsPerHour)
    if (hour < q.hourFrom || hour >= q.hourTo) {
      prev = null
      continue
    }
    const monitored = hour >= MONITOR_START_HOUR
    if (monitored) expected++
    const v = ds.values[i] ?? null
    if (v === null) {
      prev = null
      continue
    }
    count++
    if (monitored) inWindow++
    sum += v
    if (v > peak) {
      peak = v
      peakIdx = i
    }
    if (v < min) min = v
    if (first === null) first = v
    last = v
    if (prev !== null && prev - v > largestDrop) largestDrop = prev - v
    prev = v
  }

  const has = count > 0
  const coverage = expected > 0 ? inWindow / expected : has ? 1 : 0
  const b: Bucket = {
    start,
    end,
    value: null,
    peak: has ? peak : null,
    peakAt: has ? ds.start + peakIdx * ds.stepMs : null,
    avg: has ? sum / count : null,
    min: has ? min : null,
    netChange: has ? last! - first! : null,
    largestDrop: has ? largestDrop : null,
    count,
    expected,
    coverage,
    incomplete: expected > 0 && coverage < INCOMPLETE_BELOW,
  }
  b.value = b[q.metric]
  return b
}

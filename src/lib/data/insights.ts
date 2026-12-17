import { getIncidents, type Incident } from './incidents'
import { getSeries, type SeriesQuery } from './series'
import { bogotaMs, bogotaParts, DAY_MS } from './time'
import type { Dataset, Metric } from './types'

const MIN_GAP_MS = 60_000
const MONITOR_START_HOUR = 6
const EVERYTHING = { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY }

export interface Gap {
  /** First slot with no reading. */
  start: number
  /** First reading after the gap. */
  end: number
  durationMs: number
  /** Starts in the first hour after midnight and ends before 06:30 (the recurring nightly gap). */
  overnight: boolean
}

export interface DayCoverage {
  date: string
  expected: number
  coverage: number
  incomplete: boolean
}

/** Days (coverage of the 06:00-24:00 window) and gaps of at least 1 minute between the first and last reading. */
export function getCoverage(ds: Dataset, start: number, end: number): { days: DayCoverage[]; gaps: Gap[] } {
  const days = getSeries(ds, { start, end, hourFrom: 0, hourTo: 24, granularity: '1d', metric: 'peak' }).map((b) => ({
    date: bogotaParts(b.start).date,
    expected: b.expected,
    coverage: b.coverage,
    incomplete: b.incomplete,
  }))
  return { days, gaps: findGaps(ds).filter((g) => g.start >= start && g.start < end) }
}

function findGaps(ds: Dataset): Gap[] {
  const { values } = ds
  const first = values.findIndex((v) => v !== null)
  if (first < 0) return []
  const gaps: Gap[] = []
  for (let i = first + 1; i < values.length; i++) {
    if (values[i] !== null) continue
    let j = i
    while (j < values.length && values[j] === null) j++
    if (j < values.length && (j - i) * ds.stepMs >= MIN_GAP_MS) {
      const start = ds.start + i * ds.stepMs
      const end = ds.start + j * ds.stepMs
      const s = bogotaParts(start)
      const e = bogotaParts(end)
      gaps.push({ start, end, durationMs: end - start, overnight: s.hour === 0 && e.hour * 60 + e.minute < 390 })
    }
    i = j
  }
  return gaps
}

export interface DaySummary {
  date: string
  peak: number | null
  peakAt: number | null
  avg: number | null
  min: number | null
  coverage: number
  incomplete: boolean
  incidents: Incident[]
  /** (peak - mean peak of the complete days) / mean peak, as a fraction. */
  peakVsTypicalPct: number | null
}

/** Summary of one day over the monitored window (06:00-24:00); null if the date is outside the data. */
export function getDaySummary(ds: Dataset, date: string): DaySummary | null {
  const dayStart = bogotaMs(date)
  const q: SeriesQuery = {
    start: dayStart,
    end: dayStart + DAY_MS,
    hourFrom: MONITOR_START_HOUR,
    hourTo: 24,
    granularity: '1d',
    metric: 'peak',
  }
  const [day] = getSeries(ds, q)
  if (!day) return null

  const peaks = getSeries(ds, { ...q, ...EVERYTHING })
    .filter((b) => !b.incomplete && b.peak !== null)
    .map((b) => b.peak!)
  const typical = peaks.length ? peaks.reduce((a, b) => a + b, 0) / peaks.length : null

  return {
    date,
    peak: day.peak,
    peakAt: day.peakAt,
    avg: day.avg,
    min: day.min,
    coverage: day.coverage,
    incomplete: day.incomplete,
    incidents: getIncidents(ds, q.start, q.end),
    peakVsTypicalPct: day.peak !== null && typical !== null ? (day.peak - typical) / typical : null,
  }
}

/** For each hour of the day, the mean across days of that hour's `metric`. null when no day has data. */
export function getHourlyPattern(
  ds: Dataset,
  start: number,
  end: number,
  metric: Metric,
): { hour: number; value: number | null; days: number }[] {
  const acc = Array.from({ length: 24 }, () => ({ sum: 0, n: 0 }))
  for (const b of getSeries(ds, { start, end, hourFrom: 0, hourTo: 24, granularity: '1h', metric })) {
    if (b.value === null) continue
    const a = acc[bogotaParts(b.start).hour]
    a.sum += b.value
    a.n++
  }
  return acc.map((a, hour) => ({ hour, value: a.n ? a.sum / a.n : null, days: a.n }))
}

export type KpiQuery = Omit<SeriesQuery, 'granularity' | 'metric'>

/** Incidents that start inside the date range and inside the hour window. */
export function incidentsInWindow(ds: Dataset, q: KpiQuery): Incident[] {
  return getIncidents(ds, q.start, q.end).filter((i) => {
    const hour = bogotaParts(i.start).hour
    return hour >= q.hourFrom && hour < q.hourTo
  })
}

export function getKpis(
  ds: Dataset,
  q: KpiQuery,
): { maxPeak: { value: number; at: number } | null; avgDailyPeak: number | null; incidentCount: number; coverage: number | null } {
  const days = getSeries(ds, { ...q, granularity: '1d', metric: 'peak' })
  let maxPeak: { value: number; at: number } | null = null
  let peakSum = 0
  let peakDays = 0
  let expected = 0
  let present = 0
  for (const b of days) {
    if (b.peak !== null) {
      peakSum += b.peak
      peakDays++
      if (!maxPeak || b.peak > maxPeak.value) maxPeak = { value: b.peak, at: b.peakAt! }
    }
    expected += b.expected
    present += b.coverage * b.expected
  }
  return {
    maxPeak,
    avgDailyPeak: peakDays ? peakSum / peakDays : null,
    incidentCount: incidentsInWindow(ds, q).length,
    coverage: expected ? present / expected : null,
  }
}

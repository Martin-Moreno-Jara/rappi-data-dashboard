import { describe, expect, it } from 'vitest'
import { getDataset } from './dataset'
import { getSeries, type SeriesQuery } from './series'
import { bogotaMs, dayRange } from './time'
import type { Dataset } from './types'

const ds = getDataset()
const at = (iso: string) => Date.parse(iso)

const full = (over: Partial<SeriesQuery> = {}): SeriesQuery => ({
  ...dayRange('2026-02-01', '2026-02-11'),
  hourFrom: 0,
  hourTo: 24,
  granularity: '1d',
  metric: 'peak',
  ...over,
})

const dayBucket = (date: string) => {
  const b = getSeries(ds, full()).find((x) => x.start === bogotaMs(date))
  if (!b) throw new Error(`no bucket for ${date}`)
  return b
}

describe('getSeries: daily peak (real data)', () => {
  it('returns 11 daily buckets', () => {
    expect(getSeries(ds, full())).toHaveLength(11)
  })

  it('finds the peak value and when it happened', () => {
    const feb5 = dayBucket('2026-02-05')
    expect(feb5.value).toBe(6107574)
    expect(feb5.peak).toBe(6107574)
    expect(feb5.peakAt).toBe(at('2026-02-05T16:01:10-05:00'))
    expect(dayBucket('2026-02-06').peak).toBe(6198472)
  })

  it('computes coverage over the monitored window (06:00-24:00) and flags incomplete days', () => {
    expect(dayBucket('2026-02-05').incomplete).toBe(false)
    expect(dayBucket('2026-02-08').coverage).toBeCloseTo(0.9343, 3)
    expect(dayBucket('2026-02-08').incomplete).toBe(true)
    expect(dayBucket('2026-02-11').coverage).toBeCloseTo(0.4897, 3)
    expect(dayBucket('2026-02-11').incomplete).toBe(true)
  })
})

describe('getSeries: hourly buckets', () => {
  const hours = getSeries(ds, full({ ...dayRange('2026-02-05', '2026-02-05'), granularity: '1h', metric: 'avg' }))

  it('has 24 hourly buckets for a day', () => {
    expect(hours).toHaveLength(24)
  })

  it('computes avg, min, peak and count for Feb 5 at 17:00', () => {
    const b = hours.find((x) => x.start === bogotaMs('2026-02-05', 17))!
    expect(b.value).toBeCloseTo(5935235, 0)
    expect(b.min).toBe(5798024)
    expect(b.peak).toBe(6059151)
    expect(b.count).toBe(360)
    expect(b.expected).toBe(360)
    expect(b.coverage).toBe(1)
  })

  it('returns value null (not 0) with count 0 when an hour has no data', () => {
    const b = hours.find((x) => x.start === bogotaMs('2026-02-05', 3))!
    expect(b.value).toBeNull()
    expect(b.count).toBe(0)
    expect(b.incomplete).toBe(false) // outside the monitored window, nothing was expected
  })
})

describe('getSeries: hour filter', () => {
  it('keeps only the hours inside the window', () => {
    const r = getSeries(ds, full({ ...dayRange('2026-02-05', '2026-02-05'), granularity: '1h', hourFrom: 12, hourTo: 18 }))
    expect(r).toHaveLength(6)
    expect(r[0].start).toBe(bogotaMs('2026-02-05', 12))
  })

  it('applies the filter inside daily buckets', () => {
    const [b] = getSeries(ds, full({ ...dayRange('2026-02-05', '2026-02-05'), hourFrom: 12, hourTo: 18 }))
    expect(b.expected).toBe(6 * 360)
    expect(b.count).toBe(6 * 360)
  })

  it('throws RangeError for an invalid window', () => {
    expect(() => getSeries(ds, full({ hourFrom: 18, hourTo: 12 }))).toThrow(RangeError)
    expect(() => getSeries(ds, full({ hourFrom: -1, hourTo: 24 }))).toThrow(RangeError)
    expect(() => getSeries(ds, full({ hourFrom: 0, hourTo: 25 }))).toThrow(RangeError)
  })
})

describe('getSeries: edge cases', () => {
  it('returns [] outside the data range', () => {
    expect(getSeries(ds, full(dayRange('2026-03-01', '2026-03-02')))).toEqual([])
  })

  it('at 10 s the value is the raw reading', () => {
    const start = at('2026-02-01T06:59:40-05:00')
    const r = getSeries(ds, full({ start, end: start + 30_000, granularity: '10s' }))
    expect(r.map((b) => b.value)).toEqual([18647, 18846, r[2].value])
    expect(r[0].start).toBe(start)
  })
})

describe('getSeries: metrics on a tiny dataset', () => {
  const tiny: Dataset = {
    start: bogotaMs('2026-02-01'),
    stepMs: 10000,
    values: [10, 8, null, 5, 9],
  }
  const q: SeriesQuery = {
    start: tiny.start,
    end: tiny.start + 600_000,
    hourFrom: 0,
    hourTo: 24,
    granularity: '10m',
    metric: 'netChange',
  }
  const [b] = getSeries(tiny, q)

  it('netChange is last minus first', () => {
    expect(b.netChange).toBe(-1)
  })
  it('largestDrop ignores pairs that span a gap (8 -> null -> 5)', () => {
    expect(b.largestDrop).toBe(2)
  })
  it('summarises peak, min and avg over non-null readings only', () => {
    expect(b.peak).toBe(10)
    expect(b.min).toBe(5)
    expect(b.avg).toBe(8)
    expect(b.count).toBe(4)
  })
  it('largestDrop is 0 (not null) for a bucket with data but no falling pair', () => {
    const [one] = getSeries({ ...tiny, values: [7] }, q)
    expect(one.largestDrop).toBe(0)
    expect(one.netChange).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { getDataset } from './dataset'
import { getCoverage, getDaySummary, getHourlyPattern, getKpis, incidentsInWindow } from './insights'
import { dayRange } from './time'

const ds = getDataset()
const at = (iso: string) => Date.parse(iso)
const all = dayRange('2026-02-01', '2026-02-11')

describe('getCoverage', () => {
  const cov = getCoverage(ds, all.start, all.end)

  it('reports one entry per day and flags Feb 8 and Feb 11 as incomplete', () => {
    expect(cov.days).toHaveLength(11)
    expect(cov.days.filter((d) => d.incomplete).map((d) => d.date)).toEqual(['2026-02-08', '2026-02-11'])
  })

  it('finds 17 gaps: 10 overnight and 7 that are real missing data', () => {
    expect(cov.gaps).toHaveLength(17)
    expect(cov.gaps.filter((g) => g.overnight)).toHaveLength(10)
    expect(cov.gaps.filter((g) => !g.overnight)).toHaveLength(7)
  })

  it('finds the one-hour hole on Feb 8 at 19:00', () => {
    const g = cov.gaps.find((x) => x.start === at('2026-02-08T19:00:10-05:00'))!
    expect(g.end).toBe(at('2026-02-08T19:59:40-05:00'))
    expect(g.durationMs).toBeGreaterThanOrEqual(59 * 60_000)
    expect(g.overnight).toBe(false)
  })

  it('marks the night gap of Feb 2 (00:06 to 06:11) as overnight', () => {
    const { start, end } = dayRange('2026-02-02', '2026-02-02')
    const g = getCoverage(ds, start, end).gaps.find((x) => x.overnight)!
    expect(g.start).toBe(at('2026-02-02T00:06:30-05:00'))
    expect(g.end).toBe(at('2026-02-02T06:11:20-05:00'))
  })

  it('only lists gaps that start inside the range', () => {
    const { start, end } = dayRange('2026-02-08', '2026-02-08')
    expect(getCoverage(ds, start, end).gaps).toHaveLength(2) // overnight + 19:00
  })

  it('returns nothing outside the data', () => {
    const r = dayRange('2026-03-01', '2026-03-02')
    expect(getCoverage(ds, r.start, r.end)).toEqual({ days: [], gaps: [] })
  })
})

describe('getDaySummary', () => {
  it('summarises Feb 5 over the monitored window (06:00-24:00)', () => {
    const s = getDaySummary(ds, '2026-02-05')!
    expect(s.peak).toBe(6107574)
    expect(s.peakAt).toBe(at('2026-02-05T16:01:10-05:00'))
    expect(s.min!).toBeLessThan(s.avg!)
    expect(s.avg!).toBeLessThan(s.peak!)
    expect(s.coverage).toBeCloseTo(0.9895, 3)
    expect(s.incomplete).toBe(false)
    expect(s.incidents).toHaveLength(1)
  })

  it('compares the peak with the mean peak of the complete days', () => {
    // mean of the 9 complete days' peaks = 5,599,372.6
    expect(getDaySummary(ds, '2026-02-05')!.peakVsTypicalPct!).toBeCloseTo(0.0908, 3)
  })

  it('flags an incomplete day', () => {
    expect(getDaySummary(ds, '2026-02-08')!.incomplete).toBe(true)
  })

  it('returns null for a date outside the data', () => {
    expect(getDaySummary(ds, '2026-03-01')).toBeNull()
  })
})

describe('getHourlyPattern', () => {
  const p = getHourlyPattern(ds, all.start, all.end, 'avg')

  it('has 24 entries, one per hour', () => {
    expect(p.map((x) => x.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i))
  })
  it('is null (not 0) for an hour with no data', () => {
    expect(p[3]).toEqual({ hour: 3, value: null, days: 0 })
  })
  it('shows the afternoon well above the morning ramp-up', () => {
    expect(p[16].value!).toBeGreaterThan(p[8].value!)
    expect(p[16].days).toBe(10) // Feb 11 ends at 15:00
    expect(p[14].days).toBe(11)
  })
})

describe('getKpis', () => {
  const q = { ...all, hourFrom: 0, hourTo: 24 }

  it('over the whole range', () => {
    const k = getKpis(ds, q)
    expect(k.maxPeak).toEqual({ value: 6198472, at: at('2026-02-06T16:01:10-05:00') })
    expect(k.incidentCount).toBe(3)
    expect(k.avgDailyPeak!).toBeGreaterThan(5_000_000)
    expect(k.coverage!).toBeGreaterThan(0.9)
    expect(k.coverage!).toBeLessThan(1)
  })

  it('counts only incidents that start inside the hour window', () => {
    expect(getKpis(ds, { ...q, hourFrom: 15, hourTo: 19 }).incidentCount).toBe(2) // Feb 10 15:20, Feb 8 18:27
    expect(incidentsInWindow(ds, { ...q, hourFrom: 21, hourTo: 22 })).toHaveLength(1) // Feb 5 21:04
  })

  it('is all null / 0 outside the data', () => {
    expect(getKpis(ds, { ...dayRange('2026-03-01', '2026-03-02'), hourFrom: 0, hourTo: 24 })).toEqual({
      maxPeak: null,
      avgDailyPeak: null,
      incidentCount: 0,
      coverage: null,
    })
  })
})

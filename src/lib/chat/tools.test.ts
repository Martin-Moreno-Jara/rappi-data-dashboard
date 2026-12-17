import { describe, expect, it } from 'vitest'
import { MAX_BUCKETS, queries, schemas } from './tools'

const series = (over: Record<string, unknown> = {}) =>
  queries.getSeries(
    schemas.getSeries.parse({ from: '2026-02-05', to: '2026-02-05', granularity: '1d', metric: 'peak', ...over }),
  ) as { buckets: Record<string, unknown>[]; error?: string; note?: string }

describe('input schemas', () => {
  it('fills in the full day when hours are not given', () => {
    const parsed = schemas.getSeries.parse({ from: '2026-02-05', to: '2026-02-05', granularity: '1h', metric: 'avg' })
    expect(parsed.hourFrom).toBe(0)
    expect(parsed.hourTo).toBe(24)
  })
  it('rejects malformed dates and unknown granularities', () => {
    expect(() => schemas.getSeries.parse({ from: '5 feb', to: '2026-02-05', granularity: '1d', metric: 'peak' })).toThrow()
    expect(() => schemas.getSeries.parse({ from: '2026-02-05', to: '2026-02-05', granularity: '2h', metric: 'peak' })).toThrow()
  })
})

describe('getSeries', () => {
  it('returns the daily peak with when it happened, in Bogota time', () => {
    const [b] = series().buckets
    expect(b).toMatchObject({ start: '2026-02-05 00:00:00', value: 6107574, peak: 6107574, peakAt: '2026-02-05 16:01:10', incomplete: false })
    expect(b.coveragePct as number).toBeGreaterThan(98)
  })

  it('honours the hour window', () => {
    expect(series({ granularity: '1h', hourFrom: 12, hourTo: 18 }).buckets).toHaveLength(6)
  })

  it('reports an hour without readings as null, never 0', () => {
    const night = series({ granularity: '1h' }).buckets[3]
    expect(night.start).toBe('2026-02-05 03:00:00')
    expect(night.value).toBeNull()
    expect(night.count).toBe(0)
  })

  it('refuses a request that would return too many bars, and says how to fix it', () => {
    const r = series({ from: '2026-02-01', to: '2026-02-03', granularity: '10s' })
    expect(r.error).toMatch(/granularidad/i)
    expect(r.buckets).toBeUndefined()
    expect(MAX_BUCKETS).toBe(500)
  })

  it('turns an invalid hour window into an error the model can read', () => {
    expect(series({ hourFrom: 18, hourTo: 12 }).error).toMatch(/hora/i)
  })

  it('rejects a range that ends before it starts', () => {
    expect(series({ from: '2026-02-07', to: '2026-02-05' }).error).toMatch(/fecha/i)
  })

  it('says there is no data outside February 1-11', () => {
    const r = series({ from: '2026-03-01', to: '2026-03-02' })
    expect(r.buckets).toEqual([])
    expect(r.note).toMatch(/2026-02-01/)
  })
})

describe('getIncidents', () => {
  const all = queries.getIncidents(schemas.getIncidents.parse({ from: '2026-02-01', to: '2026-02-11' })) as {
    incidents: Record<string, unknown>[]
  }

  it('lists the 3 real incidents with their evidence', () => {
    expect(all.incidents).toHaveLength(3)
    expect(all.incidents[0]).toEqual({
      start: '2026-02-05 21:04:30',
      valueBefore: 4609523,
      min: 2980349,
      minAt: '2026-02-05 21:12:30',
      dropPct: -35.3,
      minutesFromStartToMinimum: 8,
      recoveredAt: '2026-02-05 21:14:40',
      minutesFromStartToRecovery: 10.2,
      minutesFromMinimumToRecovery: 2.2,
      endReason: 'recovered',
    })
  })

  it('does not claim a recovery when a data gap hides it', () => {
    expect(all.incidents[1]).toMatchObject({ start: '2026-02-08 18:27:00', dropPct: -46.6, recoveredAt: null, minutesFromStartToRecovery: null, minutesFromMinimumToRecovery: null, endReason: 'gap' })
  })

  it('reports the long, relapsing fall of Feb 10 as one incident', () => {
    expect(all.incidents[2]).toMatchObject({
      start: '2026-02-10 15:20:40',
      dropPct: -72.2,
      minutesFromStartToMinimum: 57.2,
      minutesFromStartToRecovery: 81.5,
      minutesFromMinimumToRecovery: 24.3, // not 81.5: that is counted from the start of the fall
    })
  })

  it('respects the hour window', () => {
    const r = queries.getIncidents(schemas.getIncidents.parse({ from: '2026-02-01', to: '2026-02-11', hourFrom: 15, hourTo: 19 })) as {
      incidents: unknown[]
    }
    expect(r.incidents).toHaveLength(2)
  })
})

describe('getCoverage', () => {
  const r = queries.getCoverage(schemas.getCoverage.parse({ from: '2026-02-01', to: '2026-02-11' })) as {
    days: { date: string; incomplete: boolean }[]
    gaps: { start: string; end: string; minutes: number; overnight: boolean }[]
  }

  it('flags the incomplete days', () => {
    expect(r.days.filter((d) => d.incomplete).map((d) => d.date)).toEqual(['2026-02-08', '2026-02-11'])
  })

  it('separates the nightly gap from real missing data', () => {
    expect(r.gaps).toHaveLength(17)
    expect(r.gaps.filter((g) => g.overnight)).toHaveLength(10)
    const hole = r.gaps.find((g) => g.start === '2026-02-08 19:00:10')!
    expect(hole).toMatchObject({ end: '2026-02-08 19:59:40', minutes: 59.5, overnight: false })
  })
})

describe('getDaySummary', () => {
  it('summarises one day', () => {
    const s = queries.getDaySummary(schemas.getDaySummary.parse({ date: '2026-02-05' })) as Record<string, unknown>
    expect(s).toMatchObject({ date: '2026-02-05', peak: 6107574, peakAt: '2026-02-05 16:01:10', incomplete: false })
    expect((s.incidents as unknown[]).length).toBe(1)
    expect(s.peakVsTypicalPct as number).toBeCloseTo(9.1, 1)
  })

  it('says so when the date is outside the data', () => {
    const s = queries.getDaySummary(schemas.getDaySummary.parse({ date: '2026-03-01' })) as { error?: string }
    expect(s.error).toMatch(/2026-02-01/)
  })
})

describe('getHourlyPattern', () => {
  const r = queries.getHourlyPattern(schemas.getHourlyPattern.parse({ from: '2026-02-01', to: '2026-02-11', metric: 'avg' })) as {
    hours: { hour: number; value: number | null; days: number }[]
  }

  it('has one entry per hour of the day', () => {
    expect(r.hours.map((h) => h.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i))
  })
  it('has no value for hours with no data, and a high one in the afternoon', () => {
    expect(r.hours[3]).toEqual({ hour: 3, value: null, days: 0 })
    expect(r.hours[16].value!).toBeGreaterThan(r.hours[8].value!)
  })
})

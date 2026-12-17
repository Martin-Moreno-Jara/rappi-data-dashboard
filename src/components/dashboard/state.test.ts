import { describe, expect, it } from 'vitest'
import { getDataset } from '@/lib/data/dataset'
import { getSeries } from '@/lib/data/series'
import { bogotaMs, dayRange } from '@/lib/data/time'
import { activeQuery, crumbLabel, initialState, reducer } from './state'

const ds = getDataset()
const bucketAt = (s: typeof initialState, ms: number) => getSeries(ds, activeQuery(s)).find((b) => b.start === ms)!

describe('initial state', () => {
  it('shows every day, all hours, one bar per day, daily peak', () => {
    expect(activeQuery(initialState)).toEqual({
      ...dayRange('2026-02-01', '2026-02-11'),
      hourFrom: 0,
      hourTo: 24,
      granularity: '1d',
      metric: 'peak',
    })
    expect(initialState.trail).toEqual([])
  })
})

describe('drill-down', () => {
  const feb5 = bogotaMs('2026-02-05')
  const day = reducer(initialState, { type: 'drill', bucket: bucketAt(initialState, feb5) })

  it('a day opens its hours', () => {
    expect(day.trail).toHaveLength(1)
    expect(crumbLabel(day.trail[0], '24h')).toBe('5 feb')
    expect(activeQuery(day)).toMatchObject({ start: feb5, end: feb5 + 86_400_000, granularity: '1h' })
  })

  it('an hour opens its 10-minute blocks, then the 10-second readings', () => {
    const hour = reducer(day, { type: 'drill', bucket: bucketAt(day, bogotaMs('2026-02-05', 17)) })
    expect(hour.trail.map((c) => crumbLabel(c, '24h'))).toEqual(['5 feb', '17:00'])
    // the label is written when it is drawn, so changing the time format rewrites it
    expect(hour.trail.map((c) => crumbLabel(c, '12h'))).toEqual(['5 feb', '5:00 pm'])
    expect(activeQuery(hour).granularity).toBe('10m')

    const block = reducer(hour, { type: 'drill', bucket: bucketAt(hour, bogotaMs('2026-02-05', 17)) })
    expect(activeQuery(block).granularity).toBe('10s')
  })

  it('the 10-second level cannot be drilled further', () => {
    const hour = reducer(day, { type: 'drill', bucket: bucketAt(day, bogotaMs('2026-02-05', 17)) })
    const leaf = reducer(hour, { type: 'drill', bucket: bucketAt(hour, bogotaMs('2026-02-05', 17)) })
    expect(reducer(leaf, { type: 'drill', bucket: bucketAt(leaf, bogotaMs('2026-02-05', 17)) })).toBe(leaf)
  })

  it('keeps the chosen metric and hour window while drilling', () => {
    const s = reducer(initialState, { type: 'setFilters', patch: { metric: 'avg', hourFrom: 12, hourTo: 18 } })
    const drilled = reducer(s, { type: 'drill', bucket: bucketAt(s, feb5) })
    expect(activeQuery(drilled)).toMatchObject({ metric: 'avg', hourFrom: 12, hourTo: 18 })
  })

  it('the breadcrumb goes back: index = number of steps to keep', () => {
    const hour = reducer(day, { type: 'drill', bucket: bucketAt(day, bogotaMs('2026-02-05', 17)) })
    expect(reducer(hour, { type: 'crumb', index: 1 }).trail).toHaveLength(1)
    expect(activeQuery(reducer(hour, { type: 'crumb', index: 0 }))).toEqual(activeQuery(initialState))
  })
})

describe('filters', () => {
  it('changing a filter clears the drill-down trail', () => {
    const feb5 = bogotaMs('2026-02-05')
    const drilled = reducer(initialState, { type: 'drill', bucket: bucketAt(initialState, feb5) })
    expect(reducer(drilled, { type: 'setFilters', patch: { metric: 'min' } }).trail).toEqual([])
  })

  it('10 s over several days falls back to 1 min', () => {
    expect(reducer(initialState, { type: 'setFilters', patch: { granularity: '10s' } }).granularity).toBe('1m')
  })

  it('10 s is kept for a single day, and dropped again if the range grows', () => {
    const one = reducer(initialState, {
      type: 'setFilters',
      patch: { from: '2026-02-05', to: '2026-02-05', granularity: '10s' },
    })
    expect(one.granularity).toBe('10s')
    expect(reducer(one, { type: 'setFilters', patch: { to: '2026-02-07' } }).granularity).toBe('1m')
  })
})

describe('focus (used by the heatmap and the incident list)', () => {
  it('opens the chart on a specific window at a specific granularity', () => {
    const start = Date.parse('2026-02-10T15:15:00-05:00')
    const end = Date.parse('2026-02-10T16:45:00-05:00')
    const s = reducer(initialState, { type: 'focus', start, end, granularity: '10s' })
    expect(activeQuery(s)).toMatchObject({ start, end, granularity: '10s' })
    expect(s.trail).toHaveLength(1)
    expect(crumbLabel(s.trail[0], '24h')).toBe('10 feb 15:15')
    expect(crumbLabel(s.trail[0], '12h')).toBe('10 feb 3:15 pm')
  })

  it('can remember the moment to centre the chart on (the start of an incident)', () => {
    const start = Date.parse('2026-02-10T15:15:00-05:00')
    const anchor = Date.parse('2026-02-10T15:20:40-05:00')
    const s = reducer(initialState, { type: 'focus', start, end: start + 3_600_000, granularity: '10s', anchor })
    expect(s.trail[0].anchor).toBe(anchor)
    expect(reducer(initialState, { type: 'focus', start, end: start + 3_600_000, granularity: '10s' }).trail[0].anchor).toBeUndefined()
  })
})

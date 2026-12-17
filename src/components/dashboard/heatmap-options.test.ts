import { describe, expect, it } from 'vitest'
import { getDataset } from '@/lib/data/dataset'
import { getSeries, type SeriesQuery } from '@/lib/data/series'
import { dayRange } from '@/lib/data/time'
import { buildHeatmapOption } from './heatmap-options'

const ds = getDataset()
const hourly = (over: Partial<SeriesQuery> = {}) =>
  getSeries(ds, { ...dayRange('2026-02-01', '2026-02-11'), hourFrom: 0, hourTo: 24, granularity: '1h', metric: 'avg', ...over })
const DAYS = Array.from({ length: 11 }, (_, i) => `2026-02-${String(i + 1).padStart(2, '0')}`)

type Cell = { value: [number, number, number]; itemStyle?: { decal?: unknown } }
type Option = ReturnType<typeof buildHeatmapOption>
const cells = (o: Option) => (o.series as unknown as { data: Cell[] }[])[0].data
const axis = (o: Option, k: 'xAxis' | 'yAxis') => (o[k] as unknown as { data: string[] }).data
const scale = (o: Option) =>
  o.visualMap as unknown as { min: number; max: number; inRange: { color: string[] }; outOfRange: { color: string[] } }

describe('buildHeatmapOption', () => {
  const b = hourly()
  const o = buildHeatmapOption(b, DAYS)

  it('has one cell per day and hour: 11 x 24', () => {
    expect(cells(o)).toHaveLength(264)
    expect(axis(o, 'xAxis')).toHaveLength(24)
    expect(axis(o, 'yAxis')).toEqual(DAYS.map((_, i) => `${i + 1} feb`))
  })

  it('keeps the cells in the same order as the buckets, so a click maps back to its bucket', () => {
    const first = cells(o)[0].value
    const last = cells(o)[263].value
    expect(first.slice(0, 2)).toEqual([0, 0]) // 00:00 on Feb 1
    expect(last.slice(0, 2)).toEqual([23, 10]) // 23:00 on Feb 11 (no data there, but the cell exists)
  })

  it('scales the colour from 0 (pale) to the highest hourly average (deep coral)', () => {
    const peak = Math.max(...b.map((x) => x.value ?? 0))
    expect(scale(o).min).toBe(0)
    expect(scale(o).max).toBe(peak)
    expect(scale(o).inRange.color[0]).toBe('#fff1ed')
    expect(scale(o).inRange.color.at(-1)).toBe('#d93514')
    const i = b.findIndex((x) => x.start === Date.parse('2026-02-05T17:00:00-05:00'))
    expect(cells(o)[i].value[2]).toBe(b[i].value)
  })

  it('draws hours without data as hatched grey: out of the scale, never as the lowest colour', () => {
    const i = b.findIndex((x) => x.start === Date.parse('2026-02-05T03:00:00-05:00'))
    expect(b[i].value).toBeNull()
    expect(cells(o)[i].value[2]).toBe(-1) // below the scale, so it takes the out-of-range colour
    expect(scale(o).outOfRange.color).toEqual(['#ececf1'])
    expect(cells(o)[i].itemStyle?.decal).toBeDefined()
  })

  it('hatches incomplete hours but keeps their value', () => {
    const i = b.findIndex((x) => x.start === Date.parse('2026-02-08T19:00:00-05:00'))
    expect(b[i].incomplete).toBe(true)
    expect(cells(o)[i].itemStyle?.decal).toBeDefined()
    expect(cells(o)[i].value[2]).toBe(b[i].value)
  })

  it('leaves complete hours solid', () => {
    const i = b.findIndex((x) => x.start === Date.parse('2026-02-05T17:00:00-05:00'))
    expect(cells(o)[i].itemStyle).toBeUndefined()
  })

  it('shows only the hours and days that were asked for', () => {
    const one = buildHeatmapOption(hourly({ ...dayRange('2026-02-05', '2026-02-05'), hourFrom: 12, hourTo: 18 }), ['2026-02-05'])
    expect(axis(one, 'xAxis')).toEqual(['12', '13', '14', '15', '16', '17'])
    expect(cells(one)).toHaveLength(6)
  })

  it('labels the hour columns with am and pm when asked', () => {
    const noon = buildHeatmapOption(hourly({ ...dayRange('2026-02-05', '2026-02-05'), hourFrom: 12, hourTo: 18 }), ['2026-02-05'], '12h')
    expect(axis(noon, 'xAxis')).toEqual(['12pm', '1pm', '2pm', '3pm', '4pm', '5pm'])
    const all = buildHeatmapOption(b, DAYS, '12h')
    expect(axis(all, 'xAxis').slice(0, 2)).toEqual(['12am', '1am'])
  })

  it('shows the time in 12-hour in the cell tooltip', () => {
    const tip = (buildHeatmapOption(b, DAYS, '12h').tooltip as unknown as { formatter: (p: { dataIndex: number }) => string }).formatter
    const i = b.findIndex((x) => x.start === Date.parse('2026-02-06T16:00:00-05:00'))
    expect(tip({ dataIndex: i })).toContain('4:01 pm')
  })

  it('is empty when there are no buckets', () => {
    const empty = buildHeatmapOption([], [])
    expect(cells(empty)).toEqual([])
  })
})

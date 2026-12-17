import { describe, expect, it } from 'vitest'
import { getDataset } from '@/lib/data/dataset'
import { getSeries, type SeriesQuery } from '@/lib/data/series'
import { dayRange } from '@/lib/data/time'
import type { Metric } from '@/lib/data/types'
import { buildBarOption, tooltipHtml, VISIBLE_BARS, VISIBLE_BARS_COMPACT, windowLabel } from './chart-options'

const ds = getDataset()
const series = (over: Partial<SeriesQuery> = {}) =>
  getSeries(ds, {
    ...dayRange('2026-02-01', '2026-02-11'),
    hourFrom: 0,
    hourTo: 24,
    granularity: '1d',
    metric: 'peak',
    ...over,
  })

type Item = {
  value: number
  itemStyle?: { decal?: unknown }
  label?: { formatter?: unknown; position?: string }
}
const items = (o: ReturnType<typeof buildBarOption>) => (o.series as unknown as { data: Item[] }[])[0].data
const labels = (o: ReturnType<typeof buildBarOption>) => (o.xAxis as unknown as { data: string[] }).data
const zoom = (o: ReturnType<typeof buildBarOption>) =>
  o.dataZoom as unknown as { type: string; startValue: number; endValue: number }[] | undefined

const feb = (n: number) => `2026-02-${String(n).padStart(2, '0')}`
const dayRangeOf = (n: number) => dayRange(feb(n), feb(n))

describe('buildBarOption: bars', () => {
  const b = series()
  const o = buildBarOption(b, 'peak')

  it('draws one bar per bucket with its value', () => {
    expect(items(o)).toHaveLength(11)
    expect(items(o)[4].value).toBe(6107574)
  })

  it('labels bars with abbreviated numbers', () => {
    const f = (o.series as unknown as { label: { formatter: (p: { value: number }) => string } }[])[0].label.formatter
    expect(f({ value: 5212340 })).toBe('5.2M')
  })

  it('puts the label of a negative bar below it', () => {
    const net = buildBarOption(series({ metric: 'netChange' }), 'netChange')
    const neg = items(net).find((i) => i.value < 0)!
    expect(neg.label?.position).toBe('bottom')
  })
})

describe('buildBarOption: missing and incomplete data', () => {
  const hours = series({ ...dayRangeOf(5), granularity: '1h' })
  const o = buildBarOption(hours, 'peak')

  it('draws an empty hour as a hatched "sin datos" placeholder, not as a zero bar', () => {
    const night = items(o)[3] // 03:00 has no readings
    expect(night.value).toBeGreaterThan(0)
    expect(night.label?.formatter).toBe('sin datos')
    expect(night.itemStyle?.decal).toBeDefined()
  })

  it('hatches incomplete days and leaves complete ones solid', () => {
    const days = items(buildBarOption(series(), 'peak'))
    expect(days[7].itemStyle?.decal).toBeDefined() // Feb 8
    expect(days[10].itemStyle?.decal).toBeDefined() // Feb 11
    expect(days[4].itemStyle?.decal).toBeUndefined() // Feb 5
  })
})

describe('buildBarOption: zoom', () => {
  it('has no zoom when everything fits', () => {
    expect(zoom(buildBarOption(series(), 'peak'))).toBeUndefined()
  })

  const hourly = series({ granularity: '1h' }) // 264 bars
  const withHighestAt = (i: number) => hourly.map((b, k) => ({ ...b, value: k === i ? 9e9 : (b.value ?? 0) }))
  const windowOf = (buckets: typeof hourly) => {
    const z = zoom(buildBarOption(buckets, 'peak'))!
    return { types: z.map((x) => x.type).sort(), starts: z.map((x) => x.startValue), ends: z.map((x) => x.endValue) }
  }

  it('adds drag and slider zoom showing VISIBLE_BARS bars when there are more', () => {
    const w = windowOf(hourly)
    expect(w.types).toEqual(['inside', 'slider'])
    expect(w.ends[0] - w.starts[0]).toBe(VISIBLE_BARS - 1)
    expect(w.starts[0]).toBe(w.starts[1]) // both controls agree
  })

  it('opens centred on the highest bar', () => {
    const w = windowOf(withHighestAt(100))
    expect(w.starts[0]).toBe(100 - VISIBLE_BARS / 2)
    expect(w.ends[0]).toBe(100 - VISIBLE_BARS / 2 + VISIBLE_BARS - 1)
  })

  it('opens centred on a requested bar instead of the highest one', () => {
    const w = zoom(buildBarOption(hourly, 'peak', { centreOn: 50 }))!
    expect(w[0].startValue).toBe(50 - VISIBLE_BARS / 2)
    expect(w[1].startValue).toBe(50 - VISIBLE_BARS / 2)
  })

  it('does not run past either end when the highest bar is at an edge', () => {
    expect(windowOf(withHighestAt(0)).starts[0]).toBe(0)
    const last = windowOf(withHighestAt(263))
    expect(last.ends[0]).toBe(263)
    expect(last.starts[0]).toBe(263 - (VISIBLE_BARS - 1))
  })

  it('shows fewer bars at once when asked (narrow screens)', () => {
    const w = zoom(buildBarOption(hourly, 'peak', { visible: VISIBLE_BARS_COMPACT }))!
    expect(w[0].endValue - w[0].startValue).toBe(VISIBLE_BARS_COMPACT - 1)
    const oneDay = series({ ...dayRangeOf(5), granularity: '1h' }) // 24 bars
    expect(zoom(buildBarOption(oneDay, 'peak'))).toBeUndefined()
    expect(zoom(buildBarOption(oneDay, 'peak', { visible: VISIBLE_BARS_COMPACT }))).toBeDefined()
  })

  it('ignores empty buckets when looking for the highest bar', () => {
    const w = windowOf(hourly.map((b, k) => (k === 0 ? { ...b, value: null } : b)))
    expect(w.ends[0] - w.starts[0]).toBe(VISIBLE_BARS - 1)
  })
})

describe('buildBarOption: axis labels', () => {
  it('uses the date for daily bars', () => {
    expect(labels(buildBarOption(series(), 'peak'))[0]).toBe('1 feb')
  })

  it('uses the time for hourly bars and adds the date when the day changes', () => {
    const l = labels(buildBarOption(series({ ...dayRange(feb(5), feb(6)), granularity: '1h' }), 'peak'))
    expect(l[0]).toBe('00:00\n5 feb')
    expect(l[1]).toBe('01:00')
    expect(l[24]).toBe('00:00\n6 feb')
  })

  it('shows seconds for 10-second bars', () => {
    const start = Date.parse('2026-02-01T06:59:40-05:00')
    const l = labels(buildBarOption(series({ start, end: start + 30_000, granularity: '10s' }), 'peak'))
    expect(l[0]).toBe('06:59:40\n1 feb')
    expect(l[1]).toBe('06:59:50')
  })
})

describe('windowLabel', () => {
  it('names the first and last visible bar, with their dates', () => {
    const hourly = series({ granularity: '1h' })
    expect(windowLabel(hourly, 0, 35)).toBe('1 feb 00:00 a 2 feb 11:00')
  })

  it('shows seconds for 10-second bars', () => {
    const start = Date.parse('2026-02-01T06:59:40-05:00')
    const readings = series({ start, end: start + 30_000, granularity: '10s' })
    expect(windowLabel(readings, 0, 2)).toBe('1 feb 06:59:40 a 1 feb 07:00:00')
  })
})

describe('12-hour time format', () => {
  const day5 = series({ ...dayRangeOf(5), granularity: '1h' })

  it('labels the axis with am and pm, with the date on the first bar of a day', () => {
    const l = labels(buildBarOption(day5, 'peak', { timeFormat: '12h' }))
    expect(l[0]).toBe('12:00 am\n5 feb')
    expect(l[1]).toBe('1:00 am')
    expect(l[16]).toBe('4:00 pm')
  })

  it('writes the tooltip times in 12-hour', () => {
    const feb5 = series()[4]
    const html = tooltipHtml(feb5, 'peak', '12h')
    expect(html).toContain('4:01 pm')
    expect(html).not.toContain('16:01')
    const hour = day5[16] // 16:00-17:00
    expect(tooltipHtml(hour, 'peak', '12h')).toContain('5 feb 4:00 pm–5:00 pm')
  })

  it('writes the visible window in 12-hour', () => {
    expect(windowLabel(series({ granularity: '1h' }), 0, 35, '12h')).toBe('1 feb 12:00 am a 2 feb 11:00 am')
  })

  it('keeps 24-hour as the default', () => {
    expect(labels(buildBarOption(day5, 'peak'))[16]).toBe('16:00')
  })
})

describe('tooltipHtml', () => {
  const days = series()
  const day = (n: number) => days[n - 1]

  it('shows peak, its time and the average for a bucket with data', () => {
    const html = tooltipHtml(day(5), 'peak')
    expect(html).toContain('5 feb')
    expect(html).toContain('Pico')
    expect(html).toContain('6.1M')
    expect(html).toContain('16:01')
    expect(html).toContain('Promedio')
  })

  it('warns that an incomplete day has partial coverage', () => {
    const html = tooltipHtml(day(8), 'peak')
    expect(html).toContain('incompleto')
    expect(html).toContain('93.4%')
  })

  it('says there is no data instead of showing numbers', () => {
    const night = series({ ...dayRangeOf(5), granularity: '1h' })[3]
    const html = tooltipHtml(night, 'peak')
    expect(html).toContain('sin datos')
    expect(html).not.toContain('Pico')
  })

  it('shows a single value for a 10-second reading instead of three identical rows', () => {
    const start = Date.parse('2026-02-01T06:59:40-05:00')
    const [reading] = series({ start, end: start + 10_000, granularity: '10s' })
    const html = tooltipHtml(reading, 'peak')
    expect(html).toContain('1 feb 06:59:40')
    expect(html).toContain('Tiendas visibles')
    expect(html).toContain('18.6k')
    expect(html).not.toContain('Promedio')
  })

  it('adds the active metric when it is not one of the usual rows', () => {
    const m: Metric = 'largestDrop'
    expect(tooltipHtml(day(5), m)).toContain('Mayor caída')
    expect(tooltipHtml(day(5), 'peak')).not.toContain('Mayor caída')
  })
})

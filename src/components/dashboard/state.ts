import { formatBogota, type TimeFormat } from '@/lib/format'
import type { Bucket, SeriesQuery } from '@/lib/data/series'
import { dayRange, nextGranularity } from '@/lib/data/time'
import type { Granularity, Metric } from '@/lib/data/types'

/** One drill-down step: the window the chart is showing and how finely. */
export interface Crumb {
  /** How its name is written. The text itself is made when it is drawn, so the time format can change. */
  labelStyle: 'date' | 'time' | 'datetime'
  start: number
  end: number
  granularity: Granularity
  /** A moment (epoch ms) the chart should open centred on, instead of on its highest bar. */
  anchor?: number
}

export interface ViewState {
  from: string
  to: string
  hourFrom: number
  hourTo: number
  granularity: Granularity
  metric: Metric
  trail: Crumb[]
}

export type Filters = Omit<ViewState, 'trail'>

export type Action =
  | { type: 'setFilters'; patch: Partial<Filters> }
  | { type: 'drill'; bucket: Bucket }
  /** Go back: `index` is the number of drill-down steps to keep (0 = all the way up). */
  | { type: 'crumb'; index: number }
  | { type: 'focus'; start: number; end: number; granularity: Granularity; anchor?: number }

export const crumbLabel = (crumb: Crumb, format: TimeFormat): string => formatBogota(crumb.start, crumb.labelStyle, format)

export const initialState: ViewState = {
  from: '2026-02-01',
  to: '2026-02-11',
  hourFrom: 0,
  hourTo: 24,
  granularity: '1d',
  metric: 'peak',
  trail: [],
}

/** What the chart should show right now: the last drill-down step, or the filters themselves. */
export function activeQuery(s: ViewState): SeriesQuery {
  const step = s.trail.at(-1)
  const { start, end } = step ?? dayRange(s.from, s.to)
  return {
    start,
    end,
    hourFrom: s.hourFrom,
    hourTo: s.hourTo,
    granularity: step ? step.granularity : s.granularity,
    metric: s.metric,
  }
}

export function reducer(s: ViewState, a: Action): ViewState {
  switch (a.type) {
    case 'setFilters': {
      const next = { ...s, ...a.patch, trail: [] }
      // 10 s over several days would be ~95k bars.
      return next.from !== next.to && next.granularity === '10s' ? { ...next, granularity: '1m' } : next
    }
    case 'drill': {
      const q = activeQuery(s)
      const granularity = nextGranularity(q.granularity)
      if (!granularity) return s
      const labelStyle = q.granularity === '1d' ? 'date' : 'time'
      return { ...s, trail: [...s.trail, { labelStyle, start: a.bucket.start, end: a.bucket.end, granularity }] }
    }
    case 'crumb':
      return { ...s, trail: s.trail.slice(0, a.index) }
    case 'focus':
      return {
        ...s,
        trail: [
          { labelStyle: 'datetime', start: a.start, end: a.end, granularity: a.granularity, anchor: a.anchor },
        ],
      }
  }
}

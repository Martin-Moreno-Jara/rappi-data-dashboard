import { tool } from 'ai'
import { z } from 'zod'
import { getDataset } from '@/lib/data/dataset'
import type { Incident } from '@/lib/data/incidents'
import { getCoverage, getDaySummary, getHourlyPattern, incidentsInWindow } from '@/lib/data/insights'
import { getSeries } from '@/lib/data/series'
import { bogotaParts, dayRange } from '@/lib/data/time'

/** More bars than this would flood the model with numbers it cannot use. */
export const MAX_BUCKETS = 500

const DATA_SPAN = 'Los datos van del 2026-02-01 al 2026-02-11 (hora de Bogotá).'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').describe('Date as YYYY-MM-DD, Bogota time.')
const hourFrom = z.number().int().min(0).max(24).default(0).describe('First hour of the daily window, 0 to 23. Default 0.')
const hourTo = z.number().int().min(0).max(24).default(24).describe('End of the daily window, 1 to 24 (exclusive). Default 24.')
const metric = z
  .enum(['peak', 'avg', 'min', 'netChange', 'largestDrop'])
  .describe('peak = highest count, avg = mean, min = lowest, netChange = last minus first reading, largestDrop = steepest fall between two consecutive readings.')

export const schemas = {
  getSeries: z.object({
    from: date,
    to: date,
    hourFrom,
    hourTo,
    granularity: z.enum(['10s', '1m', '10m', '1h', '1d']).describe('Size of each bucket.'),
    metric,
  }),
  getIncidents: z.object({ from: date, to: date, hourFrom, hourTo }),
  getCoverage: z.object({ from: date, to: date }),
  getDaySummary: z.object({ date }),
  getHourlyPattern: z.object({ from: date, to: date, metric }),
}

const two = (n: number) => String(n).padStart(2, '0')
/** "2026-02-05 16:01:10" in Bogota time: the same format the tools accept as dates. */
const stamp = (ms: number) => {
  const p = bogotaParts(ms)
  return `${p.date} ${two(p.hour)}:${two(p.minute)}:${two(p.second)}`
}
const stampOrNull = (ms: number | null) => (ms === null ? null : stamp(ms))
const round = (v: number | null) => (v === null ? null : Math.round(v))
const round1 = (v: number) => Math.round(v * 10) / 10
const pct = (fraction: number) => Math.round(fraction * 1000) / 10

type Failure = { error: string }

function checkRange(from: string, to: string): { start: number; end: number } | Failure {
  return from > to ? { error: 'La fecha inicial debe ser anterior o igual a la fecha final.' } : dayRange(from, to)
}

function checkHours(from: number, to: number): Failure | null {
  return from >= to ? { error: `Ventana de horas inválida (${from}-${to}): la hora inicial debe ser menor que la final.` } : null
}

const describeIncident = (i: Incident) => ({
  start: stamp(i.start),
  valueBefore: i.valueBefore,
  min: i.min,
  minAt: stamp(i.minAt),
  dropPct: pct(i.dropPct),
  // Every duration says where it is counted from, so a reader cannot take "81.5" as measured from the minimum.
  minutesFromStartToMinimum: round1((i.minAt - i.start) / 60_000),
  recoveredAt: stampOrNull(i.recoveredAt),
  minutesFromStartToRecovery: i.recoveredAt === null ? null : round1((i.recoveredAt - i.start) / 60_000),
  minutesFromMinimumToRecovery: i.recoveredAt === null ? null : round1((i.recoveredAt - i.minAt) / 60_000),
  endReason: i.endReason,
})

/** The plain functions behind the tools. They never throw: a problem comes back as { error } for the model to read. */
export const queries = {
  getSeries(input: z.output<typeof schemas.getSeries>) {
    const range = checkRange(input.from, input.to)
    if ('error' in range) return range
    const bad = checkHours(input.hourFrom, input.hourTo)
    if (bad) return bad

    const buckets = getSeries(getDataset(), {
      ...range,
      hourFrom: input.hourFrom,
      hourTo: input.hourTo,
      granularity: input.granularity,
      metric: input.metric,
    })
    if (buckets.length === 0) return { buckets: [], note: `No hay datos en ese rango. ${DATA_SPAN}` }
    if (buckets.length > MAX_BUCKETS) {
      return { error: `La consulta daría ${buckets.length} barras (máximo ${MAX_BUCKETS}). Usa una granularidad más gruesa o un rango menor.` }
    }
    return {
      granularity: input.granularity,
      metric: input.metric,
      buckets: buckets.map((b) => ({
        start: stamp(b.start),
        value: round(b.value),
        peak: b.peak,
        peakAt: stampOrNull(b.peakAt),
        avg: round(b.avg),
        min: b.min,
        count: b.count,
        coveragePct: b.expected > 0 ? pct(b.coverage) : null, // null: nothing was expected in this bucket
        incomplete: b.incomplete,
      })),
    }
  },

  getIncidents(input: z.output<typeof schemas.getIncidents>) {
    const range = checkRange(input.from, input.to)
    if ('error' in range) return range
    const bad = checkHours(input.hourFrom, input.hourTo)
    if (bad) return bad
    const found = incidentsInWindow(getDataset(), { ...range, hourFrom: input.hourFrom, hourTo: input.hourTo })
    return { incidents: found.map(describeIncident) }
  },

  getCoverage(input: z.output<typeof schemas.getCoverage>) {
    const range = checkRange(input.from, input.to)
    if ('error' in range) return range
    const { days, gaps } = getCoverage(getDataset(), range.start, range.end)
    return {
      days: days.map((d) => ({ date: d.date, coveragePct: pct(d.coverage), incomplete: d.incomplete })),
      gaps: gaps.map((g) => ({ start: stamp(g.start), end: stamp(g.end), minutes: round1(g.durationMs / 60_000), overnight: g.overnight })),
    }
  },

  getDaySummary(input: z.output<typeof schemas.getDaySummary>) {
    const s = getDaySummary(getDataset(), input.date)
    if (!s) return { error: `No hay datos para ${input.date}. ${DATA_SPAN}` }
    return {
      date: s.date,
      peak: s.peak,
      peakAt: stampOrNull(s.peakAt),
      avg: round(s.avg),
      min: s.min,
      coveragePct: pct(s.coverage),
      incomplete: s.incomplete,
      incidents: s.incidents.map(describeIncident),
      peakVsTypicalPct: s.peakVsTypicalPct === null ? null : round1(s.peakVsTypicalPct * 100),
    }
  },

  getHourlyPattern(input: z.output<typeof schemas.getHourlyPattern>) {
    const range = checkRange(input.from, input.to)
    if ('error' in range) return range
    const hours = getHourlyPattern(getDataset(), range.start, range.end, input.metric)
    return { hours: hours.map((h) => ({ hour: h.hour, value: round(h.value), days: h.days })) }
  },
}

export const dataTools = {
  getSeries: tool({
    description:
      'Store counts grouped into buckets of a chosen size (10s, 1m, 10m, 1h or 1d) over a date range and an optional daily hour window. Use it for values at a moment, rankings, comparisons between days or hours, and "when was the peak". Each bucket has the selected metric as `value`, plus peak (and when), average, minimum, number of readings, coverage and whether it is incomplete. A bucket with `value: null` had no readings. Returns at most 500 buckets.',
    inputSchema: schemas.getSeries,
    execute: async (input) => queries.getSeries(input),
  }),
  getIncidents: tool({
    description:
      'Sudden drops of at least 20% in 5 minutes that are unusual for that time of day (the scheduled nightly closings are excluded). For each: when it started, level before, minimum and when, % drop, the minutes from the start to the minimum, from the start to the recovery and from the minimum to the recovery, and why it ended (recovered, a gap in the data, or end of data).',
    inputSchema: schemas.getIncidents,
    execute: async (input) => queries.getIncidents(input),
  }),
  getCoverage: tool({
    description:
      'Data quality: per-day coverage of the 06:00-24:00 window and which days are incomplete, plus every gap of at least a minute with its start, end and length. `overnight: true` marks the recurring nightly gap; false marks genuinely missing data.',
    inputSchema: schemas.getCoverage,
    execute: async (input) => queries.getCoverage(input),
  }),
  getDaySummary: tool({
    description:
      'One-day summary over 06:00-24:00: peak and when, average, minimum, coverage, the incidents of that day, and how far the peak is above or below the mean peak of the complete days (in %).',
    inputSchema: schemas.getDaySummary,
    execute: async (input) => queries.getDaySummary(input),
  }),
  getHourlyPattern: tool({
    description:
      'The typical profile of the day: for each hour of the day (0-23), the mean across the chosen days of the selected metric, and how many days had data. Use it to answer when availability rises, peaks or falls.',
    inputSchema: schemas.getHourlyPattern,
    execute: async (input) => queries.getHourlyPattern(input),
  }),
}

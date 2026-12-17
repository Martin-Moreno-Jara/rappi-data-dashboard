import type { EChartsOption } from 'echarts'
import type { Bucket } from '@/lib/data/series'
import { bogotaParts, DAY_MS } from '@/lib/data/time'
import type { Metric } from '@/lib/data/types'
import { formatAbbrev, formatBogota, formatPct, type TimeFormat } from '@/lib/format'
import {
  CANVAS,
  CORAL,
  CORAL_DEEP,
  INCOMPLETE_DECAL,
  INK,
  LINE,
  NO_DATA_DECAL,
  SLATE,
  TOOLTIP_BASE,
} from './chart-theme'

/** Bars on screen at once; beyond this the chart scrolls. */
export const VISIBLE_BARS = 36
/** The same on narrow screens, where 36 bars would be hair-thin and their labels would overlap. */
export const VISIBLE_BARS_COMPACT = 12

const spanOf = (b: Bucket) => b.end - b.start

function bucketTitle(b: Bucket, format: TimeFormat): string {
  const date = formatBogota(b.start, 'date')
  if (spanOf(b) >= DAY_MS) return date
  if (spanOf(b) < 60_000) return `${date} ${formatBogota(b.start, 'timeSec', format)}`
  return `${date} ${formatBogota(b.start, 'time', format)}–${formatBogota(b.end, 'time', format)}`
}

/** Days show the date; shorter buckets show the time, with the date on the first bar of each day. */
function axisLabels(buckets: Bucket[], format: TimeFormat): string[] {
  let previousDate = ''
  return buckets.map((b) => {
    if (spanOf(b) >= DAY_MS) return formatBogota(b.start, 'date')
    const time = formatBogota(b.start, spanOf(b) < 60_000 ? 'timeSec' : 'time', format)
    const { date } = bogotaParts(b.start)
    const label = date === previousDate ? time : `${time}\n${formatBogota(b.start, 'date')}`
    previousDate = date
    return label
  })
}

export function tooltipHtml(b: Bucket, metric: Metric, format: TimeFormat = '24h'): string {
  const title = `<div style="font-weight:600;margin-bottom:6px">${bucketTitle(b, format)}</div>`
  if (b.count === 0) return `${title}<div style="color:${SLATE}">sin datos</div>`

  const row = (label: string, value: string) =>
    `<div style="display:flex;justify-content:space-between;gap:24px"><span style="color:${SLATE}">${label}</span><b style="font-variant-numeric:tabular-nums">${value}</b></div>`
  if (spanOf(b) <= 10_000) return `${title}${row('Tiendas visibles', formatAbbrev(b.peak))}`
  const rows = [
    row('Pico',`${formatAbbrev(b.peak)}${b.peakAt === null ? '' : ` a las ${formatBogota(b.peakAt, 'time', format)}`}`),
    row('Promedio', formatAbbrev(b.avg)),
    row('Mínimo', formatAbbrev(b.min)),
  ]
  if (metric === 'netChange') rows.push(row('Cambio neto', formatAbbrev(b.netChange)))
  if (metric === 'largestDrop') rows.push(row('Mayor caída', formatAbbrev(b.largestDrop)))
  if (b.expected > 0) rows.push(row('Cobertura', formatPct(b.coverage)))
  const warning = b.incomplete ? `<div style="margin-top:6px;color:${CORAL_DEEP}">día o intervalo incompleto</div>` : ''
  return `${title}${rows.join('')}${warning}`
}

/** "6 feb 15:44 a 6 feb 16:18": the first and last visible bars, so it is clear which days are on screen. */
export function windowLabel(buckets: Bucket[], start: number, end: number, format: TimeFormat = '24h'): string {
  const stamp = (b: Bucket) =>
    `${formatBogota(b.start, 'date')} ${formatBogota(b.start, spanOf(b) < 60_000 ? 'timeSec' : 'time', format)}`
  return `${stamp(buckets[start])} a ${stamp(buckets[end])}`
}

/**
 * The first window of `visible` bars. It is centred on bar `centreOn` if given, otherwise on the
 * highest bar (where the interesting part usually is).
 */
export function initialWindow(
  buckets: Bucket[],
  visible = VISIBLE_BARS,
  centreOn?: number,
): { startValue: number; endValue: number } {
  let highest = -1
  buckets.forEach((b, i) => {
    if (b.value !== null && (highest < 0 || b.value > buckets[highest].value!)) highest = i
  })
  const centred = (centreOn ?? Math.max(highest, 0)) - visible / 2
  const startValue = Math.min(Math.max(centred, 0), buckets.length - visible)
  return { startValue, endValue: startValue + visible - 1 }
}

export interface BarOptions {
  /** Bars on screen at once before it scrolls. */
  visible?: number
  /** Open the window centred on this bar instead of on the highest one. */
  centreOn?: number
  timeFormat?: TimeFormat
}

export function buildBarOption(
  buckets: Bucket[],
  metric: Metric,
  { visible = VISIBLE_BARS, centreOn, timeFormat = '24h' }: BarOptions = {},
): EChartsOption {
  // An empty bucket gets a short hatched bar so the gap is visible; 5% of the tallest bar.
  const tallest = buckets.reduce((m, b) => Math.max(m, Math.abs(b.value ?? 0)), 0)
  const placeholder = tallest > 0 ? tallest * 0.05 : 1
  const leaf = buckets.length > 0 && spanOf(buckets[0]) <= 10_000
  const scrolls = buckets.length > visible

  const data = buckets.map((b) => {
    if (b.value === null) {
      return {
        value: placeholder,
        itemStyle: { color: LINE, decal: NO_DATA_DECAL },
        emphasis: { itemStyle: { color: LINE } },
        label: { formatter: 'sin datos', color: SLATE, fontWeight: 400 },
        cursor: 'default',
      }
    }
    const negative = b.value < 0
    return {
      value: b.value,
      ...(negative && { label: { position: 'bottom' as const } }),
      ...((negative || b.incomplete) && {
        itemStyle: {
          ...(negative && { borderRadius: [0, 0, 8, 8] }),
          ...(b.incomplete && { decal: INCOMPLETE_DECAL }),
        },
      }),
    }
  })

  return {
    animationDuration: 450,
    animationDurationUpdate: 300,
    animationEasing: 'cubicOut',
    grid: { left: 48, right: 16, top: 32, bottom: scrolls ? 84 : 44 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,68,31,0.06)' } },
      ...TOOLTIP_BASE,
      formatter: (params: unknown) => tooltipHtml(buckets[(params as { dataIndex: number }[])[0].dataIndex], metric, timeFormat),
    },
    xAxis: {
      type: 'category',
      data: axisLabels(buckets, timeFormat),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: LINE } },
      axisLabel: { color: SLATE, fontSize: 12, lineHeight: 16 },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: SLATE, fontSize: 12, formatter: (v: number) => formatAbbrev(v) },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: LINE } },
    },
    series: [
      {
        type: 'bar',
        data,
        barMaxWidth: 44,
        cursor: leaf ? 'default' : 'pointer',
        itemStyle: { color: CORAL, borderRadius: [8, 8, 0, 0] },
        emphasis: { itemStyle: { color: CORAL_DEEP } },
        label: {
          show: true,
          position: 'top',
          color: INK,
          fontSize: 12,
          fontWeight: 600,
          formatter: (p: { value?: unknown }) => formatAbbrev(Number(p.value)),
        },
        labelLayout: { hideOverlap: true },
      },
    ],
    ...(scrolls && {
      dataZoom: [
        // Drag to pan; Ctrl + wheel zooms. The plain wheel keeps scrolling the page.
        { type: 'inside', ...initialWindow(buckets, visible, centreOn), zoomOnMouseWheel: 'ctrl', moveOnMouseMove: true },
        {
          type: 'slider',
          ...initialWindow(buckets, visible, centreOn),
          height: 28,
          bottom: 10,
          showDetail: false,
          borderColor: 'transparent',
          backgroundColor: CANVAS,
          fillerColor: 'rgba(255,68,31,0.14)',
          dataBackground: { lineStyle: { color: '#ffc2b3' }, areaStyle: { color: 'rgba(255,68,31,0.10)' } },
          selectedDataBackground: { lineStyle: { color: CORAL }, areaStyle: { color: 'rgba(255,68,31,0.25)' } },
          handleStyle: { color: CORAL, borderColor: '#fff' },
          moveHandleStyle: { color: '#ffc2b3' },
          emphasis: { moveHandleStyle: { color: CORAL } },
        },
      ],
    }),
  }
}

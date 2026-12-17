import type { EChartsOption } from 'echarts'
import type { Bucket } from '@/lib/data/series'
import { bogotaMs, bogotaParts } from '@/lib/data/time'
import { formatBogota, formatHourShort, type TimeFormat } from '@/lib/format'
import { tooltipHtml } from './chart-options'
import { INCOMPLETE_DECAL, INK, LINE, NO_DATA_DECAL, SLATE, TOOLTIP_BASE } from './chart-theme'

// Pale tint -> soft coral -> deep coral.
export const HEAT_COLORS = ['#fff1ed', '#ffb199', '#d93514']
export const HEAT_GRADIENT = `linear-gradient(90deg, ${HEAT_COLORS.join(', ')})`

/** Below the scale (0..max), so a cell with no data takes the out-of-range colour. */
const NO_DATA_VALUE = -1

/**
 * One cell per (day, hour). `buckets` must be hourly; cells keep the order of `buckets`, so the
 * index of a clicked cell is the index of its bucket.
 */
export function buildHeatmapOption(buckets: Bucket[], days: string[], timeFormat: TimeFormat = '24h'): EChartsOption {
  const hours = [...new Set(buckets.map((b) => bogotaParts(b.start).hour))].sort((a, b) => a - b)
  const max = buckets.reduce((m, b) => Math.max(m, b.value ?? 0), 0)

  const data = buckets.map((b) => {
    const { date, hour } = bogotaParts(b.start)
    const at = [hours.indexOf(hour), days.indexOf(date)]
    if (b.value === null) return { value: [...at, NO_DATA_VALUE], itemStyle: { decal: NO_DATA_DECAL }, cursor: 'default' }
    return { value: [...at, b.value], ...(b.incomplete && { itemStyle: { decal: INCOMPLETE_DECAL } }) }
  })

  return {
    animationDuration: 450,
    animationEasing: 'cubicOut',
    grid: { left: 48, right: 8, top: 8, bottom: 28 },
    // Hidden: it only supplies the colour scale. ECharts requires one for a heatmap.
    visualMap: {
      type: 'continuous',
      show: false,
      min: 0,
      max: max || 1,
      seriesIndex: 0,
      inRange: { color: HEAT_COLORS },
      outOfRange: { color: [LINE] },
    },
    tooltip: {
      trigger: 'item',
      ...TOOLTIP_BASE,
      formatter: (p: unknown) => tooltipHtml(buckets[(p as { dataIndex: number }).dataIndex], 'avg', timeFormat),
    },
    xAxis: {
      type: 'category',
      data: hours.map((h) => formatHourShort(h, timeFormat)),
      axisTick: { show: false },
      axisLine: { show: false },
      axisLabel: { color: SLATE, fontSize: 11 },
    },
    yAxis: {
      type: 'category',
      data: days.map((d) => formatBogota(bogotaMs(d), 'date')),
      inverse: true,
      axisTick: { show: false },
      axisLine: { show: false },
      axisLabel: { color: SLATE, fontSize: 12 },
    },
    series: [
      {
        type: 'heatmap',
        data,
        cursor: 'pointer',
        itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 5 },
        emphasis: { itemStyle: { borderColor: INK, borderWidth: 2 } },
      },
    ],
  }
}

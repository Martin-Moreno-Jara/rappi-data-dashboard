'use client'

import { HeatmapChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import type { ECharts } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import ReactEChartsCore from 'echarts-for-react/lib/core'
import { useEffect, useMemo, useState } from 'react'
import { getDataset } from '@/lib/data/dataset'
import { getSeries } from '@/lib/data/series'
import { bogotaParts, dayRange } from '@/lib/data/time'
import { formatAbbrev } from '@/lib/format'
import { useTimeFormat } from '@/lib/time-format-store'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { INCOMPLETE_DECAL_CSS, NO_DATA_DECAL_CSS } from './chart-theme'
import { useDashboard } from './DashboardProvider'
import { buildHeatmapOption, HEAT_GRADIENT } from './heatmap-options'

echarts.use([HeatmapChart, GridComponent, TooltipComponent, VisualMapComponent, CanvasRenderer])

export function Heatmap() {
  const { state, dispatch } = useDashboard()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [timeFormat] = useTimeFormat()
  // Taken from onChartReady: React may create the chart more than once (StrictMode), so a ref would go stale.
  const [chart, setChart] = useState<ECharts | null>(null)

  const buckets = useMemo(
    () =>
      getSeries(getDataset(), {
        ...dayRange(state.from, state.to),
        hourFrom: state.hourFrom,
        hourTo: state.hourTo,
        granularity: '1h',
        metric: 'avg',
      }),
    [state.from, state.to, state.hourFrom, state.hourTo],
  )
  const days = useMemo(() => [...new Set(buckets.map((b) => bogotaParts(b.start).date))], [buckets])
  const option = useMemo(
    () => ({ ...buildHeatmapOption(buckets, days, timeFormat), animation: !reducedMotion }),
    [buckets, days, timeFormat, reducedMotion],
  )
  const max = buckets.reduce((m, b) => Math.max(m, b.value ?? 0), 0)

  // Clicking an hour with data opens it in the main chart, in 10-minute blocks.
  useEffect(() => {
    if (!chart || chart.isDisposed()) return
    const onClick = (e: { dataIndex: number }) => {
      const bucket = buckets[e.dataIndex]
      if (bucket && bucket.count > 0) dispatch({ type: 'focus', start: bucket.start, end: bucket.end, granularity: '10m' })
    }
    chart.on('click', onClick)
    return () => {
      chart.off('click', onClick)
    }
  }, [chart, buckets, dispatch])

  return (
    <section aria-label="Mapa de calor por día y hora" className="rounded-[24px] border border-line bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-lg font-semibold">Mapa de calor por día y hora</h2>
      <p className="text-sm text-slate">Promedio de tiendas visibles en cada hora</p>
      <div
        role="img"
        aria-label="Mapa de calor del promedio de tiendas visibles por día y hora"
        className="mt-4"
        style={{ height: Math.max(days.length * 30 + 36, 150) }}
      >
        <ReactEChartsCore
          echarts={echarts}
          option={option}
          notMerge
          onChartReady={setChart}
          style={{ height: '100%', width: '100%' }}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate">
        <span className="flex items-center gap-2">
          0
          <span aria-hidden className="h-2.5 w-28 rounded-full" style={{ background: HEAT_GRADIENT }} />
          {formatAbbrev(max)}
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-4 rounded" style={{ background: NO_DATA_DECAL_CSS }} />
          Sin datos
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-4 rounded" style={{ background: INCOMPLETE_DECAL_CSS }} />
          Incompleto
        </span>
      </div>
      <p className="mt-2 text-sm text-slate">Haz clic en una hora para verla en el gráfico.</p>
    </section>
  )
}

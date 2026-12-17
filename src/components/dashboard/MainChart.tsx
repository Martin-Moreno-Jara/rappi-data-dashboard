'use client'

import { BarChart } from 'echarts/charts'
import { DataZoomComponent, GridComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import type { ECharts } from 'echarts/core'
import { LabelLayout } from 'echarts/features'
import { CanvasRenderer } from 'echarts/renderers'
import ReactEChartsCore from 'echarts-for-react/lib/core'
import { useEffect, useMemo, useState } from 'react'
import { getDataset } from '@/lib/data/dataset'
import { getSeries, type Bucket } from '@/lib/data/series'
import type { Granularity, Metric } from '@/lib/data/types'
import { useTimeFormat } from '@/lib/time-format-store'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { Breadcrumb } from './Breadcrumb'
import { buildBarOption, initialWindow, VISIBLE_BARS, VISIBLE_BARS_COMPACT, windowLabel } from './chart-options'
import { useDashboard } from './DashboardProvider'
import { activeQuery } from './state'

echarts.use([BarChart, GridComponent, TooltipComponent, DataZoomComponent, LabelLayout, CanvasRenderer])

const METRIC_LABEL: Record<Metric, string> = {
  peak: 'Pico',
  avg: 'Promedio',
  min: 'Mínimo',
  netChange: 'Cambio neto',
  largestDrop: 'Mayor caída',
}

const PER: Record<Granularity, string> = {
  '1d': 'por día',
  '1h': 'por hora',
  '10m': 'cada 10 minutos',
  '1m': 'cada minuto',
  '10s': 'cada 10 segundos',
}

export function MainChart() {
  const { state, dispatch } = useDashboard()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [timeFormat] = useTimeFormat()
  const visible = useMediaQuery('(max-width: 639px)') ? VISIBLE_BARS_COMPACT : VISIBLE_BARS
  // Taken from onChartReady: React may create the chart more than once (StrictMode), so a ref would go stale.
  const [chart, setChart] = useState<ECharts | null>(null)

  const query = useMemo(() => activeQuery(state), [state])
  const buckets = useMemo(() => getSeries(getDataset(), query), [query])
  // A clicked incident asks the chart to open on the moment it began.
  const anchor = state.trail.at(-1)?.anchor
  const centreOn = useMemo(() => {
    const i = anchor === undefined ? -1 : buckets.findIndex((b) => b.start <= anchor && anchor < b.end)
    return i < 0 ? undefined : i
  }, [anchor, buckets])
  const option = useMemo(
    () => ({ ...buildBarOption(buckets, query.metric, { visible, centreOn, timeFormat }), animation: !reducedMotion }),
    [buckets, query.metric, visible, centreOn, timeFormat, reducedMotion],
  )

  const leaf = query.granularity === '10s'
  const scrolls = buckets.length > visible
  const subtitle = `${METRIC_LABEL[query.metric]} ${PER[query.granularity]}`

  // Which bars are on screen. A pan belongs to one set of buckets, so it is ignored once the data changes.
  const initial = useMemo(
    () => (scrolls ? initialWindow(buckets, visible, centreOn) : null),
    [buckets, scrolls, visible, centreOn],
  )
  const [panned, setPanned] = useState<{ of: Bucket[]; startValue: number; endValue: number } | null>(null)
  const shown = panned?.of === buckets ? panned : initial

  // The whole column is clickable, not just the bar: in the morning hours the bars are tiny.
  useEffect(() => {
    if (!chart || chart.isDisposed()) return
    const zr = chart.getZr()
    const drillable = (x: number, y: number) => {
      if (leaf || !chart.containPixel({ gridIndex: 0 }, [x, y])) return null
      const bucket = buckets[Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, x) as number)]
      return bucket && bucket.count > 0 ? bucket : null
    }
    const onClick = (e: { offsetX: number; offsetY: number }) => {
      const bucket = drillable(e.offsetX, e.offsetY)
      if (bucket) dispatch({ type: 'drill', bucket })
    }
    const onMove = (e: { offsetX: number; offsetY: number }) =>
      zr.setCursorStyle(drillable(e.offsetX, e.offsetY) ? 'pointer' : 'default')
    const onZoom = () => {
      const [zoom] = (chart.getOption() as { dataZoom?: { startValue: number; endValue: number }[] }).dataZoom ?? []
      if (zoom) setPanned({ of: buckets, startValue: Math.round(zoom.startValue), endValue: Math.round(zoom.endValue) })
    }
    zr.on('click', onClick)
    zr.on('mousemove', onMove)
    chart.on('datazoom', onZoom)
    return () => {
      zr.off('click', onClick)
      zr.off('mousemove', onMove)
      chart.off('datazoom', onZoom)
    }
  }, [chart, buckets, leaf, dispatch])

  return (
    <section
      aria-label="Disponibilidad por intervalo"
      className="rounded-[24px] border border-line bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Disponibilidad por intervalo</h2>
          <p className="text-sm text-slate">
            {subtitle}
            {shown &&
              `. Mostrando ${windowLabel(buckets, Math.max(shown.startValue, 0), Math.min(shown.endValue, buckets.length - 1), timeFormat)}`}
          </p>
        </div>
        <Breadcrumb />
      </div>
      <div role="img" aria-label={`Gráfico de barras. ${subtitle}.`} className="mt-4 h-88 sm:h-104">
        <ReactEChartsCore
          echarts={echarts}
          option={option}
          onChartReady={setChart}
          notMerge
          style={{ height: '100%', width: '100%' }}
        />
      </div>
      <p className="mt-2 text-sm text-slate">
        {leaf
          ? 'Máximo detalle: una barra por lectura de 10 segundos.'
          : `Haz clic en una barra para ver su detalle.${scrolls ? ' Arrastra para ver más barras.' : ''}`}
      </p>
    </section>
  )
}

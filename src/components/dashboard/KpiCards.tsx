'use client'

import { useMemo, type ReactNode } from 'react'
import { getDataset } from '@/lib/data/dataset'
import { getKpis } from '@/lib/data/insights'
import { dayRange } from '@/lib/data/time'
import { formatAbbrev, formatBogota, formatPct } from '@/lib/format'
import { useTimeFormat } from '@/lib/time-format-store'
import { useDashboard } from './DashboardProvider'

/** Remounts when the text changes, so the new value plays a short entrance. */
function Value({ text }: { text: string }) {
  return (
    <span key={text} className="value-swap">
      {text}
    </span>
  )
}

function Card({ label, value, note }: { label: string; value: string; note: ReactNode }) {
  return (
    <article className="rounded-[20px] border border-line bg-white p-5 shadow-card">
      <h3 className="text-sm font-medium text-slate">{label}</h3>
      <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums">
        <Value text={value} />
      </p>
      <p className="mt-2 text-sm text-slate">{note}</p>
    </article>
  )
}

export function KpiCards() {
  const { state } = useDashboard()
  const [timeFormat] = useTimeFormat()
  const kpis = useMemo(
    () => getKpis(getDataset(), { ...dayRange(state.from, state.to), hourFrom: state.hourFrom, hourTo: state.hourTo }),
    [state.from, state.to, state.hourFrom, state.hourTo],
  )
  const { maxPeak } = kpis

  return (
    <section aria-label="Resumen" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
      <article className="rounded-[28px] bg-linear-to-br from-coral-deep via-coral-deep via-60% to-[#ff6a3d] p-6 text-white shadow-card sm:col-span-2 lg:col-span-1">
        <h3 className="text-sm font-medium text-white/90">Pico máximo</h3>
        <p className="mt-2 text-6xl font-bold tracking-tight tabular-nums">
          <Value text={maxPeak ? formatAbbrev(maxPeak.value) : '–'} />
        </p>
        <p className="mt-3 max-w-64 text-sm text-white/90">
          {maxPeak
            ? `tiendas visibles el ${formatBogota(maxPeak.at, 'date')} a las ${formatBogota(maxPeak.at, 'time', timeFormat)}`
            : 'sin datos en este rango'}
        </p>
      </article>
      <Card label="Promedio de picos diarios" value={formatAbbrev(kpis.avgDailyPeak)} note="tiendas visibles por día" />
      <Card
        label="Incidentes"
        value={String(kpis.incidentCount)}
        note={kpis.incidentCount === 1 ? 'caída brusca detectada' : 'caídas bruscas detectadas'}
      />
      <Card
        label="Cobertura de datos"
        value={formatPct(kpis.coverage)}
        note="de las lecturas esperadas entre 06:00 y 24:00"
      />
    </section>
  )
}

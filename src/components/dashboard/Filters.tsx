'use client'

import type { ReactNode } from 'react'
import { FIRST_DAY, LAST_DAY } from '@/lib/data/dataset'
import { bogotaMs, bogotaParts, DAY_MS } from '@/lib/data/time'
import type { Granularity, Metric } from '@/lib/data/types'
import { formatBogota, formatHour, type TimeFormat } from '@/lib/format'
import { useTimeFormat } from '@/lib/time-format-store'
import { useDashboard } from './DashboardProvider'
import type { Filters as FilterValues } from './state'

const DAYS = Array.from({ length: (bogotaMs(LAST_DAY) - bogotaMs(FIRST_DAY)) / DAY_MS + 1 }, (_, i) =>
  bogotaParts(bogotaMs(FIRST_DAY) + i * DAY_MS).date,
)

const HOURS = Array.from({ length: 25 }, (_, h) => h)

const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: '10s', label: '10 segundos' },
  { value: '1m', label: '1 minuto' },
  { value: '10m', label: '10 minutos' },
  { value: '1h', label: '1 hora' },
  { value: '1d', label: '1 día' },
]

const METRICS: { value: Metric; label: string }[] = [
  { value: 'peak', label: 'Pico' },
  { value: 'avg', label: 'Promedio' },
  { value: 'min', label: 'Mínimo' },
  { value: 'netChange', label: 'Cambio neto' },
  { value: 'largestDrop', label: 'Mayor caída' },
]

function Pill({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="relative flex min-w-0 flex-col rounded-full border border-line bg-white px-5 py-2 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-coral/40 focus-within:border-coral focus-within:ring-4 focus-within:ring-coral/15 motion-reduce:transition-none">
      <span className="text-xs text-slate">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer appearance-none bg-transparent pr-6 text-[15px] font-semibold text-ink outline-none"
      >
        {children}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-slate"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m5 8 5 5 5-5" />
      </svg>
    </label>
  )
}

export function Filters() {
  const { state, dispatch } = useDashboard()
  const [timeFormat, setTimeFormat] = useTimeFormat()
  const set = (patch: Partial<FilterValues>) => dispatch({ type: 'setFilters', patch })
  const multiDay = state.from !== state.to

  return (
    <div className="grid grid-cols-2 gap-3 sm:[grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))]">
      <Pill label="Desde el día" value={state.from} onChange={(from) => set({ from })}>
        {DAYS.map((d) => (
          <option key={d} value={d} disabled={d > state.to}>
            {formatBogota(bogotaMs(d), 'date')}
          </option>
        ))}
      </Pill>
      <Pill label="Hasta el día" value={state.to} onChange={(to) => set({ to })}>
        {DAYS.map((d) => (
          <option key={d} value={d} disabled={d < state.from}>
            {formatBogota(bogotaMs(d), 'date')}
          </option>
        ))}
      </Pill>
      <Pill label="Desde la hora" value={String(state.hourFrom)} onChange={(h) => set({ hourFrom: Number(h) })}>
        {HOURS.slice(0, 24).map((h) => (
          <option key={h} value={h} disabled={h >= state.hourTo}>
            {formatHour(h, timeFormat)}
          </option>
        ))}
      </Pill>
      <Pill label="Hasta la hora" value={String(state.hourTo)} onChange={(h) => set({ hourTo: Number(h) })}>
        {HOURS.slice(1).map((h) => (
          <option key={h} value={h} disabled={h <= state.hourFrom}>
            {formatHour(h, timeFormat)}
          </option>
        ))}
      </Pill>
      <Pill label="Granularidad" value={state.granularity} onChange={(g) => set({ granularity: g as Granularity })}>
        {GRANULARITIES.map((g) => (
          <option key={g.value} value={g.value} disabled={g.value === '10s' && multiDay}>
            {g.label}
          </option>
        ))}
      </Pill>
      <Pill label="Formato de hora" value={timeFormat} onChange={(f) => setTimeFormat(f as TimeFormat)}>
        <option value="24h">24 horas</option>
        <option value="12h">12 horas</option>
      </Pill>
      <Pill label="Parámetro" value={state.metric} onChange={(m) => set({ metric: m as Metric })}>
        {METRICS.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </Pill>
    </div>
  )
}

'use client'

import { useMemo } from 'react'
import { getDataset } from '@/lib/data/dataset'
import { incidentsInWindow } from '@/lib/data/insights'
import { dayRange } from '@/lib/data/time'
import { formatAbbrev, formatBogota } from '@/lib/format'
import { useTimeFormat } from '@/lib/time-format-store'
import { useDashboard } from './DashboardProvider'
import { incidentWindow, recoveryText } from './incident-view'

export function IncidentsList() {
  const { state, dispatch } = useDashboard()
  const [timeFormat] = useTimeFormat()
  const incidents = useMemo(
    () => incidentsInWindow(getDataset(), { ...dayRange(state.from, state.to), hourFrom: state.hourFrom, hourTo: state.hourTo }),
    [state.from, state.to, state.hourFrom, state.hourTo],
  )

  return (
    <section aria-label="Incidentes" className="rounded-[24px] border border-line bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-lg font-semibold">Incidentes</h2>
      <p className="text-sm text-slate">Caídas de al menos 20 % en 5 minutos que no son un cierre programado</p>

      {incidents.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-canvas p-5">
          <p className="font-medium">No se detectaron caídas bruscas en este rango.</p>
          <p className="mt-1 text-sm text-slate">Amplía los días o las horas para buscar en más datos.</p>
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2">
            {incidents.map((incident) => (
              <li key={incident.start}>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'focus', ...incidentWindow(incident) })}
                  className="flex w-full items-center gap-4 rounded-2xl border border-line p-4 text-left transition-[background-color,border-color] duration-200 hover:border-coral/40 hover:bg-blush/50 motion-reduce:transition-none"
                >
                  <span className="min-w-[4.5rem] text-3xl font-bold tracking-tight text-coral-deep tabular-nums">
                    −{Math.round(Math.abs(incident.dropPct) * 100)}%
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold">
                      {formatBogota(incident.start, 'datetime', timeFormat)}
                    </span>
                    <span className="text-sm text-slate">
                      De {formatAbbrev(incident.valueBefore)} a {formatAbbrev(incident.min)} tiendas, mínimo a las{' '}
                      {formatBogota(incident.minAt, 'time', timeFormat)}
                    </span>
                    <span className="text-sm">{recoveryText(incident)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate">Haz clic en un incidente para verlo en el gráfico.</p>
        </>
      )}
    </section>
  )
}

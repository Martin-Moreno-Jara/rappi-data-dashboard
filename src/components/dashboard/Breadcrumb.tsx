'use client'

import { FIRST_DAY, LAST_DAY } from '@/lib/data/dataset'
import { useTimeFormat } from '@/lib/time-format-store'
import { useDashboard } from './DashboardProvider'
import { crumbLabel } from './state'

export function Breadcrumb() {
  const { state, dispatch } = useDashboard()
  const [timeFormat] = useTimeFormat()
  const fullRange = state.from === FIRST_DAY && state.to === LAST_DAY
  const steps = [
    { label: fullRange ? 'Todos los días' : 'Días elegidos', keep: 0 },
    ...state.trail.map((crumb, i) => ({ label: crumbLabel(crumb, timeFormat), keep: i + 1 })),
  ]

  return (
    <nav aria-label="Ruta de navegación">
      <ol className="flex flex-wrap items-center gap-1">
        {steps.map((step, i) => {
          const current = i === steps.length - 1
          return (
            <li key={step.keep} className="flex items-center gap-1">
              {current ? (
                <span aria-current="page" className="rounded-full bg-blush px-3 py-1 text-sm font-semibold text-coral-deep">
                  {step.label}
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'crumb', index: step.keep })}
                    className="rounded-full px-3 py-1 text-sm text-slate transition-colors hover:bg-canvas hover:text-ink motion-reduce:transition-none"
                  >
                    {step.label}
                  </button>
                  <svg aria-hidden viewBox="0 0 20 20" className="size-4 text-slate/60" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m8 5 5 5-5 5" />
                  </svg>
                </>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

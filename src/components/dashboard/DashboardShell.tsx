'use client'

import { useState } from 'react'
import { DashboardProvider } from './DashboardProvider'
import { Filters } from './Filters'
import { KpiCards } from './KpiCards'

function Placeholder({ title, className }: { title: string; className?: string }) {
  return (
    <section
      aria-label={title}
      className={`flex flex-col rounded-[24px] border border-dashed border-line bg-white/60 p-6 ${className ?? ''}`}
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-slate">Disponible pronto</p>
    </section>
  )
}

function ChatIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
    </svg>
  )
}

export function DashboardShell() {
  const [chatOpen, setChatOpen] = useState(false)

  return (
    <DashboardProvider>
      <div
        className={`transition-[padding] duration-300 ease-out motion-reduce:transition-none ${chatOpen ? 'lg:pr-104' : ''}`}
      >
        <header>
          <div className="mx-auto max-w-7xl px-4 pb-4 pt-6 sm:px-6 lg:px-8">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Disponibilidad de tiendas</h1>
                <p className="mt-1 text-slate">Histórico del 1 al 11 de febrero de 2026, hora de Bogotá</p>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen((open) => !open)}
                aria-expanded={chatOpen}
                aria-controls="assistant-panel"
                className="flex shrink-0 items-center gap-2 rounded-full bg-coral-deep px-5 py-3 text-[15px] font-semibold text-white shadow-card transition-[background-color,transform] duration-200 hover:bg-[#bf2e11] active:scale-[0.97] motion-reduce:transition-none"
              >
                <ChatIcon />
                Asistente
              </button>
            </div>
            <Filters />
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-4 px-4 pb-12 pt-2 sm:px-6 lg:px-8">
          <KpiCards />
          <Placeholder title="Disponibilidad por intervalo" className="min-h-96" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Placeholder title="Mapa de calor por día y hora" className="min-h-72" />
            <Placeholder title="Incidentes" className="min-h-72" />
          </div>
        </main>
      </div>

      <aside
        id="assistant-panel"
        aria-label="Asistente"
        inert={!chatOpen}
        className={`fixed inset-y-0 right-0 z-30 flex w-full flex-col bg-white shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none sm:max-w-104 ${chatOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-lg font-semibold">Asistente</h2>
          <button
            type="button"
            onClick={() => setChatOpen(false)}
            aria-label="Cerrar asistente"
            className="grid size-9 place-items-center rounded-full text-slate transition-colors hover:bg-canvas hover:text-ink"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="p-6">
          <p className="text-slate">
            Pregunta por caídas, comparaciones entre días o patrones por hora. Disponible pronto.
          </p>
        </div>
      </aside>
    </DashboardProvider>
  )
}

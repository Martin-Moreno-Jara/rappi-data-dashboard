'use client'

import { createContext, useContext, useReducer, type ActionDispatch, type ReactNode } from 'react'
import { initialState, reducer, type Action, type ViewState } from './state'

const Ctx = createContext<{ state: ViewState; dispatch: ActionDispatch<[Action]> } | null>(null)

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>
}

export function useDashboard() {
  const value = useContext(Ctx)
  if (!value) throw new Error('useDashboard must be used inside <DashboardProvider>')
  return value
}

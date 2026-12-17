import { useSyncExternalStore } from 'react'
import type { TimeFormat } from './format'

// A display preference, kept apart from the data filters: changing it must not reset the drill-down.
const KEY = 'time-format'

let current: TimeFormat | null = null // also what we keep when the browser will not store anything
const listeners = new Set<() => void>()

function read(): TimeFormat {
  try {
    return localStorage.getItem(KEY) === '12h' ? '12h' : '24h'
  } catch {
    return '24h'
  }
}

export function getTimeFormat(): TimeFormat {
  return (current ??= read())
}

export function setTimeFormat(format: TimeFormat): void {
  current = format
  try {
    localStorage.setItem(KEY, format)
  } catch {
    // Private window or blocked storage: the choice still applies until the page is closed.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeTimeFormat(listener: () => void): () => void {
  listeners.add(listener)
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return
    current = null
    listener()
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

export function useTimeFormat(): [TimeFormat, (format: TimeFormat) => void] {
  const format = useSyncExternalStore(subscribeTimeFormat, getTimeFormat, (): TimeFormat => '24h')
  return [format, setTimeFormat]
}

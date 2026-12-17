import { bogotaParts } from './data/time'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** 5212340 -> "5.2M", 18647 -> "18.6k", null -> "sin datos". */
export function formatAbbrev(n: number | null): string {
  if (n === null) return 'sin datos'
  const sign = n < 0 ? '-' : ''
  const a = Math.abs(n)
  if (a >= 999_500) return `${sign}${(a / 1e6).toFixed(1)}M`
  if (a >= 999.5) return `${sign}${(a / 1e3).toFixed(1)}k`
  return `${sign}${Math.round(a)}`
}

export function formatPct(fraction: number | null): string {
  return fraction === null ? '–' : `${(fraction * 100).toFixed(1)}%`
}

/** "5 feb", "16:01", "16:01:10" or "5 feb 16:01", always in Bogota time. */
export function formatBogota(ms: number, style: 'date' | 'time' | 'timeSec' | 'datetime'): string {
  const p = bogotaParts(ms)
  const date = `${Number(p.date.slice(8))} ${MONTHS[Number(p.date.slice(5, 7)) - 1]}`
  const time = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
  if (style === 'date') return date
  if (style === 'time') return time
  if (style === 'timeSec') return `${time}:${String(p.second).padStart(2, '0')}`
  return `${date} ${time}`
}

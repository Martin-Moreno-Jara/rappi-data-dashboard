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

/** 614000 -> "10 min", 4890000 -> "1 h 22 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 1) return 'menos de 1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

export function formatPct(fraction: number | null): string {
  return fraction === null ? '–' : `${(fraction * 100).toFixed(1)}%`
}

export type TimeFormat = '24h' | '12h'

const two = (n: number) => String(n).padStart(2, '0')
const hour12 = (hour: number) => hour % 12 || 12 // 0 -> 12, 13 -> 1
const meridiem = (hour: number) => (hour < 12 ? 'am' : 'pm')

function clock(p: { hour: number; minute: number; second: number }, seconds: boolean, format: TimeFormat): string {
  const rest = `${two(p.minute)}${seconds ? `:${two(p.second)}` : ''}`
  return format === '24h' ? `${two(p.hour)}:${rest}` : `${hour12(p.hour)}:${rest} ${meridiem(p.hour)}`
}

/** "5 feb", "16:01" ("4:01 pm" in 12-hour), "16:01:10" or "5 feb 16:01", always in Bogota time. */
export function formatBogota(
  ms: number,
  style: 'date' | 'time' | 'timeSec' | 'datetime',
  format: TimeFormat = '24h',
): string {
  const p = bogotaParts(ms)
  const date = `${Number(p.date.slice(8))} ${MONTHS[Number(p.date.slice(5, 7)) - 1]}`
  if (style === 'date') return date
  if (style === 'time') return clock(p, false, format)
  if (style === 'timeSec') return clock(p, true, format)
  return `${date} ${clock(p, false, format)}`
}

/** An hour on the hour, for the hour selects. 24 is the end of the day, which 12-hour time has to name. */
export function formatHour(hour: number, format: TimeFormat): string {
  if (format === '24h') return `${two(hour)}:00`
  if (hour === 24) return 'Fin del día'
  return `${hour12(hour)}:00 ${meridiem(hour)}`
}

/** The same, as short as it can be (the heatmap columns are narrow). */
export function formatHourShort(hour: number, format: TimeFormat): string {
  return format === '24h' ? two(hour) : `${hour12(hour)}${meridiem(hour)}`
}

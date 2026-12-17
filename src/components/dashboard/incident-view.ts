import type { Incident } from '@/lib/data/incidents'
import type { Granularity } from '@/lib/data/types'
import { formatDuration } from '@/lib/format'

const LEAD_MS = 5 * 60_000 // show the minutes before the drop
const FALLBACK_MS = 60 * 60_000 // when we never saw the recovery, show an hour after the start
const DETECTION_MS = 5 * 60_000 // an incident is detected by looking at the 5 minutes after its start

/**
 * The chart window to open when an incident is clicked: the lead-up and the fall, at full detail.
 * It is centred on the middle of the 5 minutes that triggered the detection, because the highest bar
 * is the calm before the fall and the steep part comes after the start.
 */
export function incidentWindow(i: Incident): { start: number; end: number; granularity: Granularity; anchor: number } {
  return {
    start: i.start - LEAD_MS,
    end: i.recoveredAt ?? i.start + FALLBACK_MS,
    granularity: '10s',
    anchor: i.start + DETECTION_MS / 2,
  }
}

export function recoveryText(i: Incident): string {
  if (i.recoveredAt !== null) return `Se recuperó en ${formatDuration(i.recoveredAt - i.start)}`
  return i.endReason === 'gap' ? 'Sin datos para confirmar la recuperación' : 'Sin recuperar al terminar los datos'
}

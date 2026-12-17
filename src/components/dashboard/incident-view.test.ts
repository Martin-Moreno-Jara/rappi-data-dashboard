import { describe, expect, it } from 'vitest'
import { detectIncidents } from '@/lib/data/incidents'
import { getDataset } from '@/lib/data/dataset'
import { incidentWindow, recoveryText } from './incident-view'

const [feb5, feb8, feb10] = detectIncidents(getDataset())
const at = (iso: string) => Date.parse(iso)

describe('incidentWindow (what the chart shows when an incident is clicked)', () => {
  it('starts 5 minutes before the drop and ends when the series recovered, at 10 s, centred on the 5 minutes that triggered it', () => {
    expect(incidentWindow(feb10)).toEqual({
      start: at('2026-02-10T15:15:40-05:00'),
      end: at('2026-02-10T16:42:10-05:00'),
      granularity: '10s',
      anchor: at('2026-02-10T15:23:10-05:00'), // start 15:20:40 + 2.5 min
    })
  })

  it('shows an hour after the start when there was no recovery to point at', () => {
    expect(incidentWindow(feb8)).toEqual({
      start: at('2026-02-08T18:22:00-05:00'),
      end: at('2026-02-08T19:27:00-05:00'),
      granularity: '10s',
      anchor: at('2026-02-08T18:29:30-05:00'),
    })
  })
})

describe('recoveryText', () => {
  it('says how long the recovery took', () => {
    expect(recoveryText(feb5)).toBe('Se recuperó en 10 min')
    expect(recoveryText(feb10)).toBe('Se recuperó en 1 h 22 min')
  })

  it('does not claim a recovery when a gap in the data hides it', () => {
    expect(recoveryText(feb8)).toBe('Sin datos para confirmar la recuperación')
  })

  it('does not claim a recovery when the series ends first', () => {
    expect(recoveryText({ ...feb8, endReason: 'end' })).toBe('Sin recuperar al terminar los datos')
  })
})

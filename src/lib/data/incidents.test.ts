import { describe, expect, it } from 'vitest'
import { getDataset } from './dataset'
import { detectIncidents, getIncidents } from './incidents'
import { bogotaMs, bogotaParts, dayRange } from './time'
import type { Dataset } from './types'

const ds = getDataset()
const at = (iso: string) => Date.parse(iso)

describe('detectIncidents (real data)', () => {
  const found = detectIncidents(ds)

  it('finds exactly the 3 real incidents, in order', () => {
    expect(found.map((i) => i.start)).toEqual([
      at('2026-02-05T21:04:30-05:00'),
      at('2026-02-08T18:27:00-05:00'),
      at('2026-02-10T15:20:40-05:00'),
    ])
  })

  it('Feb 5: -35%, recovered in about 10 minutes', () => {
    expect(found[0]).toMatchObject({
      valueBefore: 4609523,
      min: 2980349,
      minAt: at('2026-02-05T21:12:30-05:00'),
      recoveredAt: at('2026-02-05T21:14:40-05:00'),
      endReason: 'recovered',
    })
    expect(found[0].dropPct).toBeCloseTo(-0.35, 2)
  })

  it('Feb 8: -47%, cut short by the missing data at 19:00', () => {
    expect(found[1]).toMatchObject({
      valueBefore: 4268066,
      min: 2277694,
      minAt: at('2026-02-08T18:36:20-05:00'),
      recoveredAt: null,
      endReason: 'gap',
    })
    expect(found[1].dropPct).toBeCloseTo(-0.47, 2)
  })

  it('Feb 10: -72%, one incident including its relapses, recovered after ~81 minutes', () => {
    expect(found[2]).toMatchObject({
      valueBefore: 5753576,
      min: 1600223,
      minAt: at('2026-02-10T16:17:50-05:00'),
      recoveredAt: at('2026-02-10T16:42:10-05:00'),
      endReason: 'recovered',
    })
    expect(found[2].dropPct).toBeCloseTo(-0.72, 2)
  })

  it('never flags the scheduled nightly closings (23:00, 23:30, 23:57)', () => {
    for (const i of found) {
      const { hour, minute } = bogotaParts(i.start)
      const minutesOfDay = hour * 60 + minute
      expect(minutesOfDay < 22 * 60 + 55 && minutesOfDay > 10).toBe(true)
    }
  })
})

describe('getIncidents', () => {
  it('returns only the incidents that start inside the range', () => {
    const { start, end } = dayRange('2026-02-08', '2026-02-08')
    expect(getIncidents(ds, start, end).map((i) => i.start)).toEqual([at('2026-02-08T18:27:00-05:00')])
  })
  it('returns [] when none start in the range', () => {
    const { start, end } = dayRange('2026-02-01', '2026-02-04')
    expect(getIncidents(ds, start, end)).toEqual([])
  })
})

describe('detectIncidents (edge cases)', () => {
  it('does not flag anything without at least 3 other days to compare against', () => {
    const slots = 8640
    const values: (number | null)[] = new Array(2 * slots).fill(1_000_000)
    for (let i = 100; i < 200; i++) values[i] = 400_000 // a 60% crash on day 1
    const tiny: Dataset = { start: bogotaMs('2026-02-01'), stepMs: 10000, values }
    expect(detectIncidents(tiny)).toEqual([])
  })

  it('handles an empty dataset', () => {
    expect(detectIncidents({ start: bogotaMs('2026-02-01'), stepMs: 10000, values: [] })).toEqual([])
  })
})

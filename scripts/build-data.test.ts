import { describe, expect, it } from 'vitest'
import { buildDataset, parseCsv } from './build-data'

const HEADER =
  'Plot name,metric (sf_metric),Value Prefix,Value Suffix,' +
  'Sun Feb 01 2026 06:11:20 GMT-0500 (hora estándar de Colombia),' +
  'Sun Feb 01 2026 06:11:30 GMT-0500 (hora estándar de Colombia)'
const ROW = 'NOW,synthetic_monitoring_visible_stores,,,37,40'

describe('parseCsv', () => {
  it('maps each timestamp column to its value, in Bogota time', () => {
    const map = parseCsv(`${HEADER}\n${ROW}`)
    expect(map.get(Date.parse('2026-02-01T06:11:20-05:00'))).toBe(37)
    expect(map.get(Date.parse('2026-02-01T06:11:30-05:00'))).toBe(40)
    expect(map.size).toBe(2)
  })

  it('tolerates a BOM and a trailing newline', () => {
    const map = parseCsv(`﻿${HEADER}\n${ROW}\n`)
    expect(map.size).toBe(2)
  })
})

describe('buildDataset', () => {
  it('lays values on a 10 s grid from Feb 1 00:00 Bogota, filling gaps with null', () => {
    const t = (s: string) => Date.parse(s)
    const a = new Map([[t('2026-02-01T00:00:00-05:00'), 5]])
    const b = new Map([[t('2026-02-01T00:00:30-05:00'), 7]])
    const ds = buildDataset([a, b])
    expect(ds.start).toBe(t('2026-02-01T00:00:00-05:00'))
    expect(ds.values).toEqual([5, null, null, 7])
  })

  it('accepts identical duplicates but throws on conflicting ones', () => {
    const k = Date.parse('2026-02-01T00:00:00-05:00')
    expect(() => buildDataset([new Map([[k, 1]]), new Map([[k, 1]])])).not.toThrow()
    expect(() => buildDataset([new Map([[k, 1]]), new Map([[k, 2]])])).toThrow()
  })
})

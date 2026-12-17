import { describe, expect, it } from 'vitest'
import { getDataset, SLOTS_PER_DAY } from './dataset'

const at = (iso: string) => {
  const ds = getDataset()
  return ds.values[(Date.parse(iso) - ds.start) / ds.stepMs]
}

describe('dataset (real data)', () => {
  it('has 67141 non-null readings and 8640 slots per day', () => {
    expect(getDataset().values.filter((v) => v !== null)).toHaveLength(67141)
    expect(SLOTS_PER_DAY).toBe(8640)
  })

  it('starts on Feb 1 at midnight Bogota time', () => {
    expect(getDataset().start).toBe(Date.parse('2026-02-01T00:00:00-05:00'))
  })

  it('has the known first readings', () => {
    expect(at('2026-02-01T06:11:20-05:00')).toBe(37)
    expect(at('2026-02-01T06:59:40-05:00')).toBe(18647)
  })

  it('ends at Feb 11 15:00:00 with 5630566', () => {
    const { values, start, stepMs } = getDataset()
    const last = values.length - 1
    expect(values[last]).toBe(5630566)
    expect(start + last * stepMs).toBe(Date.parse('2026-02-11T15:00:00-05:00'))
  })

  it('has null (not 0) where there is no data', () => {
    expect(at('2026-02-01T03:00:00-05:00')).toBeNull()
  })
})

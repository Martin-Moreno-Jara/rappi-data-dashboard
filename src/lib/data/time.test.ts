import { describe, expect, it } from 'vitest'
import { bogotaMs, bogotaParts, dayRange, GRANULARITY_MS, nextGranularity } from './time'

describe('bogotaMs', () => {
  it('is midnight Bogota (UTC-5) for the given date', () => {
    expect(bogotaMs('2026-02-05')).toBe(Date.parse('2026-02-05T00:00:00-05:00'))
  })
  it('adds the hour', () => {
    expect(bogotaMs('2026-02-05', 17)).toBe(Date.parse('2026-02-05T17:00:00-05:00'))
  })
})

describe('bogotaParts', () => {
  it('reads date and time in Bogota, not in the machine timezone', () => {
    // 2026-02-06T03:30:15Z is still Feb 5, 22:30:15 in Bogota
    expect(bogotaParts(Date.parse('2026-02-06T03:30:15Z'))).toEqual({
      date: '2026-02-05',
      hour: 22,
      minute: 30,
      second: 15,
    })
  })
})

describe('dayRange', () => {
  it('is end-exclusive and includes the whole last day', () => {
    expect(dayRange('2026-02-01', '2026-02-02')).toEqual({
      start: Date.parse('2026-02-01T00:00:00-05:00'),
      end: Date.parse('2026-02-03T00:00:00-05:00'),
    })
  })
})

describe('granularity', () => {
  it('has the right sizes', () => {
    expect(GRANULARITY_MS).toEqual({
      '10s': 10_000,
      '1m': 60_000,
      '10m': 600_000,
      '1h': 3_600_000,
      '1d': 86_400_000,
    })
  })
  it('drills 1d -> 1h -> 10m -> 10s and 1m -> 10s; 10s is the leaf', () => {
    expect(nextGranularity('1d')).toBe('1h')
    expect(nextGranularity('1h')).toBe('10m')
    expect(nextGranularity('10m')).toBe('10s')
    expect(nextGranularity('1m')).toBe('10s')
    expect(nextGranularity('10s')).toBeNull()
  })
})

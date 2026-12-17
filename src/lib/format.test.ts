import { describe, expect, it } from 'vitest'
import { formatAbbrev, formatBogota, formatDuration, formatPct } from './format'

describe('formatAbbrev', () => {
  it('abbreviates millions and thousands with one decimal', () => {
    expect(formatAbbrev(5212340)).toBe('5.2M')
    expect(formatAbbrev(18647)).toBe('18.6k')
  })
  it('keeps small numbers whole', () => {
    expect(formatAbbrev(842)).toBe('842')
    expect(formatAbbrev(0)).toBe('0')
  })
  it('does not print 1000.0k at the boundary', () => {
    expect(formatAbbrev(999_700)).toBe('1.0M')
  })
  it('handles negatives (net change)', () => {
    expect(formatAbbrev(-2_300_000)).toBe('-2.3M')
  })
  it('shows "sin datos" for null', () => {
    expect(formatAbbrev(null)).toBe('sin datos')
  })
})

describe('formatBogota', () => {
  const ms = Date.parse('2026-02-05T16:01:10-05:00')
  it('formats date, time and both in Bogota time', () => {
    expect(formatBogota(ms, 'date')).toBe('5 feb')
    expect(formatBogota(ms, 'time')).toBe('16:01')
    expect(formatBogota(ms, 'timeSec')).toBe('16:01:10')
    expect(formatBogota(ms, 'datetime')).toBe('5 feb 16:01')
  })
  it('uses Bogota time even when UTC is already the next day', () => {
    expect(formatBogota(Date.parse('2026-02-06T03:30:00Z'), 'datetime')).toBe('5 feb 22:30')
  })
})

describe('formatDuration', () => {
  const min = 60_000
  it('uses minutes under an hour', () => {
    expect(formatDuration(10 * min + 10_000)).toBe('10 min')
  })
  it('uses hours and minutes from an hour up', () => {
    expect(formatDuration(81.5 * min)).toBe('1 h 22 min')
    expect(formatDuration(120 * min)).toBe('2 h')
  })
  it('does not print 0 min for very short spans', () => {
    expect(formatDuration(20_000)).toBe('menos de 1 min')
  })
})

describe('formatPct', () => {
  it('prints one decimal', () => {
    expect(formatPct(0.98432)).toBe('98.4%')
  })
  it('shows a dash when there is nothing to measure', () => {
    expect(formatPct(null)).toBe('–')
  })
})

import { describe, expect, it } from 'vitest'
import { formatAbbrev, formatBogota, formatDuration, formatHour, formatHourShort, formatPct } from './format'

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

describe('12-hour format', () => {
  const at = (iso: string) => Date.parse(iso)

  it('writes times with am and pm, without a leading zero on the hour', () => {
    expect(formatBogota(at('2026-02-05T16:01:10-05:00'), 'time', '12h')).toBe('4:01 pm')
    expect(formatBogota(at('2026-02-05T16:01:10-05:00'), 'timeSec', '12h')).toBe('4:01:10 pm')
    expect(formatBogota(at('2026-02-05T16:01:10-05:00'), 'datetime', '12h')).toBe('5 feb 4:01 pm')
    expect(formatBogota(at('2026-02-05T09:05:00-05:00'), 'time', '12h')).toBe('9:05 am')
  })

  it('names midnight and noon as 12 am and 12 pm', () => {
    expect(formatBogota(at('2026-02-05T00:06:00-05:00'), 'time', '12h')).toBe('12:06 am')
    expect(formatBogota(at('2026-02-05T12:00:00-05:00'), 'time', '12h')).toBe('12:00 pm')
    expect(formatBogota(at('2026-02-05T23:59:00-05:00'), 'time', '12h')).toBe('11:59 pm')
  })

  it('does not touch dates, and 24-hour stays the default', () => {
    const ms = at('2026-02-05T16:01:10-05:00')
    expect(formatBogota(ms, 'date', '12h')).toBe('5 feb')
    expect(formatBogota(ms, 'time')).toBe('16:01')
    expect(formatBogota(ms, 'time', '24h')).toBe('16:01')
  })
})

describe('formatHour (the hour selects)', () => {
  it('24-hour is HH:00, including the end of the day', () => {
    expect(formatHour(0, '24h')).toBe('00:00')
    expect(formatHour(24, '24h')).toBe('24:00')
  })
  it('12-hour uses am and pm, and calls the end of the day by name so it is not mistaken for the start', () => {
    expect(formatHour(0, '12h')).toBe('12:00 am')
    expect(formatHour(12, '12h')).toBe('12:00 pm')
    expect(formatHour(17, '12h')).toBe('5:00 pm')
    expect(formatHour(24, '12h')).toBe('Fin del día')
  })
})

describe('formatHourShort (the narrow heatmap columns)', () => {
  it('is two digits in 24-hour and a compact am/pm in 12-hour', () => {
    expect(formatHourShort(7, '24h')).toBe('07')
    expect(formatHourShort(0, '12h')).toBe('12am')
    expect(formatHourShort(12, '12h')).toBe('12pm')
    expect(formatHourShort(17, '12h')).toBe('5pm')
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

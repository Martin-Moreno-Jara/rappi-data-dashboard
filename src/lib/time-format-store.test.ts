import { afterEach, describe, expect, it, vi } from 'vitest'
import { getTimeFormat, setTimeFormat, subscribeTimeFormat } from './time-format-store'

afterEach(() => setTimeFormat('24h'))

describe('time format preference', () => {
  it('is 24-hour until someone chooses otherwise', () => {
    expect(getTimeFormat()).toBe('24h')
  })

  it('remembers the choice', () => {
    setTimeFormat('12h')
    expect(getTimeFormat()).toBe('12h')
  })

  it('tells subscribers when it changes, and stops after they unsubscribe', () => {
    const heard = vi.fn()
    const unsubscribe = subscribeTimeFormat(heard)
    setTimeFormat('12h')
    expect(heard).toHaveBeenCalledTimes(1)
    unsubscribe()
    setTimeFormat('24h')
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('keeps working in memory when the browser refuses to store it (private windows)', () => {
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    vi.stubGlobal('localStorage', broken)
    try {
      expect(() => setTimeFormat('12h')).not.toThrow()
      expect(getTimeFormat()).toBe('12h')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

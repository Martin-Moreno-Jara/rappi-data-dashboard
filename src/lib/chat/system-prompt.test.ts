import { describe, expect, it } from 'vitest'
import { SYSTEM_PROMPT, systemPrompt } from './system-prompt'

describe('systemPrompt', () => {
  it('is the base prompt in 24-hour time', () => {
    expect(systemPrompt('24h')).toBe(SYSTEM_PROMPT)
    expect(systemPrompt()).toBe(SYSTEM_PROMPT)
  })

  it('asks for 12-hour times with am and pm, and for 24-hour numbers in the tools', () => {
    const prompt = systemPrompt('12h')
    expect(prompt.startsWith(SYSTEM_PROMPT)).toBe(true)
    expect(prompt).toMatch(/12-hour/)
    expect(prompt).toMatch(/am and pm/)
    expect(prompt).toMatch(/4:01 pm/)
    expect(prompt).toMatch(/convert .* to 24-hour/i)
  })
})

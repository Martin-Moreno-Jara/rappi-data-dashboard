import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import { AllProvidersFailedError, answer } from './answer'
import type { ProviderEntry } from './providers'

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}
const stop = { unified: 'stop', raw: undefined } as const
const toolCalls = { unified: 'tool-calls', raw: undefined } as const

const textModel = (text: string) =>
  new MockLanguageModelV4({ doGenerate: async () => ({ content: [{ type: 'text', text }], finishReason: stop, usage, warnings: [] }) })
const failingModel = (message = 'boom') =>
  new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error(message)
    },
  })
// Like a real provider, it gives up when the request is aborted.
const hangingModel = () =>
  new MockLanguageModelV4({
    doGenerate: (options) =>
      new Promise((_, reject) => options.abortSignal?.addEventListener('abort', () => reject(options.abortSignal?.reason ?? new Error('aborted')))),
  })
const entry = (name: ProviderEntry['name'], model: MockLanguageModelV4, timeoutMs?: number): ProviderEntry => ({
  name,
  modelId: `${name}-model`,
  model,
  timeoutMs,
})

const question = [{ role: 'user' as const, content: '¿Cuál fue la peor caída?' }]

describe('answer', () => {
  it('returns the text with the provider and model that produced it', async () => {
    const r = await answer(question, [entry('gemini', textModel('La peor caída fue el 10 de febrero.'))])
    expect(r).toEqual({ text: 'La peor caída fue el 10 de febrero.', provider: 'gemini', model: 'gemini-model', trace: [] })
  })

  it('falls back to the next provider when one throws', async () => {
    const r = await answer(question, [entry('gemini', failingModel()), entry('anthropic', textModel('ok'))])
    expect(r.provider).toBe('anthropic')
    expect(r.text).toBe('ok')
  })

  it('reports each failure as it happens, even when a later provider saves the answer', async () => {
    const seen: [string, string][] = []
    const r = await answer(question, [entry('gemini', failingModel('quota exceeded')), entry('anthropic', textModel('ok'))], {
      onFailure: (provider, message) => seen.push([provider, message]),
    })
    expect(r.provider).toBe('anthropic')
    expect(seen).toEqual([['gemini', 'quota exceeded']])
  })

  it('falls back when a provider does not answer in time', async () => {
    const r = await answer(question, [entry('gemini', hangingModel()), entry('openai', textModel('ok'))], { timeoutMs: 50 })
    expect(r.provider).toBe('openai')
  })

  it("uses each provider's own time limit instead of the default", async () => {
    const started = Date.now()
    const r = await answer(question, [entry('gemini', hangingModel(), 50), entry('openai', textModel('ok'))]) // default is 15 s
    expect(r.provider).toBe('openai')
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('treats an empty answer as a failure and moves on', async () => {
    const r = await answer(question, [entry('gemini', textModel('')), entry('ollama', textModel('ok'))])
    expect(r.provider).toBe('ollama')
  })

  it('throws one error per provider when all of them fail', async () => {
    const chain = [entry('gemini', failingModel('a')), entry('anthropic', failingModel('b'))]
    const error = await answer(question, chain).catch((e) => e)
    expect(error).toBeInstanceOf(AllProvidersFailedError)
    expect(error.errors).toEqual([
      { provider: 'gemini', message: 'a' },
      { provider: 'anthropic', message: 'b' },
    ])
  })

  it('throws when no provider is configured', async () => {
    const error = await answer(question, []).catch((e) => e)
    expect(error).toBeInstanceOf(AllProvidersFailedError)
    expect(error.errors).toEqual([])
  })

  it('gives the model the instructions and the conversation', async () => {
    const model = textModel('ok')
    await answer([...question, { role: 'assistant', content: 'Fue el 10 de febrero.' }, { role: 'user', content: '¿Y la segunda?' }], [entry('gemini', model)])
    const prompt = model.doGenerateCalls[0].prompt
    expect(prompt[0].role).toBe('system')
    expect(JSON.stringify(prompt[0])).toContain('2026-02-01')
    expect(prompt.filter((m) => m.role === 'user')).toHaveLength(2)
  })

  it('tells the model which time format to write', async () => {
    const model = textModel('ok')
    await answer(question, [entry('gemini', model)], { timeFormat: '12h' })
    expect(JSON.stringify(model.doGenerateCalls[0].prompt[0])).toContain('12-hour')
    const plain = textModel('ok')
    await answer(question, [entry('gemini', plain)])
    expect(JSON.stringify(plain.doGenerateCalls[0].prompt[0])).not.toContain('12-hour')
  })

  it('runs the data tools the model asks for and records them in the trace', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'getIncidents', input: '{"from":"2026-02-01","to":"2026-02-11"}' }],
          finishReason: toolCalls,
          usage,
          warnings: [],
        },
        { content: [{ type: 'text', text: 'Hubo 3 incidentes.' }], finishReason: stop, usage, warnings: [] },
      ],
    })
    const r = await answer(question, [entry('gemini', model)])
    expect(r.text).toBe('Hubo 3 incidentes.')
    expect(r.trace).toHaveLength(1)
    expect(r.trace[0].tool).toBe('getIncidents')
    // The parameters actually used, with the defaults the model left out filled in.
    expect(r.trace[0].args).toEqual({ from: '2026-02-01', to: '2026-02-11', hourFrom: 0, hourTo: 24 })
    expect(r.trace[0].result).toContain('2026-02-10 15:20:40')
  })

  it('truncates long tool results in the trace', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'getCoverage', input: '{"from":"2026-02-01","to":"2026-02-11"}' }],
          finishReason: toolCalls,
          usage,
          warnings: [],
        },
        { content: [{ type: 'text', text: 'listo' }], finishReason: stop, usage, warnings: [] },
      ],
    })
    const r = await answer(question, [entry('gemini', model)])
    expect(r.trace[0].result.length).toBeLessThanOrEqual(601)
    expect(r.trace[0].result.endsWith('…')).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { getProviderChain, ollamaBaseUrl } from './providers'

const names = (env: Record<string, string | undefined>) => getProviderChain(env).map((p) => p.name)

describe('getProviderChain', () => {
  const all = {
    GOOGLE_GENERATIVE_AI_API_KEY: 'g',
    ANTHROPIC_API_KEY: 'a',
    OPENAI_API_KEY: 'o',
    OLLAMA_BASE_URL: 'http://localhost:11434',
  }

  it('tries Anthropic (Claude), then Gemini, then OpenAI, then Ollama', () => {
    expect(names(all)).toEqual(['anthropic', 'gemini', 'openai', 'ollama'])
  })

  it('skips providers without a key, keeping the order of the rest', () => {
    expect(names({ ANTHROPIC_API_KEY: 'a', OLLAMA_BASE_URL: 'http://localhost:11434' })).toEqual(['anthropic', 'ollama'])
  })

  it('treats empty or blank values as missing', () => {
    expect(names({ ...all, GOOGLE_GENERATIVE_AI_API_KEY: '', OPENAI_API_KEY: '   ' })).toEqual(['anthropic', 'ollama'])
  })

  it('is empty when nothing is configured', () => {
    expect(names({})).toEqual([])
  })

  it('uses sensible default models and lets the environment override each one', () => {
    const byName = Object.fromEntries(getProviderChain(all).map((p) => [p.name, p.modelId]))
    expect(byName).toEqual({ gemini: 'gemini-3.5-flash-lite', anthropic: 'claude-haiku-5-5', openai: 'gpt-5-mini', ollama: 'qwen2.5:7b' })
    const custom = getProviderChain({ ...all, GEMINI_MODEL: 'gemini-x', OLLAMA_MODEL: 'llama3.2:3b' })
    expect(custom.find((p) => p.name === 'gemini')!.modelId).toBe('gemini-x')
    expect(custom.find((p) => p.name === 'ollama')!.modelId).toBe('llama3.2:3b')
  })

  it('gives the cloud providers 15 s each and the local model far longer, since it is slow', () => {
    const t = Object.fromEntries(getProviderChain(all).map((p) => [p.name, p.timeoutMs]))
    expect(t).toEqual({ gemini: 15_000, anthropic: 15_000, openai: 15_000, ollama: 120_000 })
  })

  it('skips Ollama when its address is not a valid URL', () => {
    expect(names({ ...all, OLLAMA_BASE_URL: 'not a url' })).toEqual(['anthropic', 'gemini', 'openai'])
  })
})

describe('ollamaBaseUrl', () => {
  it('always points at the native /api, whatever path was configured', () => {
    expect(ollamaBaseUrl('http://localhost:11434')).toBe('http://localhost:11434/api')
    expect(ollamaBaseUrl('http://localhost:11434/')).toBe('http://localhost:11434/api')
    expect(ollamaBaseUrl('http://localhost:11434/v1')).toBe('http://localhost:11434/api') // the OpenAI-compatible path
    expect(ollamaBaseUrl('http://localhost:11434/api')).toBe('http://localhost:11434/api')
  })
  it('returns null for something that is not a URL', () => {
    expect(ollamaBaseUrl('not a url')).toBeNull()
  })
})

import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import type { LanguageModel } from 'ai'
import { createOllama } from 'ollama-ai-provider-v2'

export type ProviderName = 'gemini' | 'anthropic' | 'openai' | 'ollama'

export interface ProviderEntry {
  name: ProviderName
  modelId: string
  model: LanguageModel
  /** How long to wait for this provider before moving on to the next one. */
  timeoutMs?: number
}

// Cloud models answer in a few seconds, and Vercel stops a request at 60 s, so 15 s each keeps room for
// three of them. A model on the user's own machine is much slower (25 to 36 s measured) but never runs on Vercel.
const CLOUD_TIMEOUT_MS = 15_000
const LOCAL_TIMEOUT_MS = 120_000

/**
 * Ollama's native API lives under /api. The address may have been written for its
 * OpenAI-compatible endpoint (/v1), so only the host and port are kept.
 */
export function ollamaBaseUrl(raw: string): string | null {
  try {
    return `${new URL(raw).origin}/api`
  } catch {
    return null
  }
}

/** Providers in the order they are tried. One without its key (or address) is left out. */
export function getProviderChain(env: Record<string, string | undefined>): ProviderEntry[] {
  const value = (name: string) => env[name]?.trim() || undefined
  const chain: ProviderEntry[] = []

  const anthropicKey = value('ANTHROPIC_API_KEY')
  if (anthropicKey) {
    const modelId = value('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5'
    chain.push({ name: 'anthropic', modelId, model: createAnthropic({ apiKey: anthropicKey })(modelId), timeoutMs: CLOUD_TIMEOUT_MS })
  }

  const googleKey = value('GOOGLE_GENERATIVE_AI_API_KEY')
  if (googleKey) {
    const modelId = value('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite'
    chain.push({ name: 'gemini', modelId, model: createGoogleGenerativeAI({ apiKey: googleKey })(modelId), timeoutMs: CLOUD_TIMEOUT_MS })
  }

  const openaiKey = value('OPENAI_API_KEY')
  if (openaiKey) {
    const modelId = value('OPENAI_MODEL') ?? 'gpt-5-mini'
    chain.push({ name: 'openai', modelId, model: createOpenAI({ apiKey: openaiKey })(modelId), timeoutMs: CLOUD_TIMEOUT_MS })
  }

  const ollamaUrl = value('OLLAMA_BASE_URL')
  const baseURL = ollamaUrl ? ollamaBaseUrl(ollamaUrl) : null
  if (baseURL) {
    const modelId = value('OLLAMA_MODEL') ?? 'qwen2.5:7b'
    chain.push({ name: 'ollama', modelId, model: createOllama({ baseURL })(modelId), timeoutMs: LOCAL_TIMEOUT_MS })
  }

  return chain
}

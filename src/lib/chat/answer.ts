import { generateText, isStepCount } from 'ai'
import type { ProviderEntry, ProviderName } from './providers'
import type { TimeFormat } from '@/lib/format'
import { systemPrompt } from './system-prompt'
import { dataTools } from './tools'

const MAX_STEPS = 6
const TRACE_RESULT_LIMIT = 600

export interface TraceStep {
  tool: string
  args: unknown
  /** The tool result as JSON, cut to a readable length. */
  result: string
}

export interface ChatAnswer {
  text: string
  provider: ProviderName
  model: string
  trace: TraceStep[]
}

export class AllProvidersFailedError extends Error {
  constructor(readonly errors: { provider: string; message: string }[]) {
    super(errors.length ? `All providers failed: ${errors.map((e) => `${e.provider}: ${e.message}`).join('; ')}` : 'No provider is configured')
  }
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error))

const shorten = (json: string) => (json.length > TRACE_RESULT_LIMIT ? `${json.slice(0, TRACE_RESULT_LIMIT)}…` : json)

export interface AnswerOptions {
  /** For a provider that does not set its own limit. */
  timeoutMs?: number
  /** Hears about each provider that failed, so a failure the fallback hides can still be logged. */
  onFailure?: (provider: ProviderName, message: string) => void
  /** How the person reads times of day. */
  timeFormat?: TimeFormat
}

/** Answers with the first provider that works. A provider that errors, times out or says nothing is skipped. */
export async function answer(
  messages: { role: 'user' | 'assistant'; content: string }[],
  chain: ProviderEntry[],
  { timeoutMs = 15_000, onFailure, timeFormat = '24h' }: AnswerOptions = {},
): Promise<ChatAnswer> {
  const errors: { provider: string; message: string }[] = []

  for (const provider of chain) {
    try {
      const result = await generateText({
        model: provider.model,
        instructions: systemPrompt(timeFormat),
        messages,
        tools: dataTools,
        stopWhen: isStepCount(MAX_STEPS),
        abortSignal: AbortSignal.timeout(provider.timeoutMs ?? timeoutMs),
      })
      if (!result.text.trim()) throw new Error('The model returned an empty answer')

      const trace = result.steps.flatMap((step) =>
        step.toolCalls.map((call) => {
          const done = step.toolResults.find((r) => r.toolCallId === call.toolCallId)
          return { tool: call.toolName, args: call.input, result: shorten(JSON.stringify(done?.output ?? null)) }
        }),
      )
      return { text: result.text, provider: provider.name, model: provider.modelId, trace }
    } catch (error) {
      const message = describe(error)
      errors.push({ provider: provider.name, message })
      onFailure?.(provider.name, message)
    }
  }
  throw new AllProvidersFailedError(errors)
}

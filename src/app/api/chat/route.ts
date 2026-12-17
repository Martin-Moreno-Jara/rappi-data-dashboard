import { z } from 'zod'
import { AllProvidersFailedError, answer } from '@/lib/chat/answer'
import { getProviderChain } from '@/lib/chat/providers'

// Up to 15 s per provider, and up to four providers.
export const maxDuration = 60

const UNAVAILABLE = 'El asistente no está disponible en este momento. Intenta de nuevo en unos minutos.'

const Body = z
  .object({
    messages: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(4000) }))
      .min(1)
      .max(30),
    timeFormat: z.enum(['24h', '12h']).optional(),
  })
  .refine((body) => body.messages.at(-1)?.role === 'user', 'The last message must come from the user')

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null))
  if (!body.success) return Response.json({ error: 'Mensaje inválido.' }, { status: 400 })

  try {
    // Details of a failed provider stay in the server log, even when the next one answers.
    const logFailure = (provider: string, message: string) => console.error(`[chat] ${provider} failed: ${message}`)
    return Response.json(
      await answer(body.data.messages, getProviderChain(process.env), { onFailure: logFailure, timeFormat: body.data.timeFormat }),
    )
  } catch (error) {
    if (!(error instanceof AllProvidersFailedError)) throw error
    if (error.errors.length === 0) console.error('[chat] no provider is configured')
    return Response.json({ error: UNAVAILABLE }, { status: 503 })
  }
}

import type { ChatAnswer } from '@/lib/chat/answer'
import type { TimeFormat } from '@/lib/format'

export type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
  /** An error shown in the conversation, never sent back to the model. */
  failed?: boolean
  /** Where an answer came from, for the "how it was calculated" detail. */
  answer?: Pick<ChatAnswer, 'provider' | 'model' | 'trace'>
}

export const SUGGESTIONS = [
  '¿Cuál fue la peor caída y cuánto tardó en recuperarse?',
  'Compara el pico del 5 y el 10 de febrero',
  '¿A qué hora suele subir y bajar la disponibilidad?',
  'Resume el 8 de febrero',
  '¿Qué días o franjas no tienen datos completos?',
]

const MAX_SENT = 20 // the API accepts 30; leave room
const OFFLINE = 'No se pudo conectar con el asistente. Revisa tu conexión e intenta de nuevo.'
const UNEXPECTED = 'El asistente no respondió como se esperaba. Intenta de nuevo.'

/** The conversation as the API wants it: failed exchanges left out, the last 20, starting with a question. */
export function toRequest(messages: ChatMessage[]): { role: 'user' | 'assistant'; content: string }[] {
  const kept = messages.filter((m, i) => !m.failed && !(m.role === 'user' && messages[i + 1]?.failed))
  const recent = kept.slice(-MAX_SENT)
  while (recent[0]?.role === 'assistant') recent.shift()
  return recent.map(({ role, content }) => ({ role, content }))
}

/** Asks the assistant. Rejects with a message that is fit to show to the person. */
export async function ask(
  messages: ChatMessage[],
  { timeFormat = '24h', fetchImpl = fetch }: { timeFormat?: TimeFormat; fetchImpl?: typeof fetch } = {},
): Promise<ChatAnswer> {
  let response: Response
  try {
    response = await fetchImpl('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: toRequest(messages), timeFormat }),
    })
  } catch {
    throw new Error(OFFLINE)
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : UNEXPECTED)
  return body as ChatAnswer
}

export function answerFooter(model: string, queries: number): string {
  const counted = queries === 0 ? 'sin consultar los datos' : queries === 1 ? '1 consulta' : `${queries} consultas`
  return `Respondido por ${model}, ${counted}`
}

const TOOL_LABELS: Record<string, string> = {
  getSeries: 'Serie de tiempo',
  getIncidents: 'Incidentes',
  getCoverage: 'Cobertura de datos',
  getDaySummary: 'Resumen del día',
  getHourlyPattern: 'Patrón por hora',
}
export const toolLabel = (tool: string) => TOOL_LABELS[tool] ?? tool

// The small slice of markdown the models use: paragraphs, bullet or numbered lists, **bold** and `code`.
export type Inline = { text: string; bold?: boolean; code?: boolean }
export type Block = { type: 'p'; inlines: Inline[] } | { type: 'ul'; items: Inline[][] }

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/

function inlines(text: string): Inline[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part): Inline => {
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return { text: part.slice(2, -2), bold: true }
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return { text: part.slice(1, -1), code: true }
      return { text: part }
    })
}

/** Text in, blocks out. Nothing here becomes HTML: the caller renders each piece as plain text. */
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let items: Inline[][] = []
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'p', inlines: inlines(paragraph.join(' ')) })
    paragraph = []
  }
  const flushList = () => {
    if (items.length) blocks.push({ type: 'ul', items })
    items = []
  }

  for (const line of text.split('\n')) {
    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    const bullet = BULLET.exec(line)
    if (bullet) {
      flushParagraph()
      items.push(inlines(bullet[1]))
    } else {
      flushList()
      paragraph.push(line.trim())
    }
  }
  flushParagraph()
  flushList()
  return blocks
}

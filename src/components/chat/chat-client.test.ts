import { describe, expect, it, vi } from 'vitest'
import { answerFooter, ask, parseBlocks, SUGGESTIONS, toolLabel, toRequest, type ChatMessage } from './chat-client'

const user = (content: string): ChatMessage => ({ role: 'user', content })
const bot = (content: string): ChatMessage => ({ role: 'assistant', content })
const failed = (content: string): ChatMessage => ({ role: 'assistant', content, failed: true })

describe('toRequest', () => {
  it('sends only the role and the text', () => {
    const withMeta: ChatMessage = { ...bot('hola'), answer: { provider: 'gemini', model: 'm', trace: [] } }
    expect(toRequest([user('¿Qué tal?'), withMeta])).toEqual([
      { role: 'user', content: '¿Qué tal?' },
      { role: 'assistant', content: 'hola' },
    ])
  })

  it('leaves out a failed exchange: the question and its error', () => {
    expect(toRequest([user('uno'), bot('r1'), user('dos'), failed('no disponible'), user('tres')])).toEqual([
      { role: 'user', content: 'uno' },
      { role: 'assistant', content: 'r1' },
      { role: 'user', content: 'tres' },
    ])
  })

  it('keeps the last 20 messages and always starts with a question', () => {
    const long: ChatMessage[] = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? user(`q${i}`) : bot(`a${i}`)))
    const sent = toRequest(long)
    expect(sent.length).toBeLessThanOrEqual(20)
    expect(sent[0].role).toBe('user')
    expect(sent.at(-1)).toEqual({ role: 'assistant', content: 'a29' })
  })
})

describe('ask', () => {
  const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

  it('posts the conversation and returns the answer', async () => {
    const answer = { text: 'Hola', provider: 'gemini', model: 'm', trace: [] }
    const fetchMock = reply(200, answer)
    await expect(ask([user('Hola')], { fetchImpl: fetchMock })).resolves.toEqual(answer)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/chat')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ messages: [{ role: 'user', content: 'Hola' }], timeFormat: '24h' })
  })

  it('sends the time format the person chose', async () => {
    const fetchMock = reply(200, { text: 'ok', provider: 'gemini', model: 'm', trace: [] })
    await ask([user('Hola')], { timeFormat: '12h', fetchImpl: fetchMock })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).timeFormat).toBe('12h')
  })

  it("shows the server's message when it says why it failed", async () => {
    await expect(ask([user('Hola')], { fetchImpl: reply(503, { error: 'El asistente no está disponible.' }) })).rejects.toThrow('El asistente no está disponible.')
  })

  it('explains a lost connection', async () => {
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(ask([user('Hola')], { fetchImpl: offline })).rejects.toThrow(/conectar/i)
  })

  it('does not show raw server output when the error is not in the expected shape', async () => {
    const html = vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 }))
    await expect(ask([user('Hola')], { fetchImpl: html })).rejects.toThrow('El asistente no respondió como se esperaba. Intenta de nuevo.')
  })
})

describe('answerFooter', () => {
  it('names the model and counts the queries', () => {
    expect(answerFooter('gemini-3.5-flash-lite', 2)).toBe('Respondido por gemini-3.5-flash-lite, 2 consultas')
    expect(answerFooter('qwen3.5:4b', 1)).toBe('Respondido por qwen3.5:4b, 1 consulta')
  })
  it('says so when no data was queried', () => {
    expect(answerFooter('m', 0)).toBe('Respondido por m, sin consultar los datos')
  })
})

describe('toolLabel', () => {
  it('uses plain Spanish for the five tools and falls back to the name', () => {
    expect(toolLabel('getIncidents')).toBe('Incidentes')
    expect(toolLabel('getHourlyPattern')).toBe('Patrón por hora')
    expect(toolLabel('somethingNew')).toBe('somethingNew')
  })
})

describe('SUGGESTIONS', () => {
  it('has the five starter questions', () => {
    expect(SUGGESTIONS).toEqual([
      '¿Cuál fue la peor caída y cuánto tardó en recuperarse?',
      'Compara el pico del 5 y el 10 de febrero',
      '¿A qué hora suele subir y bajar la disponibilidad?',
      'Resume el 8 de febrero',
      '¿Qué días o franjas no tienen datos completos?',
    ])
  })
})

describe('parseBlocks (the little markdown the models use)', () => {
  it('splits paragraphs on blank lines', () => {
    expect(parseBlocks('Uno.\n\nDos.')).toEqual([
      { type: 'p', inlines: [{ text: 'Uno.' }] },
      { type: 'p', inlines: [{ text: 'Dos.' }] },
    ])
  })

  it('reads **bold** and `code` without leaving the markers in', () => {
    expect(parseBlocks('El pico fue **6.1M** (`6,107,574`).')).toEqual([
      {
        type: 'p',
        inlines: [{ text: 'El pico fue ' }, { text: '6.1M', bold: true }, { text: ' (' }, { text: '6,107,574', code: true }, { text: ').' }],
      },
    ])
  })

  it('groups bullet lines into a list, with or without a blank line before', () => {
    const blocks = parseBlocks('Resumen:\n- **5 feb:** 6.1M\n* 10 feb: 5.8M\n\nFin.')
    expect(blocks.map((b) => b.type)).toEqual(['p', 'ul', 'p'])
    const list = blocks[1] as { type: 'ul'; items: { text: string; bold?: boolean }[][] }
    expect(list.items).toHaveLength(2)
    expect(list.items[0]).toEqual([{ text: '5 feb:', bold: true }, { text: ' 6.1M' }])
  })

  it('treats numbered lines as a list too', () => {
    expect(parseBlocks('1. Uno\n2. Dos').map((b) => b.type)).toEqual(['ul'])
  })

  it('keeps stray HTML as plain text, never as markup', () => {
    expect(parseBlocks('<img src=x onerror=alert(1)>')).toEqual([{ type: 'p', inlines: [{ text: '<img src=x onerror=alert(1)>' }] }])
  })

  it('returns nothing for empty text', () => {
    expect(parseBlocks('  \n\n ')).toEqual([])
  })
})

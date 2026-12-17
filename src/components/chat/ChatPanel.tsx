'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTimeFormat } from '@/lib/time-format-store'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { ask, SUGGESTIONS, type ChatMessage } from './chat-client'
import { MessageBubble } from './MessageBubble'

export function ChatPanel({ open }: { open: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const turn = useRef(0) // an answer that arrives after "Nueva conversación" belongs to the old one
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [timeFormat] = useTimeFormat()

  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'end' })
  }, [messages, pending, reducedMotion])

  async function send(text: string) {
    const content = text.trim()
    if (!content || pending) return
    const mine = ++turn.current
    const conversation: ChatMessage[] = [...messages, { role: 'user', content }]
    setMessages(conversation)
    setDraft('')
    setPending(true)
    try {
      const reply = await ask(conversation, { timeFormat })
      if (turn.current !== mine) return
      setMessages([...conversation, { role: 'assistant', content: reply.text, answer: { provider: reply.provider, model: reply.model, trace: reply.trace } }])
    } catch (error) {
      if (turn.current !== mine) return
      setMessages([...conversation, { role: 'assistant', content: error instanceof Error ? error.message : 'No se pudo obtener una respuesta.', failed: true }])
    } finally {
      if (turn.current === mine) setPending(false)
    }
  }

  function startOver() {
    turn.current++
    setMessages([])
    setPending(false)
    input.current?.focus()
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(draft)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="log" aria-live="polite" className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {messages.length === 0 && (
          <div>
            <h3 className="text-xl font-semibold tracking-tight">Pregunta por los datos</h3>
            <p className="mt-1 text-slate">Respondo con cifras calculadas sobre este dashboard y te muestro cómo las obtuve.</p>
            <ul className="mt-5 space-y-2">
              {SUGGESTIONS.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => void send(question)}
                    className="w-full rounded-2xl border border-line px-4 py-3 text-left transition-[background-color,border-color] duration-200 hover:border-coral/40 hover:bg-blush/50 motion-reduce:transition-none"
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((message, i) => (
          <MessageBubble key={i} message={message} />
        ))}

        {pending && (
          <div className="flex items-center gap-2 text-slate" role="status">
            <span aria-hidden className="flex gap-1">
              {[0, 150, 300].map((delay) => (
                <span key={delay} className="size-1.5 animate-pulse rounded-full bg-coral motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />
              ))}
            </span>
            Pensando…
          </div>
        )}
        <div ref={end} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-line px-6 pb-5 pt-4">
        <div className="flex items-center gap-2 rounded-full border border-line bg-white py-1.5 pl-5 pr-1.5 transition-[border-color,box-shadow] duration-200 focus-within:border-coral focus-within:ring-4 focus-within:ring-coral/15 motion-reduce:transition-none">
          <input
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            placeholder="Escribe tu pregunta"
            aria-label="Escribe tu pregunta"
            className="min-w-0 flex-1 bg-transparent py-1.5 outline-none placeholder:text-slate"
          />
          <button
            type="submit"
            disabled={pending || !draft.trim()}
            aria-label="Enviar pregunta"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-coral-deep text-white transition-[background-color,opacity,transform] duration-200 hover:bg-[#bf2e11] active:scale-95 disabled:opacity-40 disabled:hover:bg-coral-deep motion-reduce:transition-none"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={startOver} className="mt-3 text-sm text-slate transition-colors hover:text-ink motion-reduce:transition-none">
            Nueva conversación
          </button>
        )}
      </form>
    </div>
  )
}

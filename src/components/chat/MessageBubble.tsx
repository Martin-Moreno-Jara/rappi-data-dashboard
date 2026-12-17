import { parseBlocks, type ChatMessage, type Inline } from './chat-client'
import { Trace } from './Trace'

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((part, i) =>
    part.bold ? (
      <strong key={i}>{part.text}</strong>
    ) : part.code ? (
      <code key={i} className="rounded bg-white px-1 text-[0.9em] tabular-nums">
        {part.text}
      </code>
    ) : (
      part.text
    ),
  )
}

function Answer({ text }: { text: string }) {
  return (
    <div className="space-y-2 leading-relaxed">
      {parseBlocks(text).map((block, i) =>
        block.type === 'p' ? (
          <p key={i}>
            <Inlines parts={block.inlines} />
          </p>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {block.items.map((item, j) => (
              <li key={j}>
                <Inlines parts={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  )
}

export function MessageBubble({ message }: { message: ChatMessage }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-coral-deep px-4 py-2.5 text-white">
          {message.content}
        </p>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <div
        className={`max-w-[94%] break-words rounded-2xl rounded-bl-md px-4 py-3 ${message.failed ? 'bg-blush text-coral-ink' : 'bg-canvas'}`}
      >
        {message.failed ? <p>{message.content}</p> : <Answer text={message.content} />}
      </div>
      {message.answer && <Trace answer={message.answer} />}
    </div>
  )
}

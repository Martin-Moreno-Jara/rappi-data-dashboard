import { answerFooter, toolLabel, type ChatMessage } from './chat-client'

/** Under an answer: which model wrote it and which queries it ran, so every number can be traced. */
export function Trace({ answer }: { answer: NonNullable<ChatMessage['answer']> }) {
  const footer = answerFooter(answer.model, answer.trace.length)
  if (answer.trace.length === 0) return <p className="px-1 text-xs text-slate">{footer}</p>

  return (
    <details className="group w-full px-1">
      <summary className="flex cursor-pointer list-none flex-col gap-0.5 rounded-lg text-slate hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1 text-sm font-medium">
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            className="size-4 transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m8 5 5 5-5 5" />
          </svg>
          Cómo lo calculé
        </span>
        <span className="pl-5 text-xs">{footer}</span>
      </summary>

      <ol className="mt-2 space-y-3 rounded-2xl border border-line bg-white p-3 text-xs">
        {answer.trace.map((step, i) => (
          <li key={i} className="space-y-1.5">
            <p className="text-sm font-semibold">
              Consulta {i + 1}: {toolLabel(step.tool)}
            </p>
            <div>
              <p className="mb-0.5 text-slate">Parámetros</p>
              <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-canvas p-2 font-sans">
                {JSON.stringify(step.args)}
              </pre>
            </div>
            <div>
              <p className="mb-0.5 text-slate">Resultado</p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-canvas p-2 font-sans">{step.result}</pre>
            </div>
          </li>
        ))}
      </ol>
    </details>
  )
}

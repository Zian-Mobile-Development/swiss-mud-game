import { useLayoutEffect, useRef } from 'react'
import type { LogKind, LogLine } from '@/types/logLine'

type Props = {
  lines: readonly LogLine[]
}

const kindClass: Record<LogKind, string> = {
  default: 'text-emerald-100/95',
  /** 与侧栏 perform 区块呼应 */
  perform: 'text-violet-300/95',
  command: 'text-zinc-500',
  meta: 'text-zinc-500/90',
  /** combatd report_status */
  status: 'text-slate-400/95',
}

export function OutputLog({ lines }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])

  return (
    <div
      ref={scrollRef}
      className="h-full min-h-0 flex-1 overflow-y-auto rounded-md border border-emerald-900/80 bg-black/50 px-3 py-2 text-left text-sm leading-relaxed shadow-inner"
      role="log"
      aria-live="polite"
    >
      {lines.length === 0 ? (
        <p className="text-zinc-500">（尚无输出）</p>
      ) : (
        lines.map((line, i) => (
          <p
            key={i}
            className={`whitespace-pre-wrap break-words ${kindClass[line.kind]}`}
          >
            {line.text}
          </p>
        ))
      )}
    </div>
  )
}

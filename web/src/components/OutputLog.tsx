import { useLayoutEffect, useRef } from 'react'
import { renderAnsiToReact } from '@/lib/ansiRender'
import { ESC } from '@/lib/mudAnsi'
import type { LogKind, LogLine } from '@/types/logLine'

function logLineContent(text: string) {
  return text.includes(ESC) ? renderAnsiToReact(text) : text
}

type Props = {
  lines: readonly LogLine[]
}

const kindClass: Record<LogKind, string> = {
  default: 'text-emerald-100/95',
  /** 与侧栏 perform 区块呼应；含 ANSI 时勿用紫色底，否则 NOR 复位段会继承紫色盖住 HIR/HIY */
  perform: 'text-violet-300/95',
  command: 'text-zinc-400/95',
  meta: 'text-zinc-300/95',
  /** combatd report_status */
  status: 'text-slate-300/95',
}

function lineParagraphClass(kind: LogKind, text: string): string {
  /** 含 ANSI 的战报行：父级勿用强染色，否则盖住子 span 的 HIY/HIG */
  if (
    (kind === 'perform' || kind === 'default' || kind === 'status') &&
    text.includes(ESC)
  ) {
    return 'text-zinc-300/95'
  }
  return kindClass[kind]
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
        <p className="text-zinc-400">（尚无输出）</p>
      ) : (
        lines.map((line, i) => (
          <p
            key={i}
            className={`whitespace-pre-wrap break-words ${lineParagraphClass(line.kind, line.text)}`}
          >
            {logLineContent(line.text)}
          </p>
        ))
      )}
    </div>
  )
}

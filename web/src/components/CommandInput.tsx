import { useRef, type KeyboardEvent } from 'react'

type Props = {
  onSubmit: (raw: string) => void
  disabled?: boolean
}

const MAX_HISTORY = 500

export function CommandInput({ onSubmit, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const historyRef = useRef<string[]>([])
  /** null = 未翻阅历史；否则为 historyRef 中的下标 */
  const historyIndexRef = useRef<number | null>(null)
  /** 按第一次 ↑ 前输入框里的内容，↓ 滚过最新一条后恢复 */
  const draftRef = useRef<string>('')

  const resetHistoryBrowse = () => {
    historyIndexRef.current = null
    draftRef.current = ''
  }

  const pushHistory = (cmd: string) => {
    const next = [...historyRef.current, cmd]
    if (next.length > MAX_HISTORY) {
      next.splice(0, next.length - MAX_HISTORY)
    }
    historyRef.current = next
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      const h = historyRef.current
      if (h.length === 0) return
      e.preventDefault()
      const el = inputRef.current
      if (!el) return
      if (historyIndexRef.current === null) {
        draftRef.current = el.value
        historyIndexRef.current = h.length - 1
      } else if (historyIndexRef.current > 0) {
        historyIndexRef.current -= 1
      }
      el.value = h[historyIndexRef.current!]
      queueMicrotask(() => el.select())
      return
    }
    if (e.key === 'ArrowDown') {
      if (historyIndexRef.current === null) return
      e.preventDefault()
      const el = inputRef.current
      if (!el) return
      const h = historyRef.current
      const i = historyIndexRef.current
      if (i < h.length - 1) {
        historyIndexRef.current = i + 1
        el.value = h[historyIndexRef.current]
      } else {
        el.value = draftRef.current
        resetHistoryBrowse()
      }
      queueMicrotask(() => el.select())
    }
  }

  return (
    <form
      className="flex shrink-0 gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const fd = new FormData(form)
        const raw = String(fd.get('cmd') ?? '').trim()
        if (raw) {
          pushHistory(raw)
          onSubmit(raw)
        }
        resetHistoryBrowse()
        queueMicrotask(() => {
          const el = inputRef.current
          if (!el) return
          el.focus()
          el.select()
        })
      }}
    >
      <label className="sr-only" htmlFor="mud-cmd">
        指令
      </label>
      <span className="select-none pt-2 font-mono text-emerald-600">&gt;</span>
      <input
        ref={inputRef}
        id="mud-cmd"
        name="cmd"
        type="text"
        autoComplete="off"
        autoFocus
        spellCheck={false}
        disabled={disabled}
        onKeyDown={onKeyDown}
        onInput={() => {
          if (historyIndexRef.current !== null) {
            resetHistoryBrowse()
          }
        }}
        placeholder="输入指令，如 hp、perform shouzijue"
        className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-700 focus:outline-none disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={disabled}
        className="rounded border border-emerald-800 bg-emerald-950 px-4 py-2 text-sm text-emerald-100 hover:bg-emerald-900 disabled:opacity-50"
      >
        发送
      </button>
    </form>
  )
}

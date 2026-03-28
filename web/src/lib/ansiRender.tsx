import type { CSSProperties, ReactNode } from 'react'
import { ESC } from '@/lib/mudAnsi'

/** Dim ANSI foreground (30–37) */
const FG_DIM: Record<number, string> = {
  30: '#6b7280',
  31: '#b91c1c',
  32: '#15803d',
  33: '#a16207',
  34: '#1d4ed8',
  35: '#a21caf',
  36: '#0e7490',
  37: '#d4d4d8',
}

/** Bold + FG → bright (xterm-style; matches MUD HI* usage with 1;3x) */
const FG_BRIGHT: Record<number, string> = {
  31: '#f87171',
  32: '#4ade80',
  33: '#facc15',
  34: '#60a5fa',
  35: '#e879f9',
  36: '#22d3ee',
  37: '#f5f5f5',
}

type GfxState = { bold: boolean; fg: number | null }

function initialState(): GfxState {
  return { bold: false, fg: null }
}

function applySgrSequence(codes: number[], prev: GfxState): GfxState {
  let state = { ...prev }
  for (const c of codes) {
    if (c === 0) {
      state = initialState()
    } else if (c === 1) {
      state.bold = true
    } else if (c === 22) {
      state.bold = false
    } else if (c >= 30 && c <= 37) {
      state.fg = c
    } else if (c === 39) {
      state.fg = null
    }
  }
  return state
}

function stateToStyle(s: GfxState): CSSProperties {
  if (s.fg === null) {
    return s.bold ? { fontWeight: 600 } : {}
  }
  const color = s.bold ? FG_BRIGHT[s.fg] : FG_DIM[s.fg]
  return {
    color: color ?? (s.bold ? FG_BRIGHT[37] : FG_DIM[37]),
    fontWeight: s.bold ? 600 : undefined,
  }
}

/**
 * Renders MUD-style ANSI (SGR) into styled spans for use in the web log.
 * Plain text without ESC passes through as a single fragment.
 */
export function renderAnsiToReact(s: string): ReactNode {
  if (!s.includes(ESC)) {
    return s
  }

  const re = new RegExp(`${ESC}\\[([0-9;]*)m`, 'g')
  const out: ReactNode[] = []
  let state = initialState()
  let last = 0
  let key = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) {
      const chunk = s.slice(last, m.index)
      out.push(
        <span key={key++} style={stateToStyle(state)}>
          {chunk}
        </span>,
      )
    }
    const raw = m[1] ?? ''
    const codes =
      raw === ''
        ? [0]
        : raw
            .split(';')
            .filter((x) => x.length > 0)
            .map((x) => parseInt(x, 10))
    state = applySgrSequence(codes, state)
    last = m.index + m[0].length
  }
  if (last < s.length) {
    out.push(
      <span key={key++} style={stateToStyle(state)}>
        {s.slice(last)}
      </span>,
    )
  }
  return <>{out}</>
}

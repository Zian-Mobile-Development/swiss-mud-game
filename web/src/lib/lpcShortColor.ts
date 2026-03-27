/**
 * LPC ansi.h 宏 → Tailwind 类（用于房间 short 标题，与 MUD 高亮语义大致对应）
 */
const LPC_TO_CLASS: Record<string, string> = {
  HIR: 'text-red-400',
  HIW: 'text-zinc-50',
  HIG: 'text-emerald-400',
  HIY: 'text-amber-300',
  HIB: 'text-sky-400',
  HIM: 'text-fuchsia-400',
  HIC: 'text-cyan-400',
  RED: 'text-red-700/90',
  WHT: 'text-zinc-300',
  GRN: 'text-green-700/90',
  YEL: 'text-yellow-700/90',
  BLU: 'text-blue-600/90',
  MAG: 'text-purple-600/90',
  CYN: 'text-teal-600/90',
  BLK: 'text-zinc-950',
}

/** 默认与原先标题一致 */
const DEFAULT_TITLE = 'text-amber-100'

export function shortTitleClass(shortColor: string | undefined): string {
  if (!shortColor) return DEFAULT_TITLE
  return LPC_TO_CLASS[shortColor] ?? DEFAULT_TITLE
}

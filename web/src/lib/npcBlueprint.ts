import type { Room } from '@/types/mud'

/**
 * 从 npc.json 条目取界面标题：LPC set_name 优先，其次 short，再截 long。
 */
export function npcTitleFromEntry(entry: Room): string {
  const lpc = entry.lpc
  if (lpc?.displayName?.trim()) return lpc.displayName.trim()
  const s = entry.short?.trim()
  if (s) return s
  const long = (entry.long ?? '')
    .replace(/\r/g, '')
    .replace(/\\n/g, '')
    .replace(/n$/g, '')
    .trim()
  if (!long) return '某人'
  const first = long.split(/[。！？\n]/)[0]?.trim() ?? long
  if (first.length <= 24) return first
  return `${first.slice(0, 22)}…`
}

/**
 * 战斗用气血上限：有 lpc.max_kee 则用，否则由调用方给默认。
 */
export function npcMaxKeeOrUndefined(
  entry: Room | undefined | null,
): number | undefined {
  if (!entry) return undefined
  const m = entry.lpc?.max_kee
  return typeof m === 'number' && m > 0 ? m : undefined
}

import type { SkillsPayload } from '@/types/mud'
import type { PlayerSkillBook } from '@/types/player'

/** 与 map/skills.json 中 skill.perform[] 一项一致 */
export type SkillPerformEntry = {
  id: string
  file: string
  name: string | null
  minSkillLevel: number | null
}

function isPerformEntry(x: unknown): x is SkillPerformEntry {
  if (!x || typeof x !== 'object') return false
  const o = x as Record<string, unknown>
  return typeof o.id === 'string' && typeof o.file === 'string'
}

export function getPerformEntries(
  catalog: SkillsPayload | null,
  skillId: string,
): SkillPerformEntry[] | null {
  if (!catalog?.skills) return null
  const raw = catalog.skills[skillId]
  if (!raw || typeof raw !== 'object') return null
  const p = (raw as { perform?: unknown }).perform
  if (!Array.isArray(p)) return null
  const list = p.filter(isPerformEntry)
  return list.length ? list : null
}

/**
 * 解析 perform 指令：与 cmds/skill/perform.c 类似，可写 `招式id` 或 `武功id.招式id`。
 */
export function resolvePerform(
  catalog: SkillsPayload | null,
  book: PlayerSkillBook,
  query: string,
): { skillId: string; entry: SkillPerformEntry } | null {
  const q = query.trim()
  if (!q) return null

  if (q.includes('.')) {
    const [sid, pid] = q.split('.').map((s) => s.trim())
    if (!sid || !pid) return null
    const entries = getPerformEntries(catalog, sid)
    const entry = entries?.find((e) => e.id === pid)
    return entry ? { skillId: sid, entry } : null
  }

  const candidates = new Set<string>([
    ...Object.keys(book.levels),
    ...Object.values(book.enableMap),
  ])
  for (const sid of candidates) {
    const entries = getPerformEntries(catalog, sid)
    const entry = entries?.find((e) => e.id === q || e.name === q)
    if (entry) return { skillId: sid, entry }
  }
  return null
}

/**
 * 对应 original/cmds/skill/enable.c：enable <种类> <武功>|none
 * valid_enable → POC 用 skills.json 的 usage/<channel> 判定。
 */

import { getSkillDisplayName } from '@/lib/skillCatalog'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerSkillBook } from '@/types/player'

/** 种类名与基本武功 id 一致（sword→基本剑法 sword.c） */
export function channelToBasicSkillId(channel: string): string {
  return channel
}

export function isKnownEnableChannel(
  catalog: SkillsPayload | null,
  channel: string,
): boolean {
  const t = catalog?.enableTypes?.[channel]
  return typeof t === 'string' && t.length > 0
}

function readUsage(
  raw: Record<string, unknown>,
  channel: string,
): number | undefined {
  const usage = raw.usage as Record<string, number> | undefined
  if (usage && typeof usage[channel] === 'number') return usage[channel]
  const attrs = raw.attributes as Record<string, unknown> | undefined
  const k = `usage/${channel}`
  const v = attrs?.[k]
  return typeof v === 'number' ? v : undefined
}

/** 对应 SKILL_D(skill)->valid_enable(channel) */
export function skillValidEnableOnChannel(
  catalog: SkillsPayload | null,
  skillId: string,
  channel: string,
): boolean {
  const raw = catalog?.skills?.[skillId]
  if (!raw || typeof raw !== 'object') return false
  const u = readUsage(raw as Record<string, unknown>, channel)
  return u != null && u >= 1
}

export function isBasicSkillInCatalog(
  catalog: SkillsPayload | null,
  skillId: string,
): boolean {
  const raw = catalog?.skills?.[skillId]
  if (!raw || typeof raw !== 'object') return false
  const sc = (raw as { attributes?: { skill_class?: unknown } }).attributes
    ?.skill_class
  return sc === 'basic'
}

/** 合并 skills.json 顶层 usage 与 attributes「usage/…」 */
function mergeSkillUsage(
  catalog: SkillsPayload | null,
  skillId: string,
): Record<string, number> {
  const raw = catalog?.skills?.[skillId]
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, number> = {}
  const u = (raw as { usage?: Record<string, number> }).usage
  if (u) {
    for (const [k, v] of Object.entries(u)) {
      if (typeof v === 'number' && v >= 1) out[k] = v
    }
  }
  const attrs = (raw as { attributes?: Record<string, unknown> }).attributes
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      if (k.startsWith('usage/')) {
        const ch = k.slice('usage/'.length)
        const v = attrs[k]
        if (typeof v === 'number' && v >= 1) out[ch] = v
      }
    }
  }
  return out
}

/**
 * 与特技 enable 检查一致：多 usage 时取本顺序中第一个命中的通道（如太极剑法 sword 先于 parry）。
 */
export const PERFORM_ENABLE_CHANNEL_ORDER = [
  'sword',
  'blade',
  'unarmed',
  'spear',
  'staff',
  'whip',
  'hammer',
  'axe',
  'fork',
  'dagger',
  'throwing',
  'musket',
  'force',
  'parry',
  'dodge',
  'move',
  'iron-cloth',
  'theorem',
] as const

/** 用于 UI 点击 enable：与 perform 判定同一通道优先级 */
export function getPrimaryEnableChannelForSkill(
  catalog: SkillsPayload | null,
  skillId: string,
): string | null {
  const merged = mergeSkillUsage(catalog, skillId)
  for (const ch of PERFORM_ENABLE_CHANNEL_ORDER) {
    if (merged[ch] && merged[ch] >= 1) return ch
  }
  return null
}

/** 可 enable 的高级武功（非 basic、且至少有一条有效 usage 通道） */
export function isAdvanceEnableSkill(
  catalog: SkillsPayload | null,
  skillId: string,
): boolean {
  if (!catalog) return false
  if (isBasicSkillInCatalog(catalog, skillId)) return false
  return getPrimaryEnableChannelForSkill(catalog, skillId) != null
}

/**
 * 特技必须来自当前 enable 到对应通道上的武功（如 enable sword taiji-sword 则不可 perform sharen-sword 的招式）。
 * 按通道优先级只检查第一个命中的 usage 通道（剑法特技只看 sword）。
 */
export function getPerformEnableBlockMessage(
  catalog: SkillsPayload | null,
  book: PlayerSkillBook,
  performSkillId: string,
): string | null {
  const merged = mergeSkillUsage(catalog, performSkillId)
  if (Object.keys(merged).length === 0) return null

  for (const ch of PERFORM_ENABLE_CHANNEL_ORDER) {
    if (!merged[ch] || merged[ch] < 1) continue
    const mapped = book.enableMap[ch]
    if (mapped !== performSkillId) {
      const skillName = getSkillDisplayName(catalog, performSkillId)
      const chLabel = catalog?.enableTypes?.[ch] ?? ch
      const curName = mapped
        ? getSkillDisplayName(catalog, mapped)
        : '无'
      return `特技所属「${skillName}」须与当前「${chLabel}」通道的 enable 一致（当前：${curName}）。`
    }
    return null
  }

  return null
}

export type EnableResult =
  | { ok: true; book: PlayerSkillBook; message: string }
  | { ok: false; message: string }

export function tryEnable(
  catalog: SkillsPayload | null,
  book: PlayerSkillBook,
  channel: string,
  mapToRaw: string,
): EnableResult {
  const ch = channel.toLowerCase().trim()
  const mapTo = mapToRaw.trim().toLowerCase()

  if (!isKnownEnableChannel(catalog, ch)) {
    return { ok: false, message: '没有这个技能种类，用 enable ? 可以查看有哪些种类。' }
  }

  if (mapTo === 'none') {
    const prevMapped = book.enableMap[ch]
    const next = { ...book, enableMap: { ...book.enableMap } }
    delete next.enableMap[ch]
    /** step 轻功 dodge/move 成对时，停一道则撤另一道 */
    if (prevMapped && catalog?.skills?.[prevMapped]) {
      const mu = mergeSkillUsage(catalog, prevMapped)
      if (mu.dodge && mu.move && mu.dodge >= 1 && mu.move >= 1) {
        if (ch === 'dodge' && next.enableMap['move'] === prevMapped) {
          delete next.enableMap['move']
        }
        if (ch === 'move' && next.enableMap['dodge'] === prevMapped) {
          delete next.enableMap['dodge']
        }
      }
    }
    const label = catalog?.enableTypes?.[ch] ?? ch
    return {
      ok: true,
      book: next,
      message: `停止使用「${label}」的特殊技能。`,
    }
  }

  if (!catalog?.skills?.[mapTo]) {
    return { ok: false, message: `「${mapTo}」，有这种技能吗？` }
  }

  if (mapTo === ch) {
    const basicName = getSkillDisplayName(catalog, ch)
    const label = catalog?.enableTypes?.[ch] ?? ch
    return {
      ok: false,
      message: `「${basicName}」是所有${label}的基础，不需要 enable。`,
    }
  }

  if (isBasicSkillInCatalog(catalog, mapTo)) {
    return { ok: false, message: '只能将高级武功准备在基本武功之上。' }
  }

  const basicId = channelToBasicSkillId(ch)
  const basicLv = book.levels[basicId] ?? 0
  if (basicLv <= 0) {
    const basicName = getSkillDisplayName(catalog, basicId)
    const advName = getSkillDisplayName(catalog, mapTo)
    return {
      ok: false,
      message: `你连「${basicName}」都没学会，如何使用特殊技能「${advName}」？`,
    }
  }

  const advLv = book.levels[mapTo] ?? 0
  if (advLv <= 0) {
    const advName = getSkillDisplayName(catalog, mapTo)
    return { ok: false, message: `你不会特殊技能「${advName}」。` }
  }

  if (!skillValidEnableOnChannel(catalog, mapTo, ch)) {
    const advName = getSkillDisplayName(catalog, mapTo)
    const label = catalog?.enableTypes?.[ch] ?? ch
    return {
      ok: false,
      message: `特殊技能「${advName}」不能用在「${label}」上。`,
    }
  }

  let enableMap: Record<string, string> = { ...book.enableMap, [ch]: mapTo }
  /** 轻功类 step：同时 valid_enable(dodge) 与 valid_enable(move)，对齐 map_skill 两道一起 */
  const u = mergeSkillUsage(catalog, mapTo)
  if (u.dodge && u.dodge >= 1 && u.move && u.move >= 1) {
    enableMap = { ...enableMap, dodge: mapTo, move: mapTo }
  }

  const next: PlayerSkillBook = {
    ...book,
    enableMap,
  }
  const label = catalog?.enableTypes?.[ch] ?? ch
  const advName = getSkillDisplayName(catalog, mapTo)
  const extra =
    u.dodge && u.dodge >= 1 && u.move && u.move >= 1
      ? '（闪躲术、轻功通道已同时指向该步法）'
      : ''
  return {
    ok: true,
    book: next,
    message: `开始使用「${label}」的特殊技能「${advName}」。${extra}`,
  }
}

/** enable 无参数：列出当前 skill_map */
export function formatEnableList(
  catalog: SkillsPayload | null,
  book: PlayerSkillBook,
): string[] {
  const lines: string[] = ['以下是你目前使用中的特殊技能。', '——————————————————————————————————']
  const channels = Object.keys(catalog?.enableTypes ?? {}).sort()
  for (const ch of channels) {
    const baseLv = book.levels[ch] ?? 0
    if (baseLv <= 0) continue
    const label = catalog?.enableTypes?.[ch] ?? ch
    const mapped = book.enableMap[ch]
    const mappedLabel = mapped
      ? getSkillDisplayName(catalog, mapped)
      : '无'
    lines.push(`  ${label}（${ch}）：${mappedLabel}  基本等级：${baseLv}`)
  }
  lines.push('', '——————————————————————————————————')
  return lines
}

/** enable <种类> 单参数：该种类当前映射 */
export function formatEnableChannelQuery(
  catalog: SkillsPayload | null,
  book: PlayerSkillBook,
  channel: string,
): string[] {
  const ch = channel.toLowerCase().trim()
  if (!isKnownEnableChannel(catalog, ch)) {
    return ['没有这个技能种类，用 enable ? 可以查看有哪些种类。']
  }
  const baseLv = book.levels[ch] ?? 0
  if (baseLv <= 0) {
    return [`你并没有学过「${getSkillDisplayName(catalog, ch)}」或是技能等级为零。`]
  }
  const label = catalog?.enableTypes?.[ch] ?? ch
  const mapped = book.enableMap[ch]
  const mappedLabel = mapped ? getSkillDisplayName(catalog, mapped) : '无'
  return [
    '以下是你查询的特殊技能状况。',
    '',
    `  ${label}（${ch}）：${mappedLabel}  有效等级：${baseLv}`,
    '',
  ]
}

/** enable ?：列出种类与可 enable 的武功（需 catalog + 已学） */
export function formatEnableHelp(
  catalog: SkillsPayload | null,
  book: PlayerSkillBook,
): string[] {
  const lines: string[] = ['以下是可以使用特殊技能的种类和你会的特殊技能：']
  const channels = Object.keys(catalog?.enableTypes ?? {}).sort()
  for (const ch of channels) {
    const label = catalog?.enableTypes?.[ch] ?? ch
    const learned = Object.keys(book.levels).filter(
      (id) =>
        (book.levels[id] ?? 0) > 0 && skillValidEnableOnChannel(catalog, id, ch),
    )
    const head = `${label} (${ch})`
    if (learned.length === 0) {
      lines.push(`  ${head}`)
    } else {
      let first = true
      for (const id of learned.sort()) {
        const name = getSkillDisplayName(catalog, id)
        lines.push(
          first
            ? `  ${head} : ${name} (${id})`
            : `         : ${name} (${id})`,
        )
        first = false
      }
    }
  }
  return lines
}

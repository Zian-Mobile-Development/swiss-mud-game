import type { SkillsPayload } from '@/types/mud'

/** If JSON lookup fails, still show Chinese（与 map/skills.json 一致） */
const SKILL_NAME_FALLBACK: Record<string, string> = {
  force: '内功心法',
  move: '基本轻功',
  dodge: '纵跃闪躲之术',
  parry: '拆招卸力之法',
  unarmed: '扑击格斗之技',
  sword: '基本剑法',
  'taiji-sword': '太极剑法',
  'sharen-sword': '杀人剑法',
  'dagou-stick': '打狗棒法',
  jingxing: '静行心法',
  'hanmei-force': '寒梅心法',
  'qingfeng-sword': '清风十三式',
  'huanhua-sword': '秋水剑法',
  'jinhong-steps': '金虹步法',
  'anxiang-steps': '暗香浮影',
  'lefthand-sword': '左手剑',
  'iron-cloth': '铁布衫',
  'spring-water': '春水罗衫',
}

function readNameFromEntry(entry: unknown): string | null {
  if (!entry || typeof entry !== 'object') return null
  const attrs = (entry as { attributes?: { name?: unknown } }).attributes
  const n = attrs?.name
  return typeof n === 'string' && n.trim().length > 0 ? n.trim() : null
}

export function getSkillDisplayName(
  catalog: SkillsPayload | null,
  id: string,
): string {
  const raw = catalog?.skills?.[id]
  const fromJson = readNameFromEntry(raw)
  if (fromJson) return fromJson
  return SKILL_NAME_FALLBACK[id] ?? id
}

export function getEnableChannelLabel(
  catalog: SkillsPayload | null,
  channel: string,
): string {
  const t = catalog?.enableTypes[channel]
  return typeof t === 'string' && t.length > 0 ? t : channel
}

/** SKILL_D(id)->type()，用于 skill_level() 选 knowledge / martial 描述表 */
export function getSkillType(catalog: SkillsPayload | null, id: string): string {
  const raw = catalog?.skills?.[id]
  if (!raw || typeof raw !== 'object') return 'martial'
  const t = (raw as { attributes?: { type?: unknown } }).attributes?.type
  return typeof t === 'string' && t.length > 0 ? t : 'martial'
}

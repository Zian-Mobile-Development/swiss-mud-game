import type { SkillsPayload } from '@/types/mud'

/** skills.json 中 action 数组的一项（与 extract-skills 一致） */
export type SkillActionRow = {
  action: string
  damage: number
  lvl: number
  dodge?: number
  parry?: number
  damage_type?: string
}

const LIMBS = ['左肩', '右臂', '胸口', '腰际', '面门', '咽喉', '左腿']

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

export function pickLimb(): string {
  return LIMBS[randInt(0, LIMBS.length - 1)] ?? '胸口'
}

/**
 * 从 skills.json 读取某武功的 action 表。
 */
export function getSkillActionRows(
  catalog: SkillsPayload | null,
  skillId: string,
): SkillActionRow[] | null {
  if (!catalog?.skills) return null
  const raw = catalog.skills[skillId]
  if (!raw || typeof raw !== 'object') return null
  const action = (raw as { action?: unknown }).action
  if (!Array.isArray(action)) return null
  const rows: SkillActionRow[] = []
  for (const item of action) {
    if (!item || typeof item !== 'object') continue
    const a = item as Record<string, unknown>
    if (typeof a.action !== 'string' || typeof a.damage !== 'number') continue
    rows.push({
      action: a.action,
      damage: a.damage,
      lvl: typeof a.lvl === 'number' ? a.lvl : 0,
      dodge: typeof a.dodge === 'number' ? a.dodge : undefined,
      parry: typeof a.parry === 'number' ? a.parry : undefined,
      damage_type:
        typeof a.damage_type === 'string' ? a.damage_type : undefined,
    })
  }
  return rows.length ? rows : null
}

/**
 * 按当前技能等级，从已解锁招式中随机选一式（lvl ≤ skillLevel）。
 */
export function pickUnlockedAction(
  rows: SkillActionRow[],
  skillLevel: number,
): SkillActionRow {
  const eligible = rows.filter((r) => skillLevel >= r.lvl)
  const pool = eligible.length > 0 ? eligible : rows
  return pool[randInt(0, pool.length - 1)] ?? rows[0]!
}

/**
 * LPC 战斗叙述占位符（节选）：$N 攻击者 $n 对手 $w 武器 $v 多作兵刃简称 $l 部位
 */
export function substituteMudCombatPlaceholders(
  template: string,
  ctx: {
    attacker: string
    victim: string
    weapon: string
    verbWeapon: string
    limb: string
  },
): string {
  return template
    .replaceAll('$N', ctx.attacker)
    .replaceAll('$n', ctx.victim)
    .replaceAll('$w', ctx.weapon)
    .replaceAll('$v', ctx.verbWeapon)
    .replaceAll('$l', ctx.limb)
}

/** 将招式基础伤害与等级波动合成最终伤害 */
export function rollDamageFromAction(
  baseDamage: number,
  skillLevel: number,
): number {
  const tier = Math.min(1.15, 0.75 + skillLevel / 400)
  const jitter = randInt(92, 108) / 100
  return Math.max(1, Math.floor(baseDamage * tier * jitter))
}

/** 木人桩「普通攻击」叙述（$N=桩 $n=玩家） */
const DUMMY_NORMAL_ATTACK_TEMPLATES = [
  '$N木臂一横，朝$n的$l扫来。',
  '$N猛然前撞，顶向$n的$l。',
  '$N桩身一转，一记闷响撞在$n的$l上。',
  '$N不闪不避，直直捣向$n的$l。',
  '$N借势回弹，重重磕在$n的$l。',
]

export function rollDummyNormalAttackNarrative(overrideLimb?: string): string {
  const t =
    DUMMY_NORMAL_ATTACK_TEMPLATES[
      randInt(0, DUMMY_NORMAL_ATTACK_TEMPLATES.length - 1)
    ] ?? DUMMY_NORMAL_ATTACK_TEMPLATES[0]!
  const limb = overrideLimb ?? pickLimb()
  return substituteMudCombatPlaceholders(t, {
    attacker: '木人桩',
    victim: '你',
    weapon: '木臂',
    verbWeapon: '木臂',
    limb,
  })
}

export function rollDummyNormalDamage(): number {
  return randInt(18, 48)
}

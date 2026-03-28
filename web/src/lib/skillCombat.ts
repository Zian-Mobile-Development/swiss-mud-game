import { ESC, HIG, NOR } from '@/lib/mudAnsi'
import { randInt } from '@/lib/rand'
import { getSkillDisplayName } from '@/lib/skillCatalog'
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
 * 无 action 表时（如 `sword.c` 仅 setup、skills.json `action: null`）的默认伤害类型。
 * 优先 `attributes.type`（太极剑法等为 sword），否则按基础通道 id（sword/staff/unarmed）。
 */
export function inferDefaultDamageTypeForSkill(
  catalog: SkillsPayload | null,
  skillId: string,
): string {
  const raw = catalog?.skills?.[skillId]
  const attr =
    raw && typeof raw === 'object' && 'attributes' in raw
      ? (raw as { attributes?: { type?: unknown } }).attributes
      : undefined
  const attrType = typeof attr?.type === 'string' ? attr.type : undefined

  const byWeaponType: Record<string, string> = {
    sword: '刺伤',
    blade: '割伤',
    staff: '砸伤',
    hammer: '砸伤',
    whip: '瘀伤',
    throwing: '刺伤',
    dagger: '刺伤',
    spear: '刺伤',
    fork: '刺伤',
    axe: '劈伤',
    club: '砸伤',
  }

  if (attrType && byWeaponType[attrType]) {
    return byWeaponType[attrType]
  }

  const byBasicId: Record<string, string> = {
    sword: '刺伤',
    staff: '砸伤',
    blade: '割伤',
    hammer: '砸伤',
    whip: '瘀伤',
    throwing: '刺伤',
    unarmed: '瘀伤',
  }
  if (byBasicId[skillId]) return byBasicId[skillId]

  return '瘀伤'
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

export type WeaponDisplay = {
  weapon: string
  verbWeapon: string
}

/**
 * 按武功 id 选 $w/$v（与 action 字符串里的兵刃占位符一致）。
 * 若传入 `wielded`（来自 query_temp("weapon") / wield），优先用持兵名称。
 */
export function weaponDisplayForSkill(
  skillId: string,
  wielded?: WeaponDisplay | null,
): WeaponDisplay {
  if (wielded) {
    return wielded
  }
  if (skillId === 'unarmed') {
    return { weapon: '双拳', verbWeapon: '拳' }
  }
  if (/-sword$/.test(skillId) || skillId === 'sword') {
    return { weapon: '长剑', verbWeapon: '剑' }
  }
  if (/blade|dao|刀/.test(skillId)) {
    return { weapon: '长刀', verbWeapon: '刀' }
  }
  /** 打狗棒法等：id 为 *-stick，LPC 里不是 *staff 子串 */
  if (/-stick$/.test(skillId)) {
    return { weapon: '长棍', verbWeapon: '棍' }
  }
  if (/staff|gun|棍|枪|spear/.test(skillId)) {
    return { weapon: '长棍', verbWeapon: '棍' }
  }
  return { weapon: '长剑', verbWeapon: '剑' }
}

export type PlayerAttackHitResult = {
  dmg: number
  damageType: string
  narrative: string
  limb: string
  /** 有 skills.json action 表时为 true */
  fromSkillActionTable: boolean
}

/**
 * 单次普攻：优先走该武功的 action 表（与 COMBAT_D 随机招式一致）；
 * 无表时回退为泛用叙述 + `inferDefaultDamageTypeForSkill`（基本剑法→刺伤等）。
 * perform 多段（如杀人如麻）可对同一 skillId 多次调用以复用行为。
 */
export function resolvePlayerAttackHit(input: {
  catalog: SkillsPayload | null
  skillId: string
  skillLevel: number
  combatExp: number
  victimName: string
  /** 持兵时覆盖 $w/$v；徒手时通常不传，由 weaponDisplayForSkill(unarmed) 决定 */
  weaponDisplay?: WeaponDisplay | null
}): PlayerAttackHitResult {
  const { catalog, skillId, skillLevel, combatExp, victimName, weaponDisplay } =
    input
  const limb = pickLimb()
  const rows = getSkillActionRows(catalog, skillId)
  if (rows && rows.length > 0) {
    const row = pickUnlockedAction(rows, skillLevel)
    const dmg = rollDamageFromAction(row.damage, skillLevel)
    const damageType = row.damage_type ?? '伤害'
    const w = weaponDisplayForSkill(skillId, weaponDisplay)
    let narrative = substituteMudCombatPlaceholders(row.action, {
      attacker: '你',
      victim: victimName,
      weapon: w.weapon,
      verbWeapon: w.verbWeapon,
      limb,
    })
    /** 无内嵌 ANSI 的 action（多数 .c 未写 HIG 等）→ 与 combatd 高亮一致的一层 HIG */
    if (!narrative.includes(ESC)) {
      narrative = `${HIG}${narrative}${NOR}`
    }
    return {
      dmg,
      damageType,
      narrative,
      limb,
      fromSkillActionTable: true,
    }
  }
  const skillName = getSkillDisplayName(catalog, skillId)
  const dmg = Math.max(
    1,
    Math.floor(skillLevel * 2.8) +
      Math.floor(combatExp / 60_000) +
      randInt(6, 28),
  )
  let narrative = `你一招「${skillName}」出手，打向${victimName}的${limb}。`
  if (!narrative.includes(ESC)) {
    narrative = `${HIG}${narrative}${NOR}`
  }
  return {
    dmg,
    damageType: inferDefaultDamageTypeForSkill(catalog, skillId),
    narrative,
    limb,
    fromSkillActionTable: false,
  }
}

/** 木人桩反击叙述（$N=桩 $n=玩家） */
const DUMMY_NORMAL_ATTACK_TEMPLATES = [
  '$N木臂一横，朝$n的$l扫来。',
  '$N猛然前撞，顶向$n的$l。',
  '$N桩身一转，一记闷响撞在$n的$l上。',
  '$N不闪不避，直直捣向$n的$l。',
  '$N借势回弹，重重磕在$n的$l。',
]

const NPC_COUNTER_TEMPLATES = [
  '$N一掌拍向$n的$l。',
  '$N进步抢攻，拳脚扫向$n的$l。',
  '$N一招递出，直取$n的$l。',
  '$N身形一晃，攻向$n的$l。',
  '$N不闪不避，直取$n的$l。',
]

/**
 * 对手反击的一行叙述（木人桩为桩身/木臂；NPC 为拳脚）。
 */
export function rollOpponentCounterNarrative(
  limb: string,
  opponentDisplayName: string,
  dummyStyle: boolean,
): string {
  if (dummyStyle) {
    const t =
      DUMMY_NORMAL_ATTACK_TEMPLATES[
        randInt(0, DUMMY_NORMAL_ATTACK_TEMPLATES.length - 1)
      ] ?? DUMMY_NORMAL_ATTACK_TEMPLATES[0]!
    return substituteMudCombatPlaceholders(t, {
      attacker: '木人桩',
      victim: '你',
      weapon: '木臂',
      verbWeapon: '木臂',
      limb,
    })
  }
  const t =
    NPC_COUNTER_TEMPLATES[
      randInt(0, NPC_COUNTER_TEMPLATES.length - 1)
    ] ?? NPC_COUNTER_TEMPLATES[0]!
  return substituteMudCombatPlaceholders(t, {
    attacker: opponentDisplayName,
    victim: '你',
    weapon: '拳脚',
    verbWeapon: '拳脚',
    limb,
  })
}

export function rollDummyNormalDamage(): number {
  return randInt(18, 48)
}

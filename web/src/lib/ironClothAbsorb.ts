/**
 * 铁布衫 / iron-cloth 被动护甲吸收 —— 对齐 combatd.c `inflict_damage` 第 868–902 行。
 *
 *   absorb_vic =
 *       query_skill("iron-cloth", 1) / 2           // 基本铁布衫等级
 *     + query_skill(mapped_ic) * ic_effect / 200    // enable 到的高级硬功
 *     + query_temp("apply/iron-cloth")              // buff（如冰纨天障）
 *
 * 95% 触发率（random(100) > 5）。
 * 若吸收后伤害 ≤ 0，按 `bounce_ratio` 反弹多余量（POC 简化为扣对手血）。
 */

import { HIG, NOR } from '@/lib/mudAnsi'
import { randInt } from '@/lib/rand'
import { substituteMudCombatPlaceholders } from '@/lib/skillCombat'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerSkillBook } from '@/types/player'

function readNumericAttr(
  catalog: SkillsPayload | null,
  skillId: string,
  key: string,
  fallback: number,
): number {
  const raw = catalog?.skills?.[skillId]
  if (!raw || typeof raw !== 'object') return fallback
  const attrs = (raw as { attributes?: Record<string, unknown> }).attributes
  const v = attrs?.[key]
  return typeof v === 'number' ? v : fallback
}

function pickAbsorbMsg(
  catalog: SkillsPayload | null,
  skillId: string,
): string | null {
  const raw = catalog?.skills?.[skillId]
  if (!raw || typeof raw !== 'object') return null
  const attrs = (raw as { attributes?: Record<string, unknown> }).attributes
  const msgs = attrs?.['absorb_msg']
  if (!Array.isArray(msgs) || msgs.length === 0) return null
  const picked = msgs[randInt(0, msgs.length - 1)]
  return typeof picked === 'string' ? picked.replace(/\n+$/, '') : null
}

/**
 * 纯数值：铁布衫吸收量（也用于 score 护甲展示）。
 * `applyIronCloth` 对应 query_temp("apply/iron-cloth")，来自冰纨天障等 buff。
 */
export function computeIronClothAbsorb(
  catalog: SkillsPayload | null,
  skillBook: PlayerSkillBook,
  applyIronCloth = 0,
): number {
  const icLevel = skillBook.levels['iron-cloth'] ?? 0
  if (icLevel <= 0 && applyIronCloth <= 0) return 0

  let total = Math.floor(icLevel / 2) + applyIronCloth

  const mappedId = skillBook.enableMap['iron-cloth']
  if (mappedId) {
    const mappedLv = skillBook.levels[mappedId] ?? 0
    const icEffect = readNumericAttr(catalog, mappedId, 'ic_effect', 100)
    total += Math.floor((mappedLv * icEffect) / 200)
  }
  return total
}

export type IronClothResult = {
  finalDmg: number
  absorbed: number
  bounceDmg: number
  absorbLine: string | null
}

/**
 * 在受击时应用铁布衫吸收。
 * `oppName`：攻击方名称，用于 absorb_msg 的 $N 替换。
 */
export function applyIronClothDefense(input: {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  incomingDamage: number
  oppName: string
  applyIronCloth?: number
}): IronClothResult {
  const { catalog, skillBook, incomingDamage, oppName, applyIronCloth = 0 } = input

  const absorbVic = computeIronClothAbsorb(catalog, skillBook, applyIronCloth)
  if (absorbVic <= 0) {
    return { finalDmg: incomingDamage, absorbed: 0, bounceDmg: 0, absorbLine: null }
  }

  if (randInt(0, 99) <= 4) {
    return { finalDmg: incomingDamage, absorbed: 0, bounceDmg: 0, absorbLine: null }
  }

  const effectiveSkillId = skillBook.enableMap['iron-cloth'] ?? 'iron-cloth'
  let absorbLine = pickAbsorbMsg(catalog, effectiveSkillId)
  if (absorbLine) {
    absorbLine = substituteMudCombatPlaceholders(absorbLine, {
      attacker: oppName,
      victim: '你',
      weapon: '',
      verbWeapon: '',
      limb: '',
    })
    absorbLine = `${HIG}${absorbLine}${NOR}`
  }

  const afterAbsorb = incomingDamage - absorbVic
  if (afterAbsorb <= 0) {
    const bounceRatio = readNumericAttr(catalog, effectiveSkillId, 'bounce_ratio', 0)
    const bounceDmg = bounceRatio > 0 ? Math.floor((bounceRatio * -afterAbsorb) / 100) : 0
    return {
      finalDmg: 0,
      absorbed: incomingDamage,
      bounceDmg: Math.max(0, bounceDmg),
      absorbLine,
    }
  }

  return { finalDmg: afterAbsorb, absorbed: absorbVic, bounceDmg: 0, absorbLine }
}

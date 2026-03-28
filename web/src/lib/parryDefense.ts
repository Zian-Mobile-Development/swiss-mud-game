/**
 * 隔挡（parry）— 对齐 original/std/skill.c `query_parry_msg` 与 combatd `parry_attack`：
 * - 判定：`random(pp+ap) < pp`（与原版一致，成功则本击不伤血）
 * - 文案：由防御方当前 map 的招架武功 `parry_skill` 取句，见 `query_parry_msg(attacker_weapon)`
 */

import { ESC, HIG, NOR } from '@/lib/mudAnsi'
import { randInt } from '@/lib/rand'
import { approxSkillPower } from '@/lib/combatFormulas'
import { substituteMudCombatPlaceholders } from '@/lib/skillCombat'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

function filterStringTemplates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
}

/**
 * 与 std/skill.c `query_parry_msg(weapon)` 一致：`weapon` 为**攻击方**兵器；
 * 有兵则优先 `parry_msg`，否则或为空时用 `unarmed_parry_msg`。
 */
export function pickParryMessageTemplate(
  catalog: SkillsPayload | null,
  parrySkillId: string,
  attackerHasWeapon: boolean,
): string | null {
  const raw = catalog?.skills?.[parrySkillId]
  const attr =
    raw && typeof raw === 'object' && 'attributes' in raw
      ? (raw as { attributes?: unknown }).attributes
      : undefined
  const attrMap =
    attr && typeof attr === 'object'
      ? (attr as Record<string, unknown>)
      : undefined
  if (!attrMap) return null
  let pool: string[] = []
  if (attackerHasWeapon) {
    pool = filterStringTemplates(attrMap.parry_msg)
  }
  if (pool.length === 0) {
    pool = filterStringTemplates(attrMap.unarmed_parry_msg)
  }
  if (pool.length === 0) return null
  return pool[randInt(0, pool.length - 1)] ?? null
}

export function rollParryNegatesHit(ap: number, pp: number): boolean {
  const sum = ap + pp
  if (sum <= 0) return false
  return Math.floor(Math.random() * sum) < pp
}

export function computeOpponentCounterAp(
  player: PlayerMudStats,
  dummyStyle: boolean,
): number {
  const atkLv = dummyStyle ? 72 : 90
  return approxSkillPower(player.level, player.combat_exp, atkLv)
}

export function computePlayerParryPp(input: {
  player: PlayerMudStats
  skillBook: PlayerSkillBook
  /** 对齐 combatd：受击方 busy 时 pp×2/5 */
  victimBusy: boolean
}): { parrySkillId: string; pp: number } {
  const parrySkillId = input.skillBook.enableMap['parry'] ?? 'parry'
  const parryLv = input.skillBook.levels[parrySkillId] ?? 0
  let pp = approxSkillPower(
    input.player.level,
    input.player.combat_exp,
    parryLv,
  )
  if (input.victimBusy) {
    pp = Math.max(1, Math.floor((pp * 2) / 5))
  }
  return { parrySkillId, pp }
}

export function formatParryLine(
  template: string,
  oppName: string,
  limb: string,
  opponentWeapon: { weapon: string; verbWeapon: string },
): string {
  let s = substituteMudCombatPlaceholders(template, {
    attacker: oppName,
    victim: '你',
    weapon: opponentWeapon.weapon,
    verbWeapon: opponentWeapon.verbWeapon,
    limb,
  })
  if (!s.includes(ESC)) {
    s = `${HIG}${s}${NOR}`
  }
  return s.replace(/\n+$/, '')
}

export function opponentWeaponDisplayForParry(dummyStyle: boolean): {
  weapon: string
  verbWeapon: string
} {
  if (dummyStyle) {
    return { weapon: '木臂', verbWeapon: '木臂' }
  }
  return { weapon: '双掌', verbWeapon: '掌' }
}

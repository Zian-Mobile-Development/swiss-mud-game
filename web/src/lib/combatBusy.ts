/**
 * Busy 机制 — 对齐 original/adm/daemons/combatd.c 核心效果（本地 POC 简化）：
 *
 * - do_attack：攻击方 is_busy() 则无法出手（见 combatd / combatd_good）
 * - dodge_attack：受方 busy → dp 削弱（人形 dp×2/5，野兽另计）— 此处用伤害乘数近似
 * - parry_attack：受方 busy → pp×2/5
 * - 受方 busy：不可反击（counter attack）
 * - do_busy_attack：判定是否进入 busy（本实现用「若干回合对手无法反击」+ 易伤近似）
 * - perform 后常见 start_busy：用 playerBusyRounds 表示接下来若干「交锋」无法出招
 */

import type { CombatState, DummyFighting } from '@/types/combat'

/** 受方 busy 时更易被打实：对齐 dp/pp 乘 2/5 的量级 */
export const BUSY_VICTIM_DAMAGE_MULT = 1.22

/** 战报逐行出现（与 GameShell 交锋循环一致） */
export const COMBAT_LINE_DELAY_MS = 160
/** 与 GameShell 中自动交锋节奏一致；对手仍处于 busy 时拉长间隔，便于感知「对方自顾不暇」 */
export const COMBAT_ROUND_GAP_MS = 900
export const COMBAT_OPPONENT_BUSY_EXTRA_GAP_MS = 520
/** 你方出手播完 → 对方还击开始前（一来一回的节奏心） */
export const COMBAT_TURN_BREAK_MS = 420

export function applyBusyVictimDamageBonus(dmg: number, opponentBusyAtRoundStart: number): number {
  if (opponentBusyAtRoundStart <= 0 || dmg <= 0) return dmg
  return Math.max(1, Math.floor(dmg * BUSY_VICTIM_DAMAGE_MULT))
}

export function isPlayerCombatBusy(combat: CombatState): boolean {
  if (combat.status !== 'fighting') return false
  return ((combat as DummyFighting).playerBusyRounds ?? 0) > 0
}

/** 本回合结算后的 combat；若对手仍有 busy 回合，则下一击前多停一拍 */
export function roundGapMsAfterExchange(combat: CombatState): number {
  if (combat.status !== 'fighting') return COMBAT_ROUND_GAP_MS
  const c = combat as DummyFighting
  if ((c.opponentBusyRounds ?? 0) > 0) {
    return COMBAT_ROUND_GAP_MS + COMBAT_OPPONENT_BUSY_EXTRA_GAP_MS
  }
  return COMBAT_ROUND_GAP_MS
}

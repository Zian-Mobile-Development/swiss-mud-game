import type { PlayerMudStats } from '@/types/player'

function pad5(n: number): string {
  const s = String(Math.trunc(n))
  return s.length >= 5 ? s : ' '.repeat(5 - s.length) + s
}

/** Same as original hp.c / driver: floor(eff × 100 / max). */
export function pctEffOfMax(eff: number, max: number): number {
  if (max <= 0) return 100
  return Math.floor((eff * 100) / max)
}

/**
 * Text lines matching original/cmds/usr/hp.c layout (no ANSI color).
 * Percent in parentheses is eff_* × 100 / max_* (same as the driver).
 */
export function formatHpLines(my: PlayerMudStats): string[] {
  const foodPct =
    my.max_food > 0 ? Math.floor((my.food * 100) / my.max_food) : 0
  const waterPct =
    my.max_water > 0 ? Math.floor((my.water * 100) / my.max_water) : 0
  const potentialFree = my.potential - my.learned_points

  const line1 =
    ` 【精力】${pad5(my.gin)}/ ${pad5(my.eff_gin)} (${pctEffOfMax(my.eff_gin, my.max_gin)}%)` +
    `    【食物】 ${String(foodPct).padStart(3)}%`
  const line2 =
    ` 【气血】${pad5(my.kee)}/ ${pad5(my.eff_kee)} (${pctEffOfMax(my.eff_kee, my.max_kee)}%)` +
    `    【饮水】 ${String(waterPct).padStart(3)}%`
  const line3 =
    ` 【心神】${pad5(my.sen)}/ ${pad5(my.eff_sen)} (${pctEffOfMax(my.eff_sen, my.max_sen)}%)` +
    `    【评价】 ${my.score}`
  const line4 =
    ` 【灵力】${pad5(my.atman)}/ ${pad5(my.max_atman)} (${pad5(my.atman_factor)})` +
    `    【杀气】 ${my.bellicosity}`
  const line5 =
    ` 【内力】${pad5(my.force)}/ ${pad5(my.max_force)} (${pad5(my.force_factor)})` +
    `    【潜能】 ${potentialFree}`
  const line6 =
    ` 【法力】${pad5(my.mana)}/ ${pad5(my.max_mana)} (${pad5(my.mana_factor)})` +
    `    【等级】 Ｌ${my.level} （${my.levelSubTenth}.${my.levelSubOne}％）`

  return [line1, line2, line3, line4, line5, line6]
}

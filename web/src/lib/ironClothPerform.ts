/**
 * 铁布衫类特技 —— 自我增益 buff，非攻击招式。
 *
 * 冰纨天障 (bingwantianzhang)：apply/iron-cloth buff，叠加到铁布衫吸收公式。
 *   - 需 spring-water >= 50，force >= 100
 *   - buff 值 = spring-water_level / 2
 *   - 战斗中使用后 2 回合 busy
 *
 * 映月流辉 (yingyueliuhui)：镜像残影，受击 50% 概率免伤，共 3~5 层。
 *   - 需 spring-water >= 120，hanmei-force >= 200，且 force channel enable hanmei-force
 *   - 禁止在战斗中使用
 *   - 需 force >= 150
 */

import { HIC, HIG, HIY, NOR, WHT } from '@/lib/mudAnsi'
import type { LogLine } from '@/types/logLine'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'
import type { CombatState } from '@/types/combat'

export type IronClothPerformResult = {
  ok: boolean
  lines: LogLine[]
  nextPlayer?: PlayerMudStats
  /** 战斗中冰纨天障给 2 回合 busy */
  grantPlayerBusyRounds?: number
}

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

/**
 * 判断 perform 是否属于铁布衫类自我 buff（不走战斗攻击流程）。
 */
export function isIronClothBuffPerform(
  performId: string,
): boolean {
  return performId === 'bingwantianzhang' || performId === 'yingyueliuhui'
}

export function executeIronClothPerform(input: {
  performId: string
  player: PlayerMudStats
  skillBook: PlayerSkillBook
  combat: CombatState
}): IronClothPerformResult {
  const { performId } = input
  if (performId === 'bingwantianzhang') {
    return executeBingwantianzhang(input)
  }
  if (performId === 'yingyueliuhui') {
    return executeYingyueliuhui(input)
  }
  return { ok: false, lines: [L('未知的铁布衫特技。')] }
}

function executeBingwantianzhang(input: {
  player: PlayerMudStats
  skillBook: PlayerSkillBook
  combat: CombatState
}): IronClothPerformResult {
  const { player, skillBook, combat } = input
  const swLevel = skillBook.levels['spring-water'] ?? 0

  if (swLevel < 50) {
    return { ok: false, lines: [L('冰纨天障需要50级的春水罗衫！')] }
  }
  if ((player.applyIronCloth ?? 0) > 0 || (player.mirrorImageCharges ?? 0) > 0) {
    return { ok: false, lines: [L('你已经在施展类似的护体神功了。')] }
  }
  if (player.force < 100) {
    return { ok: false, lines: [L('使用冰纨天障需100点的内力。')] }
  }

  const buffValue = Math.floor(swLevel / 2)
  const nextPlayer: PlayerMudStats = {
    ...player,
    force: player.force - 100,
    applyIronCloth: buffValue,
  }

  const lines: LogLine[] = [
    L(
      `${HIY}你凝眉低首，运起『冰纨天障』，身上衣衫如春水涟波，无风自动。${NOR}`,
      'perform',
    ),
    L(
      `${HIG}似乎有一层离合的微光淡淡笼上你周围．．．${NOR}`,
      'perform',
    ),
    L(`春水罗衫·冰纨天障生效（护甲 +${buffValue}），内力 -100。`),
  ]

  const inCombat = combat.status === 'fighting'
  return {
    ok: true,
    lines,
    nextPlayer,
    grantPlayerBusyRounds: inCombat ? 2 : undefined,
  }
}

function executeYingyueliuhui(input: {
  player: PlayerMudStats
  skillBook: PlayerSkillBook
  combat: CombatState
}): IronClothPerformResult {
  const { player, skillBook, combat } = input

  if (combat.status === 'fighting') {
    return { ok: false, lines: [L('映月流辉无法在战斗中使用。')] }
  }

  const swLevel = skillBook.levels['spring-water'] ?? 0
  const hmLevel = skillBook.levels['hanmei-force'] ?? 0

  if (swLevel < 120 || hmLevel < 200) {
    return {
      ok: false,
      lines: [L('映月流辉需要120级的春水罗衫和200级的寒梅心法！')],
    }
  }
  if (skillBook.enableMap['force'] !== 'hanmei-force') {
    return {
      ok: false,
      lines: [L('映月流辉唯有配合寒梅心法才有效。（需 enable force hanmei-force）')],
    }
  }
  if ((player.applyIronCloth ?? 0) > 0 || (player.mirrorImageCharges ?? 0) > 0) {
    return { ok: false, lines: [L('你已经在施展类似的护体神功了。')] }
  }
  if (player.force < 150) {
    return { ok: false, lines: [L('映月流辉需要150点的内力。')] }
  }

  let num = 3 + Math.floor((swLevel - 100) / 10)
  if (num > 5) num = 5

  const nextPlayer: PlayerMudStats = {
    ...player,
    force: player.force - 150,
    mirrorImageCharges: num,
  }

  const lines: LogLine[] = [
    L(
      `${HIC}你凝眉低首，运起『映月流辉』，身上衣衫如月映星河，银波摇曳。${NOR}`,
      'perform',
    ),
    L(
      `${WHT}波光中你的身影似乎化作了数个，淡淡地飘动．．．${NOR}`,
      'perform',
    ),
    L(`春水罗衫·映月流辉生效（残影 ${num} 层），内力 -150。`),
  ]

  return { ok: true, lines, nextPlayer }
}

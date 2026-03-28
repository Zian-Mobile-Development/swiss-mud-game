/**
 * 金虹步法 · 苍龙乍现
 * - `daemon/class/assassin/jinhong-steps/canglongzhaxian.c`
 * - `doc/help/menpai/jinqian.txt`：80 级起；100/150/220 与忙乱相关；165 级左右可随机重创
 */
import type { PerformRoundResolution } from '@/lib/combat/performRoundTypes'
import { HIR, NOR, RED, WHT } from '@/lib/mudAnsi'
import { randInt } from '@/lib/rand'
import type { LogLine } from '@/types/logLine'

function L(text: string, kind: LogLine['kind'] = 'perform'): LogLine {
  return { text, kind }
}

function rollWoundCrit(): boolean {
  return randInt(0, 200) > 197
}

function computePerformKickDamage(skillLevel: number, combatExp: number): number {
  const base =
    Math.floor(skillLevel * 4.2) +
    Math.floor(combatExp / 40_000) +
    randInt(45, 125)
  return Math.max(1, Math.floor(base * 1.48))
}

function rollDoBusyAttack(skillLevel: number): boolean {
  if (skillLevel < 100) return false
  const p = Math.min(0.88, 0.12 + skillLevel / 380)
  return Math.random() < p
}

function opponentBusyRoundsIfHit(skillLevel: number): number {
  if (skillLevel >= 220) return 3
  if (skillLevel >= 150) return 2
  return 1
}

const baseFlags = {
  skipDummyCounter: false,
  chanzijueFailPenalty: false,
  suppressGenericPlayerBusyHint: true,
} as const

export function resolveCanglongzhaxianPerform(input: {
  skillLevel: number
  opponentName: string
  opponentCurrentHp: number
  opponentBusyRoundsStart: number
  combatExp: number
}): PerformRoundResolution {
  const {
    skillLevel,
    opponentName,
    opponentCurrentHp,
    opponentBusyRoundsStart,
    combatExp,
  } = input

  const lines: LogLine[] = [
    L(
      `${HIR}你脚下一转，突然身形飞起，双脚如矫龙般腾空一卷，猛地向${opponentName}踢出！${NOR}`,
      'perform',
    ),
  ]

  let dmg = 0
  let damageType = '踢伤'

  const woundCrit =
    skillLevel > 164 && rollWoundCrit() && opponentCurrentHp > 1

  if (woundCrit) {
    dmg = Math.max(1, Math.floor(opponentCurrentHp / 2))
    damageType = '重创'
    lines.push(
      L(
        `${RED}\n${opponentName}${RED}一声惨叫，被你踢得狂喷鲜血。${NOR}\n`,
        'perform',
      ),
    )
  } else {
    dmg = computePerformKickDamage(skillLevel, combatExp)
    lines.push(
      L(
        `（腿劲如龙，直取${opponentName}中路，造成踢伤。）`,
        'status',
      ),
    )
  }

  lines.push(
    L(
      '（你腾空出腿，劲力未尽，两回合内难以连续全力抢攻。）',
      'status',
    ),
  )

  let grantOpp = 0
  if (opponentBusyRoundsStart <= 0 && rollDoBusyAttack(skillLevel)) {
    grantOpp = opponentBusyRoundsIfHit(skillLevel)
    lines.push(
      L(
        `${WHT}你大吼一声，身子在半空，双腿左右仰展，像风车一般，急施而起，凌厉的腿风扫过，${opponentName}${WHT}胸闷气滞，真气逆转！${NOR}`,
        'perform',
      ),
    )
    lines.push(
      L(
        `（${opponentName}陷入忙乱，约 ${grantOpp} 回合难以全力还击。）`,
        'status',
      ),
    )
  }

  return {
    ...baseFlags,
    lines,
    dmgToDummy: dmg,
    damageType,
    grantOpponentBusyRounds: grantOpp,
    grantPlayerBusyRounds: 2,
  }
}

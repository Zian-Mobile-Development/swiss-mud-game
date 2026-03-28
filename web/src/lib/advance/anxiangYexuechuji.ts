/**
 * 暗香浮影 · 夜雪初积 —— `daemon/class/huashan/anxiang-steps/yexuechuji.c`
 * 成功：对手 force_busy(3)；失败：自身 perform_busy(2)。
 */
import type { PerformRoundResolution } from '@/lib/combat/performRoundTypes'
import { HIG, HIW, NOR, WHT, YEL } from '@/lib/mudAnsi'
import type { LogLine } from '@/types/logLine'

function L(text: string, kind: LogLine['kind'] = 'perform'): LogLine {
  return { text, kind }
}

function rand01(): number {
  return Math.random()
}

function rollBusyAttackSuccess(skillLevel: number): boolean {
  const p = Math.min(0.9, 0.38 + skillLevel / 260)
  return rand01() < p
}

const baseFlags = {
  skipDummyCounter: false,
  chanzijueFailPenalty: false,
  suppressGenericPlayerBusyHint: true,
} as const

export function resolveYexuechujiPerform(input: {
  skillLevel: number
  opponentName: string
  opponentBusyRoundsStart: number
}): PerformRoundResolution {
  const { skillLevel, opponentName, opponentBusyRoundsStart } = input

  if (opponentBusyRoundsStart > 0) {
    return {
      ...baseFlags,
      lines: [L(`${opponentName}已经手忙脚乱了！`, 'perform')],
      dmgToDummy: 0,
      damageType: '瘀伤',
      grantOpponentBusyRounds: 0,
      grantPlayerBusyRounds: 0,
    }
  }

  const lines: LogLine[] = [
    L(
      `${WHT}你的身影忽然变得朦胧不定，似乎化作了一缕淡淡的白雾。${NOR}`,
      'perform',
    ),
    L(
      `${WHT}如夜雪在寒梅间飘落，雪花舞动之间，有冷冷的幽香浮动。${NOR}`,
      'perform',
    ),
  ]

  const ok = rollBusyAttackSuccess(skillLevel)

  if (ok) {
    lines.push(
      L(
        `${HIW}\n${opponentName}${HIW}觉得身法越来越滞塞，好似陷入迷茫的雾雪中。${NOR}`,
        'perform',
      ),
    )
    lines.push(
      L(
        `${HIG}在缕缕暗香中，${opponentName}${HIG}不禁有些痴迷起来。${NOR}`,
        'perform',
      ),
    )
    lines.push(
      L(`（${opponentName}陷入忙乱，约三回合难以全力还击。）`, 'status'),
    )
    return {
      ...baseFlags,
      lines,
      dmgToDummy: 0,
      damageType: '瘀伤',
      grantOpponentBusyRounds: 3,
      grantPlayerBusyRounds: 0,
    }
  }

  lines.push(
    L(
      `${YEL}\n${opponentName}${YEL}守心归一，不为你的身法所惑。一步踏出，正是你的空门！${NOR}`,
      'perform',
    ),
  )
  lines.push(L('（你气息一窒，两回合内难以连贯出招。）', 'status'))
  return {
    ...baseFlags,
    lines,
    dmgToDummy: 0,
    damageType: '瘀伤',
    grantOpponentBusyRounds: 0,
    grantPlayerBusyRounds: 2,
  }
}

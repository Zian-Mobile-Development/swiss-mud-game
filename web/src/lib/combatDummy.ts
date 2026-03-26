import { getSkillDisplayName } from '@/lib/skillCatalog'
import { performDamageMultiplier } from '@/lib/combatPerformEffects'
import {
  resolveTaijiPerform,
  type TaijiPerformResolution,
} from '@/lib/taijiPerform'
import {
  getSkillActionRows,
  pickLimb,
  pickUnlockedAction,
  rollDamageFromAction,
  rollDummyNormalDamage,
  rollDummyNormalAttackNarrative,
  substituteMudCombatPlaceholders,
} from '@/lib/skillCombat'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { CombatState } from '@/types/combat'
import { resolveSharenRumaExchange } from '@/lib/sharenrumaCombat'
import type { LogLine } from '@/types/logLine'
import type { SkillsPayload } from '@/types/mud'
import {
  damageCtxDummyAttacksPlayer,
  damageCtxPlayerAttacksDummy,
  damageMsg,
  reportStatusLine,
  snapshotFromDummyHp,
  snapshotFromPlayer,
} from '@/lib/combatMsgs'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

export const DUMMY_ID = 'dummy'
export const DUMMY_MAX_HP = 10_000
export const DUMMY_NAME = '木人桩'

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function pickAttackSkill(book: PlayerSkillBook): { id: string; level: number } {
  const swordId = book.enableMap['sword']
  if (swordId && (book.levels[swordId] ?? 0) > 0) {
    return { id: swordId, level: book.levels[swordId] ?? 0 }
  }
  return { id: 'unarmed', level: book.levels['unarmed'] ?? 0 }
}

function clampPlayerHp(p: PlayerMudStats): PlayerMudStats {
  const eff = Math.max(0, Math.min(p.eff_kee, p.max_kee))
  const kee = Math.min(p.kee, eff)
  return { ...p, eff_kee: eff, kee }
}

function computePerformStrikeDamage(
  skillLevel: number,
  combatExp: number,
  entry: SkillPerformEntry,
): { dmg: number; damageType: string } {
  const mult = performDamageMultiplier(entry.id)
  const base =
    Math.floor(skillLevel * 4.2) +
    Math.floor(combatExp / 40_000) +
    randInt(45, 125)
  const dmg = Math.max(1, Math.floor(base * mult))
  return { dmg, damageType: '刺伤' }
}

export type DummyRoundResult = {
  player: PlayerMudStats
  combat: CombatState
  lines: LogLine[]
}

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

export type DummyFighting = Extract<CombatState, { status: 'fighting' }>

export type PerformContext = { skillId: string; entry: SkillPerformEntry }

/**
 * 单次交锋：你出手 → 木人桩未倒则反击。可选 perform 特技回合。
 */
export function resolveOneExchange(input: {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  combat: DummyFighting
  perform?: PerformContext | null
  /** 用于杀人如麻 timer/sharen 等 */
  nowMs?: number
}): DummyRoundResult {
  const { catalog, skillBook, player, combat: nextCombat, perform } = input
  const nowMs = input.nowMs ?? Date.now()

  if (perform?.entry.id === 'sharenruma') {
    return resolveSharenRumaExchange({
      catalog,
      skillBook,
      player,
      combat: nextCombat,
      perform,
      nowMs,
    })
  }

  const lines: LogLine[] = []

  const limb = pickLimb()
  const weapon = '长剑'
  const verbWeapon = '剑'

  let dmg: number
  let damageType = '伤害'
  let skipDummyCounter = false
  let chanzijueFailPenalty = false
  let taijiRound: TaijiPerformResolution | null = null

  if (perform) {
    const skLv = skillBook.levels[perform.skillId] ?? 0
    if (perform.skillId === 'taiji-sword') {
      taijiRound = resolveTaijiPerform({
        entry: perform.entry,
        skillLevel: skLv,
        combatExp: player.combat_exp,
        opponentName: DUMMY_NAME,
      })
    }

    if (taijiRound) {
      for (const line of taijiRound.lines) {
        lines.push(line)
      }
      dmg = taijiRound.dmgToDummy
      damageType = taijiRound.damageType
      skipDummyCounter = taijiRound.skipDummyCounter
      chanzijueFailPenalty = taijiRound.chanzijueFailPenalty
    } else {
      const label = perform.entry.name ?? perform.entry.id
      const strike = computePerformStrikeDamage(
        skLv,
        player.combat_exp,
        perform.entry,
      )
      dmg = strike.dmg
      damageType = strike.damageType
      lines.push(L(`你凝神运力，使出「${label}」！`, 'perform'))
    }
  } else {
    const skill = pickAttackSkill(skillBook)
    const actionRows = getSkillActionRows(catalog, skill.id)

    if (actionRows && actionRows.length > 0) {
      const row = pickUnlockedAction(actionRows, skill.level)
      dmg = rollDamageFromAction(row.damage, skill.level)
      damageType = row.damage_type ?? '伤害'
      const narr = substituteMudCombatPlaceholders(row.action, {
        attacker: '你',
        victim: DUMMY_NAME,
        weapon,
        verbWeapon,
        limb,
      })
      lines.push(L(narr))
    } else {
      const skillName = getSkillDisplayName(catalog, skill.id)
      dmg = Math.max(
        1,
        Math.floor(skill.level * 2.8) +
          Math.floor(player.combat_exp / 60_000) +
          randInt(6, 28),
      )
      damageType = '瘀伤'
      lines.push(
        L(`你一招「${skillName}」出手，打向${DUMMY_NAME}的${limb}。`),
      )
    }
  }

  const dummyHpAfterPlayer = nextCombat.opponentHp - dmg
  const dmgLineKind: LogLine['kind'] = perform ? 'perform' : 'default'
  if (dmg > 0) {
    lines.push(L(`对${DUMMY_NAME}造成了 ${dmg} 点${damageType}。`, dmgLineKind))
    lines.push(
      L(
        damageMsg(dmg, damageType, damageCtxPlayerAttacksDummy(limb)),
        'default',
      ),
    )
  }
  lines.push(
    L(
      reportStatusLine(
        DUMMY_NAME,
        snapshotFromDummyHp(dummyHpAfterPlayer, nextCombat.opponentMaxHp),
      ),
      'status',
    ),
  )
  let nextPlayer = { ...player }

  if (dummyHpAfterPlayer <= 0) {
    lines.push(L(`${DUMMY_NAME}被打得木屑纷飞，桩身晃了晃，轰然倒地。`))
    lines.push(L('你收功而立。'))
    const bonus = randInt(15, 45)
    nextPlayer = {
      ...nextPlayer,
      combat_exp: nextPlayer.combat_exp + bonus,
    }
    lines.push(L(`战斗经验 +${bonus}。`))
    return {
      player: nextPlayer,
      combat: { status: 'idle' },
      lines,
    }
  }

  let mul = nextCombat.dummyCounterMul ?? 1
  let hitsLeft = nextCombat.dummyCounterHitsLeft ?? 0

  if (
    taijiRound?.counterHitsLeft != null &&
    taijiRound.counterMul != null
  ) {
    mul = taijiRound.counterMul
    hitsLeft = taijiRound.counterHitsLeft
  }

  if (skipDummyCounter) {
    return {
      player: nextPlayer,
      combat: buildFightingState(
        nextCombat,
        dummyHpAfterPlayer,
        mul,
        hitsLeft,
      ),
      lines,
    }
  }

  let counterDmg = rollDummyNormalDamage()
  if (chanzijueFailPenalty) {
    counterDmg = Math.max(1, Math.floor(counterDmg * 1.48))
    lines.push(
      L('你缠敌不成，反露破绽，木人桩的反击格外沉重。', 'perform'),
    )
  }
  if (hitsLeft > 0) {
    counterDmg = Math.max(1, Math.floor(counterDmg * mul))
    hitsLeft -= 1
    if (hitsLeft <= 0) {
      mul = 1
      hitsLeft = 0
    }
  }

  const counterLimb = pickLimb()
  lines.push(L(rollDummyNormalAttackNarrative(counterLimb)))
  lines.push(L(`你受到了 ${counterDmg} 点瘀伤。`))
  lines.push(
    L(
      damageMsg(counterDmg, '瘀伤', damageCtxDummyAttacksPlayer(counterLimb)),
      'default',
    ),
  )

  const newEff = Math.max(0, nextPlayer.eff_kee - counterDmg)
  nextPlayer = clampPlayerHp({
    ...nextPlayer,
    eff_kee: newEff,
    kee: Math.min(nextPlayer.kee, newEff),
  })

  lines.push(
    L(reportStatusLine('你', snapshotFromPlayer(nextPlayer)), 'status'),
  )

  if (nextPlayer.eff_kee <= 0) {
    const recover = Math.max(1, Math.floor(nextPlayer.max_kee * 0.35))
    lines.push(L('你气血耗尽，眼前一黑……'))
    lines.push(L('片刻后你悠悠醒转，气血稍复。'))
    nextPlayer = clampPlayerHp({
      ...nextPlayer,
      eff_kee: recover,
      kee: Math.min(recover, nextPlayer.kee),
    })
    return {
      player: nextPlayer,
      combat: { status: 'idle' },
      lines,
    }
  }

  return {
    player: nextPlayer,
    combat: buildFightingState(
      nextCombat,
      dummyHpAfterPlayer,
      mul,
      hitsLeft,
    ),
    lines,
  }
}

function buildFightingState(
  prev: DummyFighting,
  opponentHp: number,
  mul: number,
  hitsLeft: number,
): DummyFighting {
  const base: DummyFighting = {
    status: 'fighting',
    opponentId: DUMMY_ID,
    opponentHp,
    opponentMaxHp: prev.opponentMaxHp,
  }
  if (hitsLeft > 0) {
    base.dummyCounterMul = mul
    base.dummyCounterHitsLeft = hitsLeft
  }
  return base
}

export function haltDummyCombat(): LogLine[] {
  return [L('你纵身退开，收功而立。')]
}

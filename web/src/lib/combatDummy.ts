import { dagouStickHitObExtraLines } from '@/lib/advance/dagouStickRuntime'
import { resolveDagouPerform, DAGOU_STICK_SKILL_ID } from '@/lib/advance/dagouStick'
import {
  resolveTaijiPerform,
  TAIJI_SWORD_SKILL_ID,
  type TaijiPerformResolution,
} from '@/lib/advance/taijiSword'
import { tryAdvancePerformFullExchange } from '@/lib/advance/registry'
import { performDamageMultiplier } from '@/lib/combatPerformEffects'
import {
  pickLimb,
  resolvePlayerAttackHit,
  rollDummyNormalDamage,
  rollOpponentCounterNarrative,
} from '@/lib/skillCombat'
import {
  getWeaponDisplayForCombat,
  getWieldedEnableChannel,
  type PlayerWeaponState,
  resolveCombatWeaponDisplay,
} from '@/lib/weaponEquipment'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { DummyFighting, DummyRoundResult } from '@/types/combat'
import type { LogLine } from '@/types/logLine'
import type { SkillsPayload } from '@/types/mud'
import {
  damageCtxOpponentAttacksPlayer,
  damageCtxPlayerAttacksOpponent,
  damageMsg,
  reportStatusLine,
  snapshotFromDummyHp,
  snapshotFromPlayer,
} from '@/lib/combatMsgs'
import {
  applyKeeDamage,
  clampPlayerHp,
  isPlayerHpDefeated,
} from '@/lib/playerKeeDamage'
import { applyBusyVictimDamageBonus } from '@/lib/combatBusy'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

export const DUMMY_ID = 'dummy'
export const DUMMY_MAX_HP = 10_000
export const DUMMY_NAME = '木人桩'

/** POC：与木人桩同档的 NPC 目标气血 */
export const NPC_DEFAULT_MAX_HP = 10_000

function opponentNameFromCombat(c: DummyFighting): string {
  if (c.opponentName != null && c.opponentName.trim() !== '') {
    return c.opponentName
  }
  if (c.opponentId === DUMMY_ID) return DUMMY_NAME
  const seg = c.opponentId.split('/').filter(Boolean).pop()
  return seg ?? DUMMY_NAME
}

function defeatOpponentLine(c: DummyFighting, name: string): string {
  if (c.opponentId === DUMMY_ID) {
    return `${name}被打得木屑纷飞，桩身晃了晃，轰然倒地。`
  }
  return `${name}不支倒地，再难起身。`
}

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function pickAttackSkill(
  book: PlayerSkillBook,
  weaponState: PlayerWeaponState,
): { id: string; level: number } {
  /** 与原版一致：未 wield 兵刃时以拳脚出手（query_temp("weapon") 为空） */
  if (!getWeaponDisplayForCombat(weaponState)) {
    return { id: 'unarmed', level: book.levels['unarmed'] ?? 0 }
  }
  const ch = getWieldedEnableChannel(weaponState)
  if (ch === 'unarmed') {
    return { id: 'unarmed', level: book.levels['unarmed'] ?? 0 }
  }
  /** 长剑 → 只用 sword 通道 enable；棍棒 → 只用 staff 通道 enable */
  const mapped = book.enableMap[ch]
  if (mapped && (book.levels[mapped] ?? 0) > 0) {
    return { id: mapped, level: book.levels[mapped] ?? 0 }
  }
  const basicLv = book.levels[ch] ?? 0
  if (basicLv > 0) {
    return { id: ch, level: basicLv }
  }
  return { id: 'unarmed', level: book.levels['unarmed'] ?? 0 }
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

export type { DummyFighting, DummyRoundResult } from '@/types/combat'

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

export type PerformContext = { skillId: string; entry: SkillPerformEntry }

/**
 * 单次交锋：你出手 → 木人桩未倒则反击。可选 perform 特技回合。
 * busy：对齐 combatd — 玩家 busy 时本回合无法出手；对手 busy 时易伤且不可反击（若干回合）。
 */
export function resolveOneExchange(input: {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  combat: DummyFighting
  perform?: PerformContext | null
  /** 用于杀人如麻 timer/sharen 等 */
  nowMs?: number
  /** 对应 wield / unwield；徒手时普攻为拳脚 */
  weaponState: PlayerWeaponState
}): DummyRoundResult {
  const { catalog, skillBook, player, combat: nextCombat, perform } = input
  const weaponState = input.weaponState
  const nowMs = input.nowMs ?? Date.now()
  const oppName = opponentNameFromCombat(nextCombat)
  const dummyStyle = nextCombat.opponentId === DUMMY_ID

  const playerBusyStart = nextCombat.playerBusyRounds ?? 0
  if (playerBusyStart > 0) {
    return resolveExchangePlayerBusy({
      catalog,
      skillBook,
      player,
      combat: nextCombat,
      oppName,
      dummyStyle,
    })
  }

  const oppBusyStart = nextCombat.opponentBusyRounds ?? 0

  if (perform) {
    const wDisp = resolveCombatWeaponDisplay(weaponState, perform.skillId)
    const full = tryAdvancePerformFullExchange({
      catalog,
      skillBook,
      player,
      combat: nextCombat,
      perform,
      nowMs,
      weaponDisplay: wDisp,
    })
    if (full) return full
  }

  const attackLines: LogLine[] = []
  const counterLines: LogLine[] = []

  let limb = pickLimb()

  let dmg: number
  let damageType = '伤害'
  let skipDummyCounter = false
  let chanzijueFailPenalty = false
  let grantOpponentBusy = 0
  let advancePerformRound: TaijiPerformResolution | null = null

  if (perform) {
    const skLv = skillBook.levels[perform.skillId] ?? 0
    const wDisp = resolveCombatWeaponDisplay(weaponState, perform.skillId)
    if (perform.skillId === TAIJI_SWORD_SKILL_ID) {
      advancePerformRound = resolveTaijiPerform({
        entry: perform.entry,
        skillLevel: skLv,
        combatExp: player.combat_exp,
        opponentName: oppName,
        weaponDisplay: wDisp,
      })
    } else if (perform.skillId === DAGOU_STICK_SKILL_ID) {
      advancePerformRound = resolveDagouPerform({
        entry: perform.entry,
        skillLevel: skLv,
        combatExp: player.combat_exp,
        opponentName: oppName,
        weaponDisplay: wDisp,
      })
    }

    if (advancePerformRound) {
      for (const line of advancePerformRound.lines) {
        attackLines.push(line)
      }
      dmg = advancePerformRound.dmgToDummy
      damageType = advancePerformRound.damageType
      skipDummyCounter = advancePerformRound.skipDummyCounter
      chanzijueFailPenalty = advancePerformRound.chanzijueFailPenalty
      if (advancePerformRound.grantOpponentBusyRounds) {
        grantOpponentBusy += advancePerformRound.grantOpponentBusyRounds
      }
    } else {
      const label = perform.entry.name ?? perform.entry.id
      const strike = computePerformStrikeDamage(
        skLv,
        player.combat_exp,
        perform.entry,
      )
      dmg = strike.dmg
      damageType = strike.damageType
      attackLines.push(L(`你凝神运力，使出「${label}」！`, 'perform'))
    }
  } else {
    const skill = pickAttackSkill(skillBook, weaponState)
    const wForHit = resolveCombatWeaponDisplay(weaponState, skill.id)
    const hit = resolvePlayerAttackHit({
      catalog,
      skillId: skill.id,
      skillLevel: skill.level,
      combatExp: player.combat_exp,
      victimName: oppName,
      weaponDisplay: wForHit,
    })
    dmg = hit.dmg
    damageType = hit.damageType
    limb = hit.limb
    attackLines.push(L(hit.narrative))
    const dagouExtra = dagouStickHitObExtraLines(
      {
        skillId: skill.id,
        skillLevel: skill.level,
        opponentName: oppName,
        victimWasBusy: oppBusyStart > 0,
        damageDealt: dmg,
        weaponDisplay: wForHit,
      },
      catalog,
    )
    for (const line of dagouExtra.lines) {
      attackLines.push(line)
    }
    if (dagouExtra.grantOpponentBusyFromChan) {
      grantOpponentBusy += 1
    }
  }

  let grantPlayerBusy = 0
  if (advancePerformRound) {
    grantPlayerBusy += advancePerformRound.grantPlayerBusyRounds ?? 0
  } else if (perform) {
    grantPlayerBusy = 1
  }

  if (oppBusyStart > 0 && dmg > 0) {
    dmg = applyBusyVictimDamageBonus(dmg, oppBusyStart)
    attackLines.push(L(`（${oppName}身形窒滞，闪避不灵。）`, 'status'))
  }

  const dummyHpAfterPlayer = nextCombat.opponentHp - dmg
  const dmgLineKind: LogLine['kind'] = perform ? 'perform' : 'default'
  if (dmg > 0) {
    attackLines.push(L(`对${oppName}造成了 ${dmg} 点${damageType}。`, dmgLineKind))
    attackLines.push(
      L(
        damageMsg(dmg, damageType, damageCtxPlayerAttacksOpponent(limb, oppName)),
        'default',
      ),
    )
  }
  attackLines.push(
    L(
      reportStatusLine(
        oppName,
        snapshotFromDummyHp(dummyHpAfterPlayer, nextCombat.opponentMaxHp),
      ),
      'status',
    ),
  )
  if (grantPlayerBusy > 0) {
    attackLines.push(
      L('（你招式未尽，气息未匀，下一式须臾方能递出。）', 'status'),
    )
  }
  let nextPlayer = { ...player }

  if (dummyHpAfterPlayer <= 0) {
    attackLines.push(L(defeatOpponentLine(nextCombat, oppName)))
    attackLines.push(L('你收功而立。'))
    const bonus = randInt(15, 45)
    nextPlayer = {
      ...nextPlayer,
      combat_exp: nextPlayer.combat_exp + bonus,
    }
    attackLines.push(L(`战斗经验 +${bonus}。`))
    return {
      player: nextPlayer,
      combat: { status: 'idle' },
      attackLines,
      counterLines,
    }
  }

  let mul = nextCombat.dummyCounterMul ?? 1
  let hitsLeft = nextCombat.dummyCounterHitsLeft ?? 0

  if (
    advancePerformRound?.counterHitsLeft != null &&
    advancePerformRound.counterMul != null
  ) {
    mul = advancePerformRound.counterMul
    hitsLeft = advancePerformRound.counterHitsLeft
  }

  let skipCounter = skipDummyCounter
  if (!skipCounter && oppBusyStart > 0) {
    skipCounter = true
  }

  let nextOppBusy = oppBusyStart
  if (skipCounter && oppBusyStart > 0) {
    nextOppBusy -= 1
  }
  nextOppBusy += grantOpponentBusy

  const nextPlayerBusy =
    (nextCombat.playerBusyRounds ?? 0) + grantPlayerBusy

  if (skipCounter) {
    if (oppBusyStart > 0 && !skipDummyCounter) {
      counterLines.push(L(`（${oppName}自顾不暇，无法反击。）`, 'status'))
    }
    return {
      player: nextPlayer,
      combat: buildFightingState(
        nextCombat,
        dummyHpAfterPlayer,
        mul,
        hitsLeft,
        nextPlayerBusy,
        nextOppBusy,
      ),
      attackLines,
      counterLines,
    }
  }

  let counterDmg = rollDummyNormalDamage()
  if (chanzijueFailPenalty) {
    counterDmg = Math.max(1, Math.floor(counterDmg * 1.48))
    counterLines.push(
      L(`你缠敌不成，反露破绽，${oppName}的反击格外沉重。`, 'perform'),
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
  counterLines.push(L(rollOpponentCounterNarrative(counterLimb, oppName, dummyStyle)))
  counterLines.push(L(`你受到了 ${counterDmg} 点瘀伤。`))
  counterLines.push(
    L(
      damageMsg(
        counterDmg,
        '瘀伤',
        damageCtxOpponentAttacksPlayer(counterLimb, oppName, dummyStyle),
      ),
      'default',
    ),
  )

  nextPlayer = applyKeeDamage(nextPlayer, counterDmg, '瘀伤')

  counterLines.push(
    L(reportStatusLine('你', snapshotFromPlayer(nextPlayer)), 'status'),
  )

  if (isPlayerHpDefeated(nextPlayer)) {
    const recover = Math.max(1, Math.floor(nextPlayer.max_kee * 0.35))
    counterLines.push(L('你气血耗尽，眼前一黑……'))
    counterLines.push(L('片刻后你悠悠醒转，气血稍复。'))
    nextPlayer = clampPlayerHp({
      ...nextPlayer,
      eff_kee: recover,
      kee: Math.min(recover, nextPlayer.kee),
    })
    return {
      player: nextPlayer,
      combat: { status: 'idle' },
      attackLines,
      counterLines,
    }
  }

  return {
    player: nextPlayer,
    combat: buildFightingState(
      nextCombat,
      dummyHpAfterPlayer,
      mul,
      hitsLeft,
      nextPlayerBusy,
      nextOppBusy,
    ),
    attackLines,
    counterLines,
  }
}

function buildFightingState(
  prev: DummyFighting,
  opponentHp: number,
  mul: number,
  hitsLeft: number,
  nextPlayerBusy: number,
  nextOpponentBusy: number,
): DummyFighting {
  const base: DummyFighting = {
    status: 'fighting',
    opponentId: prev.opponentId,
    opponentHp,
    opponentMaxHp: prev.opponentMaxHp,
  }
  if (prev.opponentName != null) base.opponentName = prev.opponentName
  if (hitsLeft > 0) {
    base.dummyCounterMul = mul
    base.dummyCounterHitsLeft = hitsLeft
  }
  if (nextPlayerBusy > 0) base.playerBusyRounds = nextPlayerBusy
  if (nextOpponentBusy > 0) base.opponentBusyRounds = nextOpponentBusy
  return base
}

/** 对齐 combatd：攻击方 busy 时无法出手，仅对手可能反击 */
function resolveExchangePlayerBusy(input: {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  combat: DummyFighting
  oppName: string
  dummyStyle: boolean
}): DummyRoundResult {
  const { player, combat, oppName, dummyStyle } = input
  const attackLines: LogLine[] = [
    L('你正忙着应战，旧力未消、新力难继，一时无法出手。', 'status'),
  ]
  const counterLines: LogLine[] = []
  const nextPb = Math.max(0, (combat.playerBusyRounds ?? 0) - 1)
  let nextOppBusy = combat.opponentBusyRounds ?? 0
  let nextPlayer = { ...player }

  let skipCounter = false
  if (nextOppBusy > 0) {
    skipCounter = true
    nextOppBusy -= 1
  }

  let mul = combat.dummyCounterMul ?? 1
  let hitsLeft = combat.dummyCounterHitsLeft ?? 0

  if (skipCounter) {
    counterLines.push(L(`（${oppName}亦在忙乱之中，未能趁隙反击。）`, 'status'))
    return {
      player: nextPlayer,
      combat: buildFightingState(
        combat,
        combat.opponentHp,
        mul,
        hitsLeft,
        nextPb,
        nextOppBusy,
      ),
      attackLines,
      counterLines,
    }
  }

  let counterDmg = rollDummyNormalDamage()
  if (hitsLeft > 0) {
    counterDmg = Math.max(1, Math.floor(counterDmg * mul))
    hitsLeft -= 1
    if (hitsLeft <= 0) {
      mul = 1
      hitsLeft = 0
    }
  }

  const counterLimb = pickLimb()
  counterLines.push(L(rollOpponentCounterNarrative(counterLimb, oppName, dummyStyle)))
  counterLines.push(L(`你受到了 ${counterDmg} 点瘀伤。`))
  counterLines.push(
    L(
      damageMsg(
        counterDmg,
        '瘀伤',
        damageCtxOpponentAttacksPlayer(counterLimb, oppName, dummyStyle),
      ),
      'default',
    ),
  )

  nextPlayer = applyKeeDamage(nextPlayer, counterDmg, '瘀伤')
  counterLines.push(
    L(reportStatusLine('你', snapshotFromPlayer(nextPlayer)), 'status'),
  )

  if (isPlayerHpDefeated(nextPlayer)) {
    const recover = Math.max(1, Math.floor(nextPlayer.max_kee * 0.35))
    counterLines.push(L('你气血耗尽，眼前一黑……'))
    counterLines.push(L('片刻后你悠悠醒转，气血稍复。'))
    nextPlayer = clampPlayerHp({
      ...nextPlayer,
      eff_kee: recover,
      kee: Math.min(recover, nextPlayer.kee),
    })
    return {
      player: nextPlayer,
      combat: { status: 'idle' },
      attackLines,
      counterLines,
    }
  }

  return {
    player: nextPlayer,
    combat: buildFightingState(
      combat,
      combat.opponentHp,
      mul,
      hitsLeft,
      nextPb,
      nextOppBusy,
    ),
    attackLines,
    counterLines,
  }
}

export function haltDummyCombat(): LogLine[] {
  return [L('你纵身退开，收功而立。')]
}

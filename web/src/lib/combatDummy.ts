import '@/lib/combat/registerPerformResolvers'
import { dagouStickHitObExtraLines } from '@/lib/advance/dagouStickRuntime'
import { tryAdvancePerformFullExchange } from '@/lib/advance/registry'
import { tryPerformRound } from '@/lib/combat/performRoundRegistry'
import type { PerformRoundResolution } from '@/lib/combat/performRoundTypes'
import { performDamageMultiplier } from '@/lib/combatFormulas'
import { tryQingfengHanmeiSecondaryDamage } from '@/lib/qingfengHanmei'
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
import { randInt } from '@/lib/rand'
import {
  computeOpponentCounterAp,
  computePlayerParryPp,
  formatParryLine,
  opponentWeaponDisplayForParry,
  pickParryMessageTemplate,
  rollParryNegatesHit,
} from '@/lib/parryDefense'
import { applyIronClothDefense } from '@/lib/ironClothAbsorb'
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

/**
 * 对手反击：对齐 combatd `parry_attack`，成功则只出招架句、不伤血。
 * 攻击方持械与否见 `pickParryMessageTemplate`（POC 反击暂一律按无兵）。
 */
function resolveOpponentCounterHitOrParry(input: {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  oppName: string
  dummyStyle: boolean
  /** 受击方 busy 时 pp×2/5 */
  victimBusy: boolean
  counterDmg: number
  counterLimb: string
  /** 持械攻击 → parry_msg；否则 unarmed_parry_msg */
  opponentAttackerHasWeapon: boolean
}): {
  parried: boolean
  lines: LogLine[]
  dmg: number
  bounceDmg: number
  /** 映月流辉消耗一层后的残影数（undefined = 未触发） */
  mirrorImageChargesAfter?: number
} {
  const {
    catalog,
    skillBook,
    player,
    oppName,
    dummyStyle,
    victimBusy,
    counterDmg,
    counterLimb,
    opponentAttackerHasWeapon,
  } = input
  const ap = computeOpponentCounterAp(player, dummyStyle)
  const { parrySkillId, pp } = computePlayerParryPp({
    player,
    skillBook,
    victimBusy,
  })
  const tpl = pickParryMessageTemplate(
    catalog,
    parrySkillId,
    opponentAttackerHasWeapon,
  )
  if (tpl && rollParryNegatesHit(ap, pp)) {
    const w = opponentWeaponDisplayForParry(dummyStyle)
    return {
      parried: true,
      lines: [
        L(formatParryLine(tpl, oppName, counterLimb, w), 'default'),
      ],
      dmg: 0,
      bounceDmg: 0,
    }
  }

  const mirrorCharges = player.mirrorImageCharges ?? 0
  if (mirrorCharges > 0 && randInt(0, 1) === 0) {
    const remaining = mirrorCharges - 1
    const lines: LogLine[] = [
      L(rollOpponentCounterNarrative(counterLimb, oppName, dummyStyle)),
      L(`你的残影闪烁，化解了${oppName}的攻击！（残影剩余 ${remaining} 层）`, 'perform'),
    ]
    return {
      parried: false,
      lines,
      dmg: 0,
      bounceDmg: 0,
      mirrorImageChargesAfter: remaining,
    }
  }

  const ic = applyIronClothDefense({
    catalog,
    skillBook,
    incomingDamage: counterDmg,
    oppName,
    applyIronCloth: player.applyIronCloth,
  })
  const actualDmg = ic.finalDmg
  const lines: LogLine[] = [
    L(rollOpponentCounterNarrative(counterLimb, oppName, dummyStyle)),
  ]
  if (ic.absorbLine) {
    lines.push(L(ic.absorbLine, 'default'))
  }
  if (ic.absorbed > 0 && actualDmg > 0) {
    lines.push(L(`铁布衫吸收了 ${ic.absorbed} 点伤害。`))
  } else if (ic.absorbed > 0 && actualDmg <= 0) {
    lines.push(L(`铁布衫完全化解了攻击！`))
  }
  if (actualDmg > 0) {
    lines.push(L(`你受到了 ${actualDmg} 点瘀伤。`))
    lines.push(
      L(
        damageMsg(
          actualDmg,
          '瘀伤',
          damageCtxOpponentAttacksPlayer(counterLimb, oppName, dummyStyle),
        ),
        'default',
      ),
    )
  }
  if (ic.bounceDmg > 0) {
    lines.push(L(`${oppName}被铁布衫反震，受到 ${ic.bounceDmg} 点反弹伤害！`))
  }
  return { parried: false, lines, dmg: actualDmg, bounceDmg: ic.bounceDmg }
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
  let scriptedPerform: PerformRoundResolution | null = null

  if (perform) {
    const skLv = skillBook.levels[perform.skillId] ?? 0
    const wDisp = resolveCombatWeaponDisplay(weaponState, perform.skillId)
    scriptedPerform = tryPerformRound({
      catalog,
      skillBook,
      player,
      combat: nextCombat,
      perform,
      weaponState,
      nowMs,
      opponentName: oppName,
      opponentBusyRoundsStart: oppBusyStart,
      skillLevel: skLv,
      weaponDisplay: wDisp,
    })

    if (scriptedPerform) {
      for (const line of scriptedPerform.lines) {
        attackLines.push(line)
      }
      dmg = scriptedPerform.dmgToDummy
      damageType = scriptedPerform.damageType
      skipDummyCounter = scriptedPerform.skipDummyCounter
      chanzijueFailPenalty = scriptedPerform.chanzijueFailPenalty
      if (scriptedPerform.grantOpponentBusyRounds) {
        grantOpponentBusy += scriptedPerform.grantOpponentBusyRounds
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
    const qfHm = tryQingfengHanmeiSecondaryDamage({
      skillId: skill.id,
      skillBook,
      player,
      opponentName: oppName,
    })
    if (qfHm) {
      dmg += qfHm.dmg
      /** default：与 HIG 叙述同级，避免 status 灰底衬黄字不明显 */
      attackLines.push(L(qfHm.line, 'default'))
    }
  }

  let grantPlayerBusy = 0
  if (scriptedPerform) {
    grantPlayerBusy += scriptedPerform.grantPlayerBusyRounds ?? 0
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
  if (grantPlayerBusy > 0 && !scriptedPerform?.suppressGenericPlayerBusyHint) {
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
    scriptedPerform?.counterHitsLeft != null &&
    scriptedPerform.counterMul != null
  ) {
    mul = scriptedPerform.counterMul
    hitsLeft = scriptedPerform.counterHitsLeft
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
  const counterHit = resolveOpponentCounterHitOrParry({
    catalog,
    skillBook,
    player,
    oppName,
    dummyStyle,
    victimBusy: false,
    counterDmg,
    counterLimb,
    opponentAttackerHasWeapon: false,
  })
  for (const line of counterHit.lines) counterLines.push(line)
  if (counterHit.mirrorImageChargesAfter != null) {
    nextPlayer = { ...nextPlayer, mirrorImageCharges: counterHit.mirrorImageChargesAfter || undefined }
  }
  if (counterHit.dmg > 0) {
    nextPlayer = applyKeeDamage(nextPlayer, counterHit.dmg, '瘀伤')
  }
  let dummyHpAfterBounce = dummyHpAfterPlayer
  if (counterHit.bounceDmg > 0) {
    dummyHpAfterBounce = Math.max(0, dummyHpAfterBounce - counterHit.bounceDmg)
  }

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

  if (dummyHpAfterBounce <= 0) {
    counterLines.push(L(defeatOpponentLine(nextCombat, oppName)))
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
      dummyHpAfterBounce,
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
  const counterHitBusy = resolveOpponentCounterHitOrParry({
    catalog: input.catalog,
    skillBook: input.skillBook,
    player,
    oppName,
    dummyStyle,
    victimBusy: true,
    counterDmg,
    counterLimb,
    opponentAttackerHasWeapon: false,
  })
  for (const line of counterHitBusy.lines) counterLines.push(line)
  if (counterHitBusy.mirrorImageChargesAfter != null) {
    nextPlayer = { ...nextPlayer, mirrorImageCharges: counterHitBusy.mirrorImageChargesAfter || undefined }
  }
  if (counterHitBusy.dmg > 0) {
    nextPlayer = applyKeeDamage(nextPlayer, counterHitBusy.dmg, '瘀伤')
  }
  let oppHpAfterBounce = combat.opponentHp
  if (counterHitBusy.bounceDmg > 0) {
    oppHpAfterBounce = Math.max(0, oppHpAfterBounce - counterHitBusy.bounceDmg)
  }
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
      oppHpAfterBounce,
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

/**
 * 杀人剑法 advance：杀人如麻（整回合特技）
 * 对应 original/daemon/class/assassin/sharen-sword/sharenruma.c
 */
import {
  damageCtxOpponentAttacksPlayer,
  damageCtxPlayerAttacksOpponent,
  damageMsg,
  reportStatusLine,
  snapshotFromDummyHp,
  snapshotFromPlayer,
} from '@/lib/combatMsgs'
import {
  pickLimb,
  resolvePlayerAttackHit,
  rollDummyNormalDamage,
  rollOpponentCounterNarrative,
} from '@/lib/skillCombat'
import type { DummyFighting, DummyRoundResult } from '@/types/combat'
import type { LogLine } from '@/types/logLine'
import { applyBusyVictimDamageBonus } from '@/lib/combatBusy'
import {
  applyKeeDamage,
  clampPlayerHp,
  isPlayerHpDefeated,
} from '@/lib/playerKeeDamage'
import type { AdvancePerformContext } from './types'
import { DUMMY_ID } from '@/lib/combatDummy'
import { HIR, HIY, NOR } from '@/lib/mudAnsi'

const FALLBACK_NAME = '木人桩'

/** 与 sharenruma.c 中 where[] 一致（>162 时每剑随机穴道名） */
const WHERE = [
  '四白',
  '地仓',
  '大迎',
  '峡车',
  '头维',
  '下关',
  '隐白',
  '太白',
  '商丘',
  '地机',
  '少海',
  '通理',
  '神门',
  '金律',
  '玉液',
  '鱼腰',
  '百劳',
  '百会',
  '灵台',
  '膻中',
  '命门',
] as const

const COOLDOWN_MS = 20_000
const HIGH_DAMAGE_ROLL_CHANCE = 3

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

function chineseSwordIndex(i: number): string {
  const d = ['一', '二', '三', '四', '五', '六', '七']
  return d[i - 1] ?? String(i)
}

function buildFightingState(
  prev: DummyFighting,
  opponentHp: number,
  mul: number,
  hitsLeft: number,
  busy?: { playerBusyRounds?: number; opponentBusyRounds?: number },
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
  const pb = busy?.playerBusyRounds ?? prev.playerBusyRounds ?? 0
  const ob = busy?.opponentBusyRounds ?? prev.opponentBusyRounds ?? 0
  if (pb > 0) base.playerBusyRounds = pb
  if (ob > 0) base.opponentBusyRounds = ob
  return base
}

function openingMessage(
  extra: number,
  weaponName: string,
  targetName: string,
): string {
  if (extra <= 162) {
    return `${HIY}\n你${HIY}凶性大发，手中的${weaponName}${HIY}狂风暴雨般地向${targetName}${HIY}卷来! ${NOR}`
  }
  return `${HIY}\n你${HIY}的剑式陡然变得奇诡而狠辣，凌厉的剑光仿佛狂岚中飞卷的砂石，挟\n带着如同夜枭尖鸣般的锐啸之声指向${targetName}${HIY}的诸身要穴！\n ${NOR}`
}

function defeatLine(opponentId: string, name: string): string {
  if (opponentId === DUMMY_ID) {
    return `${name}被打得木屑纷飞，桩身晃了晃，轰然倒地。`
  }
  return `${name}不支倒地，再难起身。`
}

/**
 * 杀人如麻：多段 perform；每段与普攻共用 resolvePlayerAttackHit（sharen-sword action 表）。
 */
export function resolveSharenRumaExchange(
  ctx: AdvancePerformContext,
): DummyRoundResult {
  const { catalog, skillBook, nowMs } = ctx
  let nextCombat = ctx.combat
  let nextPlayer = { ...ctx.player }
  const targetName = ctx.combat.opponentName ?? FALLBACK_NAME
  const dummyStyle = ctx.combat.opponentId === DUMMY_ID
  const weaponName = ctx.weaponDisplay.weapon

  if (
    nextPlayer.sharen_ruma_ready_at != null &&
    nowMs < nextPlayer.sharen_ruma_ready_at
  ) {
    return {
      player: nextPlayer,
      combat: nextCombat,
      attackLines: [L('你的杀气还需过一段时间才能重新聚集起来。', 'meta')],
      counterLines: [],
    }
  }

  const extra = skillBook.levels['sharen-sword'] ?? 0

  let damages: number
  if (extra <= 162) {
    damages = Math.floor(extra / 4)
  } else {
    const high = randInt(0, 99) < HIGH_DAMAGE_ROLL_CHANCE
    damages = high ? Math.floor(extra / 2) : Math.floor(extra / 4)
  }

  let lmt = randInt(3, 7)
  if (extra > 160 && lmt < 5) lmt = 5

  const attackLines: LogLine[] = []
  attackLines.push(L(openingMessage(extra, weaponName, targetName), 'perform'))

  const oppBusyStart = nextCombat.opponentBusyRounds ?? 0
  let hp = nextCombat.opponentHp

  for (let i = 1; i <= lmt && hp > 0; i++) {
    let cry: string
    if (extra <= 162) {
      cry = `${HIR}第${chineseSwordIndex(i)}剑！${NOR}`
    } else {
      const idx = (i - 1) * 3 + randInt(0, 2)
      cry = `${HIR}${WHERE[idx] ?? '要穴'}！${NOR}`
    }

    const hit = resolvePlayerAttackHit({
      catalog,
      skillId: 'sharen-sword',
      skillLevel: extra,
      combatExp: nextPlayer.combat_exp,
      victimName: targetName,
    })
    let hitDmg = Math.max(1, hit.dmg + damages)
    if (oppBusyStart > 0) {
      hitDmg = applyBusyVictimDamageBonus(hitDmg, oppBusyStart)
    }
    hp -= hitDmg
    attackLines.push(L(cry, 'perform'))
    attackLines.push(L(hit.narrative, 'perform'))
    attackLines.push(
      L(
        `对${targetName}造成了 ${hitDmg} 点${hit.damageType}。`,
        'perform',
      ),
    )
    attackLines.push(
      L(
        damageMsg(
          hitDmg,
          hit.damageType,
          damageCtxPlayerAttacksOpponent(hit.limb, targetName),
        ),
        'default',
      ),
    )
  }

  const dummyHpAfterPlayer = Math.max(0, hp)
  nextPlayer = {
    ...nextPlayer,
    sharen_ruma_ready_at: nowMs + COOLDOWN_MS,
  }

  attackLines.push(
    L(
      reportStatusLine(
        targetName,
        snapshotFromDummyHp(dummyHpAfterPlayer, nextCombat.opponentMaxHp),
      ),
      'status',
    ),
  )

  attackLines.push(
    L('（连剑势已尽，你略感滞涩——须臾方能再展如此杀着。）', 'meta'),
  )

  if (oppBusyStart > 0) {
    attackLines.push(L(`（${targetName}身形窒滞，难以招架。）`, 'status'))
  }

  if (dummyHpAfterPlayer <= 0) {
    attackLines.push(L(defeatLine(nextCombat.opponentId, targetName)))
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
      counterLines: [],
    }
  }

  let mul = nextCombat.dummyCounterMul ?? 1
  let hitsLeft = nextCombat.dummyCounterHitsLeft ?? 0

  if (oppBusyStart > 0) {
    return {
      player: nextPlayer,
      combat: buildFightingState(
        nextCombat,
        dummyHpAfterPlayer,
        mul,
        hitsLeft,
        {
          opponentBusyRounds: Math.max(0, oppBusyStart - 1),
        },
      ),
      attackLines,
      counterLines: [L(`（${targetName}自顾不暇，无法反击。）`, 'status')],
    }
  }

  const counterLines: LogLine[] = []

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
  counterLines.push(
    L(rollOpponentCounterNarrative(counterLimb, targetName, dummyStyle)),
  )
  counterLines.push(L(`你受到了 ${counterDmg} 点瘀伤。`))
  counterLines.push(
    L(
      damageMsg(
        counterDmg,
        '瘀伤',
        damageCtxOpponentAttacksPlayer(counterLimb, targetName, dummyStyle),
      ),
      'default',
    ),
  )

  nextPlayer = applyKeeDamage(nextPlayer, counterDmg, '瘀伤')

  counterLines.push(L(reportStatusLine('你', snapshotFromPlayer(nextPlayer)), 'status'))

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
    ),
    attackLines,
    counterLines,
  }
}


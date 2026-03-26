/**
 * 对应 original/daemon/class/assassin/sharen-sword/sharenruma.c
 * perform()：buff → 连续 do_attack(TYPE_PERFORM) → 撤 buff → perform_busy(3) → timer/sharen
 */

import {
  damageCtxDummyAttacksPlayer,
  damageCtxPlayerAttacksDummy,
  damageMsg,
  reportStatusLine,
  snapshotFromDummyHp,
  snapshotFromPlayer,
} from '@/lib/combatMsgs'
import {
  getSkillActionRows,
  pickLimb,
  pickUnlockedAction,
  rollDamageFromAction,
  rollDummyNormalDamage,
  rollDummyNormalAttackNarrative,
} from '@/lib/skillCombat'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { CombatState } from '@/types/combat'
import type { LogLine } from '@/types/logLine'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

const DUMMY_NAME = '木人桩'

type DummyFighting = Extract<CombatState, { status: 'fighting' }>

type SharenRumaRoundResult = {
  player: PlayerMudStats
  combat: CombatState
  lines: LogLine[]
}

type PerformContext = { skillId: string; entry: SkillPerformEntry }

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
/** 对应 3_srrm_add 等，POC 用 3% 出 extra/2 */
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

function clampPlayerHp(p: PlayerMudStats): PlayerMudStats {
  const eff = Math.max(0, Math.min(p.eff_kee, p.max_kee))
  const kee = Math.min(p.kee, eff)
  return { ...p, eff_kee: eff, kee }
}

function buildFightingState(
  prev: DummyFighting,
  opponentHp: number,
  mul: number,
  hitsLeft: number,
): DummyFighting {
  const base: DummyFighting = {
    status: 'fighting',
    opponentId: prev.opponentId,
    opponentHp,
    opponentMaxHp: prev.opponentMaxHp,
  }
  if (hitsLeft > 0) {
    base.dummyCounterMul = mul
    base.dummyCounterHitsLeft = hitsLeft
  }
  return base
}

function openingMessage(extra: number, weaponName: string): string {
  if (extra <= 162) {
    return `你凶性大发，手中的${weaponName}狂风暴雨般地向${DUMMY_NAME}卷来!`
  }
  return `你的剑式陡然变得奇诡而狠辣，凌厉的剑光仿佛狂岚中飞卷的砂石，挟\n带着如同夜枭尖鸣般的锐啸之声指向${DUMMY_NAME}的诸身要穴！`
}

/**
 * 杀人如麻：多段 perform 攻击；原版每段 COMBAT_D->do_attack，此处每段用 action 表滚伤害并加 apply/damage 类加成。
 */
export function resolveSharenRumaExchange(input: {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  combat: DummyFighting
  perform: PerformContext
  nowMs: number
}): SharenRumaRoundResult {
  const { catalog, skillBook, nowMs } = input
  let nextCombat = input.combat
  let nextPlayer = { ...input.player }

  if (
    nextPlayer.sharen_ruma_ready_at != null &&
    nowMs < nextPlayer.sharen_ruma_ready_at
  ) {
    return {
      player: nextPlayer,
      combat: nextCombat,
      lines: [L('你的杀气还需过一段时间才能重新聚集起来。', 'meta')],
    }
  }

  const extra = skillBook.levels['sharen-sword'] ?? 0
  const weaponName = '长剑'

  /** 对应 add_temp apply/damage，持续整段连击 */
  let damages: number
  if (extra <= 162) {
    damages = Math.floor(extra / 4)
  } else {
    const high = randInt(0, 99) < HIGH_DAMAGE_ROLL_CHANCE
    damages = high ? Math.floor(extra / 2) : Math.floor(extra / 4)
  }

  /** random(5)+3 → 3..7；extra>160 且 lmt<5 则 lmt=5；fy41/jq_sharenruma 的 lmt=7 未接任务系统，略 */
  let lmt = randInt(3, 7)
  if (extra > 160 && lmt < 5) lmt = 5

  const lines: LogLine[] = []
  lines.push(L(openingMessage(extra, weaponName), 'perform'))

  const actionRows = getSkillActionRows(catalog, 'sharen-sword')
  let hp = nextCombat.opponentHp

  for (let i = 1; i <= lmt && hp > 0; i++) {
    let cry: string
    if (extra <= 162) {
      cry = `第${chineseSwordIndex(i)}剑！`
    } else {
      const idx = (i - 1) * 3 + randInt(0, 2)
      cry = `${WHERE[idx] ?? '要穴'}！`
    }

    let hitDmg: number
    let damageType = '刺伤'
    if (actionRows && actionRows.length > 0) {
      const row = pickUnlockedAction(actionRows, extra)
      hitDmg = rollDamageFromAction(row.damage, extra)
      damageType = row.damage_type ?? '刺伤'
    } else {
      hitDmg = Math.max(
        1,
        Math.floor(extra * 2.8) +
          Math.floor(nextPlayer.combat_exp / 60_000) +
          randInt(6, 28),
      )
    }
    hitDmg = Math.max(1, hitDmg + damages)
    hp -= hitDmg
    const hitLimb = pickLimb()
    lines.push(L(`${cry}对${DUMMY_NAME}造成了 ${hitDmg} 点${damageType}。`, 'perform'))
    lines.push(
      L(
        damageMsg(hitDmg, damageType, damageCtxPlayerAttacksDummy(hitLimb)),
        'default',
      ),
    )
  }

  const dummyHpAfterPlayer = Math.max(0, hp)
  nextPlayer = {
    ...nextPlayer,
    sharen_ruma_ready_at: nowMs + COOLDOWN_MS,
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

  lines.push(
    L('（连剑势已尽，你略感滞涩——须臾方能再展如此杀着。）', 'meta'),
  )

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

  lines.push(L(reportStatusLine('你', snapshotFromPlayer(nextPlayer)), 'status'))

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

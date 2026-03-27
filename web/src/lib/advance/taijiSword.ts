/**
 * 太极剑法 advance 特技 — 行为对齐 original/daemon/class/wudang/taiji-sword/*.c
 *
 * 与 combatDummy 单回合管线对接：resolveTaijiPerform 返回「本回合出手」的叙述与标志，
 * 反击与倒地仍由 combatDummy 统一处理。
 *
 * - 守字诀：纯防御 buff
 * - 缠/流沙/粘：busy 类
 * - 三才：多段连击
 */
import type { LogLine } from '@/types/logLine'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { WeaponDisplay } from '@/lib/skillCombat'
import {
  CYN,
  HIC,
  HIG,
  HIM,
  HIR,
  HIW,
  HIY,
  NOR,
  WHT,
  YEL,
} from '@/lib/mudAnsi'

export const TAIJI_SWORD_SKILL_ID = 'taiji-sword' as const

/** 对齐 sancai.c style[] + single_perform：msg = HIR + style[i] + NOR */
function sancaiStyleLine(index: number, opponentName: string): string {
  const styles = [
    `${HIW}天地合其德－－${WHT}你${WHT}闪身一剑撇出，人也到了天枢空档，手中利刃直指${opponentName}！${NOR}`,
    `${HIW}日月合其明－－${WHT}你${WHT}脚踩地极位，左手诀一指一引，剑在右手振出一朵剑花刺向${opponentName}。${NOR}`,
    `${HIW}四时合其序－－${WHT}你${WHT}一剑挥出,看似缓慢而平平无奇，剑剑皆虚，又似剑剑皆实。${NOR}`,
    `${HIG}\n鬼神合其吉凶－－${HIM}森森剑影漫天飞舞，忽聚忽分八方游走，疾如迅雷狂泻，分打${opponentName}${HIM}各处要害！\n${NOR}`,
  ]
  return `${HIR}${styles[Math.min(index, styles.length - 1)]}${NOR}`
}

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

export function taijiBusyChipDamage(
  skillLevel: number,
  combatExp: number,
): number {
  const base =
    Math.floor(skillLevel * 4.2) +
    Math.floor(combatExp / 40_000) +
    randInt(20, 70)
  return Math.max(0, Math.floor(base * 0.08))
}

export function shouzijueDefenseParams(skillLevel: number): {
  mul: number
  hits: number
} {
  const hits = Math.min(6, 2 + Math.floor(skillLevel / 50))
  const mul = Math.max(0.28, 0.58 - skillLevel / 650)
  return { mul, hits }
}

type BusyKind = 'chanzijue' | 'liusha' | 'nianzijue'

function busySuccessRoll(kind: BusyKind, skillLevel: number): boolean {
  const bases: Record<BusyKind, number> = {
    chanzijue: 0.62,
    liusha: 0.72,
    nianzijue: 0.66,
  }
  const p = Math.min(0.88, bases[kind] + skillLevel / 900)
  return Math.random() < p
}

function sancaiStrikeCount(skillLevel: number): number {
  if (skillLevel >= 195) return 4
  if (skillLevel >= 185) return 3
  if (skillLevel >= 170) return 3
  if (skillLevel >= 120) return 2
  return 2
}

export type TaijiPerformResolution = {
  lines: LogLine[]
  dmgToDummy: number
  damageType: string
  skipDummyCounter: boolean
  chanzijueFailPenalty: boolean
  counterMul?: number
  counterHitsLeft?: number
  /** 对齐 start_busy：成功 busy 后，对手额外若干回合无法反击（本回合已由 skipDummyCounter 处理） */
  grantOpponentBusyRounds?: number
  /** 对齐 start_busy：施展后自身若干交锋内无法出招（由 combatDummy 写入 playerBusyRounds） */
  grantPlayerBusyRounds?: number
}

export function resolveTaijiPerform(params: {
  entry: SkillPerformEntry
  skillLevel: number
  combatExp: number
  opponentName: string
  /** 与 wield 后手中兵器名一致；徒手时回退为「长剑」叙述 */
  weaponDisplay?: WeaponDisplay | null
}): TaijiPerformResolution | null {
  const { entry, skillLevel, combatExp, opponentName, weaponDisplay } = params
  const bladeName = weaponDisplay?.weapon ?? '长剑'
  const id = entry.id

  if (id === 'shouzijue') {
    const def = shouzijueDefenseParams(skillLevel)
    const lines: LogLine[] = [
      L(
        `${HIC}你使出『守字诀』，凝神专志，剑圈逐渐缩小，将一套太极剑法使得圆转如意，
严密异常的守住门户，竟是无懈可击。\n${NOR}`,
        'perform',
      ),
      L(`（守势：${opponentName}接下来的反击伤害降低。）`, 'perform'),
    ]
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      counterMul: def.mul,
      counterHitsLeft: def.hits,
      grantPlayerBusyRounds: 0,
    }
  }

  if (id === 'chanzijue') {
    const ok = busySuccessRoll('chanzijue', skillLevel)
    const lines: LogLine[] = [
      L(
        `${HIY}你${HIY}展开太极剑法『缠字诀』，剑势圆转如意，划出了一个又一个圈子。\n${NOR}`,
        'perform',
      ),
    ]
    if (ok) {
      const chip = taijiBusyChipDamage(skillLevel, combatExp)
      lines.push(
        L(
          `${HIC}${opponentName}${HIC}被你的剑法所缠，动作慢了下来！\n${NOR}`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: chip,
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
        grantOpponentBusyRounds: 1,
        grantPlayerBusyRounds: 1,
      }
    }
    lines.push(
      L(
        `${HIW}${opponentName}${HIW}险中求胜，${bladeName}从你的剑光圈中攻了进去，金刃相交，剑圈立散！\n${NOR}`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: true,
      grantPlayerBusyRounds: 1,
    }
  }

  if (id === 'liusha') {
    const ok = busySuccessRoll('liusha', skillLevel)
    const lines: LogLine[] = [
      L(
        `${YEL}你${YEL}使出太极剑法中的流沙诀攻向${opponentName}${YEL}，剑势有如千里流沙般连绵不绝，暗含杀机！...\n${NOR}`,
        'perform',
      ),
    ]
    if (ok) {
      lines.push(
        L(
          `${WHT}结果${opponentName}${WHT}被你攻了个措手不及，动作迟滞，如陷沙积！\n\n${NOR}`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: taijiBusyChipDamage(skillLevel, combatExp),
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
        grantOpponentBusyRounds: 1,
        grantPlayerBusyRounds: 1,
      }
    }
    lines.push(
      L(
        `${CYN}可是${opponentName}${CYN}看破了你的企图，避实以待，破去你这式虚招。\n\n${NOR}`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      grantPlayerBusyRounds: 1,
    }
  }

  if (id === 'nianzijue') {
    const ok = busySuccessRoll('nianzijue', skillLevel)
    const lines: LogLine[] = [
      L(
        `${CYN}\n你${CYN}使出太极剑法中的粘字诀，手中的${bladeName}${CYN}东一指，西一划，看似毫无章法，
但每发一招，便似放出一条细丝，缠向${opponentName}${CYN}的手臂。\n${NOR}`,
        'perform',
      ),
    ]
    if (ok) {
      const n = Math.min(
        3,
        Math.max(2, randInt(2, Math.floor(skillLevel / 40) + 2)),
      )
      lines.push(
        L(
          `${WHT}结果${opponentName}${WHT}被你攻了个措手不及！\n\n${NOR}（粘字诀 ${n} 式）`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: taijiBusyChipDamage(skillLevel, combatExp),
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
        grantOpponentBusyRounds: 1,
        grantPlayerBusyRounds: 1,
      }
    }
    lines.push(
      L(
        `${YEL}可是${opponentName}${YEL}看破了你的企图，并没有上当。\n\n${NOR}`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      grantPlayerBusyRounds: 1,
    }
  }

  if (id === 'sancai') {
    const n = sancaiStrikeCount(skillLevel)
    const base =
      Math.floor(skillLevel * 4.2) +
      Math.floor(combatExp / 40_000) +
      randInt(45, 125)
    const per = Math.max(1, Math.floor((base * 1.55) / n))
    const total = per * n
    const lines: LogLine[] = [
      L(
        `${HIR}\n\n你${HIR}突然化作数个人影，忽聚忽分八方游走，竟以一己之力发动了三才剑阵！\n${NOR}`,
        'perform',
      ),
    ]
    for (let i = 0; i < n; i++) {
      lines.push(L(sancaiStyleLine(i, opponentName), 'perform'))
    }
    if (skillLevel < 170) {
      lines.push(
        L(
          '（剑阵火候未足全功：独力发动完整三才在原著需更高太极与易经等级。）',
          'meta',
        ),
      )
    }
    return {
      lines,
      dmgToDummy: total,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      grantPlayerBusyRounds: 2,
    }
  }

  return null
}

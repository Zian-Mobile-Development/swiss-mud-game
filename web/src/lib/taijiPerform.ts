/**
 * 太极剑法特技 — 行为对齐 original/daemon/class/wudang/taiji-sword/*.c
 *
 * - 守字诀 shouzijue.c：纯防御 buff（parryup / 降攻），不对敌造成伤害
 * - 缠字诀 chanzijue.c：do_busy_attack，成功则敌 busy，失败则己 busy
 * - 千里流沙 liusha.c：busy 攻击（流沙诀文案），成功则敌短暂 busy
 * - 粘字诀 nianzijue.c：busy 攻击，成功则敌 busy 数回合
 * - 三才剑阵 sancai.c：多段 TYPE_PERFORM 连击（独力发动为多招连出）
 */
import type { LogLine } from '@/types/logLine'
import type { SkillPerformEntry } from '@/lib/skillPerform'

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

/** 与 computePerformStrikeDamage 同基底，用于 busy 技的轻微擦伤（可选） */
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
  /** 原版 liusha 用 do_busy_attack 参数 400、粘字诀 200，略提高流沙相对成功率 */
  const bases: Record<BusyKind, number> = {
    chanzijue: 0.62,
    liusha: 0.72,
    nianzijue: 0.66,
  }
  const p = Math.min(0.88, bases[kind] + skillLevel / 900)
  return Math.random() < p
}

/** 三才独力：随太极等级增加段数（易经未实装，用 skill 近似） */
function sancaiStrikeCount(skillLevel: number): number {
  if (skillLevel >= 195) return 4
  if (skillLevel >= 185) return 3
  if (skillLevel >= 170) return 3
  if (skillLevel >= 120) return 2
  return 2
}

export type TaijiPerformResolution = {
  lines: LogLine[]
  /** 对木人造成的伤害（守字诀等为 0） */
  dmgToDummy: number
  damageType: string
  /** 成功使木人「busy」则本回合不反击 */
  skipDummyCounter: boolean
  /** 缠字诀失败：对应 .c 中 me->perform_busy(2)，以加重反击近似 */
  chanzijueFailPenalty: boolean
  /** 守字诀：木人接下来若干次反击伤害乘数 */
  counterMul?: number
  counterHitsLeft?: number
}

export function resolveTaijiPerform(params: {
  entry: SkillPerformEntry
  skillLevel: number
  combatExp: number
  opponentName: string
}): TaijiPerformResolution | null {
  const { entry, skillLevel, combatExp, opponentName } = params
  const id = entry.id

  if (id === 'shouzijue') {
    const def = shouzijueDefenseParams(skillLevel)
    const lines: LogLine[] = [
      L(
        '你使出「守字诀」，凝神专志，剑圈逐渐缩小，将一套太极剑法使得圆转如意，严密异常地守住门户，竟是无懈可击。',
        'perform',
      ),
      L(
        '（守势：木人桩接下来的反击伤害降低。）',
        'perform',
      ),
    ]
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      counterMul: def.mul,
      counterHitsLeft: def.hits,
    }
  }

  if (id === 'chanzijue') {
    const ok = busySuccessRoll('chanzijue', skillLevel)
    const lines: LogLine[] = [
      L(
        `你展开太极剑法「缠字诀」，剑势圆转如意，划出了一个又一个圈子。`,
        'perform',
      ),
    ]
    if (ok) {
      const chip = taijiBusyChipDamage(skillLevel, combatExp)
      lines.push(
        L(
          `${opponentName}被你的剑法所缠，动作慢了下来！`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: chip,
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
      }
    }
    lines.push(
      L(
        `${opponentName}险中求胜，从中宫疾进，破开剑圈！`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: true,
    }
  }

  if (id === 'liusha') {
    const ok = busySuccessRoll('liusha', skillLevel)
    const lines: LogLine[] = [
      L(
        `你使出太极剑法中的「千里流沙」，剑势有如千里流沙般连绵不绝，暗含杀机！`,
        'perform',
      ),
    ]
    if (ok) {
      lines.push(
        L(
          `结果${opponentName}被攻了个措手不及，动作迟滞，如陷沙积！`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: taijiBusyChipDamage(skillLevel, combatExp),
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
      }
    }
    lines.push(
      L(
        `可是${opponentName}看破了你的企图，避实以待，破去这式虚招。`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
    }
  }

  if (id === 'nianzijue') {
    const ok = busySuccessRoll('nianzijue', skillLevel)
    const lines: LogLine[] = [
      L(
        `你使出太极剑法中的「粘字诀」，手中长剑东一指、西一划，细丝般的剑意缠向${opponentName}。`,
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
          `结果${opponentName}被攻了个措手不及，一时手忙脚乱！（粘字诀 ${n} 式）`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: taijiBusyChipDamage(skillLevel, combatExp),
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
      }
    }
    lines.push(
      L(
        `可是${opponentName}看破了你的企图，并没有上当。`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: 0,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
    }
  }

  if (id === 'sancai') {
    const n = sancaiStrikeCount(skillLevel)
    const style = [
      '天地合其德——你闪身一剑撇出，人也抢到天枢空档，手中利刃直指要害！',
      '日月合其明——你脚踩地极位，左手诀一指一引，剑在右手振出一朵剑花刺出！',
      '四时合其序——一剑挥出，看似缓慢而平平无奇，剑剑皆虚，又似剑剑皆实。',
      '鬼神合其吉凶——森森剑影漫天飞舞，忽聚忽分八方游走，疾如迅雷狂泻！',
    ]
    const base =
      Math.floor(skillLevel * 4.2) +
      Math.floor(combatExp / 40_000) +
      randInt(45, 125)
    const per = Math.max(1, Math.floor((base * 1.55) / n))
    const total = per * n
    const lines: LogLine[] = [L('你突然化出数道剑影，竟以一己之力发动「三才剑阵」！', 'perform')]
    for (let i = 0; i < n; i++) {
      lines.push(L(style[Math.min(i, style.length - 1)]!, 'perform'))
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
    }
  }

  return null
}

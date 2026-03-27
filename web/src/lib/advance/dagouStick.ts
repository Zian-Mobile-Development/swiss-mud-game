/**
 * 打狗棒法 advance 特技 — 行为对齐 original/daemon/class/beggar/dagou-stick/*.c（木人桩简化）
 *
 * - 绊字诀：busy，成则击倒式伤害并免反击；败则改为一记 perform 伤害
 * - 戳字诀：单记高伤 TYPE_PERFORM
 * - 天下无狗：对敌多段（此处仅木人桩，合为 2～3 段总伤）；ANSI 对齐 tianxiawugou.c（HIR / HIY）
 * - 挑字诀：busy 挑器 / 下盘（无武器木人桩按棒法连攻简化）
 * - 引字诀：劲力牵引，成则重击，败则被化开
 */
import { HIR, HIY, NOR } from '@/lib/mudAnsi'
import {
  pickLimb,
  weaponDisplayForSkill,
  type WeaponDisplay,
} from '@/lib/skillCombat'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { LogLine } from '@/types/logLine'
import type { TaijiPerformResolution } from './taijiSword'

export const DAGOU_STICK_SKILL_ID = 'dagou-stick' as const

function randInt(lo: number, hi: number): number {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

function strikeBase(skillLevel: number, combatExp: number): number {
  return (
    Math.floor(skillLevel * 4.2) +
    Math.floor(combatExp / 40_000) +
    randInt(45, 125)
  )
}

/** 绊/挑类 busy 成功率（对齐 do_busy_attack + can_busy 量级） */
function busyRoll(skillLevel: number, kind: 'ban' | 'tiao'): boolean {
  const base = kind === 'ban' ? 0.56 : 0.5
  const p = Math.min(0.88, base + skillLevel / 850)
  return Math.random() < p
}

export function resolveDagouPerform(params: {
  entry: SkillPerformEntry
  skillLevel: number
  combatExp: number
  opponentName: string
  weaponDisplay?: WeaponDisplay | null
}): TaijiPerformResolution | null {
  const { entry, skillLevel, combatExp, opponentName, weaponDisplay } = params
  const id = entry.id
  const wName = () => weaponDisplayForSkill(DAGOU_STICK_SKILL_ID, weaponDisplay).weapon

  if (id === 'chuozijue') {
    const base = strikeBase(skillLevel, combatExp)
    const dmg = Math.max(1, Math.floor(base * 1.52))
    const lines: LogLine[] = [
      L(
        `你迎面一棒刺去，似神龙夭矫，又似灵蛇盘舞，棒身晃动，似是刺向上盘，却又似向${opponentName}下三路缠打！`,
        'perform',
      ),
    ]
    return {
      lines,
      dmgToDummy: dmg,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      grantPlayerBusyRounds: 1,
    }
  }

  if (id === 'banzijue') {
    const lines: LogLine[] = [
      L(
        `你看准${opponentName}步法破绽，手中兵刃如蜻蜓点水般连续击向${opponentName}下盘。`,
        'perform',
      ),
    ]
    if (busyRoll(skillLevel, 'ban')) {
      const raw =
        Math.floor(combatExp / 25_000) + skillLevel + randInt(0, skillLevel)
      const dmg = Math.max(1, Math.floor(raw * 0.85))
      lines.push(
        L(
          `棒端点在地下轻轻弹起，${opponentName}似一步赶来凑上去一般；棒影「啪」的一声敲在胫骨上！随着长声惨叫，${opponentName}扑通倒地！`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: dmg,
        damageType: '瘀伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
        grantOpponentBusyRounds: 2,
        grantPlayerBusyRounds: 1,
      }
    }
    const fallback = Math.max(1, Math.floor(strikeBase(skillLevel, combatExp) * 1.12))
    lines.push(
      L(
        `眼见${opponentName}迅速变换步法，你只好招式突换，一棍随手挥出！`,
        'perform',
      ),
    )
    return {
      lines,
      dmgToDummy: fallback,
      damageType: '刺伤',
      skipDummyCounter: false,
      chanzijueFailPenalty: false,
      grantPlayerBusyRounds: 1,
    }
  }

  if (id === 'tianxiawugou') {
    const n = skillLevel >= 175 ? 3 : 2
    const base = strikeBase(skillLevel, combatExp) + skillLevel * 2
    const per = Math.max(1, Math.floor((base * 1.38) / n))
    const total = per * n
    const w = wName()
    /** message_vision：HIR … weapon->name() … HIR … NOR（tianxiawugou.c） */
    const openLine = `${HIR}你低喝一声『天下无狗』，内力聚于手中的${w}，${w}${HIR}化成满天棍影，\n昏天黑地盖向周围每一个人！\n${NOR}`
    const lines: LogLine[] = [L(openLine, 'perform')]
    /** do_attack TYPE_PERFORM：HIY$N…$w…$n…$l（同上 .c 循环） */
    for (let i = 0; i < n; i++) {
      const limb = pickLimb()
      const hitLine = `${HIY}你${HIY}手中的${w}${HIY}直取${opponentName}${HIY}的${limb}！！${NOR}`
      lines.push(L(hitLine, 'perform'))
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

  if (id === 'tiaozijue') {
    const lines: LogLine[] = [
      L(
        `你捏个棒诀将棒一转，轻喝一声「起！」，使出「挑字诀」，搭向${opponentName}来势向上挑出。`,
        'perform',
      ),
    ]
    if (busyRoll(skillLevel, 'tiao')) {
      const dmg = Math.max(1, Math.floor(strikeBase(skillLevel, combatExp) * 0.42))
      lines.push(
        L(
          `${opponentName}只感劲力一浮，下盘空门大露，被你棒势圈住，一时难以还击。`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: dmg,
        damageType: '刺伤',
        skipDummyCounter: true,
        chanzijueFailPenalty: false,
        grantOpponentBusyRounds: 1,
        grantPlayerBusyRounds: 1,
      }
    }
    lines.push(
      L(
        `${opponentName}力贯重心，将你棒势荡了开去。`,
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

  if (id === 'yinzijue') {
    const lines: LogLine[] = [
      L(
        `你棒法陡变，使出「引字诀」，三根手指捉住棒腰，将棒儿舞成圆圈，顺势把劲力引向${opponentName}。`,
        'perform',
      ),
    ]
    const success =
      Math.random() < Math.min(0.82, 0.42 + skillLevel / 380)
    if (success) {
      const dmg = Math.max(1, Math.floor(strikeBase(skillLevel, combatExp) * 1.58))
      lines.push(
        L(
          `棒影牵引之下，${opponentName}身不由己，中路洞开，被劲风扫个正着！`,
          'perform',
        ),
      )
      return {
        lines,
        dmgToDummy: dmg,
        damageType: '瘀伤',
        skipDummyCounter: false,
        chanzijueFailPenalty: false,
        grantPlayerBusyRounds: 1,
      }
    }
    lines.push(
      L(`你引劲不成，${opponentName}的守势将这股力道化于无形。`, 'perform'),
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

  return null
}

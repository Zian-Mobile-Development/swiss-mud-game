/**
 * 对应 original/feature/score.c 的 POC 文本输出。
 * 攻防闪数值为简化估算（原版为 COMBAT_D->skill_power + basic_damage/basic_armor），
 * 任务 / 死亡惩罚 / wizard 察看他人等未实现。
 */
import {
  HIC,
  HIG,
  HIR,
  HIY,
  NOR,
  WHT,
  YEL,
} from '@/lib/mudAnsi'
import { getSkillDisplayName, getSkillType } from '@/lib/skillCatalog'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'
import { approxSkillPower } from '@/lib/combatFormulas'
import { computeIronClothAbsorb } from '@/lib/ironClothAbsorb'
import {
  getWieldedEnableChannel,
  type PlayerWeaponState,
} from '@/lib/weaponEquipment'

export type ScoreFormatContext = {
  player: PlayerMudStats
  skillBook: PlayerSkillBook
  catalog: SkillsPayload | null
  weaponState: PlayerWeaponState
}

/** POC：未单独存天赋时，当前值与上限可同调或略浮动 */
const GIFT = { str: 30, agi: 28, con: 29, int: 26, cps: 27, kar: 25 } as const

function displayAttr(gift: number, current: number): string {
  if (current > gift) {
    return `${HIY}${String(current).padStart(3)} /${String(gift).padStart(3)}${NOR}`
  }
  if (current < gift) {
    return `${HIR}${String(current).padStart(3)} /${String(gift).padStart(3)}${NOR}`
  }
  return `${String(current).padStart(3)} /${String(gift).padStart(3)}`
}

/** 对齐 score.c basic_damage 主项量级（略去种族 / quest / curse） */
function approxBasicDamage(me: PlayerMudStats, str: number): number {
  const d1 =
    str <= 130 ? Math.floor((str * str) / 10) : 1690 + (str - 130) * 13
  const d1adj = Math.floor((d1 * 3) / 4)
  const d7 = Math.floor((me.level * 5) / 2)
  const dComb = Math.floor((d1adj + 2 + d7) * 0.75)
  return Math.max(0, dComb)
}

/** 对齐 score.c `basic_armor`：level 基底 + iron-cloth 吸收 */
function approxBasicArmor(
  level: number,
  catalog: SkillsPayload | null,
  skillBook: PlayerSkillBook,
  applyIronCloth: number,
): number {
  const levelBase = Math.max(0, Math.floor(level * 2.2))
  const icAbsorb = computeIronClothAbsorb(catalog, skillBook, applyIronCloth)
  return levelBase + icAbsorb
}

function padName(s: string, w: number): string {
  const t = s.length > w ? s.slice(0, w - 1) + '…' : s
  return t.padEnd(w, ' ')
}

export function formatScoreLines(ctx: ScoreFormatContext): string[] {
  const { player: me, skillBook, catalog, weaponState } = ctx
  const lines: string[] = []

  const border = `${HIC}≡${HIY}------------------------------------------------------${HIC}≡${NOR}`
  lines.push(border)
  lines.push(`   ${HIC}你${NOR}（本地 POC）`)
  lines.push(border)

  const str = 28
  const agi = 26
  const con = 27
  const int = 25
  const cps = 26
  const kar = 24

  let block = ''
  block += ` 【力量】${displayAttr(GIFT.str, str)}\t【民族】${'汉'.padEnd(10)}【杀死人数】 0（0） \n`
  block += ` 【速度】${displayAttr(GIFT.agi, agi)}\t【性别】${'男性'.padEnd(10)}【被杀次数】 0 \n`
  block += ` 【体质】${displayAttr(GIFT.con, con)}\t【年龄】${'二十八'.padEnd(10)}【杀死天骄】 0 \n`
  block += ` 【才智】${displayAttr(GIFT.int, int)}\t【门派】${'无'.padEnd(10)}【ＴＡＳＫ】 0 \n`
  block += ` 【定力】${displayAttr(GIFT.cps, cps)}\t【师父】${'无'.padEnd(10)}【ＴＫ。Ｐ】（0/0） \n`
  block += ` 【运气】${displayAttr(GIFT.kar, kar)}\t【婚姻】${'未婚'.padEnd(10)}【ＱＳＴ。】 0（0）`
  for (const row of block.split('\n')) {
    lines.push(row)
  }

  const wp = getWieldedEnableChannel(weaponState)

  let attackSkillId: string
  if (wp === 'unarmed') {
    attackSkillId = skillBook.enableMap['unarmed'] ?? 'unarmed'
  } else {
    attackSkillId = skillBook.enableMap[wp] ?? wp
  }

  const parrySkillId = skillBook.enableMap['parry'] ?? 'parry'
  const dodgeSkillId = skillBook.enableMap['dodge'] ?? 'dodge'

  const atkLv = skillBook.levels[attackSkillId] ?? 0
  const parryLv = skillBook.levels[parrySkillId] ?? 0
  const dodgeLv = skillBook.levels[dodgeSkillId] ?? 0

  const attackName = getSkillDisplayName(catalog, attackSkillId)
  const parryName = getSkillDisplayName(catalog, parrySkillId)
  const dodgeName = getSkillDisplayName(catalog, dodgeSkillId)

  const attackPts = approxSkillPower(me.level, me.combat_exp, atkLv)
  const parryPts = approxSkillPower(me.level, me.combat_exp, parryLv)
  const dodgePts = approxSkillPower(me.level, me.combat_exp, dodgeLv)
  const magicPts = Math.floor(dodgePts * 0.85 + me.level * 2)

  const kill = approxBasicDamage(me, str)
  const armor = approxBasicArmor(me.level, catalog, skillBook, me.applyIronCloth ?? 0)
  const armorStr = `${armor}+0`

  const parrySkillType = getSkillType(catalog, parrySkillId)
  const parryMatchesWeapon =
    wp === 'unarmed'
      ? parrySkillType === 'unarmed' || parrySkillId === 'unarmed'
      : parrySkillType === wp

  const mappedAttackSkill =
    wp === 'unarmed'
      ? skillBook.enableMap['unarmed']
      : skillBook.enableMap[wp]
  const atkColor = mappedAttackSkill ? HIG : YEL
  const parryColor = parryMatchesWeapon ? HIG : YEL
  const dodgeColor = dodgeSkillId === 'dodge' ? YEL : HIG

  lines.push(
    `${atkColor}\n 【攻击：${padName(attackName, 12)}】 ${String(attackPts + 1).padEnd(14)}${WHT}【杀伤】 ${kill}${NOR}`,
  )
  lines.push(
    `${parryColor} 【招架：${padName(parryName, 12)}】 ${String(parryPts + 1).padEnd(14)}${WHT}【护甲】 ${armorStr}${NOR}`,
  )
  lines.push(
    `${dodgeColor} 【闪躲：${padName(dodgeName, 12)}】 ${String(dodgePts + 1).padEnd(14)}${WHT}【护法】 ${magicPts + 1}${NOR}`,
  )

  lines.push(border)
  return lines
}

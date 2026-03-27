/**
 * 对应 original/daemon/skill/dagou-stick.c 中 hit_ob 的 message_vision。
 * 文本优先来自 map/skills.json `runtimeVision.hit_ob`（extract-skills 从 .c 抽取）；
 * 无数据时回退手写 ANSI。
 */
import { HIR, HIW, NOR } from '@/lib/mudAnsi'
import { ansiTemplateOrNull, getSkillRuntimeVision } from '@/lib/skillRuntimeVision'
import {
  substituteMudCombatPlaceholders,
  weaponDisplayForSkill,
  type WeaponDisplay,
} from '@/lib/skillCombat'
import type { LogLine } from '@/types/logLine'
import type { SkillsPayload } from '@/types/mud'

export const DAGOU_STICK_SKILL_ID = 'dagou-stick' as const

function L(text: string, kind: LogLine['kind'] = 'default'): LogLine {
  return { text, kind }
}

export type DagouHitRuntimeInput = {
  skillId: string
  skillLevel: number
  opponentName: string
  /** 回合开始时对手是否已在忙乱（对齐 !victim->is_busy()） */
  victimWasBusy: boolean
  /** 本击伤害（对齐 damage_bonus 量级；劈字诀等会参考） */
  damageDealt: number
  /** 持兵；与 wield 一致 */
  weaponDisplay?: WeaponDisplay | null
}

function fillDagouTemplate(
  template: string,
  opponentName: string,
  weaponDisplay: WeaponDisplay | null | undefined,
): string {
  const w = weaponDisplayForSkill(DAGOU_STICK_SKILL_ID, weaponDisplay)
  return substituteMudCombatPlaceholders(template, {
    attacker: '你',
    victim: opponentName,
    weapon: w.weapon,
    verbWeapon: w.verbWeapon,
    limb: '胸口',
  })
}

/**
 * 缠字诀 / 劈字诀 额外战报行。原版另需 beggar + huntunforce + begging 等；此处仅等级与随机。
 * `catalog` 有 runtimeVision 时用抽取的 ANSI 串（与 LPC 一致）。
 */
export function dagouStickHitObExtraLines(
  input: DagouHitRuntimeInput,
  catalog: SkillsPayload | null,
): { lines: LogLine[]; grantOpponentBusyFromChan: boolean } {
  if (input.skillId !== DAGOU_STICK_SKILL_ID) {
    return { lines: [], grantOpponentBusyFromChan: false }
  }
  const w = weaponDisplayForSkill(DAGOU_STICK_SKILL_ID, input.weaponDisplay)
    .weapon
  const rv = getSkillRuntimeVision(catalog, DAGOU_STICK_SKILL_ID)
  const chanTemplate = ansiTemplateOrNull(rv?.hit_ob?.[0])
  const piTemplate = ansiTemplateOrNull(rv?.hit_ob?.[1])

  // 缠字诀（extract 第 1 条 message_vision）
  if (
    input.skillLevel >= 180 &&
    !input.victimWasBusy &&
    Math.random() < 0.12
  ) {
    const text = chanTemplate
      ? fillDagouTemplate(
          chanTemplate,
          input.opponentName,
          input.weaponDisplay,
        )
      : `\n${HIW}你使出缠字诀，手中${w}${HIW}有如一根极坚韧的细藤，缠住了${input.opponentName}。\n${NOR}`
    return {
      lines: [L(text)],
      grantOpponentBusyFromChan: true,
    }
  }

  // 劈字诀（extract 第 2 条）
  if (input.skillLevel >= 180 && input.damageDealt >= 1) {
    const piziChance = Math.min(0.16, 0.06 + input.skillLevel / 2500)
    if (Math.random() < piziChance) {
      const text = piTemplate
        ? fillDagouTemplate(piTemplate, input.opponentName, input.weaponDisplay)
        : `\n${HIR}你运起劈字诀，手中${w}${HIR}虎虎生风，威猛异常。\n${NOR}`
      return { lines: [L(text)], grantOpponentBusyFromChan: false }
    }
  }

  return { lines: [], grantOpponentBusyFromChan: false }
}

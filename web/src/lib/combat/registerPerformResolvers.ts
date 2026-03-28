/**
 * 副作用：向 `performRoundRegistry` 注册所有「单回合特技」解析器。
 * 由 `combatDummy` 导入一次即可；新增特技只改本文件与对应 skill 模块。
 */
import { resolveDagouPerform, DAGOU_STICK_SKILL_ID } from '@/lib/advance/dagouStick'
import { resolveTaijiPerform, TAIJI_SWORD_SKILL_ID } from '@/lib/advance/taijiSword'
import { resolveYexuechujiPerform } from '@/lib/advance/anxiangYexuechuji'
import { resolveCanglongzhaxianPerform } from '@/lib/advance/jinhongCanglongzhaxian'
import {
  registerPerformForSkill,
  registerSkillPerformResolver,
} from '@/lib/combat/performRoundRegistry'

registerSkillPerformResolver(TAIJI_SWORD_SKILL_ID, (ctx) =>
  resolveTaijiPerform({
    entry: ctx.perform.entry,
    skillLevel: ctx.skillLevel,
    combatExp: ctx.player.combat_exp,
    opponentName: ctx.opponentName,
    weaponDisplay: ctx.weaponDisplay,
  }),
)

registerSkillPerformResolver(DAGOU_STICK_SKILL_ID, (ctx) =>
  resolveDagouPerform({
    entry: ctx.perform.entry,
    skillLevel: ctx.skillLevel,
    combatExp: ctx.player.combat_exp,
    opponentName: ctx.opponentName,
    weaponDisplay: ctx.weaponDisplay,
  }),
)

registerPerformForSkill('anxiang-steps', 'yexuechuji', (ctx) =>
  resolveYexuechujiPerform({
    skillLevel: ctx.skillLevel,
    opponentName: ctx.opponentName,
    opponentBusyRoundsStart: ctx.opponentBusyRoundsStart,
  }),
)

registerPerformForSkill('jinhong-steps', 'canglongzhaxian', (ctx) =>
  resolveCanglongzhaxianPerform({
    skillLevel: ctx.skillLevel,
    opponentName: ctx.opponentName,
    opponentCurrentHp: ctx.combat.opponentHp,
    opponentBusyRoundsStart: ctx.opponentBusyRoundsStart,
    combatExp: ctx.player.combat_exp,
  }),
)

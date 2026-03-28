/**
 * Advance 武功 / 特技：整回合 reactor 注册表 + 各门派实现。
 *
 * 新增整回合特技：在 `registry.ts` 调用
 * `registerAdvancePerformFullExchange('skill-id', 'perform-id', handler)`，
 * 或把注册写在 `registerAdvancePerformFullExchange` 旁的模块末尾。
 *
 * 单回合特技（仍走 combatDummy 反击管线）：在 `combat/registerPerformResolvers.ts` 注册
 * `registerSkillPerformResolver`（整门武功一个 resolver，如太极/打狗）或
 * `registerPerformForSkill`（`skillId::performId` 精确匹配，如暗香/金虹）。
 */
export type {
  AdvancePerformContext,
  AdvancePerformFullExchangeFn,
} from './types'
export {
  registerAdvancePerformFullExchange,
  tryAdvancePerformFullExchange,
} from './registry'
export {
  resolveSharenRumaExchange,
} from './sharenSword'
export {
  TAIJI_SWORD_SKILL_ID,
  resolveTaijiPerform,
  taijiBusyChipDamage,
  shouzijueDefenseParams,
  type TaijiPerformResolution,
} from './taijiSword'
export {
  DAGOU_STICK_SKILL_ID,
  resolveDagouPerform,
} from './dagouStick'

/**
 * Advance 武功 / 特技：整回合 reactor 注册表 + 各门派实现。
 *
 * 新增整回合特技：在 `registry.ts` 调用
 * `registerAdvancePerformFullExchange('skill-id', 'perform-id', handler)`，
 * 或把注册写在 `registerAdvancePerformFullExchange` 旁的模块末尾。
 *
 * 仅影响单回合出手、仍走 combatDummy 反击管线的（如太极）：在对应 skill 模块导出
 * `resolveXxxPerform`，由 `combatDummy` 按 `skillId` 分派。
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

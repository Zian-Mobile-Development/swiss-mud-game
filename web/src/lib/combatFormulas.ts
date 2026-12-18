/**
 * Shared combat formulas: skill power approximation and perform damage multipliers.
 * Consolidates former `combatSkillPower.ts` + `combatPerformEffects.ts`.
 */

export { approxSkillPower } from '@fengyun/engine/power'

export function performDamageMultiplier(performId: string): number {
  switch (performId) {
    case 'sharenruma':
      return 1.6
    case 'chuozijue':
    case 'tianxiawugou':
    case 'banzijue':
    case 'tiaozijue':
    case 'yinzijue':
      return 1.48
    case 'canglongzhaxian':
      return 1.48
    default:
      return 1.42
  }
}

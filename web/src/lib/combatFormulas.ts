/**
 * Shared combat formulas: skill power approximation and perform damage multipliers.
 * Consolidates former `combatSkillPower.ts` + `combatPerformEffects.ts`.
 */

/** 与原版 skill_power 量级一致的简化 AP/PP/DP（见 formatScore / combatd）。 */
export function approxSkillPower(
  level: number,
  combatExp: number,
  skillLevel: number,
): number {
  const expPart = Math.floor(Math.sqrt(Math.max(0, combatExp)) / 80)
  return Math.floor(12 + level * 3 + skillLevel * 2 + expPart)
}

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

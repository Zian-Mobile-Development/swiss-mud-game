/** 与原版 skill_power 量级一致的简化 AP/PP/DP（见 formatScore / combatd）。 */
export function approxSkillPower(
  level: number,
  combatExp: number,
  skillLevel: number,
): number {
  const expPart = Math.floor(Math.sqrt(Math.max(0, combatExp)) / 80)
  return Math.floor(12 + level * 3 + skillLevel * 2 + expPart)
}

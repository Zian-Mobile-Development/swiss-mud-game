import type { PlayerMudStats } from '@/types/player'

/** 兵刃类伤害：同时扣 eff_kee（有效上限）与 kee */
const WEAPON_DAMAGE_TYPES = new Set([
  '刺伤',
  '砍伤',
  '割伤',
  '射伤',
])

export function damageTypeIsWeaponLike(damageType: string): boolean {
  return WEAPON_DAMAGE_TYPES.has(damageType)
}

export function clampPlayerHp(p: PlayerMudStats): PlayerMudStats {
  const eff = Math.max(0, Math.min(p.eff_kee, p.max_kee))
  const kee = Math.min(p.kee, eff)
  return { ...p, eff_kee: eff, kee }
}

/**
 * 气血伤害：瘀伤等拳脚/钝击只扣当前 kee；兵刃伤同时扣 eff_kee 与 kee（有效上限可降）。
 */
export function applyKeeDamage(
  p: PlayerMudStats,
  dmg: number,
  damageType: string,
): PlayerMudStats {
  if (damageTypeIsWeaponLike(damageType)) {
    const newEff = Math.max(0, p.eff_kee - dmg)
    const newKee = Math.max(0, p.kee - dmg)
    return clampPlayerHp({ ...p, eff_kee: newEff, kee: newKee })
  }
  const newKee = Math.max(0, p.kee - dmg)
  return clampPlayerHp({ ...p, kee: newKee })
}

export function isPlayerHpDefeated(p: PlayerMudStats): boolean {
  return p.kee <= 0 || p.eff_kee <= 0
}

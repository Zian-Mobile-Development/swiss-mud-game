/**
 * 特技单回合解析注册表：`skillId::performId` 精确匹配优先，其次按 `skillId` 整武功回退（太极/打狗在各自 resolve 内再分 perform id）。
 * 新特技：在 `registerPerformResolvers.ts` 里 `registerPerformForSkill` 或 `registerSkillPerformResolver` 即可，勿改 combatDummy。
 */
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { WeaponDisplay } from '@/lib/skillCombat'
import type { PlayerWeaponState } from '@/lib/weaponEquipment'
import type { SkillsPayload } from '@/types/mud'
import type { DummyFighting } from '@/types/combat'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'
import type { PerformRoundResolution } from '@/lib/combat/performRoundTypes'

export type PerformRoundContext = {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  combat: DummyFighting
  perform: { skillId: string; entry: SkillPerformEntry }
  weaponState: PlayerWeaponState
  nowMs: number
  opponentName: string
  opponentBusyRoundsStart: number
  skillLevel: number
  weaponDisplay: WeaponDisplay
}

export type PerformRoundHandler = (
  ctx: PerformRoundContext,
) => PerformRoundResolution | null

const byExact = new Map<string, PerformRoundHandler>()
const bySkill = new Map<string, PerformRoundHandler>()

export function registerPerformForSkill(
  skillId: string,
  performId: string,
  fn: PerformRoundHandler,
): void {
  byExact.set(`${skillId}::${performId}`, fn)
}

export function registerSkillPerformResolver(
  skillId: string,
  fn: PerformRoundHandler,
): void {
  bySkill.set(skillId, fn)
}

export function tryPerformRound(
  ctx: PerformRoundContext,
): PerformRoundResolution | null {
  const exactKey = `${ctx.perform.skillId}::${ctx.perform.entry.id}`
  const hit = byExact.get(exactKey)
  if (hit) return hit(ctx)
  const skillFn = bySkill.get(ctx.perform.skillId)
  if (skillFn) return skillFn(ctx)
  return null
}

import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { WeaponDisplay } from '@/lib/skillCombat'
import type { DummyFighting, DummyRoundResult } from '@/types/combat'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

/**
 * 木人桩交锋里「施展特技」一回合的公共入参。
 * 整回合接管的特技（杀人如麻等）与仅解析招式再交给 combatDummy 的特技（太极等）都从这里取字段。
 */
export type AdvancePerformContext = {
  catalog: SkillsPayload | null
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  combat: DummyFighting
  perform: { skillId: string; entry: SkillPerformEntry }
  nowMs: number
  /** 持兵 $w/$v；与 wield.c 后 query_temp("weapon")->name() 一致 */
  weaponDisplay: WeaponDisplay
}

/** 从出手到结算一整条交锋（含木人反击、倒地等） */
export type AdvancePerformFullExchangeFn = (
  ctx: AdvancePerformContext,
) => DummyRoundResult

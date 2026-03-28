/**
 * 单回合「特技出手」在木人桩/NPC 管线中的统一结果（与 combatDummy 对接）。
 * 太极 / 打狗 / 暗香 / 金虹等实现均返回此结构，避免在 combatDummy 里按技能分叉。
 */
import type { LogLine } from '@/types/logLine'

export type PerformRoundResolution = {
  lines: LogLine[]
  dmgToDummy: number
  damageType: string
  skipDummyCounter: boolean
  chanzijueFailPenalty: boolean
  counterMul?: number
  counterHitsLeft?: number
  grantOpponentBusyRounds?: number
  grantPlayerBusyRounds?: number
  /** 为 true 时不追加通用「下一式须臾…」（特技已自带忙乱说明） */
  suppressGenericPlayerBusyHint?: boolean
}

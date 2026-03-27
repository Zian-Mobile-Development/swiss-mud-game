import type { LogLine } from '@/types/logLine'
import type { PlayerMudStats } from '@/types/player'

/** 本地 POC：仅支持木人桩等单一目标战 */
export type CombatState =
  | { status: 'idle' }
  | {
      status: 'fighting'
      opponentId: string
      /** 战报叙述用；缺省则按 opponentId 推断（木人桩） */
      opponentName?: string
      opponentHp: number
      opponentMaxHp: number
      /**
       * 守字诀等：木人桩接下来若干次反击的伤害乘数（默认 1）
       */
      dummyCounterMul?: number
      /** 剩余几次木人反击享受 dummyCounterMul */
      dummyCounterHitsLeft?: number
      /**
       * 对齐 combatd：攻击方 busy 时无法 do_attack；每交锋回合减 1
       */
      playerBusyRounds?: number
      /**
       * 对齐 combatd：受方 busy 时闪避/招架削弱、且不可反击；每消耗一次「被跳过反击」减 1
       */
      opponentBusyRounds?: number
    }

export type DummyFighting = Extract<CombatState, { status: 'fighting' }>

/** 木人桩单回合交锋结算（普攻 / perform / advance 特技共用） */
export type DummyRoundResult = {
  player: PlayerMudStats
  combat: CombatState
  /** 你方出手：叙述、对敌伤害、对方状态等 */
  attackLines: LogLine[]
  /** 对方还击：无反击时为空（由 UI 在两段之间插入停顿，形成一来一回） */
  counterLines: LogLine[]
}

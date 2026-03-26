/** 本地 POC：仅支持木人桩等单一目标战 */
export type CombatState =
  | { status: 'idle' }
  | {
      status: 'fighting'
      opponentId: string
      opponentHp: number
      opponentMaxHp: number
      /**
       * 守字诀等：木人桩接下来若干次反击的伤害乘数（默认 1）
       */
      dummyCounterMul?: number
      /** 剩余几次木人反击享受 dummyCounterMul */
      dummyCounterHitsLeft?: number
    }

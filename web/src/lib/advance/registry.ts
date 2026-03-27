import type { DummyRoundResult } from '@/types/combat'
import type { AdvancePerformContext, AdvancePerformFullExchangeFn } from './types'
import { resolveSharenRumaExchange } from './sharenSword'

const FULL_EXCHANGE = new Map<string, AdvancePerformFullExchangeFn>()

function compositeKey(skillId: string, performId: string): string {
  return `${skillId}::${performId}`
}

/**
 * 注册「整回合」advance 特技：从施展到木人反击/倒地一次走完。
 * 例：`registerAdvancePerformFullExchange('sharen-sword', 'sharenruma', handler)`
 */
export function registerAdvancePerformFullExchange(
  skillId: string,
  performId: string,
  fn: AdvancePerformFullExchangeFn,
): void {
  FULL_EXCHANGE.set(compositeKey(skillId, performId), fn)
}

/**
 * 若 (skillId, performId) 已注册则执行并返回整回合结果；否则返回 null，由 combatDummy 走通用/分派逻辑。
 */
export function tryAdvancePerformFullExchange(
  ctx: AdvancePerformContext,
): DummyRoundResult | null {
  const fn = FULL_EXCHANGE.get(
    compositeKey(ctx.perform.skillId, ctx.perform.entry.id),
  )
  if (!fn) return null
  return fn(ctx)
}

registerAdvancePerformFullExchange(
  'sharen-sword',
  'sharenruma',
  resolveSharenRumaExchange,
)

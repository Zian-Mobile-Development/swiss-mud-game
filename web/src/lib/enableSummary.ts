/**
 * Sidebar one-liner summaries for enable channels (force / step).
 * Consolidates former `forceSkill.ts` + `stepSkill.ts`.
 */
import { getSkillDisplayName } from '@/lib/skillCatalog'
import type { SkillsPayload } from '@/types/mud'
import type { PlayerSkillBook } from '@/types/player'

/** 当前 enable 到内功通道上的心法（对齐 daemon/skill/*-force.c、jingxing.c） */
export function formatEnabledForceSummary(
  book: PlayerSkillBook,
  catalog: SkillsPayload | null,
): string {
  const id = book.enableMap['force']
  if (!id) return '内功：未指定（enable force <心法>）'
  return `内功：${getSkillDisplayName(catalog, id)}`
}

/** 铁布衫通道上 enable 的硬功 */
export function formatEnabledIronClothSummary(
  book: PlayerSkillBook,
  catalog: SkillsPayload | null,
): string {
  const id = book.enableMap['iron-cloth']
  if (!id) return '硬功：未指定（enable iron-cloth <硬功>）'
  return `硬功：${getSkillDisplayName(catalog, id)}`
}

/** 闪躲术 / 轻功 通道上 enable 的步法（usage/dodge + usage/move 同步） */
export function formatEnabledStepSummary(
  book: PlayerSkillBook,
  catalog: SkillsPayload | null,
): string {
  const dodgeId = book.enableMap['dodge']
  const moveId = book.enableMap['move']
  const dodgeLabel = dodgeId
    ? getSkillDisplayName(catalog, dodgeId)
    : '无'
  const moveLabel = moveId
    ? getSkillDisplayName(catalog, moveId)
    : '无'
  if (dodgeId && moveId && dodgeId === moveId) {
    return `轻功步法：${dodgeLabel}（闪躲 / 移动）`
  }
  return `闪躲：${dodgeLabel}　移动：${moveLabel}`
}

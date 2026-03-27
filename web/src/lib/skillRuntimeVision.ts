import type { SkillsPayload } from '@/types/mud'

/** tools/extract-skills.mjs：展开失败时保留 { rawLpc } */
export type RuntimeVisionTemplate = string | { rawLpc: string }

export type SkillRuntimeVision = {
  hit_ob?: RuntimeVisionTemplate[]
  parry_ob?: RuntimeVisionTemplate[]
}

/**
 * skills.json 中 per-skill `runtimeVision`（来自 hit_ob / parry_ob 等，非 setup()）。
 */
export function getSkillRuntimeVision(
  catalog: SkillsPayload | null,
  skillId: string,
): SkillRuntimeVision | null {
  const raw = catalog?.skills?.[skillId]
  if (!raw || typeof raw !== 'object') return null
  const rv = (raw as { runtimeVision?: unknown }).runtimeVision
  if (!rv || typeof rv !== 'object') return null
  const o = rv as { hit_ob?: unknown; parry_ob?: unknown }
  const hit = Array.isArray(o.hit_ob) ? (o.hit_ob as RuntimeVisionTemplate[]) : undefined
  const parry = Array.isArray(o.parry_ob)
    ? (o.parry_ob as RuntimeVisionTemplate[])
    : undefined
  if (!hit?.length && !parry?.length) return null
  return { hit_ob: hit, parry_ob: parry }
}

export function ansiTemplateOrNull(
  entry: RuntimeVisionTemplate | undefined,
): string | null {
  if (entry == null) return null
  if (typeof entry === 'string') return entry
  return null
}

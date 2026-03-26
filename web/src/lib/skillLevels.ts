/**
 * 与 original/cmds/usr/skills.c 中 `skill_level()`、`skill_level_desc`、`knowledge_level_desc`
 * 一致（无 ANSI 颜色码）。
 */
export const SKILL_LEVEL_DESC = [
  '初学乍练',
  '粗通皮毛',
  '半生不熟',
  '马马虎虎',
  '驾轻就熟',
  '出类拔萃',
  '神乎其技',
  '出神入化',
  '登峰造极',
  '一代宗师',
  '深不可测',
] as const

export const KNOWLEDGE_LEVEL_DESC = [
  '新学乍用',
  '初窥门径',
  '略知一二',
  '马马虎虎',
  '已有小成',
  '心领神会',
  '了然於胸',
  '豁然贯通',
  '举世无双',
  '震古铄今',
  '深不可测',
] as const

/**
 * `grade = level / 20`；`knowledge` 用 knowledge_level_desc，其余用 skill_level_desc。
 */
export function skillLevelDescription(skillType: string, level: number): string {
  const grade = Math.floor(level / 20)
  const descs =
    skillType === 'knowledge' ? KNOWLEDGE_LEVEL_DESC : SKILL_LEVEL_DESC
  const idx = Math.min(Math.max(0, grade), descs.length - 1)
  return descs[idx] ?? ''
}

/** 原版 skills 行里「潜能已满可升级」的紫色条件：learned >= (level+1)² */
export function isLearnedPotFull(
  level: number,
  learnedPoints: number,
): boolean {
  return learnedPoints >= (level + 1) * (level + 1)
}

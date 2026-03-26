import type { RoomEntity, EntityVerb } from '@/types/interaction'

export function findEntityByToken(
  entities: RoomEntity[],
  token: string,
): RoomEntity | undefined {
  const raw = token.trim()
  if (!raw) return undefined
  const lower = raw.toLowerCase()
  return entities.find((e) => {
    if (e.id === lower || e.name === raw) return true
    return e.aliases?.some((a) => a === lower || a === raw) ?? false
  })
}

export function entityActionLines(
  entity: RoomEntity,
  verb: EntityVerb,
): string[] {
  if (verb === 'look') {
    return [`${entity.name}：`, entity.look]
  }
  return []
}

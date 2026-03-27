import type { GameData } from '@/types/mud'

export async function loadGameData(): Promise<GameData> {
  const [roomsRes, skillsRes, npcsRes, objectsRes] = await Promise.all([
    fetch('/data/rooms.json'),
    fetch('/data/skills.json'),
    fetch('/data/npc.json'),
    fetch('/data/objects.json'),
  ])
  if (!roomsRes.ok) {
    throw new Error(`Failed to load rooms.json (${roomsRes.status})`)
  }
  if (!skillsRes.ok) {
    throw new Error(`Failed to load skills.json (${skillsRes.status})`)
  }
  if (!npcsRes.ok) {
    throw new Error(`Failed to load npc.json (${npcsRes.status})`)
  }
  if (!objectsRes.ok) {
    throw new Error(`Failed to load objects.json (${objectsRes.status})`)
  }
  const [rooms, skills, npcs, objects] = await Promise.all([
    roomsRes.json(),
    skillsRes.json(),
    npcsRes.json(),
    objectsRes.json(),
  ])
  return { rooms, skills, npcs, objects }
}

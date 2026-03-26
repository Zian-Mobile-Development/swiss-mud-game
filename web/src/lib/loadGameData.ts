import type { GameData } from '@/types/mud'

export async function loadGameData(): Promise<GameData> {
  const [roomsRes, skillsRes] = await Promise.all([
    fetch('/data/rooms.json'),
    fetch('/data/skills.json'),
  ])
  if (!roomsRes.ok) {
    throw new Error(`Failed to load rooms.json (${roomsRes.status})`)
  }
  if (!skillsRes.ok) {
    throw new Error(`Failed to load skills.json (${skillsRes.status})`)
  }
  const [rooms, skills] = await Promise.all([roomsRes.json(), skillsRes.json()])
  return { rooms, skills }
}

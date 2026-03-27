import { npcTitleFromEntry } from '@/lib/npcBlueprint'
import type { Room } from '@/types/mud'
import type { RoomEntity } from '@/types/interaction'
import { stripAnsi } from '@/lib/stripAnsi'

/**
 * 起点三仙碑木人桩（与数据无关，便于试交互）。
 */
const STATIC_BY_ROOM: Record<string, RoomEntity[]> = {
  '/d/baiyun/3xian': [
    {
      id: 'dummy',
      kind: 'dummy',
      name: '木人桩',
      look:
        '一具结实的木人桩立在一旁，供弟子练习拳脚。桩身已有不少凹痕，看来常有人在此练功。',
      aliases: ['木人', 'dummy', 'zhuang'],
    },
  ],
}

/**
 * 合并静态实体 + 房间内 spawnNpcs（来自 rooms.json / set("objects")）。
 */
export function buildRoomEntities(
  roomId: string,
  room: Room | null | undefined,
  npcCatalog: Record<string, Room> | null | undefined,
): RoomEntity[] {
  const out: RoomEntity[] = [...(STATIC_BY_ROOM[roomId] ?? [])]

  for (const path of room?.spawnNpcs ?? []) {
    const npc = npcCatalog?.[path]
    if (!npc) continue
    const name = npcTitleFromEntry(npc)
    const lookRaw = npc.long?.trim() ?? '（无描述。）'
    const look = stripAnsi(lookRaw.replace(/\\n/g, '\n'))
    const slug = path.split('/').filter(Boolean).pop() ?? path
    const aliases = new Set<string>([slug, slug.toLowerCase()])
    for (const id of npc.lpc?.ids ?? []) {
      const t = id.trim()
      if (t) aliases.add(t.toLowerCase())
    }
    out.push({
      id: path,
      kind: 'npc',
      name,
      look,
      aliases: [...aliases],
    })
  }

  return out
}

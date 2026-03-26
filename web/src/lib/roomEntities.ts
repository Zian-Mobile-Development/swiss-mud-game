import type { RoomEntity } from '@/types/interaction'

/**
 * POC：按房间挂载场景实体（未从 rooms.json 抽取 objects，避免改管线）。
 * 起点三仙碑放一木人桩，便于试交互。
 */
const BY_ROOM: Record<string, RoomEntity[]> = {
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

export function getRoomEntities(roomId: string): RoomEntity[] {
  return BY_ROOM[roomId] ?? []
}

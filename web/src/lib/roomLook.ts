/**
 * 对应 original/cmds/std/look.c 无参数时 look_room(environment(me))：
 * 房间描述 + 环境中可见对象（NPC / 木人桩等，等价于「此地 all_inventory」的活物与场景实体）。
 */
import { labelDirection } from '@/lib/directions'
import { stripAnsi } from '@/lib/stripAnsi'
import type { RoomEntity } from '@/types/interaction'
import type { Room } from '@/types/mud'

export function formatEnvironmentLook(input: {
  room: Room | null
  roomId: string
  entities: RoomEntity[]
  hasRoomTarget: (targetId: string) => boolean
  resolveShort: (id: string) => string | null
}): string[] {
  const { room, roomId, entities, hasRoomTarget, resolveShort } = input
  const lines: string[] = []

  const title = room?.short?.trim() || roomId
  lines.push(`【${title}】`)
  lines.push(`(${roomId})`)

  if (room?.long) {
    const longText = stripAnsi(room.long)
    for (const para of longText.split(/\n/).filter((p) => p.trim() !== '')) {
      lines.push(para.trim())
    }
  } else {
    lines.push('这里没有详细描述。')
  }

  lines.push('')
  lines.push('此地可见：')
  if (entities.length === 0) {
    lines.push('  （空无一物）')
  } else {
    for (const e of entities) {
      const tag =
        e.kind === 'dummy'
          ? '（木人）'
          : e.kind === 'npc'
            ? '（人物）'
            : ''
      lines.push(`  ${e.name}${tag}`)
    }
  }

  const exits = Object.entries(room?.exits ?? {}).filter(([, targetId]) =>
    hasRoomTarget(targetId),
  )
  if (exits.length > 0) {
    lines.push('')
    lines.push('明显出口：')
    for (const [dir, targetId] of exits) {
      const dest = resolveShort(targetId) ?? targetId
      lines.push(`  ${labelDirection(dir)} → ${dest}`)
    }
  }

  return lines
}

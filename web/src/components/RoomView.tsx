import { Button } from '@/components/ui/Button'
import { CombatHpBar } from '@/components/ui/CombatHpBar'
import type { Room } from '@/types/mud'
import type { RoomEntity, EntityVerb } from '@/types/interaction'
import { labelDirection } from '@/lib/directions'
import { shortTitleClass } from '@/lib/lpcShortColor'
import { stripAnsi } from '@/lib/stripAnsi'

type Props = {
  room: Room
  roomId: string
  /** Only exits whose target id exists in local room data are shown. */
  hasRoomTarget: (targetId: string) => boolean
  resolveShort: (id: string) => string | null
  onExit: (direction: string, targetId: string) => void
  /** 木人桩 + 当前房间 spawnNpcs（map 数据） */
  entities: RoomEntity[]
  onEntityInteract: (entityId: string, verb: EntityVerb) => void
  /** 战斗中目标（气血条） */
  fightingOpponent?: { name: string; hp: number; maxHp: number } | null
  /** 例如战斗动画播放中，禁止重复攻击 */
  interactionDisabled?: boolean
}

export function RoomView({
  room,
  roomId,
  hasRoomTarget,
  resolveShort,
  onExit,
  entities,
  onEntityInteract,
  fightingOpponent = null,
  interactionDisabled = false,
}: Props) {
  const title = room.short?.trim() || roomId
  const longText = room.long ? stripAnsi(room.long) : null
  const exits = Object.entries(room.exits ?? {}).filter(([, targetId]) =>
    hasRoomTarget(targetId),
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <header className="shrink-0 border-b border-amber-900/40 pb-3">
        <p className="text-xs font-normal uppercase tracking-widest text-amber-600/90">
          所在位置
        </p>
        <h2
          className={`text-xl font-semibold ${shortTitleClass(room.shortColor)}`}
        >
          {title}
        </h2>
        <p className="mt-1 font-mono text-xs text-zinc-500">{roomId}</p>
        {fightingOpponent ? (
          <CombatHpBar
            title={`战斗中 · ${fightingOpponent.name}`}
            hp={fightingOpponent.hp}
            maxHp={fightingOpponent.maxHp}
          />
        ) : null}
      </header>

      {longText ? (
        <article className="min-h-0 flex-1 overflow-y-auto text-[15px] leading-[1.75] text-zinc-200">
          {longText.split('\n').map((para, i) => (
            <p key={i} className="mb-3 last:mb-0">
              {para}
            </p>
          ))}
        </article>
      ) : (
        <p className="text-zinc-500">这里没有详细描述。</p>
      )}

      {entities.length > 0 && (
        <section
          className="shrink-0 border-t border-amber-900/30 pt-3"
          aria-label="场景物件"
        >
          <p className="mb-2 text-xs text-zinc-500">场景</p>
          <ul className="space-y-2">
            {entities.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center gap-2 text-[14px]"
              >
                <span className="text-zinc-200">{e.name}</span>
                <span className="flex gap-1.5">
                  <Button
                    variant="neutral"
                    onClick={() => onEntityInteract(e.id, 'look')}
                  >
                    察看
                  </Button>
                  <Button
                    variant="danger"
                    disabled={interactionDisabled}
                    onClick={() => onEntityInteract(e.id, 'hit')}
                  >
                    攻击
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {exits.length > 0 && (
        <nav
          className="shrink-0 border-t border-amber-900/30 pt-3"
          aria-label="出口"
        >
          <p className="mb-2 text-xs text-zinc-500">可前往</p>
          <ul className="flex flex-wrap gap-2">
            {exits.map(([dir, targetId]) => {
              const destName = resolveShort(targetId)
              const label = labelDirection(dir)
              return (
                <li key={dir}>
                  <Button variant="exit" onClick={() => onExit(dir, targetId)}>
                    <span className="text-emerald-400/90">{label}</span>
                    {destName ? (
                      <span className="text-zinc-400"> — {destName}</span>
                    ) : null}
                  </Button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </div>
  )
}

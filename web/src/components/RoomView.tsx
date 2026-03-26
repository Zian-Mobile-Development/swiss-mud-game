import type { Room } from '@/types/mud'
import type { RoomEntity, EntityVerb } from '@/types/interaction'
import { labelDirection } from '@/lib/directions'
import { stripAnsi } from '@/lib/stripAnsi'

type Props = {
  room: Room
  roomId: string
  /** Only exits whose target id exists in local room data are shown. */
  hasRoomTarget: (targetId: string) => boolean
  resolveShort: (id: string) => string | null
  onExit: (direction: string, targetId: string) => void
  /** 当前房间可交互实体（POC 由客户端表驱动，非 rooms.json） */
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
        <h2 className="text-xl font-semibold text-amber-100">{title}</h2>
        <p className="mt-1 font-mono text-xs text-zinc-500">{roomId}</p>
        {fightingOpponent ? (
          <div
            className="mt-3 rounded border border-rose-900/55 bg-rose-950/45 px-3 py-2 text-[12px] text-rose-50/95"
            role="status"
          >
            <p className="font-medium text-rose-200/95">
              战斗中 · {fightingOpponent.name}
            </p>
            <div className="mt-1.5 h-2 overflow-hidden rounded bg-zinc-800">
              <div
                className="h-full rounded bg-rose-600/90 transition-[width]"
                style={{
                  width: `${fightingOpponent.maxHp > 0 ? Math.min(100, Math.round((fightingOpponent.hp * 100) / fightingOpponent.maxHp)) : 0}%`,
                }}
              />
            </div>
            <p className="mt-1 font-mono text-[11px] text-rose-200/80">
              {fightingOpponent.hp} / {fightingOpponent.maxHp}
            </p>
          </div>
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
                  <button
                    type="button"
                    onClick={() => onEntityInteract(e.id, 'look')}
                    className="rounded border border-zinc-600/80 bg-zinc-900/80 px-2 py-1 text-xs text-zinc-300 transition hover:border-amber-700/60 hover:text-amber-100"
                  >
                    察看
                  </button>
                  <button
                    type="button"
                    disabled={interactionDisabled}
                    onClick={() => onEntityInteract(e.id, 'hit')}
                    className="rounded border border-rose-900/70 bg-rose-950/50 px-2 py-1 text-xs text-rose-100/95 transition hover:border-rose-600/60 hover:bg-rose-950/80 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    攻击
                  </button>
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
                  <button
                    type="button"
                    onClick={() => onExit(dir, targetId)}
                    className="rounded border border-emerald-800/80 bg-emerald-950/60 px-3 py-1.5 text-left text-sm text-emerald-100 transition hover:border-emerald-500/60 hover:bg-emerald-900/40"
                  >
                    <span className="text-emerald-400/90">{label}</span>
                    {destName ? (
                      <span className="text-zinc-400"> — {destName}</span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </div>
  )
}

type Props = {
  /** 例如「战斗中 · 木人桩」 */
  title: string
  hp: number
  maxHp: number
}

/**
 * 战斗中目标气血条（与 RoomView 内原样式一致）
 */
export function CombatHpBar({ title, hp, maxHp }: Props) {
  const pct =
    maxHp > 0 ? Math.min(100, Math.round((hp * 100) / maxHp)) : 0
  return (
    <div
      className="mt-3 rounded border border-rose-900/55 bg-rose-950/45 px-3 py-2 text-[12px] text-rose-50/95"
      role="status"
    >
      <p className="font-medium text-rose-200/95">{title}</p>
      <div className="mt-1.5 h-2 overflow-hidden rounded bg-zinc-800">
        <div
          className="h-full rounded bg-rose-600/90 transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 font-mono text-[11px] text-rose-200/80">
        {hp} / {maxHp}
      </p>
    </div>
  )
}

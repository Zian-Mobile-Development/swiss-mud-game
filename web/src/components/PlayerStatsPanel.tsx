import { pctEffOfMax } from '@/lib/formatHp'
import type { PlayerMudStats } from '@/types/player'

type Props = {
  stats: PlayerMudStats
}

function pctBar(label: string, current: number, eff: number, max: number) {
  const p = max > 0 ? Math.min(100, pctEffOfMax(eff, max)) : 100
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[11px] text-zinc-500">
        <span>{label}</span>
        <span>
          {current} / {eff} / {max}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-zinc-800">
        <div
          className="h-full rounded bg-emerald-600/90 transition-[width]"
          style={{ width: `${p}%` }}
        />
      </div>
    </div>
  )
}

export function PlayerStatsPanel({ stats }: Props) {
  const pot = stats.potential - stats.learned_points
  const foodPct =
    stats.max_food > 0
      ? Math.floor((stats.food * 100) / stats.max_food)
      : 0
  const waterPct =
    stats.max_water > 0
      ? Math.floor((stats.water * 100) / stats.max_water)
      : 0

  return (
    <div className="space-y-3 rounded-lg border border-zinc-700/80 bg-zinc-950/60 p-3 text-xs text-zinc-300">
      <h3 className="border-b border-zinc-800 pb-2 text-[11px] font-medium uppercase tracking-wider text-amber-600/90">
        人物状态（hp）
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {pctBar('精力 · gin', stats.gin, stats.eff_gin, stats.max_gin)}
        {pctBar('气血 · kee', stats.kee, stats.eff_kee, stats.max_kee)}
        {pctBar('心神 · sen', stats.sen, stats.eff_sen, stats.max_sen)}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[11px]">
        <dt className="text-zinc-500">灵力 atman</dt>
        <dd>
          {stats.atman} / {stats.max_atman}（系数 {stats.atman_factor}）
        </dd>
        <dt className="text-zinc-500">内力 force</dt>
        <dd>
          {stats.force} / {stats.max_force}（系数 {stats.force_factor}）
        </dd>
        <dt className="text-zinc-500">法力 mana</dt>
        <dd>
          {stats.mana} / {stats.max_mana}（系数 {stats.mana_factor}）
        </dd>
        <dt className="text-zinc-500">杀气</dt>
        <dd>{stats.bellicosity}</dd>
        <dt className="text-zinc-500">潜能（未用）</dt>
        <dd>{pot}</dd>
        <dt className="text-zinc-500">评价 score</dt>
        <dd>{stats.score}</dd>
        <dt className="text-zinc-500">食物 / 饮水</dt>
        <dd>
          {foodPct}% / {waterPct}%
        </dd>
        <dt className="text-zinc-500">等级</dt>
        <dd>
          Ｌ{stats.level}（{stats.levelSubTenth}.{stats.levelSubOne}％）
        </dd>
        <dt className="text-zinc-500">战斗经验</dt>
        <dd>{stats.combat_exp}</dd>
      </dl>
    </div>
  )
}

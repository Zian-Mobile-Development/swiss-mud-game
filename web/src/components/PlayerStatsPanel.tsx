import type { PlayerMudStats } from '@/types/player'

type Props = {
  stats: PlayerMudStats
  /** wield / unwield 摘要，如「手持长剑」或「徒手」 */
  weaponSummary?: string
  /** enable force 对应的高级内功，如「内功：静行心法」 */
  forceSummary?: string
  /** 闪躲术 / 轻功 enable 的步法摘要 */
  stepSummary?: string
  /** 铁布衫通道 enable 的硬功摘要 */
  ironClothSummary?: string
}

/**
 * 当前值 / 有效上限（eff_*）；体质极限（max_*）仅在 eff < max 时显示。
 */
function vitalBar(
  label: string,
  current: number,
  effectiveMax: number,
  absoluteMax: number,
) {
  const pct =
    effectiveMax > 0
      ? Math.min(100, Math.round((current * 100) / effectiveMax))
      : 100
  return (
    <div className="space-y-0.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px]">
        <span className="text-zinc-500">{label}</span>
        <span className="font-mono text-zinc-200">
          {current} / {effectiveMax}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-zinc-800">
        <div
          className="h-full rounded bg-emerald-600/90 transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </div>
      {absoluteMax > effectiveMax ? (
        <p className="text-[10px] text-zinc-600">体质极限 {absoluteMax}</p>
      ) : null}
    </div>
  )
}

export function PlayerStatsPanel({
  stats,
  weaponSummary,
  forceSummary,
  stepSummary,
  ironClothSummary,
}: Props) {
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
      <p className="text-[10px] leading-snug text-zinc-600">
        下栏数字为「当前 / 有效上限」；条为当前占有效上限。气血有效上限仅在被兵刃所伤时降低，瘀伤等只扣当前。
      </p>
      {weaponSummary ? (
        <p className="text-[11px] font-mono text-amber-200/85">
          兵器：{weaponSummary}
        </p>
      ) : null}
      {forceSummary ? (
        <p className="text-[11px] font-mono text-cyan-200/85">
          {forceSummary}
        </p>
      ) : null}
      {stepSummary ? (
        <p className="text-[11px] font-mono text-emerald-200/85">
          {stepSummary}
        </p>
      ) : null}
      {ironClothSummary ? (
        <p className="text-[11px] font-mono text-rose-200/85">
          {ironClothSummary}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {vitalBar('精力 · gin', stats.gin, stats.eff_gin, stats.max_gin)}
        {vitalBar('气血 · kee', stats.kee, stats.eff_kee, stats.max_kee)}
        {vitalBar('心神 · sen', stats.sen, stats.eff_sen, stats.max_sen)}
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

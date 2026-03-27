import type { PlayerMudStats } from '@/types/player'

/**
 * 当前值向 cap 恢复一 tick（约 1s）：缺口越大单跳略多，贴近 cap 时渐缓。
 */
function healToward(
  current: number,
  cap: number,
  opts: { slow?: boolean } = {},
): number {
  if (current >= cap) return current
  const gap = cap - current
  const mul = opts.slow ? 0.25 : 1
  const gain = Math.max(
    1,
    Math.min(
      gap,
      Math.ceil(cap * 0.004 * mul) + Math.floor(gap / (opts.slow ? 120 : 40)),
    ),
  )
  return Math.min(cap, current + gain)
}

/**
 * 自然恢复：eff_* 缓慢升向 max_*；gin/sen/kee 升向各自 eff_*。
 * 对齐 MUD「气血/精力/心神」随时间回复的 POC。
 */
export function tickNaturalRegen(p: PlayerMudStats): PlayerMudStats {
  let eff_gin = healToward(p.eff_gin, p.max_gin, { slow: true })
  let eff_sen = healToward(p.eff_sen, p.max_sen, { slow: true })
  let eff_kee = healToward(p.eff_kee, p.max_kee, { slow: true })

  let gin = healToward(p.gin, eff_gin)
  let sen = healToward(p.sen, eff_sen)
  let kee = healToward(p.kee, eff_kee)

  gin = Math.min(gin, eff_gin)
  sen = Math.min(sen, eff_sen)
  kee = Math.min(kee, eff_kee)

  if (
    gin === p.gin &&
    sen === p.sen &&
    kee === p.kee &&
    eff_gin === p.eff_gin &&
    eff_sen === p.eff_sen &&
    eff_kee === p.eff_kee
  ) {
    return p
  }

  return {
    ...p,
    eff_gin,
    eff_sen,
    eff_kee,
    gin,
    sen,
    kee,
  }
}

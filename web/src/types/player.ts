/**
 * Mirrors `query_entire_dbase()` fields used by original/cmds/usr/hp.c
 * (气血 = kee/eff_kee/max_kee is the vitality / “HP” triplet).
 */
export type PlayerMudStats = {
  gin: number
  eff_gin: number
  max_gin: number
  kee: number
  eff_kee: number
  max_kee: number
  sen: number
  eff_sen: number
  max_sen: number
  atman: number
  max_atman: number
  atman_factor: number
  bellicosity: number
  /**
   * 杀人如麻冷却：Unix 毫秒时间戳，早于此刻不可再施展（对应 timer/sharen + 20s）
   */
  sharen_ruma_ready_at?: number
  force: number
  max_force: number
  force_factor: number
  potential: number
  learned_points: number
  mana: number
  max_mana: number
  mana_factor: number
  /** 评价 score */
  score: number
  combat_exp: number
  /** 食物 / 饮水：与 hp.c 一样用当前值与容量比例 */
  food: number
  max_food: number
  water: number
  max_water: number
  /** 显示用等级行（简化：不实现 1000 万经验分支） */
  level: number
  levelSubTenth: number
  levelSubOne: number
  /**
   * 冰纨天障 buff：对应 query_temp("apply/iron-cloth")，叠加到铁布衫吸收公式。
   * 值 = spring-water_level / 2，持续 600s（POC 不计时，手动清除或覆盖）。
   */
  applyIronCloth?: number
  /**
   * 映月流辉残影：对应 query_temp("pfm/hs_yingyueliuhui")，受击时 50% 概率消耗一层免伤。
   */
  mirrorImageCharges?: number
}

/**
 * 对应 F_SKILL：`skills` 等级 + `skill_map`（enable 某类武功到具体 skill id）。
 * 基本武功见 `daemon/skill/{force,move,...}.c` 的 `skill_class: "basic"`。
 */
export type PlayerSkillBook = {
  /** skill id → 等级（与 query_skill 一致） */
  levels: Record<string, number>
  /** skill id → 已投入潜能（query_learned），用于 skills 行末 XXXXX 与变色条件 */
  learned?: Record<string, number>
  /**
   * enable 通道 → 施展时使用的武功 id。
   * 如 sword→太极剑法、staff→打狗棒法、force→静行心法/寒梅心法、
   * dodge/move→金虹步法/暗香浮影等（对应 `skill_map`；轻功 step 两道常同步）。
   */
  enableMap: Record<string, string>
}

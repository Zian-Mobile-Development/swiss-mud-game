import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

/** POC 初始数值，风格接近 help 里的 hp 示例。 */
export const INITIAL_PLAYER_STATS: PlayerMudStats = {
  gin: 4086,
  eff_gin: 4086,
  max_gin: 4086,
  kee: 5001,
  eff_kee: 5001,
  max_kee: 5001,
  sen: 4081,
  eff_sen: 4086,
  max_sen: 4086,
  atman: 1125,
  max_atman: 1125,
  atman_factor: 0,
  bellicosity: 12,
  force: 1385,
  max_force: 1385,
  force_factor: 70,
  potential: 3_200_000,
  learned_points: 113_121,
  mana: 1109,
  max_mana: 1109,
  mana_factor: 0,
  score: 946_454,
  combat_exp: 500_000,
  food: 0,
  max_food: 200,
  water: 0,
  max_water: 200,
  level: 34,
  levelSubTenth: 8,
  levelSubOne: 5,
}

/**
 * 基本内功/轻功/招架/拳脚/基本剑法/基本杖法 + 太极剑法 + 杀人剑法 + 打狗棒法；
 * `enableMap.sword` / `enableMap.staff` 决定普通攻击时的武功。
 */
export const INITIAL_SKILL_BOOK: PlayerSkillBook = {
  levels: {
    force: 80,
    move: 80,
    dodge: 80,
    parry: 80,
    unarmed: 80,
    sword: 80,
    staff: 80,
    'taiji-sword': 300,
    'sharen-sword': 120,
    'dagou-stick': 200,
  },
  /** 与 skills.c 中 lrn 一致；示例值满足部分「可升级」紫色条件 */
  learned: {
    force: 7000,
    move: 7000,
    dodge: 7000,
    parry: 7000,
    unarmed: 7000,
    sword: 7000,
    staff: 7000,
    'taiji-sword': 15000,
    'sharen-sword': 15000,
    'dagou-stick': 15000,
  },
  enableMap: {
    staff: 'dagou-stick',
  },
}

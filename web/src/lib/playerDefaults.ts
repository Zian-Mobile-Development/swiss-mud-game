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
 * 高级内功：`jingxing.c`（静行心法）、`hanmei-force.c`（寒梅心法）等 `usage/force`。
 * `enableMap.sword` / `staff` 决定普攻武功；`enableMap.force` 决定运转的内功心法（与 `query_skill_mapped("force")` 一致）。
 * 华山演示：清风十三式 + 寒梅心法 触发 `qingfeng-sword.c` 式内劲追击（见 `web/src/lib/qingfengHanmei.ts`）。
 * 秋水剑法 `huanhua-sword.c` 本身无 hit_ob；特技见 `quanli/huanhua-sword/jingtianyijian.c`。
 * 轻功：`jinhong-steps.c`（金虹步法 / assassin）、`anxiang-steps.c`（暗香浮影 / huashan）；enable 任一道会同步 dodge+move。
 * 左手剑 `lefthand-sword.c`（assassin）；特技 `duxin.c` 右手诀；可与 `enable sword lefthand-sword` 切换。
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
    /** 静行心法（assassin）、寒梅心法（huashan），见 map/skills.json / 原版 .c */
    jingxing: 150,
    'hanmei-force': 120,
    /** 华山：清风十三式（与 hanmei-force hit_ob 联动）；浣花系秋水剑法（无寒梅 hit_ob） */
    'qingfeng-sword': 140,
    /** 金虹步法（苍龙乍现）；暗香浮影（夜雪初积） */
    'jinhong-steps': 160,
    'anxiang-steps': 100,
    'lefthand-sword': 150,
    'iron-cloth': 80,
    'spring-water': 120,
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
    jingxing: 15000,
    'hanmei-force': 15000,
    'qingfeng-sword': 15000,
    'huanhua-sword': 15000,
    'jinhong-steps': 15000,
    'anxiang-steps': 15000,
    'lefthand-sword': 15000,
    'iron-cloth': 7000,
    'spring-water': 15000,
  },
  enableMap: {
    staff: 'dagou-stick',
    /** 与清风剑法演示寒梅内劲；可改 `enable force jingxing` */
    force: 'hanmei-force',
    sword: 'qingfeng-sword',
    /** 轻功：与 move 同步，见 enableSkill tryEnable */
    dodge: 'jinhong-steps',
    move: 'jinhong-steps',
    'iron-cloth': 'spring-water',
  },
}

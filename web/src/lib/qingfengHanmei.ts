/**
 * 寒梅心法 × 华山剑法 —— 与原版对应关系
 *
 * - `daemon/skill/huanhua-sword.c`（秋水剑法 / skill_class npc）：**无** `hit_ob`，也**不**检查
 *   `query_skill_mapped("force")`。同目录仅有招式表；特技在 `daemon/class/quanli/huanhua-sword/jingtianyijian.c`。
 * - `daemon/skill/qingfeng-sword.c`（清风十三式 / huashan）：`mixed hit_ob(...)` 在 **华山玩家** 且
 *   **`skill_map force == "hanmei-force"`** 时，按 `qingfeng-act` 招式与等级对目标追加 **gin/kee/sen**
 *   类魔法伤害，并有黄字「浑身一麻，似乎已被…内劲所伤」。
 *
 * POC 仅模拟 **qingfeng-sword + enable force hanmei-force** 的追加内劲伤（不校验门派）。
 */
import { HIY, NOR } from '@/lib/mudAnsi'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

const PROC_CHANCE = 0.38

function isQingfengMappedAttack(
  skillId: string,
  book: PlayerSkillBook,
): boolean {
  if (skillId === 'qingfeng-sword') return true
  /** 若未带高级 id、但 sword 通道 enable 到清风，仍算清风剑路 */
  if (
    skillId === 'sword' &&
    book.enableMap['sword'] === 'qingfeng-sword' &&
    (book.levels['qingfeng-sword'] ?? 0) > 0
  ) {
    return true
  }
  return false
}

export function tryQingfengHanmeiSecondaryDamage(input: {
  skillId: string
  skillBook: PlayerSkillBook
  player: PlayerMudStats
  opponentName: string
}): { dmg: number; line: string } | null {
  if (!isQingfengMappedAttack(input.skillId, input.skillBook)) return null
  if (input.skillBook.enableMap['force'] !== 'hanmei-force') return null
  if (Math.random() > PROC_CHANCE) return null

  const p = input.player
  const qfLv = input.skillBook.levels['qingfeng-sword'] ?? 0
  /** 对齐 hit_ob 里 F_LEVEL->get_level(combat_exp) 的量级感，取弱近似 */
  const levelBonus = Math.min(200, Math.floor(p.combat_exp / 25_000))
  const raw = (p.force_factor ?? 0) + qfLv + levelBonus
  const dmg = Math.max(14, Math.floor(raw * 0.52))
  const line = `${HIY}${input.opponentName}浑身一麻，似乎已被你的内劲所伤。${NOR}`
  return { dmg, line }
}

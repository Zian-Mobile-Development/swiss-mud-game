import type { PlayerSkillBook } from '@/types/player'
import type { SkillsPayload } from '@/types/mud'
import { renderAnsiToReact } from '@/lib/ansiRender'
import { ESC } from '@/lib/mudAnsi'
import { getSkillDisplayName, getSkillType } from '@/lib/skillCatalog'
import {
  getSkillActionRows,
  substituteMudCombatPlaceholders,
  weaponDisplayForSkill,
} from '@/lib/skillCombat'
import {
  isLearnedPotFull,
  skillLevelDescription,
} from '@/lib/skillLevels'
import { getPerformEntries } from '@/lib/skillPerform'
import { isAdvanceEnableSkill } from '@/lib/enableSkill'

/** 已学武功中第一条带 ANSI 的 action，供侧栏展示（与 map/skills.json / ansi.h 一致） */
function firstColoredActionLine(
  catalog: SkillsPayload | null,
  skillIds: string[],
): { skillId: string; text: string } | null {
  if (!catalog) return null
  for (const id of skillIds) {
    const rows = getSkillActionRows(catalog, id)
    const row = rows?.find((r) => r.action.includes(ESC))
    if (!row) continue
    const w = weaponDisplayForSkill(id)
    const text = substituteMudCombatPlaceholders(row.action, {
      attacker: '你',
      victim: '对手',
      weapon: w.weapon,
      verbWeapon: w.verbWeapon,
      limb: '胸口',
    })
    return { skillId: id, text }
  }
  return null
}

type Props = {
  book: PlayerSkillBook
  catalog: SkillsPayload | null
  /** 仅对可 enable 的高级武功行生效（对应 enable &lt;通道&gt; &lt;武功&gt;） */
  onAdvanceSkillClick?: (skillId: string) => void
}

/**
 * 与 cmds/usr/skills.c 列表行一致：
 * sprintf("%s%s%-40s - %-10s %3d/%5d\n", 紫色?, ＊?, name(id), skill_level(), level, learned)
 */
export function PlayerSkillsPanel({
  book,
  catalog,
  onAdvanceSkillClick,
}: Props) {
  const mappedValues = new Set(Object.values(book.enableMap))
  const ids = Object.keys(book.levels).sort((a, b) =>
    a.localeCompare(b, 'en'),
  )
  const count = ids.length
  const coloredPreview = firstColoredActionLine(catalog, ids)

  const enabledIds = ids.filter((id) => mappedValues.has(id))
  const performRows = enabledIds.filter(
    (id) => (getPerformEntries(catalog, id)?.length ?? 0) > 0,
  )

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 text-zinc-300">
      {/* ── skills（武功列表） ── */}
      <div className="flex shrink-0 min-w-0 flex-col gap-2">
        <h3 className="shrink-0 border-b border-zinc-800 pb-2 text-[11px] font-medium uppercase tracking-wider text-cyan-700/90">
          skills（武功列表）
        </h3>
        <p className="shrink-0 text-[12px] leading-snug text-zinc-500">
          你目前共学过 {count} 种技能（格式同原版{' '}
          <span className="font-mono text-zinc-600">cmds/usr/skills.c</span>
          ）。
        </p>
        {coloredPreview ? (
          <p className="shrink-0 text-[10px] leading-snug text-zinc-500">
            <span className="text-zinc-600">
              招式叙述示例（{getSkillDisplayName(catalog, coloredPreview.skillId)}
              ）：
            </span>{' '}
            <span className="font-mono text-zinc-300">
              {renderAnsiToReact(coloredPreview.text)}
            </span>
          </p>
        ) : null}
        <ul className="min-h-0 space-y-0.5 font-mono text-[12px] leading-relaxed">
          {ids.map((id) => {
            const level = book.levels[id] ?? 0
            const learned = book.learned?.[id] ?? 0
            const name = getSkillDisplayName(catalog, id)
            const type = getSkillType(catalog, id)
            const prof = skillLevelDescription(type, level)
            const mapped = mappedValues.has(id)
            const mark = mapped ? '＊' : '  '
            const potFull = isLearnedPotFull(level, learned)
            const label = `${name} (${id})`
            const nums = `${String(level).padStart(3, ' ')}/${String(learned).padStart(5, ' ')}`
            const canEnable =
              Boolean(onAdvanceSkillClick) &&
              isAdvanceEnableSkill(catalog, id)
            return (
              <li
                key={id}
                role={canEnable ? 'button' : undefined}
                tabIndex={canEnable ? 0 : undefined}
                onClick={
                  canEnable
                    ? () => onAdvanceSkillClick?.(id)
                    : undefined
                }
                onKeyDown={
                  canEnable
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onAdvanceSkillClick?.(id)
                        }
                      }
                    : undefined
                }
                className={`flex min-w-0 items-baseline gap-x-2 border-b border-zinc-800/40 py-1 last:border-0 ${potFull ? 'text-fuchsia-300/95' : ''} ${canEnable ? 'cursor-pointer rounded-sm select-none hover:bg-zinc-800/50' : ''}`}
                title={
                  canEnable
                    ? '点击：将此武功 enable 到对应种类（等同 enable 指令）'
                    : undefined
                }
              >
                <span className="w-5 shrink-0 text-center text-zinc-500">
                  {mark}
                </span>
                <span
                  className="min-w-0 flex-1 truncate text-zinc-200"
                  title={label}
                >
                  {label}
                </span>
                <span className="ml-auto flex shrink-0 items-baseline font-mono text-[12px] leading-none">
                  <span className="text-zinc-600"> - </span>
                  <span className="inline-block w-[10ch] text-left text-amber-200/90">
                    {prof}
                  </span>
                  <span className="whitespace-pre text-cyan-500/95">
                    {' '}
                    {nums}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      {/* ── perform（特技） ── */}
      <div className="flex shrink-0 min-w-0 flex-col gap-2 border-t border-zinc-800 pt-3">
        <h3 className="shrink-0 border-b border-zinc-800 pb-2 text-[11px] font-medium uppercase tracking-wider text-violet-600/90">
          perform（特技）
        </h3>
        <p className="shrink-0 text-[10px] leading-snug text-zinc-600">
          仅列出当前已{' '}
          <span className="text-zinc-500">enable</span> 的武功；数据来自{' '}
          <span className="font-mono text-zinc-500">
            daemon/class/…/&lt;招式&gt;.c
          </span>
          ，与 <span className="font-mono">perform</span> 指令对应。
        </p>
        {performRows.length > 0 ? (
          <ul className="space-y-2 text-[11px] leading-snug text-zinc-400">
            {performRows.map((id) => {
              const list = getPerformEntries(catalog, id)
              if (!list?.length) return null
              const sname = getSkillDisplayName(catalog, id)
              return (
                <li key={`pf-${id}`}>
                  <span className="text-cyan-700/90">{sname}</span>
                  <ul className="ml-2 mt-0.5 space-y-0.5 font-mono">
                    {list.map((p) => (
                      <li key={p.id}>
                        <span className="text-zinc-300">
                          {p.name ? `「${p.name}」` : p.id}
                        </span>
                        <span className="text-zinc-600">
                          {' '}
                          · perform {p.id}
                        </span>
                        {p.minSkillLevel != null ? (
                          <span className="text-zinc-500">
                            {' '}
                            · ≥{p.minSkillLevel} 级
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[11px] leading-snug text-zinc-600">
            当前已 enable 的武功中没有可展示的特技，或尚未将带特技的武功 enable
            到对应通道。
          </p>
        )}
      </div>

      <p className="shrink-0 border-t border-zinc-800 pt-2 text-[10px] leading-snug text-zinc-600">
        ＊ 表示该武功 id 在 skill_map 中（已 enable 到某通道）。可点击高级武功行以
        enable（基本武功行无效）。熟练度档为 level÷20 对应 skill_level_desc（武功）或
        knowledge_level_desc（knowledge）。
      </p>
    </div>
  )
}

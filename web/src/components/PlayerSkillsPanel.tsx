import type { PlayerSkillBook } from '@/types/player'
import type { SkillsPayload } from '@/types/mud'
import { getSkillDisplayName, getSkillType } from '@/lib/skillCatalog'
import {
  isLearnedPotFull,
  skillLevelDescription,
} from '@/lib/skillLevels'
import { getPerformEntries } from '@/lib/skillPerform'

type Props = {
  book: PlayerSkillBook
  catalog: SkillsPayload | null
}

/**
 * 与 cmds/usr/skills.c 列表行一致：
 * sprintf("%s%s%-40s - %-10s %3d/%5d\n", 紫色?, ＊?, name(id), skill_level(), level, learned)
 */
export function PlayerSkillsPanel({ book, catalog }: Props) {
  const mappedValues = new Set(Object.values(book.enableMap))
  const ids = Object.keys(book.levels).sort((a, b) =>
    a.localeCompare(b, 'en'),
  )
  const count = ids.length

  return (
    <div className="space-y-2 rounded-lg border border-zinc-700/80 bg-zinc-950/60 p-3 text-zinc-300">
      <h3 className="border-b border-zinc-800 pb-2 text-[11px] font-medium uppercase tracking-wider text-cyan-700/90">
        skills（武功列表）
      </h3>
      <p className="text-[12px] leading-snug text-zinc-500">
        你目前共学过 {count} 种技能（格式同原版{' '}
        <span className="font-mono text-zinc-600">cmds/usr/skills.c</span>
        ）。
      </p>
      <ul className="space-y-0.5 font-mono text-[12px] leading-relaxed">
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
          return (
            <li
              key={id}
              className={`flex min-w-0 items-baseline gap-x-2 border-b border-zinc-800/40 py-1 last:border-0 ${potFull ? 'text-fuchsia-300/95' : ''}`}
            >
              <span className="w-5 shrink-0 text-center text-zinc-500">
                {mark}
              </span>
              <span className="min-w-0 flex-1 truncate text-zinc-200" title={label}>
                {label}
              </span>
              <span className="ml-auto flex shrink-0 items-baseline font-mono text-[12px] leading-none">
                <span className="text-zinc-600"> - </span>
                <span className="inline-block w-[10ch] text-left text-amber-200/90">
                  {prof}
                </span>
                <span className="whitespace-pre text-cyan-500/95"> {nums}</span>
              </span>
            </li>
          )
        })}
      </ul>

      {ids.some((id) => (getPerformEntries(catalog, id)?.length ?? 0) > 0) ? (
        <div className="border-t border-zinc-800 pt-2">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-violet-600/90">
            perform（特技）
          </p>
          <p className="mb-2 text-[10px] leading-snug text-zinc-600">
            数据来自{' '}
            <span className="font-mono text-zinc-500">
              daemon/class/&lt;门派&gt;/&lt;武功id&gt;/&lt;招式&gt;.c
            </span>
            ，与原版 <span className="font-mono">perform</span> 指令对应。
          </p>
          <ul className="space-y-2 text-[11px] leading-snug text-zinc-400">
            {ids.map((id) => {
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
                        <span className="text-zinc-600"> · perform {p.id}</span>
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
        </div>
      ) : null}

      <p className="text-[10px] leading-snug text-zinc-600">
        ＊ 表示该武功 id 在 skill_map 中（已 enable 到某通道）；熟练度档为 level÷20
        对应 skill_level_desc（武功）或 knowledge_level_desc（knowledge）。
      </p>
    </div>
  )
}

export type RoomCoor = {
  x: number | null
  y: number | null
  z: number | null
}

/**
 * 从 NPC 的 .c 由 `tools/extract-npc-lpc.mjs` 抽取的静态字段（与 inherit NPC 中 set 对应）。
 */
/** smartd.c auto_npc_setup(..., char_type, my_char, level) 的静态参数 */
export type NpcAutoNpcSetup = {
  char_type: string
  /** npclist 行 id，与 std/char/npc_*.c 中 "npc" 一致 */
  my_char: string
  /** 1=NPC_BAS … 5=NPC_ANN，见 map/npc-archetypes.json tierBySmartdLevel */
  level: number
}

export type NpcLpcBlueprint = {
  displayName?: string
  ids?: string[]
  class?: string
  attitude?: string
  combat_exp?: number
  max_kee?: number
  max_gin?: number
  max_sen?: number
  eff_kee?: number
  eff_gin?: number
  eff_sen?: number
  skills?: Record<string, number>
  mapSkill?: Record<string, string>
  flags?: Record<string, boolean>
  /** carry_object(__DIR__"…") 的相对路径片段 */
  equipment?: string[]
  /** 首条 auto_npc_setup；多条时见 autoNpcSetups */
  autoNpcSetup?: NpcAutoNpcSetup
  autoNpcSetups?: NpcAutoNpcSetup[]
}

/**
 * 由 tools/extract-map.mjs 将 lpc.autoNpcSetup 接到 npclist 行（perform_* 为 class/path/skill/perform，供 universal_pfm）。
 */
export type NpcSmartdBlueprint = {
  tier: string
  level: number
  char_type: string
  my_char: string
  /** std/char/npc_*.c 中该 archetype 的 mapping 行 */
  npclist: Record<string, string> | null
  /** 表中无此 my_char（含 random 特例） */
  missingNpclist?: true
}

export type Room = {
  /** 虚拟路径，与 npc.json / rooms.json 的 key 一致（仅 npc 条目必带） */
  id?: string
  file: string
  short: string | null
  /** LPC 颜色宏，如 HIW、HIR（来自 set("short", HIW"…"NOR)） */
  shortColor?: string
  long: string | null
  longNight: string | null
  longDay: string | null
  exits: Record<string, string>
  coor: RoomCoor | null
  map: string | null
  /** 房间内 set("objects") 解析到、且落在 npc.json 目录下的虚拟路径 */
  spawnNpcs?: string[]
  /** 同上，落在 objects.json（/npc/obj/） */
  spawnItems?: string[]
  /** 其它解析到的路径（如 __DIR__"obj/sand"），不在上述两份目录 */
  spawnMisc?: string[]
  /** 仅 npc.json / objects.json 条目：作为房间刷怪出现在哪些房间 */
  rooms?: string[]
  /** 仅 npc.json：从 LPC 抽取的 set_name / set_skill / map_skill 等 */
  lpc?: NpcLpcBlueprint
  /** 仅 npc.json：auto_npc_setup → npclist 档案（与 adm/daemons/smartd.c 一致） */
  smartd?: NpcSmartdBlueprint
}

export type RoomsPayload = {
  generatedAt: string
  mudlibRoot: string
  sourceGlob: string
  stats: Record<string, number>
  rooms: Record<string, Room>
}

/** NPC 档案（与房间同结构：short/long/exits 等来自 .c 解析） */
export type NpcsPayload = {
  generatedAt: string
  mudlibRoot: string
  sourceGlob: string
  stats: Record<string, number>
  npcs: Record<string, Room>
}

/** 物件（含 /npc/obj/ 等路径下的 .c） */
export type ObjectsPayload = {
  generatedAt: string
  mudlibRoot: string
  sourceGlob: string
  stats: Record<string, number>
  objects: Record<string, Room>
}

export type SkillsPayload = {
  generatedAt: string
  design: {
    inherit: string
    macro: string
    description: string
    perform?: string
  }
  enableTypes: Record<string, string>
  stats: {
    skillFiles: number
    skillsWithCombatAction?: number
    [k: string]: number | undefined
  }
  skills: Record<string, unknown>
}

/** map/npc-archetypes.json：五张 npclist 全量（不依赖单个 NPC 文件） */
export type NpcArchetypesPayload = {
  generatedAt: string
  mudlibRoot: string
  sources: { tier: string; file: string; level: number }[]
  tierBySmartdLevel: Record<string, string>
  tiers: Record<string, Record<string, Record<string, string>>>
  byNpcIdLastWins: Record<
    string,
    { tier: string; level: number; row: Record<string, string> }
  >
}

export type GameData = {
  rooms: RoomsPayload
  skills: SkillsPayload
  npcs: NpcsPayload
  objects: ObjectsPayload
  npcArchetypes?: NpcArchetypesPayload
}

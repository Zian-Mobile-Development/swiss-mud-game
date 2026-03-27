# NPC 数据架构（原版 LPC → 本地 JSON → 前端）

## 1. 原版里一条 NPC 有什么

以 `original/d/baiyun/npc/annguard.c` 为例，典型 `inherit NPC` 文件包含：

| 类别 | 例（LPC） | 说明 |
|------|-----------|------|
| 身份 | `set_name(HIY"南王府护卫"NOR, ({ "nanwang bodyguard", ... }))` | 显示名、英文 id（别名） |
| 叙述 | `set("long", "...")` | 已随房间图一并抽取到 `long` |
| 门派/态度 | `set("class")`, `set("attitude")` | 剧情与 AI 用 |
| 三维气血上限 | `set("max_kee" \| "max_gin" \| "max_sen")` | 战斗目标 HP 等可对齐 |
| 经验 | `set("combat_exp")` | 命中/闪避等可对齐 |
| 武功等级 | `set_skill("spear", 200)` 多条 | 本地战斗可模拟对手强度 |
| 映射 | `map_skill("spear", "eclipse-spear")` | 与玩家 `enable` 同理 |
| 装备 | `carry_object(__DIR__"obj/heavyspear")->wield()` | 仅路径，可后续接物件表 |
| 行为 | `smart_fight`, `die`, `invocation`… | **逻辑代码**，不导出为 JSON，将来用脚本 ID 或状态机适配 |

## 2. 导出分层（当前与后续）

1. **地图层（已有）**  
   `map/rooms.json` + `spawnNpcs` + `npc.json` 基础条目：`file`, `short`, `long`, `rooms[]` 等。

2. **LPC 静态层（新增）**  
   `tools/extract-npc-lpc.mjs`：`parseNpcLpc(content)` 用正则从 `.c` 抽出可序列化字段，写入每条 NPC 的 **`lpc`** 对象（与 `extract-map.mjs` 一并生成）。

3. **Smart NPC 档案层（与 `adm/daemons/smartd.c` 对齐）**  
   原版里大量 NPC 通过 **`auto_npc_setup(..., char_type, my_char, level)`** 从 **`std/char/npc_bas.c` / `npc_mid.c` / `npc_adv.c` / `npc_041.c` / `npc_ann.c`** 的 **`mapping *npctype`** 取档；`smartd.c` 里 **`universal_pfm`** 使用的 **`perform_*`** 字符串（`class/路径/skill/招式`）定义在这些表的每一行里，而不是在 `smartd.c` 本体的巨型 `switch` 里。  
   - **`map/npc-archetypes.json`**：`tools/extract-npc-archetypes.mjs` 从上述五个文件解析出的 **全量 npclist**（按 `tier` 分桶；`tierBySmartdLevel` 对应 `level` 参数）。  
   - **`npc.json` 单条 `smartd`**：若该 NPC 的 `.c` 能解析出 **`auto_npc_setup`**，则 `extract-map.mjs` 会把对应 **`npclist` 行**（含 `perform_weapon_attack` 等）挂到该 NPC 上，便于前端或以后 AI 与原版「招式 id」对齐。  
   - **未覆盖**：未调用 `auto_npc_setup`、仅手写 `set_skill` 的 NPC 只有 **`lpc`**，没有 **`smartd`**；`smartd.c` 里按 `me->query("npc")` 分支的 **即时 AI**（`ccommand("perform …")`）仍未序列化，需单独行为脚本。

4. **运行时行为层（未做）**  
   `perform` 连招、`ccommand`、任务状态 → 需要单独 **行为表**（如 `npcBehavior: { combatScript: 'baiyun_annguard' }`）或嵌入 AI，不混在蓝图里。

## 3. TypeScript：`Room` + `lpc` + `smartd`

`npc.json` 中单条与房间条目共用 `Room` 形；**NPC 条目必含 `id`（与 JSON 的 key 相同）**，并扩展 **`lpc?: NpcLpcBlueprint`**、**`smartd?: NpcSmartdBlueprint`**（有 `auto_npc_setup` 时）。路径分类：`…/npc/…` 且下一层不是 `obj` 的为 NPC，`…/npc/obj/…` 为物件。前端专用工具见 `web/src/lib/npcBlueprint.ts`（显示名、默认气血等）。全表 npclist 类型见 **`NpcArchetypesPayload`**（`web/src/types/mud.ts`）。

## 4. 前端「NPC 部件」怎么用

- **展示**：优先 `lpc.displayName`，否则 `short`，再否则从 `long` 截断（与现有一致）。
- **战斗 POC**：对手 `maxHp` 优先 `lpc.max_kee`，缺省回退常量。
- **以后**：用 `lpc.skills` / `lpc.mapSkill` 驱动对手攻防档位；用 `skills.json` 查招式表；若有 **`smartd.npclist`**，其 **`perform_*`** 与原版 **`universal_pfm`** 路径一致，可对接 `perform`；行为脚本再对接 `smartd.c` 里未导出的分支逻辑。

## 5. 局限与迭代

- `set_name` 仅覆盖常见 `宏?"中文"NOR, ({ ... })` 形式；更怪的宏组合需补正则。
- `carry_object` 只记 `__DIR__"相对路径"`，不解析 `->wield()` 链上其它 API。
- 多继承、`#include` 展开、`call_other` 动态设值：**不会**出现在 `lpc` 里，需手工补丁或运行时读档。

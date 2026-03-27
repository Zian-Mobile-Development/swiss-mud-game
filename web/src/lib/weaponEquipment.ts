/**
 * 对应 original/cmds/std/wield.c、unwield.c 的简化 POC：
 * - 身上物品列表 + 单手持兵器（原版可多件同时 wield，此处仅一手以控复杂度）
 * - 无 disarmed / 门派 / 经验门槛等检查（可后续从 objects.json 扩展）
 */

import { weaponDisplayForSkill, type WeaponDisplay } from '@/lib/skillCombat'

export type { WeaponDisplay }

export type PlayerWeaponState = {
  /** 物品 id，见 WIELDABLE_CATALOG */
  inventoryIds: string[]
  /** 当前作武器持于手中的物品 id；null 表示徒手 */
  wieldedId: string | null
}

export type WieldableDef = {
  name: string
  verbWeapon: string
  /** 与 enable 种类、基本武功 id 一致 */
  channel: 'sword' | 'staff'
}

/** POC 默认兵器（名称用于 $w/$v，与 wield_msg 叙述一致） */
export const WIELDABLE_CATALOG: Record<string, WieldableDef> = {
  'poc-jian': { name: '长剑', verbWeapon: '剑', channel: 'sword' },
  'poc-gun': { name: '青竹棒', verbWeapon: '棍', channel: 'staff' },
}

export const INITIAL_WEAPON_STATE: PlayerWeaponState = {
  inventoryIds: ['poc-jian', 'poc-gun'],
  wieldedId: 'poc-jian',
}

export function getWeaponDisplayForCombat(
  state: PlayerWeaponState,
): { weapon: string; verbWeapon: string } | null {
  if (!state.wieldedId) return null
  const d = WIELDABLE_CATALOG[state.wieldedId]
  if (!d) return null
  return { weapon: d.name, verbWeapon: d.verbWeapon }
}

/**
 * 持兵对应 enable 通道（与 LPC `weapon->query("skill_type")` / 基本武功 id 一致）。
 * 徒手为 `unarmed`。
 */
export function getWieldedEnableChannel(
  state: PlayerWeaponState,
): 'sword' | 'staff' | 'unarmed' {
  if (!state.wieldedId) return 'unarmed'
  const d = WIELDABLE_CATALOG[state.wieldedId]
  if (!d) return 'unarmed'
  return d.channel
}

/**
 * 战报 $w/$v：徒手用拳脚；持兵时仅当兵器种类与当前武功相符才用手持物名（否则回退为按 skillId 推断）。
 */
export function resolveCombatWeaponDisplay(
  weaponState: PlayerWeaponState,
  skillId: string,
): WeaponDisplay {
  if (skillId === 'unarmed') {
    return weaponDisplayForSkill('unarmed')
  }
  const held = getWeaponDisplayForCombat(weaponState)
  if (!held || !weaponState.wieldedId) {
    return weaponDisplayForSkill(skillId)
  }
  const def = WIELDABLE_CATALOG[weaponState.wieldedId]
  if (!def) return weaponDisplayForSkill(skillId)

  const isSwordSkill = /-sword$/.test(skillId) || skillId === 'sword'
  const isStaffSkill =
    /-stick$/.test(skillId) || skillId === 'staff' || skillId === 'dagou-stick'

  if (isSwordSkill && def.channel === 'sword') return held
  if (isStaffSkill && def.channel === 'staff') return held
  return weaponDisplayForSkill(skillId)
}

export function formatWieldedSummary(state: PlayerWeaponState): string {
  if (!state.wieldedId) return '徒手'
  const d = WIELDABLE_CATALOG[state.wieldedId]
  return d ? `手持${d.name}` : '徒手'
}

function normalizeArg(arg: string): string {
  return arg.trim().toLowerCase()
}

function findInventoryItemId(
  state: PlayerWeaponState,
  arg: string,
): string | null {
  const q = normalizeArg(arg)
  if (!q) return null
  if (q === 'all') return 'all'
  for (const id of state.inventoryIds) {
    if (id.toLowerCase() === q) return id
    const def = WIELDABLE_CATALOG[id]
    if (def && def.name.toLowerCase().includes(q)) return id
    if (id.toLowerCase().includes(q)) return id
  }
  return null
}

export function formatInventoryLines(state: PlayerWeaponState): string[] {
  const lines: string[] = ['你身上带着：']
  if (state.inventoryIds.length === 0) {
    lines.push('  （空）')
  } else {
    for (const id of state.inventoryIds) {
      const def = WIELDABLE_CATALOG[id]
      const label = def ? `${def.name}（${id}）` : id
      lines.push(`  ${label}`)
    }
  }
  lines.push(
    state.wieldedId
      ? `当前作武器：${WIELDABLE_CATALOG[state.wieldedId]?.name ?? state.wieldedId}`
      : '当前未持兵器。',
  )
  return lines
}

export type WieldUnwieldResult =
  | { ok: true; state: PlayerWeaponState; message: string }
  | { ok: false; message: string }

/**
 * wield all | <id 或名称片段>
 * 对齐 wield.c：身上须有物、未装备；此处 all = 依次尝试，最终持第一件可持兵器。
 */
export function tryWield(
  state: PlayerWeaponState,
  argRaw: string,
): WieldUnwieldResult {
  const arg = argRaw.trim()
  if (!arg) {
    return { ok: false, message: '你要装备什麽武器？' }
  }

  if (normalizeArg(arg) === 'all') {
    for (const id of state.inventoryIds) {
      if (state.wieldedId === id) continue
      if (!WIELDABLE_CATALOG[id]) continue
      const def = WIELDABLE_CATALOG[id]
      const next: PlayerWeaponState = { ...state, wieldedId: id }
      return {
        ok: true,
        state: next,
        message: `你装备${def.name}作武器。`,
      }
    }
    return { ok: true, state, message: '能拿的都拿上了。。。。' }
  }

  const found = findInventoryItemId(state, arg)
  if (!found || found === 'all') {
    return { ok: false, message: '你身上没有这样东西。' }
  }
  if (!WIELDABLE_CATALOG[found]) {
    return { ok: false, message: '这样东西不能当作武器使用。' }
  }
  if (state.wieldedId === found) {
    return { ok: false, message: '你已经装备著了。' }
  }

  const def = WIELDABLE_CATALOG[found]
  const next: PlayerWeaponState = { ...state, wieldedId: found }
  return {
    ok: true,
    state: next,
    message: `你装备${def.name}作武器。`,
  }
}

/**
 * unwield all | <id 或名称片段>
 */
export function tryUnwield(
  state: PlayerWeaponState,
  argRaw: string,
): WieldUnwieldResult {
  const arg = argRaw.trim()
  if (!arg) {
    return { ok: false, message: '你要放下什麽？' }
  }

  if (normalizeArg(arg) === 'all') {
    if (!state.wieldedId) {
      return { ok: false, message: '你没有装备任何武器。' }
    }
    const prev = WIELDABLE_CATALOG[state.wieldedId]?.name ?? '兵器'
    const next: PlayerWeaponState = { ...state, wieldedId: null }
    return {
      ok: true,
      state: next,
      message: `你放下手中的${prev}。`,
    }
  }

  const found = findInventoryItemId(state, arg)
  if (!found || found === 'all') {
    return { ok: false, message: '你身上没有这样东西。' }
  }
  if (state.wieldedId !== found) {
    return { ok: false, message: '你并没有装备这样东西作为武器。' }
  }

  const def = WIELDABLE_CATALOG[found]
  const next: PlayerWeaponState = { ...state, wieldedId: null }
  return {
    ok: true,
    state: next,
    message: `你放下手中的${def?.name ?? '兵器'}。`,
  }
}

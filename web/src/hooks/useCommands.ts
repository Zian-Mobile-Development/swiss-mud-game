/**
 * Command dispatch extracted from GameShell — parses user text input and
 * routes to the appropriate handler (hp, score, enable, wield, look, perform, attack, …).
 */
import { useCallback } from 'react'
import { haltDummyCombat } from '@/lib/combatDummy'
import { isPlayerCombatBusy } from '@/lib/combatBusy'
import { entityActionLines, findEntityByToken } from '@/lib/entityInteractions'
import { formatHpLines } from '@/lib/formatHp'
import { formatScoreLines } from '@/lib/formatScore'
import { formatEnvironmentLook } from '@/lib/roomLook'
import { resolvePerform } from '@/lib/skillPerform'
import {
  executeIronClothPerform,
  isIronClothBuffPerform,
} from '@/lib/ironClothPerform'
import {
  formatEnableChannelQuery,
  formatEnableHelp,
  formatEnableList,
  getPerformEnableBlockMessage,
  tryEnable,
} from '@/lib/enableSkill'
import {
  formatInventoryLines,
  tryUnwield,
  tryWield,
  type PlayerWeaponState,
} from '@/lib/weaponEquipment'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import type { CombatState } from '@/types/combat'
import type { LogKind, LogLine } from '@/types/logLine'
import type { Room, SkillsPayload } from '@/types/mud'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'
import type { RoomEntity } from '@/types/interaction'

export type CommandDeps = {
  appendLog: (text: string | LogLine, kind?: LogKind) => void
  /** Current player state (via ref for freshness in async contexts) */
  playerRef: React.RefObject<PlayerMudStats>
  combat: CombatState
  combatRef: React.RefObject<CombatState>
  combatBusyRef: React.RefObject<boolean>
  attackAbortRef: React.MutableRefObject<AbortController | null>
  attackStopReasonRef: React.MutableRefObject<'halt' | 'perform' | null>
  currentRoom: Room | null
  roomId: string
  roomEntities: RoomEntity[]
  hasRoomTarget: (id: string) => boolean
  resolveShort: (id: string) => string | null
  skillBook: PlayerSkillBook
  setSkillBook: React.Dispatch<React.SetStateAction<PlayerSkillBook>>
  skillsCatalog: SkillsPayload | null
  weaponState: PlayerWeaponState
  setWeaponState: React.Dispatch<React.SetStateAction<PlayerWeaponState>>
  setPlayer: React.Dispatch<React.SetStateAction<PlayerMudStats>>
  setCombat: React.Dispatch<React.SetStateAction<CombatState>>
  executeAttack: (targetToken: string) => Promise<void>
  executePerformCombat: (resolved: {
    skillId: string
    entry: SkillPerformEntry
  }) => Promise<void>
}

export function useCommands(deps: CommandDeps) {
  const {
    appendLog,
    playerRef,
    combat,
    combatRef,
    combatBusyRef,
    attackAbortRef,
    attackStopReasonRef,
    currentRoom,
    roomId,
    roomEntities,
    hasRoomTarget,
    resolveShort,
    skillBook,
    setSkillBook,
    skillsCatalog,
    weaponState,
    setWeaponState,
    setPlayer,
    setCombat,
    executeAttack,
    executePerformCombat,
  } = deps

  const runCommand = useCallback(
    (raw: string) => {
      const trimmed = raw.trim()
      if (!trimmed) return
      appendLog(`> ${trimmed}`, 'command')

      const words = trimmed.split(/\s+/).filter(Boolean)
      const w0 = words[0]?.toLowerCase() ?? ''
      const targetArg = words.slice(1).join(' ').trim()

      if (w0 === 'hp') {
        for (const line of formatHpLines(playerRef.current)) {
          appendLog(line)
        }
        return
      }

      if (w0 === 'score' || w0 === 'sc') {
        if (words.length > 1) {
          appendLog('你只可以察看自己的状态。')
          return
        }
        for (const line of formatScoreLines({
          player: playerRef.current,
          skillBook,
          catalog: skillsCatalog,
          weaponState,
        })) {
          appendLog(line)
        }
        return
      }

      if (w0 === 'enable' || w0 === 'enb') {
        const rest = words.slice(1)
        if (!skillsCatalog) {
          appendLog('（武功数据未就绪。）')
          return
        }
        if (rest.length === 0) {
          for (const line of formatEnableList(skillsCatalog, skillBook)) {
            appendLog(line)
          }
          return
        }
        if (rest.length === 1 && rest[0] === '?') {
          for (const line of formatEnableHelp(skillsCatalog, skillBook)) {
            appendLog(line)
          }
          return
        }
        if (rest.length === 1) {
          for (const line of formatEnableChannelQuery(
            skillsCatalog,
            skillBook,
            rest[0],
          )) {
            appendLog(line)
          }
          return
        }
        const channel = rest[0].toLowerCase()
        const mapTo = rest.slice(1).join(' ').trim()
        const r = tryEnable(skillsCatalog, skillBook, channel, mapTo)
        if (r.ok) {
          setSkillBook(r.book)
        }
        appendLog(r.message)
        return
      }

      if (w0 === 'inventory' || w0 === 'inv' || w0 === 'i') {
        for (const line of formatInventoryLines(weaponState)) {
          appendLog(line, 'meta')
        }
        return
      }

      if (w0 === 'wield' || w0 === 'wi') {
        const rest = words.slice(1).join(' ').trim()
        const r = tryWield(weaponState, rest)
        if (r.ok) setWeaponState(r.state)
        appendLog(r.message, 'meta')
        return
      }

      if (w0 === 'unwield' || w0 === 'uw') {
        const rest = words.slice(1).join(' ').trim()
        const r = tryUnwield(weaponState, rest)
        if (r.ok) setWeaponState(r.state)
        appendLog(r.message, 'meta')
        return
      }

      if (
        w0 === 'halt' ||
        w0 === 'stop' ||
        w0 === '逃' ||
        w0 === '结束'
      ) {
        if (combat.status === 'fighting') {
          attackStopReasonRef.current = 'halt'
          attackAbortRef.current?.abort()
          combatRef.current = { status: 'idle' }
          for (const line of haltDummyCombat()) {
            appendLog(line)
          }
          setCombat({ status: 'idle' })
        } else {
          appendLog('你现在不在战斗中。')
        }
        return
      }

      if (
        w0 === 'look' ||
        w0 === 'l' ||
        w0 === '察看' ||
        w0 === 'examine' ||
        w0 === 'x'
      ) {
        if (!targetArg) {
          if (!currentRoom) {
            appendLog('（房间数据无效。）')
            return
          }
          for (const line of formatEnvironmentLook({
            room: currentRoom,
            roomId,
            entities: roomEntities,
            hasRoomTarget,
            resolveShort,
          })) {
            appendLog(line)
          }
          return
        }
        const entity = findEntityByToken(roomEntities, targetArg)
        if (!entity) {
          appendLog('这里没有这个东西。')
          return
        }
        for (const line of entityActionLines(entity, 'look')) {
          appendLog(line)
        }
        return
      }

      if (w0 === 'perform' || w0 === 'pf') {
        if (!targetArg) {
          appendLog(
            '用法：perform <招式id>，例如 perform chuozijue、perform concentrate、perform aoshuang 或 perform taiji-sword.shouzijue。',
          )
          return
        }
        const firstToken = targetArg.split(/\s+/)[0] ?? ''
        const resolved = resolvePerform(skillsCatalog, skillBook, firstToken)
        if (!resolved) {
          appendLog('你不会这项特殊招式，或招式名称不对。')
          return
        }
        const enableBlock = getPerformEnableBlockMessage(
          skillsCatalog,
          skillBook,
          resolved.skillId,
        )
        if (enableBlock) {
          appendLog(enableBlock)
          return
        }
        const lv = skillBook.levels[resolved.skillId] ?? 0
        const need = resolved.entry.minSkillLevel
        if (need != null && lv < need) {
          appendLog(
            `你的武功等级不足（${resolved.skillId} 需至少 ${need} 级，当前 ${lv}）。`,
          )
          return
        }

        if (isIronClothBuffPerform(resolved.entry.id)) {
          const result = executeIronClothPerform({
            performId: resolved.entry.id,
            player: playerRef.current,
            skillBook,
            combat: combatRef.current,
          })
          for (const line of result.lines) appendLog(line)
          if (result.ok && result.nextPlayer) {
            setPlayer(result.nextPlayer)
            playerRef.current = result.nextPlayer
            if (
              result.grantPlayerBusyRounds &&
              combatRef.current.status === 'fighting'
            ) {
              setCombat((prev) => {
                if (prev.status !== 'fighting') return prev
                return {
                  ...prev,
                  playerBusyRounds:
                    (prev.playerBusyRounds ?? 0) +
                    result.grantPlayerBusyRounds!,
                }
              })
            }
          }
          return
        }

        if (combatRef.current.status === 'fighting') {
          if (isPlayerCombatBusy(combatRef.current)) {
            appendLog('你正忙着调匀气息，无暇施展特技。')
            return
          }
          void executePerformCombat(resolved)
          return
        }
        const label = resolved.entry.name ?? resolved.entry.id
        appendLog(
          `你凝神运力，施展「${label}」……（当前未在战斗中，仅作演示。）`,
        )
        return
      }

      if (
        w0 === 'hit' ||
        w0 === 'da' ||
        w0 === '打' ||
        w0 === 'kill' ||
        w0 === 'fight' ||
        w0 === '杀' ||
        w0 === '比武'
      ) {
        const token =
          targetArg ||
          (combat.status === 'fighting' ? combat.opponentId : '')
        if (!token) {
          appendLog('你想攻击什么？')
          return
        }
        if (combatBusyRef.current) {
          appendLog('（请稍候，战斗进行中…）')
          return
        }
        if (
          combatRef.current.status === 'fighting' &&
          isPlayerCombatBusy(combatRef.current)
        ) {
          appendLog('你正忙着调匀气息，无法抢攻。')
          return
        }
        void executeAttack(token)
        return
      }

      appendLog('（此 POC 尚未实现该指令。）')
    },
    [
      appendLog,
      combat,
      combatBusyRef,
      combatRef,
      attackAbortRef,
      attackStopReasonRef,
      currentRoom,
      executeAttack,
      executePerformCombat,
      hasRoomTarget,
      playerRef,
      resolveShort,
      roomEntities,
      roomId,
      setCombat,
      setPlayer,
      setSkillBook,
      setWeaponState,
      skillBook,
      skillsCatalog,
      weaponState,
    ],
  )

  return runCommand
}

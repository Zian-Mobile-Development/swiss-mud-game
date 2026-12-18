import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CommandInput } from '@/components/CommandInput'
import { Button } from '@/components/ui/Button'
import { OutputLog } from '@/components/OutputLog'
import { PlayerSkillsPanel } from '@/components/PlayerSkillsPanel'
import { PlayerStatsPanel } from '@/components/PlayerStatsPanel'
import { RoomView } from '@/components/RoomView'
import {
  DUMMY_ID,
  DUMMY_MAX_HP,
  DUMMY_NAME,
  NPC_DEFAULT_MAX_HP,
  resolveOneExchange,
  type DummyFighting,
} from '@/lib/combatDummy'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import {
  COMBAT_LINE_DELAY_MS,
  COMBAT_TURN_BREAK_MS,
  isPlayerCombatBusy,
  roundGapMsAfterExchange,
} from '@/lib/combatBusy'
import { sleepAbortable } from '@/lib/delay'
import { entityActionLines, findEntityByToken } from '@/lib/entityInteractions'
import { formatEnabledForceSummary, formatEnabledIronClothSummary, formatEnabledStepSummary } from '@/lib/enableSummary'
import { loadGameData } from '@/lib/loadGameData'
import { npcMaxKeeOrUndefined } from '@/lib/npcBlueprint'
import { buildRoomEntities } from '@/lib/roomEntities'
import { labelDirection } from '@/lib/directions'
import type { CombatState, DummyRoundResult } from '@/types/combat'
import type { EntityVerb } from '@/types/interaction'
import {
  getPrimaryEnableChannelForSkill,
  tryEnable,
} from '@/lib/enableSkill'
import {
  INITIAL_PLAYER_STATS,
  INITIAL_SKILL_BOOK,
} from '@/lib/playerDefaults'
import {
  formatWieldedSummary,
  INITIAL_WEAPON_STATE,
  type PlayerWeaponState,
} from '@/lib/weaponEquipment'
import { useCommands } from '@/hooks/useCommands'
import { tickNaturalRegen } from '@/lib/playerRegen'
import type { LogKind, LogLine } from '@/types/logLine'
import type {
  NpcsPayload,
  ObjectsPayload,
  Room,
  RoomsPayload,
  SkillsPayload,
} from '@/types/mud'
import type { PlayerMudStats, PlayerSkillBook } from '@/types/player'

const START_ROOM = '/d/baiyun/3xian'

/** perform 中止抢攻后，等自动交锋循环释放 busy（不提示「请稍候」） */
async function waitUntilCombatNotBusy(
  busyRef: { current: boolean },
  maxMs = 5000,
): Promise<void> {
  const deadline = Date.now() + maxMs
  while (busyRef.current && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
}

/** 开战白场与首轮之间 */
const COMBAT_OPENING_GAP_MS = 750
/** 气血 / 精力 / 心神自然恢复间隔（与 tickNaturalRegen 配套） */
const NATURAL_REGEN_MS = 1000

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      rooms: RoomsPayload
      skills: SkillsPayload
      npcs: NpcsPayload
      objects: ObjectsPayload
    }

export function GameShell() {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [roomId, setRoomId] = useState<string>(START_ROOM)
  const [log, setLog] = useState<LogLine[]>([])
  /** Local POC 角色；字段对齐 original/cmds/usr/hp.c 所用 dbase */
  const [player, setPlayer] = useState<PlayerMudStats>(INITIAL_PLAYER_STATS)
  const [skillBook, setSkillBook] = useState<PlayerSkillBook>(
    INITIAL_SKILL_BOOK,
  )
  const [weaponState, setWeaponState] = useState<PlayerWeaponState>(
    INITIAL_WEAPON_STATE,
  )
  const [combat, setCombat] = useState<CombatState>({ status: 'idle' })
  const [combatBusy, setCombatBusy] = useState(false)

  const playerRef = useRef(player)
  const combatRef = useRef(combat)
  /** 交锋循环可能跨多轮，须读最新 wield / enable，勿用闭包里的旧 skillBook、weaponState */
  const skillBookRef = useRef(skillBook)
  const weaponStateRef = useRef(weaponState)
  const attackAbortRef = useRef<AbortController | null>(null)
  /** 为何中止抢攻：halt 时不再追加「变招换式」（已有收功对白） */
  const attackStopReasonRef = useRef<'halt' | 'perform' | null>(null)
  /** 与 combatBusy 同步，用于在 abort 后立刻判断（避免 setState 未提交） */
  const combatBusyRef = useRef(false)

  useEffect(() => {
    playerRef.current = player
  }, [player])
  useEffect(() => {
    combatRef.current = combat
  }, [combat])

  useEffect(() => {
    skillBookRef.current = skillBook
  }, [skillBook])
  useEffect(() => {
    weaponStateRef.current = weaponState
  }, [weaponState])

  useEffect(() => {
    if (load.status !== 'ready') return
    const id = window.setInterval(() => {
      setPlayer((prev) => tickNaturalRegen(prev))
    }, NATURAL_REGEN_MS)
    return () => window.clearInterval(id)
  }, [load.status])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const data = await loadGameData()
        if (cancelled) return
        if (!data.rooms.rooms[START_ROOM]) {
          const first = Object.keys(data.rooms.rooms)[0]
          if (first) setRoomId(first)
        }
        setLoad({
          status: 'ready',
          rooms: data.rooms,
          skills: data.skills,
          npcs: data.npcs,
          objects: data.objects,
        })
        setLog((prev) => [
          ...prev,
          {
            text: '风云 MUD — 本地数据演示（无网络）。',
            kind: 'meta',
          },
          {
            text: `已载入 ${Object.keys(data.rooms.rooms).length} 个房间、${Object.keys(data.npcs.npcs).length} 个 NPC、${Object.keys(data.objects.objects).length} 个物件、${data.skills.stats.skillFiles} 项武功。`,
            kind: 'meta',
          },
          {
            text: '输入 hp 查看气血、精力、内力等（与原版 hp 指令相同字段）。',
            kind: 'meta',
          }
        ])
      } catch (e) {
        if (cancelled) return
        setLoad({
          status: 'error',
          message: e instanceof Error ? e.message : String(e),
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const roomsMap = load.status === 'ready' ? load.rooms.rooms : null
  const skillsCatalog = load.status === 'ready' ? load.skills : null

  const currentRoom: Room | null = useMemo(() => {
    if (!roomsMap) return null
    return roomsMap[roomId] ?? null
  }, [roomsMap, roomId])

  const roomEntities = useMemo(() => {
    if (load.status !== 'ready') return []
    return buildRoomEntities(
      roomId,
      load.rooms.rooms[roomId],
      load.npcs.npcs,
    )
  }, [roomId, load])

  const resolveShort = useCallback(
    (id: string) => {
      if (!roomsMap) return null
      const r = roomsMap[id]
      return r?.short?.trim() ?? null
    },
    [roomsMap],
  )

  const hasRoomTarget = useCallback(
    (targetId: string) => Boolean(roomsMap?.[targetId]),
    [roomsMap],
  )

  const appendLog = useCallback((a: string | LogLine, kind: LogKind = 'default') => {
    flushSync(() => {
      if (typeof a === 'string') {
        setLog((prev) => [...prev, { text: a, kind }])
      } else {
        setLog((prev) => [...prev, a])
      }
    })
  }, [])

  const handleAdvanceSkillClick = useCallback(
    (skillId: string) => {
      if (skillsCatalog == null) return
      const ch = getPrimaryEnableChannelForSkill(skillsCatalog, skillId)
      if (!ch) return
      const r = tryEnable(skillsCatalog, skillBook, ch, skillId)
      if (r.ok) {
        setSkillBook(r.book)
      }
      appendLog(r.message, 'meta')
    },
    [skillsCatalog, skillBook, appendLog],
  )

  /** 一来一回：先播你方出手，再停顿，再播对方还击 */
  const playCombatRoundResult = useCallback(
    async (r: DummyRoundResult, signal: AbortSignal) => {
      const LINE_MS = COMBAT_LINE_DELAY_MS
      for (const line of r.attackLines) {
        if (signal.aborted) return
        appendLog(line)
        await sleepAbortable(LINE_MS, signal)
      }
      if (r.counterLines.length > 0) {
        if (signal.aborted) return
        await sleepAbortable(COMBAT_TURN_BREAK_MS, signal)
        for (const line of r.counterLines) {
          if (signal.aborted) return
          appendLog(line)
          await sleepAbortable(LINE_MS, signal)
        }
      }
    },
    [appendLog],
  )

  const executeAttack = useCallback(
    async (targetToken: string) => {
      if (combatBusyRef.current) return
      const entities = roomEntities
      const entity = findEntityByToken(entities, targetToken)
      if (!entity || (entity.kind !== 'dummy' && entity.kind !== 'npc')) {
        appendLog('这里没有这个东西。')
        return
      }
      const c0 = combatRef.current
      if (c0.status === 'fighting' && c0.opponentId !== entity.id) {
        appendLog('你正与旁人交手，无暇分神。')
        return
      }

      const controller = new AbortController()
      attackAbortRef.current = controller
      const signal = controller.signal

      combatBusyRef.current = true
      setCombatBusy(true)
      try {
        let p = playerRef.current
        let c: CombatState = combatRef.current

        if (c.status === 'idle') {
          if (entity.kind === 'dummy') {
            c = {
              status: 'fighting',
              opponentId: DUMMY_ID,
              opponentName: DUMMY_NAME,
              opponentHp: DUMMY_MAX_HP,
              opponentMaxHp: DUMMY_MAX_HP,
            }
          } else {
            const npcRow =
              load.status === 'ready' ? load.npcs.npcs[entity.id] : undefined
            const maxHp =
              npcMaxKeeOrUndefined(npcRow) ?? NPC_DEFAULT_MAX_HP
            c = {
              status: 'fighting',
              opponentId: entity.id,
              opponentName: entity.name,
              opponentHp: maxHp,
              opponentMaxHp: maxHp,
            }
          }
          appendLog(`你摆开架势，与${entity.name}交起手来！`)
          setCombat(c)
          combatRef.current = c
          setPlayer(p)
          playerRef.current = p
          await sleepAbortable(COMBAT_OPENING_GAP_MS, signal)
        }

        if (signal.aborted) {
          const why = attackStopReasonRef.current
          if (why !== 'halt' && why !== 'perform') {
            appendLog('（你变招换式，暂止抢攻。）')
          }
          attackStopReasonRef.current = null
          return
        }

        let guard = 0
        while (c.status === 'fighting' && guard < 2000) {
          if (signal.aborted) {
            const why = attackStopReasonRef.current
            if (why !== 'halt' && why !== 'perform') {
              appendLog('（你变招换式，暂止抢攻。）')
            }
            attackStopReasonRef.current = null
            break
          }
          guard++
          const r = resolveOneExchange({
            catalog: skillsCatalog,
            skillBook: skillBookRef.current,
            player: p,
            combat: c as DummyFighting,
            nowMs: Date.now(),
            weaponState: weaponStateRef.current,
          })
          p = r.player
          c = r.combat
          setPlayer(p)
          playerRef.current = p
          setCombat(c)
          combatRef.current = c

          await playCombatRoundResult(r, signal)
          if (signal.aborted) {
            const why = attackStopReasonRef.current
            if (why !== 'halt' && why !== 'perform') {
              appendLog('（你变招换式，暂止抢攻。）')
            }
            attackStopReasonRef.current = null
            break
          }

          if (c.status === 'fighting') {
            await sleepAbortable(roundGapMsAfterExchange(c), signal)
          }
        }
        if (guard >= 2000 && c.status === 'fighting') {
          appendLog('（交锋过久，战斗中止。）')
          setCombat({ status: 'idle' })
        }
      } finally {
        if (attackAbortRef.current === controller) {
          attackAbortRef.current = null
        }
        combatBusyRef.current = false
        setCombatBusy(false)
      }
    },
    [
      appendLog,
      load,
      playCombatRoundResult,
      roomEntities,
      skillsCatalog,
    ],
  )

  const executePerformCombat = useCallback(
    async (resolved: { skillId: string; entry: SkillPerformEntry }) => {
      attackStopReasonRef.current = 'perform'
      attackAbortRef.current?.abort()
      await waitUntilCombatNotBusy(combatBusyRef)
      if (combatBusyRef.current) {
        return
      }

      let p = playerRef.current
      let c = combatRef.current
      if (c.status !== 'fighting') {
        appendLog('你未在战斗中，无法施展特技。')
        return
      }

      combatBusyRef.current = true
      setCombatBusy(true)
      const performSignal = new AbortController()
      try {
        const r = resolveOneExchange({
          catalog: skillsCatalog,
          skillBook: skillBookRef.current,
          player: p,
          combat: c as DummyFighting,
          perform: resolved,
          nowMs: Date.now(),
          weaponState: weaponStateRef.current,
        })
        p = r.player
        c = r.combat
        setPlayer(p)
        playerRef.current = p
        setCombat(c)
        combatRef.current = c
        await playCombatRoundResult(r, performSignal.signal)
        if (c.status === 'fighting') {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, roundGapMsAfterExchange(c))
          })
        }
      } finally {
        combatBusyRef.current = false
        setCombatBusy(false)
      }

      /** perform 会 abort 自动抢攻循环；特技结算后若仍在战，须重新进入互攻回合 */
      if (c.status === 'fighting') {
        playerRef.current = p
        combatRef.current = c
        void executeAttack(c.opponentId)
      }
    },
    [
      appendLog,
      executeAttack,
      playCombatRoundResult,
      skillsCatalog,
    ],
  )

  const onExit = useCallback(
    (direction: string, targetId: string) => {
      if (combat.status === 'fighting') {
        attackStopReasonRef.current = 'halt'
        attackAbortRef.current?.abort()
        combatRef.current = { status: 'idle' }
        appendLog('你离开战团。')
        setCombat({ status: 'idle' })
      }
      const label = labelDirection(direction)
      const dest = resolveShort(targetId) ?? targetId
      appendLog(`你向「${label}」离去，来到「${dest}」。`)
      setRoomId(targetId)
    },
    [appendLog, combat.status, resolveShort],
  )

  const onEntityInteract = useCallback(
    (entityId: string, verb: EntityVerb) => {
      const entity = roomEntities.find((e) => e.id === entityId)
      if (!entity) {
        appendLog('这里没有这个东西。')
        return
      }
      if (verb === 'hit') {
        if (combatBusyRef.current) return
        if (isPlayerCombatBusy(combatRef.current)) {
          appendLog('你正忙着调匀气息，无暇抢攻。')
          return
        }
        void executeAttack(entity.id)
        return
      }
      for (const line of entityActionLines(entity, verb)) {
        appendLog(line)
      }
    },
    [appendLog, executeAttack, roomEntities],
  )

  const runCommand = useCommands({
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
  })

  if (load.status === 'loading') {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-zinc-400">
        载入本地地图与武功数据…
      </div>
    )
  }

  if (load.status === 'error') {
    return (
      <div className="mx-auto flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8 text-center text-red-400">
        <p className="font-semibold">无法加载数据</p>
        <p className="mt-2 text-sm text-zinc-500">{load.message}</p>
      </div>
    )
  }

  if (!currentRoom) {
    return (
      <div className="mx-auto flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8 text-center text-amber-200">
        <p>房间不存在：{roomId}</p>
        <Button
          variant="amberOutline"
          className="mt-4"
          onClick={() => setRoomId(START_ROOM)}
        >
          回到起点
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[110rem] flex-1 flex-col gap-3 overflow-hidden px-4 py-4">
      <header className="shrink-0 border-b border-zinc-800 pb-3">
        <h1 className="text-lg font-semibold tracking-tight text-amber-100">
          风云 · 本地 POC
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          mudlib：{load.rooms.mudlibRoot} · 数据生成{' '}
          {load.rooms.generatedAt.slice(0, 10)}
        </p>
      </header>

      <div
        className="grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,0.82fr)_minmax(0,1.05fr)] lg:grid-rows-1"
      >
        <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h2 className="shrink-0 text-xs font-medium uppercase tracking-wider text-zinc-500">
            所在位置
          </h2>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <RoomView
              room={currentRoom}
              roomId={roomId}
              hasRoomTarget={hasRoomTarget}
              resolveShort={resolveShort}
              onExit={onExit}
              entities={roomEntities}
              onEntityInteract={onEntityInteract}
              interactionDisabled={combatBusy}
              fightingOpponent={
                combat.status === 'fighting'
                  ? {
                      name:
                        combat.opponentName ??
                        (combat.opponentId === DUMMY_ID
                          ? DUMMY_NAME
                          : combat.opponentId),
                      hp: combat.opponentHp,
                      maxHp: combat.opponentMaxHp,
                    }
                  : null
              }
            />
          </div>
        </section>

        <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h2 className="shrink-0 text-xs font-medium uppercase tracking-wider text-zinc-500">
            输出
          </h2>
          <OutputLog lines={log} />
          <CommandInput onSubmit={runCommand} />
        </section>

        <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h2 className="shrink-0 text-xs font-medium uppercase tracking-wider text-zinc-500">
            人物状态
          </h2>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PlayerStatsPanel
              stats={player}
              weaponSummary={formatWieldedSummary(weaponState)}
              forceSummary={
                skillsCatalog
                  ? formatEnabledForceSummary(skillBook, skillsCatalog)
                  : undefined
              }
              stepSummary={
                skillsCatalog
                  ? formatEnabledStepSummary(skillBook, skillsCatalog)
                  : undefined
              }
              ironClothSummary={
                skillsCatalog
                  ? formatEnabledIronClothSummary(skillBook, skillsCatalog)
                  : undefined
              }
            />
          </div>
        </section>

        <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h2 className="shrink-0 text-xs font-medium uppercase tracking-wider text-zinc-500">
            武功 · 特技
          </h2>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PlayerSkillsPanel
              book={skillBook}
              catalog={skillsCatalog}
              onAdvanceSkillClick={handleAdvanceSkillClick}
            />
          </div>
        </section>
      </div>
    </div>
  )
}

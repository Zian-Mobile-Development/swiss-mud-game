import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CommandInput } from '@/components/CommandInput'
import { OutputLog } from '@/components/OutputLog'
import { PlayerSkillsPanel } from '@/components/PlayerSkillsPanel'
import { PlayerStatsPanel } from '@/components/PlayerStatsPanel'
import { RoomView } from '@/components/RoomView'
import {
  DUMMY_ID,
  DUMMY_MAX_HP,
  DUMMY_NAME,
  haltDummyCombat,
  resolveOneExchange,
  type DummyFighting,
} from '@/lib/combatDummy'
import type { SkillPerformEntry } from '@/lib/skillPerform'
import { sleepAbortable } from '@/lib/delay'
import { entityActionLines, findEntityByToken } from '@/lib/entityInteractions'
import { formatHpLines } from '@/lib/formatHp'
import { loadGameData } from '@/lib/loadGameData'
import { getRoomEntities } from '@/lib/roomEntities'
import { resolvePerform } from '@/lib/skillPerform'
import { labelDirection } from '@/lib/directions'
import type { CombatState } from '@/types/combat'
import type { EntityVerb } from '@/types/interaction'
import {
  formatEnableChannelQuery,
  formatEnableHelp,
  formatEnableList,
  getPerformEnableBlockMessage,
  tryEnable,
} from '@/lib/enableSkill'
import {
  INITIAL_PLAYER_STATS,
  INITIAL_SKILL_BOOK,
} from '@/lib/playerDefaults'
import type { LogKind, LogLine } from '@/types/logLine'
import type { Room, RoomsPayload, SkillsPayload } from '@/types/mud'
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

/** 战报逐行出现（数值越大攻击节奏越慢） */
const COMBAT_LINE_DELAY_MS = 160
/** 每完整交锋结束后、下一回合前 */
const COMBAT_ROUND_GAP_MS = 900
/** 开战白场与首轮之间 */
const COMBAT_OPENING_GAP_MS = 750

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rooms: RoomsPayload; skills: SkillsPayload }

export function GameShell() {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [roomId, setRoomId] = useState<string>(START_ROOM)
  const [log, setLog] = useState<LogLine[]>([])
  /** Local POC 角色；字段对齐 original/cmds/usr/hp.c 所用 dbase */
  const [player, setPlayer] = useState<PlayerMudStats>(INITIAL_PLAYER_STATS)
  const [skillBook, setSkillBook] = useState<PlayerSkillBook>(
    INITIAL_SKILL_BOOK,
  )
  const [combat, setCombat] = useState<CombatState>({ status: 'idle' })
  const [combatBusy, setCombatBusy] = useState(false)

  const playerRef = useRef(player)
  const combatRef = useRef(combat)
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
        })
        setLog((prev) => [
          ...prev,
          {
            text: '风云 MUD — 本地数据演示（无网络）。',
            kind: 'meta',
          },
          {
            text: `已载入 ${Object.keys(data.rooms.rooms).length} 个房间、${data.skills.stats.skillFiles} 项武功。`,
            kind: 'meta',
          },
          {
            text: '输入 hp 查看气血、精力、内力等（与原版 hp 指令相同字段）。',
            kind: 'meta',
          },
          {
            text: '三仙碑木人桩：点「攻击」或 hit/kill dummy；战报会逐步显示直至一方气血归零。',
            kind: 'meta',
          },
          {
            text: '当前 enable 剑法为杀人剑法（sharen-sword），战中可 perform sharenruma；亦学过太极剑可 perform shouzijue 等。',
            kind: 'meta',
          },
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

  const roomEntities = useMemo(() => getRoomEntities(roomId), [roomId])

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
    if (typeof a === 'string') {
      setLog((prev) => [...prev, { text: a, kind }])
    } else {
      setLog((prev) => [...prev, a])
    }
  }, [])

  const executeAttack = useCallback(
    async (targetToken: string) => {
      if (combatBusyRef.current) return
      const entities = getRoomEntities(roomId)
      const entity = findEntityByToken(entities, targetToken)
      if (!entity || entity.id !== DUMMY_ID) {
        appendLog('这里没有这个东西。')
        return
      }
      const controller = new AbortController()
      attackAbortRef.current = controller
      const signal = controller.signal

      combatBusyRef.current = true
      setCombatBusy(true)
      const LINE_MS = COMBAT_LINE_DELAY_MS
      const ROUND_GAP_MS = COMBAT_ROUND_GAP_MS
      try {
        let p = playerRef.current
        let c: CombatState = combatRef.current

        if (c.status === 'idle') {
          c = {
            status: 'fighting',
            opponentId: DUMMY_ID,
            opponentHp: DUMMY_MAX_HP,
            opponentMaxHp: DUMMY_MAX_HP,
          }
          appendLog(`你摆开架势，与${DUMMY_NAME}交起手来！`)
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
            skillBook,
            player: p,
            combat: c as DummyFighting,
            nowMs: Date.now(),
          })
          p = r.player
          c = r.combat
          setPlayer(p)
          playerRef.current = p
          setCombat(c)
          combatRef.current = c

          for (const line of r.lines) {
            if (signal.aborted) break
            appendLog(line)
            await sleepAbortable(LINE_MS, signal)
          }

          if (signal.aborted) {
            const why = attackStopReasonRef.current
            if (why !== 'halt' && why !== 'perform') {
              appendLog('（你变招换式，暂止抢攻。）')
            }
            attackStopReasonRef.current = null
            break
          }

          if (c.status === 'fighting') {
            await sleepAbortable(ROUND_GAP_MS, signal)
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
    [appendLog, roomId, skillBook, skillsCatalog],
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
      if (c.status !== 'fighting' || c.opponentId !== DUMMY_ID) {
        appendLog('你未在与木人桩战斗，无法对战中施展特技。')
        return
      }

      combatBusyRef.current = true
      setCombatBusy(true)
      try {
        const r = resolveOneExchange({
          catalog: skillsCatalog,
          skillBook,
          player: p,
          combat: c as DummyFighting,
          perform: resolved,
          nowMs: Date.now(),
        })
        p = r.player
        c = r.combat
        setPlayer(p)
        playerRef.current = p
        setCombat(c)
        combatRef.current = c
        for (const line of r.lines) {
          appendLog(line)
        }
      } finally {
        combatBusyRef.current = false
        setCombatBusy(false)
      }

      /** perform 会 abort 自动抢攻循环；特技结算后若仍在战，须重新进入互攻回合 */
      if (c.status === 'fighting' && c.opponentId === DUMMY_ID) {
        playerRef.current = p
        combatRef.current = c
        void executeAttack(DUMMY_ID)
      }
    },
    [appendLog, executeAttack, skillBook, skillsCatalog],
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
      const list = getRoomEntities(roomId)
      const entity = list.find((e) => e.id === entityId)
      if (!entity) {
        appendLog('这里没有这个东西。')
        return
      }
      if (verb === 'hit') {
        if (combatBusyRef.current) return
        void executeAttack(entity.id)
        return
      }
      for (const line of entityActionLines(entity, verb)) {
        appendLog(line)
      }
    },
    [appendLog, executeAttack, roomId],
  )

  const runCommand = useCallback(
    (raw: string) => {
      const trimmed = raw.trim()
      if (!trimmed) return
      appendLog(`> ${trimmed}`, 'command')
      const lower = trimmed.toLowerCase()
      if (lower === 'hp') {
        for (const line of formatHpLines(playerRef.current)) {
          appendLog(line)
        }
        return
      }

      const words = trimmed.split(/\s+/).filter(Boolean)
      const w0 = words[0]?.toLowerCase() ?? ''
      const enableVerbs = new Set(['enable', 'enb'])
      if (enableVerbs.has(w0)) {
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

      const targetArg = words.slice(1).join(' ').trim()

      const haltVerbs = new Set(['halt', 'stop', '逃', '结束'])
      if (haltVerbs.has(w0)) {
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

      const lookVerbs = new Set(['look', 'l', '察看', 'examine', 'x'])
      const attackVerbs = new Set([
        'hit',
        'da',
        '打',
        'kill',
        'fight',
        '杀',
        '比武',
      ])

      if (lookVerbs.has(w0)) {
        if (!targetArg) {
          appendLog('你想察看什么？')
          return
        }
        const entity = findEntityByToken(getRoomEntities(roomId), targetArg)
        if (!entity) {
          appendLog('这里没有这个东西。')
          return
        }
        for (const line of entityActionLines(entity, 'look')) {
          appendLog(line)
        }
        return
      }

      const performVerbs = new Set(['perform', 'pf'])
      if (performVerbs.has(w0)) {
        if (!targetArg) {
          appendLog(
            '用法：perform <招式id>，例如 perform sharenruma、perform shouzijue 或 perform taiji-sword.shouzijue。',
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
        if (combat.status === 'fighting' && combat.opponentId === DUMMY_ID) {
          void executePerformCombat(resolved)
          return
        }
        const label = resolved.entry.name ?? resolved.entry.id
        appendLog(
          `你凝神运力，施展「${label}」……（当前未与木人桩战斗，仅作演示。）`,
        )
        return
      }

      if (attackVerbs.has(w0)) {
        const token =
          targetArg ||
          (combat.status === 'fighting' ? DUMMY_ID : '')
        if (!token) {
          appendLog('你想攻击什么？')
          return
        }
        if (combatBusyRef.current) {
          appendLog('（请稍候，战斗进行中…）')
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
      executeAttack,
      executePerformCombat,
      roomId,
      setSkillBook,
      skillBook,
      skillsCatalog,
    ],
  )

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
        <button
          type="button"
          className="mt-4 rounded border border-amber-700 px-4 py-2 text-sm"
          onClick={() => setRoomId(START_ROOM)}
        >
          回到起点
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3 overflow-hidden px-4 py-4">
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
        className="grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 overflow-hidden lg:grid-cols-3 lg:grid-rows-1"
      >
        <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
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
              combat.status === 'fighting' &&
              combat.opponentId === DUMMY_ID
                ? {
                    name: '木人桩',
                    hp: combat.opponentHp,
                    maxHp: combat.opponentMaxHp,
                  }
                : null
            }
          />
        </section>

        <section className="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div className="shrink-0">
            <PlayerStatsPanel stats={player} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PlayerSkillsPanel book={skillBook} catalog={skillsCatalog} />
          </div>
        </section>

        <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h2 className="shrink-0 text-xs font-medium uppercase tracking-wider text-zinc-500">
            输出
          </h2>
          <OutputLog lines={log} />
          <CommandInput onSubmit={runCommand} />
        </section>
      </div>
    </div>
  )
}

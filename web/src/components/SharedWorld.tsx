import { useEffect, useRef, useState } from 'react'
import {
  request,
  characterName,
  snapshot,
  type Snapshot,
  type Request,
} from '@fengyun/protocol'
import { CommandInput } from './CommandInput'
import { OutputLog } from './OutputLog'
import { CombatHpBar } from './ui/CombatHpBar'
import { labelDirection } from '@/lib/directions'
import { Button } from './ui/Button'
import { renderAnsiToReact } from '@/lib/ansiRender'
import type { LogLine } from '@/types/logLine'

const labels: Record<string, string> = {
  down: '下行',
  agree: '同意',
  newbie: '初入江湖',
  veteran: '重返江湖',
}

export function SharedWorld({
  accessToken,
  logout,
}: {
  accessToken?: string
  logout?: () => void
}) {
  const [name, setName] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const socket = useRef<WebSocket | null>(null)
  const [view, setView] = useState<Snapshot>()
  const [status, setStatus] = useState('连接中…')
  const [lines, setLines] = useState<LogLine[]>([])
  useEffect(() => {
    let stopped = false
    let retry: number
    const token = sessionStorage.getItem('guest') ?? crypto.randomUUID()
    sessionStorage.setItem('guest', token)
    function connect() {
      let seq = 0
      const ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          '/world',
      )
      socket.current = ws
      ws.onopen = () =>
        ws.send(
          JSON.stringify(
            (accessToken
              ? { v: 1, type: 'login', accessToken, name }
              : { v: 1, type: 'join', token }) satisfies Request,
          ),
        )
      ws.onmessage = (e) => {
        if (stopped || ws.readyState !== WebSocket.OPEN) return
        let raw: unknown
        try {
          raw = JSON.parse(e.data)
        } catch {
          ws.close()
          return
        }
        const parsed = snapshot.safeParse(raw)
        if (!parsed.success || parsed.data.seq !== ++seq) return ws.close()
        const next = parsed.data
        setView(next)
        setCreating(false)
        setStatus('')
        if (next.message)
          setLines((old) => [
            ...old.slice(-99),
            { kind: 'default', text: next.message },
          ])
      }
      ws.onclose = (e) => {
        if (stopped) return
        if (e.code === 4004 || e.code === 4005) {
          setCreating(true)
          setError(e.code === 4005 ? '此姓名已被使用。' : '')
          return
        }
        if (e.code === 4003) {
          setStatus('登录已失效，请重新登录。')
          return
        }
        setStatus(e.code === 4001 ? '已在其他窗口连接' : '正在重新连接…')
        if (e.code !== 4001) retry = window.setTimeout(connect, 2000)
      }
    }
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      socket.current?.close()
    }
  }, [accessToken, name])
  if (creating)
    return (
      <form
        className="m-auto grid gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          const parsed = characterName.safeParse(
            new FormData(e.currentTarget).get('name'),
          )
          if (!parsed.success || parsed.data === name) {
            setError('请换一个姓名（2 至 16 个汉字或字母）。')
            return
          }
          setCreating(false)
          setName(parsed.data)
        }}
      >
        <label>
          角色姓名{' '}
          <input
            className="rounded border p-2"
            name="name"
            required
            maxLength={16}
          />
        </label>
        <p role="status">{error}</p>
        <button>创建角色</button>
        <button type="button" onClick={logout}>
          退出登录
        </button>
      </form>
    )
  function send(text: string) {
    const ws = socket.current
    if (status || ws?.readyState !== WebSocket.OPEN) return
    const msg = request.safeParse({
      v: 1,
      type: 'command',
      id: crypto.randomUUID(),
      text,
    })
    if (!msg.success) {
      setLines((old) => [
        ...old.slice(-99),
        { kind: 'meta', text: '请输入不超过 300 个字符的单行指令。' },
      ])
      return
    }
    ws.send(JSON.stringify(msg.data))
    setLines((old) => [
      ...old.slice(-99),
      { kind: 'command', text: '> ' + text },
    ])
  }
  return (
    <main className="mx-auto flex w-full max-w-6xl min-h-0 flex-1 flex-col gap-3 p-3 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-900/50 pb-3">
        <h1 className="text-lg text-amber-300">风云 · 多人江湖</h1>
        <span role="status" className="text-sm text-emerald-300">
          {status || view?.name + (accessToken ? '' : ' · 临时角色')}
        </span>
        {logout && <button onClick={logout}>退出登录</button>}
        <a href="?prototype" className="text-sm text-zinc-400 underline">
          单人战斗演示
        </a>
      </header>
      <div className="grid min-h-0 flex-1 grid-rows-[55%_1fr] gap-3 md:grid-cols-[2fr_3fr] md:grid-rows-1">
        <section className="overflow-y-auto rounded-md border border-amber-900/50 bg-zinc-900/60 p-4">
          {view && (
            <>
              <h2 className="text-xl font-semibold text-amber-200">
                {view.title}
              </h2>
              <p className="my-3 whitespace-pre-line leading-7 text-zinc-200">
                {renderAnsiToReact(view.description)}
              </p>
              <p className="text-sm text-cyan-300">
                在场：{view.people.join('、')}
              </p>
              {view.city && (
                <section
                  className="my-3 rounded border border-amber-800/50 bg-amber-950/20 p-3"
                  aria-label="江湖见闻"
                >
                  <h3 className="text-amber-200">{view.city.heading}</h3>
                  <p className="my-2 text-xs leading-5 text-zinc-300">
                    评价 {view.city.score} · 铜钱 {view.city.coins} · 拳脚{' '}
                    {view.city.unarmed} · 剑法 {view.city.sword}
                  </p>
                  {view.city.guide && (
                    <p className="text-sm text-emerald-300">
                      指路：{labelDirection(view.city.guide)} ·{' '}
                      {view.city.guide}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {view.city.actions.map((a) => (
                      <Button
                        key={a.command}
                        variant="neutral"
                        disabled={
                          !!status ||
                          view.combat.fighting ||
                          view.combat.recovering
                        }
                        onClick={() => send(a.command)}
                      >
                        {a.label}
                      </Button>
                    ))}
                  </div>
                </section>
              )}
              {view.combat.opponent && (
                <section aria-label="切磋">
                  <CombatHpBar
                    title={
                      view.name + (view.combat.recovering ? ' · 恢复中' : '')
                    }
                    hp={view.combat.hp}
                    maxHp={view.combat.maxHp}
                  />
                  <p className="my-2 text-xs text-zinc-300">
                    内力 {view.combat.force} · 经验 {view.combat.experience}{' '}
                    {view.combat.shield ? ' · 冰纨天障' : ''}{' '}
                    {view.combat.busy ? ' · 调息 ' + view.combat.busy : ''}
                  </p>
                  <CombatHpBar
                    title={view.combat.opponent.name}
                    hp={view.combat.opponent.hp}
                    maxHp={view.combat.opponent.maxHp}
                  />
                  <div className="mt-2">
                    <Button
                      variant={view.combat.fighting ? 'neutral' : 'danger'}
                      disabled={
                        !!status ||
                        view.combat.recovering ||
                        !view.combat.opponent.hp
                      }
                      onClick={() =>
                        send(
                          view.combat.fighting
                            ? 'halt'
                            : 'fight ' + view.combat.opponent!.id,
                        )
                      }
                    >
                      {view.combat.fighting
                        ? '停止切磋'
                        : view.combat.opponent.hp
                          ? '与店小二切磋'
                          : '店小二休息中'}
                    </Button>
                  </div>
                </section>
              )}
              {(accessToken ||
                view.inventory.length > 0 ||
                view.ground.length > 0) && (
                <details className="my-3">
                  <summary className="cursor-pointer text-amber-300">
                    行囊 ({view.inventory.length}) · 地上 ({view.ground.length})
                  </summary>
                  {view.ground.map((i) => (
                    <Button
                      key={i.id}
                      variant="neutral"
                      disabled={!!status}
                      onClick={() => send('get ' + i.id)}
                    >
                      捡起 {i.name}
                    </Button>
                  ))}
                  {view.inventory.map((i) => (
                    <div
                      className="flex flex-wrap items-center gap-2 py-1"
                      key={i.id}
                    >
                      <span>
                        {i.name}
                        {i.wielded ? '（装备中）' : ''}
                      </span>
                      {i.kind === 'sword' && (
                        <Button
                          variant="neutral"
                          disabled={!!status}
                          onClick={() =>
                            send((i.wielded ? 'unwield ' : 'wield ') + i.id)
                          }
                        >
                          {i.wielded ? '卸下' : '装备'}
                        </Button>
                      )}
                      <Button
                        variant="neutral"
                        disabled={!!status}
                        onClick={() => send('drop ' + i.id)}
                      >
                        放下
                      </Button>
                    </div>
                  ))}
                </details>
              )}
              {view.attributes.length > 0 && (
                <p className="mt-3 text-amber-300">
                  可分配点数：{view.remaining}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {view.attributes.map((a) => (
                  <Button
                    key={a.key}
                    variant="neutral"
                    disabled={!!status || !view.remaining || a.value >= 15}
                    onClick={() => send('distribute ' + a.key)}
                  >
                    {a.key} {a.value} +
                  </Button>
                ))}
                {view.npcs.map((n) => (
                  <Button
                    key={n.id}
                    variant="neutral"
                    disabled={!!status}
                    onClick={() => send('look ' + n.id)}
                  >
                    察看 · {n.name}
                  </Button>
                ))}
                {view.exits.map((exit) => (
                  <Button
                    key={exit}
                    variant="exit"
                    disabled={!!status}
                    onClick={() => send(exit)}
                  >
                    {labels[exit] ?? labelDirection(exit)} · {exit}
                  </Button>
                ))}
              </div>
            </>
          )}
        </section>
        <OutputLog lines={lines} />
      </div>
      <CommandInput
        disabled={!!status}
        onSubmit={send}
        placeholder="say 你好 · look · down"
      />
    </main>
  )
}

import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import type { WebSocket } from 'ws'
import { World, guest, type Persistence } from '@fengyun/engine'
import { request, type Snapshot } from '@fengyun/protocol'
import { tutorial } from './content.ts'

import type { createStore } from './store.ts'
export type Accounts = {
  store: Awaited<ReturnType<typeof createStore>>
  verify: (
    token: string,
  ) => Promise<{ account: string; expires: number } | null>
}
type Session = {
  socket?: WebSocket
  seq: number
  recent: Set<string>
  expiry?: NodeJS.Timeout
  commandId?: string
}
export async function createGame(graceMs = 60000, accounts?: Accounts) {
  const app = Fastify()
  await app.register(websocket, { options: { maxPayload: 12000 } })
  const players = new Map<string, ReturnType<typeof guest>>()
  const sessions = new WeakMap<ReturnType<typeof guest>, Session>()
  let serial = 0
  const rooms = tutorial()
  // Guests share a temporary practice sword, isolated from account inventory.
  const swordId = crypto.randomUUID()
  const practice: Persistence = {
    items: new Map([
      [
        swordId,
        {
          id: swordId,
          kind: 'sword',
          name: '练习长剑',
          owner: null,
          room: '/d/fy/fqkhotel',
          wielded: false,
        },
      ],
    ]),
    async save() {
      return []
    },
    async transfer() {},
    async reward() {},
  }
  const makeWorld = (persistent: boolean) =>
    new World(
      rooms,
      (p, view) => {
        const s = sessions.get(p)!
        if (s.socket?.readyState !== 1) return
        const event: Snapshot = {
          v: 1,
          type: 'snapshot',
          seq: ++s.seq,
          commandId: actor === p ? s.commandId : undefined,
          ...view,
        }
        s.socket.send(JSON.stringify(event))
      },
      persistent ? accounts?.store : practice,
    )
  const guests = makeWorld(false),
    members = makeWorld(true)
  let actor: ReturnType<typeof guest> | undefined
  // Serialize durable world transitions with joins and disconnects.
  let tail = Promise.resolve()
  let ticking = false
  const heartbeat = setInterval(() => {
    if (ticking) return
    ticking = true
    tail = tail
      .then(async () => {
        await guests.tick()
        await members.tick()
      })
      .catch((error) => app.log.error(error, 'Combat tick failed'))
      .finally(() => {
        ticking = false
      })
  }, 1000)
  heartbeat.unref()
  app.addHook('onClose', async () => {
    clearInterval(heartbeat)
    await tail
  })
  app.get('/world', { websocket: true }, (socket) => {
    let token = ''
    let world = guests
    let expires = Infinity
    let expiry: NodeJS.Timeout | undefined
    let pending = 0
    let joined = false
    const timeout = setTimeout(() => socket.close(), 5000)
    socket.on('close', () => {
      clearTimeout(timeout)
      clearTimeout(expiry)
      tail = tail.then(() => {
        const p = players.get(token)
        if (!p) return
        const s = sessions.get(p)!
        if (s.socket !== socket) return
        s.socket = undefined
        world.leave(p)
        s.expiry = setTimeout(() => {
          players.delete(token)
          const sword = practice.items.get(swordId)!
          if (world === guests && sword.owner === p.id) {
            practice.items.set(swordId, {
              ...sword,
              owner: null,
              room: '/d/fy/fqkhotel',
              wielded: false,
            })
            guests.refresh('/d/fy/fqkhotel')
          }
        }, graceMs).unref()
      })
    })
    socket.on('message', (data, binary) => {
      if (binary || socket.readyState !== 1) return socket.close(1008)
      let raw: unknown
      try {
        raw = JSON.parse(data.toString())
      } catch {
        return socket.close(1008)
      }
      const parsed = request.safeParse(raw)
      if (!parsed.success) return socket.close(1008)
      const msg = parsed.data
      if (++pending > 32) return socket.close(1008)
      if (msg.type !== 'command') {
        if (joined) return socket.close(1008)
        joined = true
        void (async () => {
          let name: string | undefined
          let id: string
          if (msg.type === 'login') {
            if (!accounts) return socket.close(4003)
            const identity = await accounts.verify(msg.accessToken)
            if (!identity || identity.expires <= Date.now())
              return socket.close(4003)
            expires = identity.expires
            id = 'account:' + identity.account
            name = msg.name
            world = members
          } else id = msg.token
          tail = tail
            .then(async () => {
              if (socket.readyState !== 1) return
              const p =
                players.get(id) ??
                (msg.type === 'login'
                  ? await accounts!.store.load(id.slice(8), name)
                  : { ...guest('侠客' + ++serial), id: crypto.randomUUID() })
              if (!p) return socket.close(name ? 4005 : 4004)
              if (socket.readyState !== 1) return
              if (!rooms.has(p.room)) return socket.close(1011)
              if (Number.isFinite(expires))
                expiry = setTimeout(
                  () => socket.close(4003),
                  Math.max(0, expires - Date.now()),
                )
              token = id
              pending--
              clearTimeout(timeout)
              players.set(token, p)
              const s: Session = sessions.get(p) ?? {
                seq: 0,
                recent: new Set(),
              }
              clearTimeout(s.expiry)
              const old = s.socket
              s.socket = socket
              s.seq = 0
              sessions.set(p, s)
              old?.close(4001)
              world.join(p)
            })
            .catch(() => socket.close(1011))
        })().catch(() => socket.close(1011))
        return
      }
      if (!token) return socket.close(1008)
      tail = tail
        .then(async () => {
          pending--
          if (socket.readyState !== 1) return
          if (Date.now() >= expires) return socket.close(4003)

          const p = players.get(token)
          if (!p) return socket.close(1008)
          const s = sessions.get(p)!
          if (s.socket !== socket) return
          if (s.recent.has(msg.id)) return
          s.recent.add(msg.id)
          if (s.recent.size > 128)
            s.recent.delete(s.recent.values().next().value!)
          s.commandId = msg.id
          try {
            actor = p
            await world.execute(p, msg.text)
          } finally {
            actor = undefined
            s.commandId = undefined
          }
        })
        .catch(() => socket.close(1011))
    })
  })
  return app
}

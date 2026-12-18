import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Pool } from 'pg'
import { snapshot, type Snapshot } from '@fengyun/protocol'
import { createGame } from './game.ts'
import { createStore } from './store.ts'

// Only use a disposable local PostgreSQL cluster. Create a fresh database per run.
const host = process.env.TEST_PG_SOCKET
test(
  'account isolation, contested pickup and restart',
  { skip: !host, timeout: 15000 },
  async (t) => {
    if (!host?.startsWith('/')) throw Error('Local socket required')
    const db = 'test_' + crypto.randomUUID().replaceAll('-', '')
    const admin = new Pool({ host, user: 'postgres', database: 'postgres' })
    await admin.query('create database ' + db)
    const pool = new Pool({ host, user: 'postgres', database: db })
    const sockets: WebSocket[] = []
    const alice = crypto.randomUUID(),
      bob = crypto.randomUUID()
    let app: Awaited<ReturnType<typeof createGame>> | undefined
    async function stop() {
      for (const ws of sockets) ws.close()
      await app?.close()
    }
    t.after(async () => {
      await stop()
      await pool.end()
      await admin.query('drop database ' + db)
      await admin.end()
    })
    await pool.query(
      'create schema auth; create table auth.users(id uuid primary key)',
    )
    await pool.query('insert into auth.users values ($1),($2)', [alice, bob])
    await pool.query(
      readFileSync(
        new URL(
          '../supabase/migrations/20261218000100_characters.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await pool.query(
      readFileSync(
        new URL(
          '../supabase/migrations/20261218000200_sparring.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await pool.query(
      readFileSync(
        new URL(
          '../supabase/migrations/20261218000300_city.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await pool.query('set role fengyun_runtime')
    async function start() {
      app = await createGame(100, {
        store: await createStore(pool),
        verify: async (token) =>
          token === 'short'
            ? { account: alice, expires: Date.now() + 200 }
            : token === alice || token === bob
              ? { account: token, expires: Date.now() + 60000 }
              : null,
      })
      return (
        (await app.listen({ host: '127.0.0.1', port: 0 })).replace(
          'http',
          'ws',
        ) + '/world'
      )
    }
    let url = await start()
    async function join(accessToken: string, name?: string) {
      const ws = new WebSocket(url)
      sockets.push(ws)
      function next(id?: string) {
        return new Promise<Snapshot>((resolve, reject) => {
          const listener = (e: MessageEvent) => {
            const result = snapshot.parse(JSON.parse(e.data))
            if (result.commandId !== id) return
            ws.removeEventListener('message', listener)
            resolve(result)
          }
          ws.addEventListener('message', listener)
          ws.onclose = (e) => reject(Error('closed ' + e.code))
        })
      }
      ws.onopen = () =>
        ws.send(JSON.stringify({ v: 1, type: 'login', accessToken, name }))
      const initial = await next()
      return {
        initial,
        ws,
        send(text: string) {
          const id = crypto.randomUUID()
          const result = next(id)
          ws.send(JSON.stringify({ v: 1, type: 'command', text, id }))
          return result
        },
      }
    }
    await assert.rejects(join('invalid'), /4003/)
    await assert.rejects(join(alice), /4004/)
    const short = await join('short', '青山')
    const expired = await new Promise<number>(
      (resolve) => (short.ws.onclose = (e) => resolve(e.code)),
    )
    assert.equal(expired, 4003)
    const a = await join(alice)
    assert.deepEqual(a.initial.inventory.map((i) => i.kind).sort(), [
      'bag',
      'cloth',
      'meat',
      'wineskin',
    ])
    await assert.rejects(join(bob, '青山'), /4005/)
    let b = await join(bob, '白云')
    for (const client of [a, b]) {
      assert.equal(client.initial.inventory.length, 4)
      for (const command of [
        'down',
        'agree',
        'down',
        ...Array(5).fill('distribute 才智'),
        ...Array(5).fill('distribute 力量'),
      ])
        await client.send(command)
      if (client === b) {
        // Lose the connection on each side of the first-login item grant.
        b.ws.close()
        b = await join(bob)
        assert.equal(b.initial.inventory.length, 4)
        await b.send('down')
        b.ws.close()
        b = await join(bob)
        assert.equal(b.initial.roomId, '/d/welcome/newbie5')
        assert.equal(b.initial.inventory.length, 8)
        await b.send('veteran')
      } else {
        await client.send('down')
        await client.send('newbie')
      }
    }
    assert.deepEqual((await a.send('i')).inventory.map((i) => i.kind).sort(), [
      'bag',
      'cloth',
      'drug',
      'hulu',
      'letter',
      'mantou',
      'meat',
      'wineskin',
    ])
    const results = await Promise.all([
      a.send('get sword'),
      b.send('get sword'),
    ])
    assert.equal(results.filter((r) => r.inventory.length === 9).length, 1)
    const winner = results[0].inventory.length === 9 ? a : b
    await winner.send('wield sword')
    const ledger = await createStore(pool)
    const ids = (await pool.query('select id from game.characters')).rows.map(
      (row) => row.id,
    )
    const encounter = crypto.randomUUID()
    await ledger.reward(encounter, ids)
    await ledger.reward(encounter, ids)
    await stop()
    url = await start()
    const first = await join(alice, '白云'),
      second = await join(bob, '青山')
    assert.equal(first.initial.name, '青山')
    assert.equal(second.initial.name, '白云')
    for (const client of [first, second]) {
      assert.equal(client.initial.roomId, '/d/fy/fqkhotel')
      assert.equal(client.initial.remaining, 0)
      assert.equal(client.initial.combat.experience, 1)
    }
    const owner = winner === a ? first : second
    const other = winner === a ? second : first
    assert.ok(owner.initial.inventory.some((i) => i.wielded))
    assert.equal(other.initial.inventory.length, 8)
    await owner.send('unwield sword')
    await owner.send('drop sword')
    assert.equal((await other.send('get sword')).inventory.length, 9)
    assert.equal((await first.send('enter')).roomId, '/d/fy/fqkhotel')
    assert.equal((await first.send('practice sword')).city?.sword, 1)
    assert.equal((await first.send('practice sword')).city?.sword, 1)
    let state = await first.send('ask waiter about alley')
    assert.equal(state.city?.guide, 'west')
    for (let i = 0; i < 18; i++) {
      assert.ok(state.city?.guide)
      state = await first.send(state.city.guide)
    }
    assert.equal(state.roomId, '/d/fy/stone2')
    assert.equal((await first.send('look 狗洞')).city?.score, 0)
    await stop()
    url = await start()
    const resumed = await join(alice)
    assert.equal(resumed.initial.city?.heading, '穿过墙角的狗洞')
    assert.equal(resumed.initial.city?.sword, 1)
    const done = await resumed.send('enter')
    assert.equal(done.roomId, '/d/fycycle/road6')
    assert.equal(done.city?.score, 1)
    await stop()
    url = await start()
    const back = await join(alice)
    assert.equal(back.initial.city?.score, 1)
    state = await back.send('enter')
    assert.equal(state.city?.score, 1)
    for (let i = 0; i < 18; i++) {
      assert.ok(state.city?.guide)
      state = await back.send(state.city.guide)
    }
    assert.equal(state.roomId, '/d/fy/fqkhotel')
    assert.equal((await join(bob)).initial.city?.score, 0)
  },
)

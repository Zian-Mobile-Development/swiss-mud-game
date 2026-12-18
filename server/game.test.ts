import { snapshot } from '@fengyun/protocol'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from './game.ts'

test(
  'shared tutorial, isolation and reconnect',
  { timeout: 5000 },
  async (t) => {
    const app = await createGame()
    const url =
      (await app.listen({ port: 0, host: '127.0.0.1' })).replace('http', 'ws') +
      '/world'
    const sockets: WebSocket[] = []
    t.after(async () => {
      for (const socket of sockets) socket.close()
      await app.close()
    })
    async function join(token = crypto.randomUUID()) {
      const ws = new WebSocket(url)
      sockets.push(ws)
      const messages: string[] = []
      const next = () =>
        new Promise<string>((resolve) =>
          ws.addEventListener('message', (e) => resolve(e.data), {
            once: true,
          }),
        )
      ws.onmessage = (e) => messages.push(e.data)
      ws.onopen = () => ws.send(JSON.stringify({ v: 1, type: 'join', token }))
      const first = await next()
      assert.equal(snapshot.parse(JSON.parse(first)).seq, 1)
      return {
        first,
        token,
        ws,
        messages,
        next,
        send(text: string) {
          const result = next()
          ws.send(
            JSON.stringify({
              v: 1,
              type: 'command',
              id: crypto.randomUUID(),
              text,
            }),
          )
          return result
        },
      }
    }
    const a = await join()
    assert.match(a.first, /风云台/)
    const b = await join()
    const c = await join()
    await c.send('down')
    await c.send('agree')
    const heard = a.next()
    await b.send('say hello')
    assert.match(await heard, /hello/)
    await c.send('look')
    assert.ok(!c.messages.some((m) => m.includes('hello')))
    c.ws.close()
    await a.send('down')
    await b.send('say private')
    assert.match(await a.send('agree'), /故乡之路/)
    assert.ok(!a.messages.some((m) => m.includes('private')))
    assert.match(await a.send('down'), /灵池/)
    assert.match(await a.send('kill dummy'), /禁止/)
    assert.match(await a.send('down'), /剩余点数/)
    assert.match(await a.send('distribute invalid'), /无法/)
    for (let i = 0; i < 5; i++) await a.send('distribute caizhi')
    assert.match(await a.send('distribute 才智'), /无法/)
    const replaced = new Promise<number>(
      (resolve) => (a.ws.onclose = (e) => resolve(e.code)),
    )
    const resumed = await join(a.token)
    assert.equal(await replaced, 4001)
    const duplicate = JSON.stringify({
      v: 1,
      type: 'command',
      id: crypto.randomUUID(),
      text: 'distribute 力量',
    })
    resumed.ws.send(duplicate)
    resumed.ws.send(duplicate)
    await resumed.next()
    const check = snapshot.parse(JSON.parse(await resumed.send('look')))
    assert.equal(check.remaining, 4)
    assert.equal(check.seq, 3)
    assert.match(resumed.first, /灵池/)
    for (let i = 0; i < 4; i++) await resumed.send('distribute 力量')
    assert.match(await resumed.send('down'), /风云道/)
    assert.match(await resumed.send('newbie'), /凤求凰客栈/)
    for (const cmd of [
      'down',
      'agree',
      'down',
      ...Array(5).fill('distribute 速度'),
      ...Array(5).fill('distribute 定力'),
      'down',
    ])
      await b.send(cmd)
    assert.match(await b.send('veteran'), /凤求凰客栈/)
    assert.match(await resumed.send('look 店小二'), /抹布/)
    b.ws.close()
    assert.match(await resumed.next(), /离开/)
    const rejected = new Promise<number>((resolve) => {
      resumed.ws.onclose = (event) => resolve(event.code)
    })
    resumed.ws.send(JSON.stringify({ v: 1, type: 'command', text: 'down' }))
    assert.equal(await rejected, 1008)
  },
)

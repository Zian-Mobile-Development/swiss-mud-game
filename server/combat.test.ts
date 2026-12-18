import test from 'node:test'
import assert from 'node:assert/strict'
import { guest, World, type Player, type Persistence } from '@fengyun/engine'
import { defense } from '../packages/engine/combat.ts'
import type { View } from '@fengyun/protocol'
import { tutorial } from './content.ts'

function fixture(store?: Persistence, random = () => 0.99) {
  const views = new Map<Player, View>()
  const world = new World(tutorial(), (p, v) => views.set(p, v), store, random)
  function enter(name: string) {
    const p = {
      ...guest(name),
      id: store ? crypto.randomUUID() : '',
      room: '/d/fy/fqkhotel',
    }
    world.join(p)
    return p
  }
  return { world, enter, view: (p: Player) => views.get(p)! }
}
test('two attackers share one opponent, one settlement and a respawn', async () => {
  const { world, enter, view } = fixture()
  const a = enter('青山'),
    b = enter('白云'),
    watcher = enter('观众')
  await world.execute(a, 'fight waiter')
  await world.execute(b, 'hit 店小二')
  for (let i = 0; i < 4; i++) {
    await world.tick()
    assert.deepEqual(view(a).combat.opponent, view(b).combat.opponent)
    assert.deepEqual(view(a).combat.opponent, view(watcher).combat.opponent)
  }
  assert.equal(view(a).combat.opponent?.hp, 0)
  assert.equal(a.combat_exp, 1)
  assert.equal(b.combat_exp, 1)
  assert.equal(watcher.combat_exp, 0)
  assert.equal(a.coins, 35)
  await world.execute(a, 'buy dumpling from waiter')
  assert.equal(a.coins, 20)
  assert.equal(view(a).combat.hp, 83)
  await world.execute(a, 'buy chicken from waiter')
  assert.equal(a.coins, 20)
  assert.equal(view(a).combat.hp, 83)
  await world.execute(a, 'fight waiter')
  assert.equal(view(a).combat.fighting, false)
  for (let i = 0; i < 15; i++) await world.tick()
  assert.equal(view(a).combat.opponent?.hp, 100)
  assert.equal(a.combat_exp, 1)
})
test('failed grant retries the same encounter even after disconnect', async () => {
  const attempts: string[] = []
  const { world, enter, view } = fixture({
    items: new Map(),
    save: async () => [],
    transfer: async () => {},
    reward: async (id) => {
      attempts.push(id)
      if (attempts.length === 1) throw Error('lost acknowledgement')
    },
  })
  const p = enter('客')
  await world.execute(p, 'fight waiter')
  for (let i = 0; i < 6; i++) await world.tick()
  await assert.rejects(world.tick(), /lost/)
  world.leave(p)
  await world.tick()
  world.join(p)
  assert.equal(view(p).combat.experience, 1)
  assert.equal(attempts.length, 2)
  assert.equal(attempts[0], attempts[1])
})
test('a knockout stops attacks and recovery runs outside combat', async () => {
  let roll = 0
  // Always miss the opening attack, then take a full counter.
  const { world, enter, view } = fixture(undefined, () =>
    roll++ % 4 === 0 ? 0 : 0.99,
  )
  const p = enter('客')
  await world.execute(p, 'fight waiter')
  for (let i = 0; i < 7; i++) await world.tick()
  assert.equal(view(p).combat.hp, 0)
  assert.equal(view(p).combat.recovering, true)
  for (let i = 0; i < 5; i++) await world.tick()
  assert.equal(view(p).combat.hp, 50)
  assert.equal(view(p).combat.fighting, false)
  await world.tick()
  assert.equal(view(p).combat.hp, 54)
})
test('dodge and parry use independent checks and busy reduces defense', () => {
  assert.equal(
    defense(10, 10, 10, false, () => 0),
    '闪避',
  )
  const rolls = [0.9, 0.1]
  assert.equal(
    defense(10, 10, 10, false, () => rolls.shift()!),
    '招架',
  )
  assert.equal(
    defense(10, 10, 10, true, () => 0.4),
    null,
  )
})
test('mapped shield requires training, consumes force once and survives a reconnect', async () => {
  const { world, enter, view } = fixture()
  const p = enter('客')
  await world.execute(p, 'pf bingwantianzhang')
  assert.equal(view(p).combat.force, 100)
  p.skills['spring-water'] = 50
  p.faction = 'huashan'
  p.gender = '女性'
  await world.execute(p, 'enable iron-cloth spring-water')
  await world.execute(p, 'fight waiter')
  await world.execute(p, 'perform bingwantianzhang')
  assert.equal(view(p).combat.busy, 2)
  assert.equal(view(p).combat.force, 0)
  await world.tick()
  assert.equal(view(p).combat.opponent?.hp, 100)
  await world.execute(p, 'halt')
  world.leave(p)
  world.join(p)
  assert.equal(view(p).combat.shield, true)
  assert.equal(view(p).combat.fighting, false)
  await world.tick()
  await world.execute(p, 'pf unknown')
  assert.match(view(p).message, /尚未开放/)
  for (let i = 0; i < 598; i++) await world.tick()
  assert.equal(view(p).combat.shield, false)
})

test('east city branches return to the guide and vendors stay local', async () => {
  const { world, enter, view } = fixture()
  const a = enter('青山')
  const b = enter('白云')
  const walk = async (commands: string) => {
    for (const cmd of commands.split(' ')) await world.execute(a, cmd)
    return view(a)
  }
  await world.execute(a, 'fight waiter')
  for (let i = 0; i < 7; i++) await world.tick()
  await world.execute(a, 'ask waiter about alley')
  assert.equal((await walk('west north east')).title, '棉花坊')
  assert.equal(view(a).city?.guide, 'west')
  await walk('west')
  for (let i = 0; i < 14; i++) await world.execute(a, view(a).city!.guide!)
  assert.equal(view(a).roomId, '/d/fy/yulong31')
  assert.equal((await walk('east')).title, '红屋')
  await world.execute(a, 'ask teller about coffin')
  assert.match(view(a).message, /安生棺材店/)
  assert.equal((await walk('west north north east')).title, '安生棺材店')
  await world.execute(a, 'ask hu about teller')
  assert.match(view(a).message, /红屋/)
  assert.equal(
    (await walk('west south south northwest west west west')).title,
    '小吃摊',
  )
  world.leave(a)
  world.join(a)
  assert.equal(view(a).title, '小吃摊')
  assert.equal(view(a).city?.score, 0)
  const order = view(a).city!.actions.find((x) =>
    x.label.includes('猪脚面'),
  )!.command
  await world.execute(b, order)
  assert.match(view(b).message, /无法/)
  await world.execute(a, 'buy dumpling from waiter')
  assert.equal(a.coins, 35)
  const hp = view(a).combat.hp
  await world.execute(a, order)
  assert.equal(a.coins, 20)
  assert.equal(view(a).combat.hp, hp + 15)
  assert.equal(b.coins, 30)
  for (let i = 0; i < 4; i++) await world.execute(a, view(a).city!.guide!)
  assert.equal(view(a).roomId, '/d/fy/yulong31')
  assert.equal(view(a).city?.guide, 'north')
})

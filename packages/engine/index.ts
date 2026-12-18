import type { View, Item } from '@fengyun/protocol'
import { Sparring } from './combat.ts'
import { cityView, cityAction, passage, inn, menus } from './city.ts'
export { cityRoute, outside, returnTo } from './city.ts'

export type Room = {
  title: string
  description: string
  exits: Map<string, string>
  npcs: { id: string; name: string; description: string; sparring?: boolean }[]
  noFight: boolean
}
const pool = '/d/welcome/newbie4'
const names = ['才智', '体质', '运气', '力量', '速度', '定力']
const aliases = ['caizhi', 'tizhi', 'yunqi', 'liliang', 'sudu', 'dingli']
export function guest(name: string) {
  return {
    id: '',
    revision: 0,
    dog_stage: 0,
    score: 0,
    coins: 30,
    combat_exp: 0,
    faction: '',
    gender: '',
    skills: {} as Record<string, number>,
    name,
    room: '/d/welcome/newbie1',
    stats: names.map(() => 10),
    remaining: 10,
  }
}
export type Player = ReturnType<typeof guest>
export type Instance = Item & { owner: string | null; room: string | null }
export type Persistence = {
  reward: (encounter: string, ids: string[]) => Promise<void>
  items: Map<string, Instance>
  save: (player: Player) => Promise<Instance[]>
  transfer: (before: Instance, after: Instance) => Promise<void>
}
type Notify = (player: Player, view: View) => void
export class World {
  private combat: Sparring
  private rooms: Map<string, Room>
  private online = new Set<Player>()
  private notify: Notify
  private store?: Persistence
  constructor(
    rooms: Map<string, Room>,
    notify: Notify,
    store?: Persistence,
    random = Math.random,
  ) {
    this.combat = new Sparring(random)
    this.store = store
    this.rooms = rooms
    this.notify = notify
  }
  join(p: Player) {
    if (this.online.has(p)) return this.send(p, '已恢复连接。')
    this.online.add(p)
    this.broadcast(p.room, p.name + '进入了房间。')
  }
  leave(p: Player) {
    this.combat.leave(p)
    if (this.online.delete(p)) this.broadcast(p.room, p.name + '离开了。')
  }
  private occupants(room: string) {
    return [...this.online].filter((p) => p.room === room)
  }
  refresh(room: string) {
    this.broadcast(room, '')
  }
  private send(p: Player, message: string) {
    const room = this.rooms.get(p.room)!
    this.notify(p, {
      roomId: p.room,
      name: p.name,
      message,
      city: cityView(p, room),
      combat: this.combat.view(p, room),
      inventory: this.visible(p, true),
      ground: this.visible(p, false),
      title: room.title,
      description: room.description,
      exits: [...room.exits.keys()],
      people: this.occupants(p.room).map((x) => x.name),
      npcs: room.npcs.map(({ id, name }) => ({ id, name })),
      remaining: p.remaining,
      attributes:
        p.room === pool
          ? names.map((key, i) => ({ key, value: p.stats[i] }))
          : [],
    })
  }
  private visible(p: Player, owned: boolean): Item[] {
    if (!p.id || !this.store) return []
    return [...this.store.items.values()]
      .filter((x) => (owned ? x.owner === p.id : x.room === p.room))
      .map(({ id, name, kind, wielded }) => ({ id, name, kind, wielded }))
  }
  private async change(
    p: Player,
    patch: Partial<
      Pick<
        Player,
        | 'stats'
        | 'remaining'
        | 'room'
        | 'skills'
        | 'score'
        | 'dog_stage'
        | 'coins'
      >
    >,
  ) {
    if (this.store && p.id) {
      const added = await this.store.save({ ...p, ...patch })
      for (const item of added) this.store.items.set(item.id, item)
      p.revision++
    }
    Object.assign(p, patch)
  }
  private async inventory(p: Player, key: string, arg: string) {
    if (!p.id || !this.store) return this.send(p, '请登录后使用物品。')
    const items = this.visible(p, key !== 'get')
    if (key === 'inventory' || key === 'i' || key === 'inv')
      return this.send(
        p,
        items.map((i) => i.name + (i.wielded ? '（装备中）' : '')).join('、') ||
          '行囊空空。',
      )
    const item = items.find(
      (i) =>
        i.id === arg ||
        i.kind === arg ||
        i.name === arg ||
        (!arg && key === 'unwield' && i.wielded),
    )
    if (!item) return this.send(p, '找不到这件物品。')
    const before = this.store.items.get(item.id)!
    const after = { ...before }
    if (key === 'get') {
      after.owner = p.id
      after.room = null
    } else if (key === 'drop') {
      after.owner = null
      after.room = p.room
      after.wielded = false
    } else {
      if (
        item.kind !== 'sword' ||
        (key === 'wield' && items.some((i) => i.wielded)) ||
        (key === 'unwield' && !item.wielded)
      )
        return this.send(p, '无法这样装备。')
      after.wielded = key === 'wield'
    }
    await this.store.transfer(before, after)
    this.store.items.set(item.id, after)
    const verb =
      key === 'get'
        ? '捡起'
        : key === 'drop'
          ? '放下'
          : key === 'wield'
            ? '装备'
            : '卸下'
    this.broadcast(p.room, p.name + verb + '了' + item.name + '。')
  }
  private broadcast(room: string, message: string) {
    for (const p of this.occupants(room)) this.send(p, message)
  }
  private commands: Record<
    string,
    (p: Player, arg: string, room: Room) => void | Promise<void>
  > = {
    say: (p, arg) =>
      arg
        ? this.broadcast(p.room, p.name + '说：' + arg)
        : this.send(p, '用法：say 内容'),
    look: (p, arg, room) => {
      const npc = room.npcs.find((n) => n.name === arg || n.id === arg)
      this.send(
        p,
        arg
          ? (npc?.description ?? '这里没有这个人。')
          : room.title + '\n' + room.description,
      )
    },
    distribute: async (p, arg) => {
      const i = Math.max(names.indexOf(arg), aliases.indexOf(arg))
      if (p.room !== pool || i < 0 || !p.remaining || p.stats[i] >= 15)
        return this.send(p, '无法分配该属性。')
      const stats = [...p.stats]
      stats[i]++
      await this.change(p, { stats, remaining: p.remaining - 1 })
      this.send(p, names[i] + '提高了一点。剩余点数：' + p.remaining)
    },
  }
  async tick() {
    const { messages, changed } = await this.combat.tick(
      this.online,
      this.store,
    )
    if (messages.length) this.broadcast(inn, messages.join('\n'))
    for (const p of changed)
      if (!messages.length || p.room !== inn) this.send(p, '')
  }
  async execute(p: Player, text: string) {
    if (!this.online.has(p)) return
    const room = this.rooms.get(p.room)!
    const [verb, ...rest] = text.split(/\s+/)
    const key = verb.toLowerCase()
    const result = this.combat.command(p, room, key, rest.join(' '))
    if (result !== undefined) {
      this.send(p, result)
      if (key === 'halt' || key === 'stop')
        for (const other of this.occupants(p.room))
          if (other !== p) this.send(other, '')
      return
    }
    const state = this.combat.view(p, room)
    if (
      (state.fighting || state.recovering) &&
      !['look', 'l', 'say', 'i', 'inv', 'inventory'].includes(key)
    )
      return this.send(p, '请先结束切磋并恢复体力。')
    if (
      ['i', 'inv', 'inventory', 'get', 'drop', 'wield', 'unwield'].includes(key)
    )
      return this.inventory(p, key, rest.join(' '))
    const cmd = [key, ...rest].join(' ')
    const menu = menus.get(p.room)
    if (menu && key === 'list')
      return this.send(
        p,
        menu.map((item) => item.label + item.price + '文').join('，') +
          '。现买现吃，恢复等量气血。',
      )
    const food = menu?.find((item) => item.command === cmd)
    if (food) {
      if (p.coins < food.price) return this.send(p, '铜钱不足。')
      if (state.hp === state.maxHp) return this.send(p, '气血已满，无需进食。')
      await this.change(p, { coins: p.coins - food.price })
      this.combat.eat(p, food.price)
      return this.send(
        p,
        '你付了' + food.price + '文，吃下' + food.label + '。',
      )
    }
    const local = cityAction(p, cmd)
    if (local) {
      if (local.patch) await this.change(p, local.patch)
      return this.send(p, local.message)
    }
    if (key === 'quest' || key === 'score')
      return this.send(
        p,
        (cityView(p, room)?.heading ?? '暂无任务') +
          ' · 评价 ' +
          p.score +
          ' · 铜钱 ' +
          p.coins,
      )
    const action = key === 'l' ? 'look' : key
    if (Object.hasOwn(this.commands, action))
      return this.commands[action](p, rest.join(' '), room)
    const tunnel = ['enter', 'enter 狗洞', 'enter hole'].includes(cmd)
      ? passage.get(p.room)
      : undefined
    const target = tunnel ?? room.exits.get(key)
    if (!target || (!tunnel && rest.length))
      return this.send(p, '此处无法执行该指令。')
    if (p.room === pool && p.remaining)
      return this.send(p, '请先分配剩余点数：' + p.remaining)
    const previous = p.room
    const first = tunnel && p.dog_stage !== 3
    await this.change(p, {
      room: target,
      ...(first ? { dog_stage: 3, score: p.score + 1 } : {}),
    })
    this.broadcast(previous, p.name + '离开了。')
    const arrival = p.name + '进入了' + this.rooms.get(target)!.title + '。'
    const detail = first
      ? '恭喜你解开了〖狗洞大侠〗，得到 1 点评价！'
      : tunnel
        ? '你低下身，从狗洞钻过。'
        : ''
    for (const other of this.occupants(target))
      this.send(other, other === p ? arrival + detail : arrival)
  }
}

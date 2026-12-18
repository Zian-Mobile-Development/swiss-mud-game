import type { Player, Persistence, Room } from './index.ts'
import type { View } from '@fengyun/protocol'
import { approxSkillPower } from './power.ts'

// Pilot sparring balance. The two independent rolls follow combatd.c lines 1121 and 1295.
const opponentMax = 100
export function defense(
  ap: number,
  dodge: number,
  parry: number,
  busy: boolean,
  random: () => number,
) {
  const roll = (power: number) => {
    const dp = Math.max(1, Math.floor(busy ? (power * 2) / 5 : power))
    return Math.floor(random() * (ap + dp)) < dp
  }
  return roll(dodge) ? '闪避' : roll(parry) ? '招架' : null
}

function initial() {
  return { hp: 100, force: 100, busy: 0, recover: 0, shield: 0, mapped: false }
}
type State = ReturnType<typeof initial>
export class Sparring {
  private states = new WeakMap<Player, State>()
  private fighters = new Set<Player>()
  private hp = opponentMax
  private respawn = 0
  private round = 0
  private encounter = crypto.randomUUID()
  private pending: Player[] | null = null
  private random: () => number
  constructor(random = Math.random) {
    this.random = random
  }
  private state(p: Player) {
    let s = this.states.get(p)
    if (!s) {
      s = initial()
      this.states.set(p, s)
    }
    return s
  }
  view(p: Player, room: Room): View['combat'] {
    const s = this.state(p)
    const npc = room.noFight ? undefined : room.npcs.find((n) => n.sparring)
    return {
      hp: s.hp,
      maxHp: 100,
      force: s.force,
      busy: s.busy,
      experience: p.combat_exp,
      fighting: this.fighters.has(p),
      recovering: s.recover > 0,
      shield: s.shield > 0,
      opponent: npc
        ? { id: npc.id, name: npc.name, hp: this.hp, maxHp: opponentMax }
        : null,
    }
  }
  leave(p: Player) {
    this.fighters.delete(p)
    if (!this.fighters.size && !this.pending && !this.respawn)
      this.hp = opponentMax
  }
  command(p: Player, room: Room, key: string, arg: string): string | undefined {
    const s = this.state(p)
    if (key === 'hp')
      return (
        '气血 ' +
        s.hp +
        '/100 · 内力 ' +
        s.force +
        '/100 · 经验 ' +
        p.combat_exp
      )
    if (key === 'halt' || key === 'stop') {
      if (this.pending) return '正在结算切磋。'
      if (!this.fighters.has(p)) return '你现在不在战斗中。'
      this.leave(p)
      return '你收招停手。'
    }
    if (key === 'enable' || key === 'enb') {
      if (arg !== 'iron-cloth spring-water' || !p.skills['spring-water'])
        return '尚未习得该武功。'
      s.mapped = true
      return '已激发春水罗衫。'
    }
    if (!['fight', 'hit', 'kill', '打', '杀', 'perform', 'pf'].includes(key))
      return
    if (room.noFight) return '这里禁止战斗。'
    if (s.recover || s.busy || this.pending) return '你现在正忙。'
    if (key === 'perform' || key === 'pf') {
      if (!['bingwantianzhang', 'spring-water.bingwantianzhang'].includes(arg))
        return '该招式尚未开放。'
      if (
        !s.mapped ||
        p.faction !== 'huashan' ||
        p.gender !== '女性' ||
        (p.skills['spring-water'] ?? 0) < 50
      )
        return '未满足冰纨天障的施展条件。'
      if (s.shield) return '护体神功仍在生效。'
      if (s.force < 100) return '内力不足。'
      s.force -= 100
      s.shield = 600
      if (this.fighters.has(p)) s.busy = 2
      return '你施展冰纨天障，内力减少100点。'
    }
    const npc = room.npcs.find((n) => n.sparring)
    if (!npc || ![npc.name, npc.id, 'waiter', 'inn waiter'].includes(arg))
      return '这里没有可切磋的目标。'
    if (this.respawn) return '店小二还在休息。'
    if (this.fighters.has(p)) return '你已在切磋中。'
    this.fighters.add(p)
    return '你向店小二发起切磋。'
  }
  private async settle(store?: Persistence) {
    const players = this.pending!
    if (store)
      await store.reward(
        this.encounter,
        players.map((p) => p.id),
      )
    for (const p of players) {
      p.combat_exp++
      p.coins += 5
    }
    this.pending = null
    this.fighters.clear()
    this.respawn = 15
    this.encounter = crypto.randomUUID()
  }
  eat(p: Player, amount: number) {
    const s = this.state(p)
    s.hp = Math.min(100, s.hp + amount)
  }
  async tick(online: Iterable<Player>, store?: Persistence) {
    const messages: string[] = []
    const changed = new Set<Player>()
    if (this.pending) {
      await this.settle(store)
      return { messages: ['店小二认输，参战者各获一点经验。'], changed }
    }
    if (this.respawn && !--this.respawn) {
      this.hp = opponentMax
      messages.push('店小二歇息完毕，可以再次切磋。')
    }
    for (const p of online) {
      const s = this.state(p)
      if (s.shield && !--s.shield) changed.add(p)
      if (s.recover) {
        if (!--s.recover) {
          s.hp = 50
          changed.add(p)
        }
      } else if (
        !this.fighters.has(p) &&
        (s.hp < 100 || s.force < 100 || s.busy)
      ) {
        s.hp = Math.min(100, s.hp + 4)
        s.force = Math.min(100, s.force + 2)
        if (s.busy) s.busy--
        changed.add(p)
      }
    }
    if (!this.fighters.size) return { messages, changed }
    const participants = [...this.fighters]
    const target = participants[this.round++ % participants.length]
    const victim = this.state(target)
    const busy = victim.busy > 0
    for (const p of participants) {
      const s = this.state(p)
      if (s.busy) {
        s.busy--
        messages.push(p.name + '正在调息。')
        continue
      }
      const armed =
        store &&
        [...store.items.values()].some((i) => i.owner === p.id && i.wielded)
      const power = approxSkillPower(
        p.stats[3],
        p.combat_exp,
        p.skills[armed ? 'sword' : 'unarmed'] ?? 0,
      )
      const blocked = defense(power, 8, 8, false, this.random)
      if (blocked) {
        messages.push('店小二' + blocked + '了' + p.name + '的攻击。')
        continue
      }
      const damage = Math.min(
        this.hp,
        p.stats[3] + Math.floor(this.random() * 6) + (armed ? 5 : 0),
      )
      this.hp -= damage
      messages.push(
        p.name +
          (armed ? '挥剑' : '出拳') +
          '击中店小二，造成' +
          damage +
          '点伤害。',
      )
      if (!this.hp) {
        this.pending = participants
        await this.settle(store)
        messages.push('店小二认输，参战者各获一点经验。')
        return { messages, changed }
      }
    }
    const blocked = defense(
      approxSkillPower(10, 2000, 0),
      target.stats[4] + (target.skills.dodge ?? 0),
      target.stats[5] + (target.skills.parry ?? 0),
      busy,
      this.random,
    )
    if (blocked) messages.push(target.name + blocked + '了店小二的反击。')
    else {
      const armor = victim.shield
        ? Math.floor(target.skills['spring-water'] / 2)
        : 0
      const damage = Math.min(
        victim.hp,
        Math.max(0, 11 + Math.floor(this.random() * 6) - Math.floor(armor / 5)),
      )
      victim.hp -= damage
      messages.push('店小二反击，' + target.name + '受到' + damage + '点伤害。')
      if (!victim.hp) {
        this.leave(target)
        victim.recover = 5
        messages.push(target.name + '力竭倒下，五秒后苏醒。')
      }
    }
    return { messages, changed }
  }
}

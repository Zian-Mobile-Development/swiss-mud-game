import { readFileSync } from 'node:fs'
import { cityRoute, outside, returnTo, type Room } from '@fengyun/engine'

function catalog(file: string, key: string): Record<string, unknown> {
  const data = JSON.parse(
    readFileSync(new URL('../map/' + file + '.json', import.meta.url), 'utf8'),
  )[key]
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw Error('Invalid ' + file)
  return data
}

export function tutorial() {
  const rooms = catalog('rooms', 'rooms'),
    npcs = catalog('npc', 'npcs')
  const inn = '/d/fy/fqkhotel'
  const ids = [1, 2, 3, 4, 5]
    .map((i) => '/d/welcome/newbie' + i)
    .concat(cityRoute, outside, [...returnTo.keys()])
  // Reviewed spawns only. The old export includes commented-out actors.
  const streetNpcs: Record<string, string[]> = {
    futhur: ['dashi'],
    ansheng: ['cafen', 'an_huoji'],
    seven: ['seller1', 'seller2', 'ass1', 'ass2', 'ass3'],
    stopwin: ['weaponer', 'biaoshi_wang'],
    jlong: ['showergirl', 'showergirl'],
    jlonglang3: ['smilegirl'],
    mianhua: ['mianhua'],
    manhome: ['pianzi'],
    jijian: ['wangfuren'],
    yuljade: ['jadeowner'],
    qcyzdian: [
      'makeupseller',
      'younggirl',
      'younggirl',
      'youngman',
      'youngman',
    ],
    swind2: ['dtz1', 'dtz1'],
    yundoor: ['mei'],
    ecloud1: ['caifan2'],
    ecloud2: ['fatman'],
    ecloud3: ['wanfan'],
    ecloud31: ['xfan'],
    ecloud4: ['drugseller'],
  }
  const world = new Map<string, Room>()
  for (const [index, id] of ids.entries()) {
    const room = rooms[id]
    if (
      !room ||
      typeof room !== 'object' ||
      !('short' in room) ||
      typeof room.short !== 'string' ||
      !room.short ||
      !('long' in room) ||
      typeof room.long !== 'string' ||
      !('exits' in room) ||
      !room.exits ||
      typeof room.exits !== 'object'
    )
      throw Error('Invalid room ' + id)
    const exits = new Map<string, string>()
    for (const [key, target] of Object.entries(room.exits)) {
      if (typeof target !== 'string') throw Error('Invalid exit ' + id)
      if (ids.includes(target)) exits.set(key, target)
    }
    // The export picked up the commented-out shortcut to the food stall.
    if (id === '/d/fy/huanyun5') exits.set('east', '/d/fy/mianhua')
    // LPC AREA_FY macros aren't resolved in the static export.
    if (index === 4)
      for (const key of ['newbie', 'veteran']) exits.set(key, inn)
    if (
      index < 4 &&
      exits.get(index === 1 ? 'agree' : 'down') !== ids[index + 1]
    )
      throw Error('Broken tutorial ' + id)
    const spawns =
      index > 5
        ? (streetNpcs[id.split('/').at(-1)!] ?? []).map((n) => '/d/fy/npc/' + n)
        : 'spawnNpcs' in room
          ? room.spawnNpcs
          : []
    if (!Array.isArray(spawns)) throw Error('Invalid spawn list ' + id)
    const actors = spawns.map((path: unknown, i: number) => {
      const npc = typeof path === 'string' && npcs[path]
      if (
        !npc ||
        typeof npc !== 'object' ||
        !('lpc' in npc) ||
        !npc.lpc ||
        typeof npc.lpc !== 'object' ||
        !('displayName' in npc.lpc) ||
        typeof npc.lpc.displayName !== 'string' ||
        !('long' in npc) ||
        typeof npc.long !== 'string'
      )
        throw Error('Invalid NPC in ' + id)
      return {
        id: id + '#' + i,
        sparring: path === '/d/fy/npc/waiter',
        name: npc.lpc.displayName,
        description: npc.long,
      }
    })
    world.set(id, {
      title: room.short,
      description: room.long,
      exits,
      npcs: actors,
      noFight: id !== inn,
    })
  }
  for (const [i, id] of cityRoute.entries()) {
    for (const adjacent of [cityRoute[i - 1], cityRoute[i + 1]]) {
      if (adjacent && ![...world.get(id)!.exits.values()].includes(adjacent))
        throw Error('Missing route from ' + id + ' to ' + adjacent)
    }
  }
  for (const [id, parent] of returnTo) {
    if (
      ![...world.get(id)!.exits.values()].includes(parent) ||
      ![...world.get(parent)!.exits.values()].includes(id)
    )
      throw Error('Broken street connection ' + parent + ' to ' + id)
  }
  return world
}

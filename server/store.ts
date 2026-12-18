import { Pool, type PoolClient } from 'pg'
import { z } from 'zod'
import { characterName } from '@fengyun/protocol'
import type { Instance, Player } from '@fengyun/engine'

const labels = {
  cloth: '布衣',
  wineskin: '羊皮酒袋',
  meat: '牛肉干',
  bag: '红丝囊',
  sword: '长剑',
  mantou: '大馒头',
  hulu: '青葫芦',
  drug: '金创药',
  letter: '纸条儿',
}
const instance = z
  .object({
    id: z.uuid(),
    owner: z.uuid().nullable(),
    room: z.string().nullable(),
    kind: z.enum(Object.keys(labels) as (keyof typeof labels)[]),
    wielded: z.boolean(),
  })
  .transform((i) => ({ ...i, name: labels[i.kind] }))
const player = z
  .object({
    id: z.uuid(),
    name: characterName,
    room: z.string(),
    stats: z.array(z.int().min(10).max(15)).length(6),
    remaining: z.int().min(0).max(10),
    revision: z.int(),
    dog_stage: z.int().min(0).max(3),
    score: z.int().nonnegative(),
    coins: z.int().nonnegative(),
    combat_exp: z.int().nonnegative(),
    faction: z.string(),
    gender: z.string(),
    skills: z.record(z.string(), z.int().nonnegative()),
  })
  .refine((p) => p.stats.reduce((a, b) => a + b, p.remaining) === 70)

async function grant(client: PoolClient, owner: string, kinds: string[]) {
  const result = await client.query(
    'insert into game.items(owner,kind) select $1,unnest($2::text[]) returning *',
    [owner, kinds],
  )
  return instance.array().parse(result.rows)
}

export async function createStore(pool: Pool) {
  const items = new Map<string, Instance>()
  for (const i of instance
    .array()
    .parse((await pool.query('select * from game.items')).rows))
    items.set(i.id, i)
  async function transaction<T>(run: (client: PoolClient) => Promise<T>) {
    const client = await pool.connect()
    try {
      await client.query('begin')
      const value = await run(client)
      await client.query('commit')
      return value
    } catch (error) {
      await client.query('rollback')
      throw error
    } finally {
      client.release()
    }
  }
  return {
    items,
    async reward(encounter: string, ids: string[]) {
      return transaction(async (client) => {
        await client.query(
          `with granted as (
          insert into game.sparring_rewards(encounter,character_id)
          select $1,unnest($2::uuid[]) on conflict do nothing returning character_id
        ) update game.characters set combat_exp=combat_exp+1,coins=coins+5
          where id in (select character_id from granted)`,
          [encounter, ids],
        )
      })
    },
    async load(account: string, name?: string) {
      const result = await transaction(async (client) => {
        const existing = await client.query(
          'select * from game.characters where account_id=$1',
          [account],
        )
        if (existing.rowCount)
          return { p: player.parse(existing.rows[0]), added: [] }
        if (!name) return null
        const created = await client.query(
          'insert into game.characters(account_id,name) values($1,$2) on conflict do nothing returning *',
          [account, name],
        )
        if (!created.rowCount) return null
        const p = player.parse(created.rows[0])
        return {
          p,
          added: await grant(client, p.id, [
            'cloth',
            'wineskin',
            'meat',
            'bag',
          ]),
        }
      })
      if (!result) return null
      for (const i of result.added) items.set(i.id, i)
      return result.p
    },
    async save(p: Player) {
      return transaction(async (client) => {
        const result = await client.query(
          'update game.characters set stats=$1,remaining=$2,room=$3,skills=$4,dog_stage=$7,score=$8,coins=$9,revision=revision+1 where id=$5 and revision=$6 and dog_stage <= $7',
          [
            JSON.stringify(p.stats),
            p.remaining,
            p.room,
            p.skills,
            p.id,
            p.revision,
            p.dog_stage,
            p.score,
            p.coins,
          ],
        )
        if (!result.rowCount) throw Error('Stale character')
        // The tutorial is one-way. Award supplies atomically on the first entry.
        return p.room === '/d/welcome/newbie5'
          ? grant(client, p.id, ['mantou', 'hulu', 'drug', 'letter'])
          : []
      })
    },
    async transfer(before: Instance, after: Instance) {
      const result = await pool.query(
        'update game.items set owner=$1,room=$2,wielded=$3 where id=$4 and owner is not distinct from $5 and room is not distinct from $6 and wielded=$7',
        [
          after.owner,
          after.room,
          after.wielded,
          before.id,
          before.owner,
          before.room,
          before.wielded,
        ],
      )
      if (!result.rowCount) throw Error('Item moved')
    },
  }
}

export function supabaseIdentity(url: string, key: string) {
  return async (token: string) => {
    const response = await fetch(new URL('/auth/v1/user', url), {
      headers: { apikey: key, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return null
    const user = z.object({ id: z.uuid() }).parse(await response.json())
    // Read expiry only after Supabase has authenticated this token.
    const claims = z
      .object({ exp: z.int(), sub: z.literal(user.id) })
      .parse(
        JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()),
      )
    return { account: user.id, expires: claims.exp * 1000 }
  }
}

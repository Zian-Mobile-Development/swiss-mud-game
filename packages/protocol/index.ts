import { z } from 'zod'

const version = z.literal(1)
export const characterName = z
  .string()
  .trim()
  .min(2)
  .max(16)
  .regex(/^[\p{L}]+$/u)
export const item = z.object({
  id: z.uuid(),
  kind: z.string(),
  name: z.string(),
  wielded: z.boolean(),
})
export type Item = z.infer<typeof item>
export const request = z.discriminatedUnion('type', [
  z.strictObject({
    v: version,
    type: z.literal('login'),
    accessToken: z.string().min(1).max(8192),
    name: characterName.optional(),
  }),
  z.strictObject({ v: version, type: z.literal('join'), token: z.uuid() }),
  z.strictObject({
    v: version,
    type: z.literal('command'),
    id: z.uuid(),
    text: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .regex(/^[^\p{Cc}]+$/u),
  }),
])
export type Request = z.infer<typeof request>
export const snapshot = z.strictObject({
  v: version,
  type: z.literal('snapshot'),
  seq: z.int().positive(),
  commandId: z.uuid().optional(),
  roomId: z.string(),
  title: z.string(),
  description: z.string(),
  exits: z.array(z.string()),
  name: z.string(),
  people: z.array(z.string()),
  message: z.string(),
  city: z
    .object({
      heading: z.string(),
      guide: z.string().nullable(),
      actions: z.array(z.object({ command: z.string(), label: z.string() })),
      score: z.int(),
      coins: z.int(),
      sword: z.int(),
      unarmed: z.int(),
    })
    .nullable(),
  combat: z.object({
    hp: z.int().nonnegative(),
    maxHp: z.int().positive(),
    force: z.int().nonnegative(),
    experience: z.int().nonnegative(),
    fighting: z.boolean(),
    busy: z.int().nonnegative(),
    shield: z.boolean(),
    recovering: z.boolean(),
    opponent: z
      .object({
        id: z.string(),
        name: z.string(),
        hp: z.int().nonnegative(),
        maxHp: z.int().positive(),
      })
      .nullable(),
  }),
  inventory: z.array(item),
  ground: z.array(item),
  npcs: z.array(z.object({ id: z.string(), name: z.string() })),
  remaining: z.int().nonnegative(),
  attributes: z.array(z.object({ key: z.string(), value: z.int() })),
})
export type Snapshot = z.infer<typeof snapshot>
export type View = Omit<Snapshot, 'v' | 'type' | 'seq' | 'commandId'>

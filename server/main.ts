import { Pool } from 'pg'
import { createGame } from './game.ts'
import { createStore, supabaseIdentity } from './store.ts'

const { DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env
const local = (url: string) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
if (
  SUPABASE_URL &&
  !local(SUPABASE_URL) &&
  new URL(SUPABASE_URL).protocol !== 'https:'
)
  throw Error('HTTPS required for Supabase')
if (
  DATABASE_URL &&
  !local(DATABASE_URL) &&
  new URL(DATABASE_URL).searchParams.get('sslmode') !== 'verify-full'
)
  throw Error('Use sslmode=verify-full for hosted Postgres')
const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,
    })
  : null
if (pool && (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY))
  throw Error('Missing Supabase configuration')
const game = await createGame(
  60000,
  pool
    ? {
        store: await createStore(pool),
        verify: supabaseIdentity(SUPABASE_URL!, SUPABASE_PUBLISHABLE_KEY!),
      }
    : undefined,
)
if (pool)
  game.addHook('onClose', async () => {
    await pool.end()
  })
console.log(await game.listen({ host: '127.0.0.1', port: 3100 }))

# Supabase setup for the multiplayer pilot

Use a fresh Supabase development project. Without configuration the app runs the separate, temporary guest world. No hosted project is created automatically.

1. Run [the initial migration](../supabase/migrations/20261218000100_characters.sql) then [the sparring migration](../supabase/migrations/20261218000200_sparring.sql) and [the city migration](../supabase/migrations/20261218000300_city.sql) once each as a database administrator. Leave `game` out of the exposed API schemas. Create a separate login through your database administration tool and grant it membership in `fengyun_runtime`. Use that login for the server. The migration creates only a permission group.
2. Set the Auth site URL and permitted password recovery redirect to your Vite origin (normally `http://localhost:5173`). Configure email delivery before testing with external accounts.
3. Create the two ignored local files below. Get the project URL and publishable key from the same Supabase project. Never put the database URL, a secret key or a service role key in Vite variables, chat or source control.
4. Run `npm ci` at the root. Restart `npm run dev:server` and `npm run dev:web` in separate terminals. The main URL shows account login, `?guest` opens the guest world and `?prototype` opens local combat.

## server/.env.local

```dotenv
SUPABASE_URL=https://PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
DATABASE_URL=postgresql://LOGIN:ENCODED_PASSWORD@HOST:5432/postgres?sslmode=verify-full
```

Use the direct connection or session pooler connection from the project dashboard. Replace the username with the runtime login, retaining the project suffix for a pooler. URL-encode credentials. If the database uses a private CA, configure the project CA certificate for Node before starting the server. Keep certificate verification enabled.

## web/.env.local

```dotenv
VITE_SUPABASE_URL=https://PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

## Acceptance check

Use two independent browser profiles. Register and confirm different accounts. Create one character per account and complete the opening route. Check the four starter items, then the four additional supplies at 风云道. At the inn, race to `get sword`, then have the winner run `wield sword`. Restart the server. Check `inventory` on both accounts, then try `unwield sword` and `drop sword`. Verify password recovery, token refresh, sign-out and account isolation. The pilot uses one server process and loads item state at startup.

For automated database checks, use a disposable local PostgreSQL cluster with a Unix socket and a postgres administrator. Run `TEST_PG_SOCKET=/path/to/socket-directory npm test`. This creates and drops a unique test database and creates the persistent cluster role fengyun_runtime if missing. It substitutes verified test identities for Supabase Auth. Without the socket setting the database test is skipped.

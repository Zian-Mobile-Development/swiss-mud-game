# Fengyun Web MUD roadmap

Build a persistent shared world for **100 concurrent players**. Preserve the original mechanics and command semantics where practical. Modernize the browser experience and replace FluffOS entirely. Use the supplied LPC source in `original/` as the reference.

The first release covers one complete region. Check off each milestone only after its acceptance test passes. The capacity target still needs measurement.

## Existing prototype

- [x] Extract room, NPC, object and skill definitions into JSON.
- [x] Build React panels for rooms, stats, skills, commands and combat output.
- [x] Prototype local combat, equipment, skill mapping and selected special moves.

The catalogs describe content. They do not establish that each scripted behavior works. See [NPC architecture](npc-architecture.md).

## Recommended stack

| Layer | Choice | Responsibility |
| --- | --- | --- |
| Browser | Existing React, TypeScript, Vite and Tailwind | Render server state, collect typed commands and button actions |
| Packages | npm workspaces | Separate web, server, engine and shared protocol schemas |
| Server | Node.js LTS, TypeScript, Fastify and @fastify/websocket | HTTP sessions, secure WebSockets and runtime message validation |
| Simulation | One long-running TypeScript process | Serialize world changes, schedule actions and own live entities |
| Content | Versioned JSON and TypeScript behavior modules | Keep LPC source IDs and distinguish templates from spawned instances |
| Identity | Supabase Auth | Registration, sign-in, password recovery and session renewal |
| Persistence | Supabase Postgres | Store account references, characters, items, skills, quest progress and durable world changes |
| Verification | Vitest and Playwright | Check rules with controlled time and randomness, then exercise multiple browser sessions |
| Hosting | Fly.io proposed, Docker Compose locally | Serve the built React client and game connections through Fly Proxy |

Start with one world process so each shared action has one owner. A restart interrupts live connections. Reconnect from saved state and measure recovery before inviting players. Revisit scaling after load tests.

## Proposed engineering design

The first release has one authoritative simulation. The browser sends intent, the engine applies rules, and the server delivers only the results each player can see. A slow browser can skip animations without changing combat timing.

### Repository boundaries

| Path | Plan |
| --- | --- |
| `original/` | Keep the supplied LPC reference read-only. Exclude it from deployment images. |
| `tools/` and `map/` | Extend the extractors and generate a versioned, validated content bundle for the selected rooms. |
| `web/` | Keep React panels, command history, accessible buttons and ANSI rendering. Replace local simulation in [GameShell](../web/src/components/GameShell.tsx) with a view of server state. |
| `server/` | Own HTTP, WebSockets, authentication, connection limits, database transactions, logging and startup. |
| `packages/protocol/` | Share runtime validators, inferred TypeScript types, protocol versions and compatibility fixtures. |
| `packages/engine/` | Own commands, scheduling, rooms, entities, encounters and scripted behaviors. Inject time and randomness. Keep React, sockets and SQL outside. |
| `supabase/migrations/` | Track ordered SQL migrations, grants, constraints and indexes. Use synthetic fixtures for tests. |

Keep the prototype available during the transition. Each migrated command has exactly one active implementation per session. Remove its local mutation path when the server flow passes its tests. Never fall back to local gameplay after a network failure.

### Example session and message contract

1. Sign in with Supabase Auth. Open a secure WebSocket to the game server and send the access token in the first authentication message. Keep tokens out of URLs and logs. Close unauthenticated connections after a short timeout.
2. Verify the token against the configured project. Load the account's characters and check ownership before binding a character to the socket. A reconnect replaces the old connection and invalidates its pending input.
3. Send a private snapshot with the current room, visible occupants, permitted actions, player stats, inventory and active effects. Keep undiscovered exits and NPC scripts server-side.
4. A click on 下 or typed `down` produces the same command. Validate the envelope, length, rate, session and current location. Resolve exits from server state.
5. On success, broadcast departure and arrival to the respective rooms. Send the actor a new room view. On failure, send only the actor the reason and leave occupancy unchanged.

Illustrative wire messages for a successful move, with optional display fields omitted:

```json
{"v":1,"type":"command","id":"c17","text":"down"}
{"v":1,"type":"room.entered","seq":42,"commandId":"c17","roomId":"/d/welcome/newbie2"}
```

Sequence numbers apply per recipient and session. A gap triggers a fresh snapshot with a new baseline. Deduplicate command IDs per character within a bounded retry window. After reconnect, resync before enabling actions and never blindly replay queued input. Durable reward keys also guard against retries after a process restart.

### Simulation and durability

- **World state.** Index room occupants, online characters, item instances and NPCs by stable IDs. Two copies of one NPC template have distinct health, effects and spawn locations.
- **Time.** Process commands and due timers through a single ordered queue. Use a monotonic clock for live rounds and absolute deadlines for effects that survive restart. Cancel obsolete callbacks when entities disappear. Test with a fake clock and seeded random draws.
- **Concurrent writes.** Reserve affected entities while a durable change awaits SQL. Continue unrelated rooms. Commit inventory transfers, character creation and quest rewards before publishing success. On failure release reservations and reload affected state if the commit result is uncertain.
- **Recovery.** Save durable transitions immediately. Checkpoint routine stats and position periodically and on clean shutdown. Measure the possible loss window on a forced crash. Restore saved characters and pending durable timers before accepting traffic. Rebuild presence from authenticated connections.
- **Disconnects.** Disconnecting ends participation in nonlethal sparring. Temporary HP and effects remain in memory during the 60-second reconnect window. Lethal combat disconnect rules are still open.

### Proposed PostgreSQL schema

Use a private game schema. Supabase Auth owns identities. Give the server a restricted database role and keep migration privileges separate. Use foreign keys for instance ownership and validate source IDs against the deployed content version.

| Relation | Key and fields | Invariant |
| --- | --- | --- |
| characters | UUID id, account_id referencing auth.users, name, current_room, start_room, stats, revision | Index account_id. Keep current location distinct from the next login destination. |
| character_skills | character_id + skill_id, level, learned | One row per skill and nonnegative progress |
| skill_mappings | character_id + channel, skill_id | Reference a learned skill and validate its channel |
| items | UUID id, template_id, owner_id, room_id, slot, revision | Exactly one owner or room. Unique occupied slot per character. |
| quest_runs | character_id + quest_id + run_id, stage, flags, completed_at | One active run per character and quest |
| rewards | run_id + character_id + reward_key, granted_at | Unique grant recorded in the same transaction as its effects |
| world_changes | world_id + entity_id, content_version, state, due_at | Persist durable overrides and scheduled respawns |
| character_effects | character_id + effect_id, charges, expires_at | Expired effects cannot reappear after login |

Use typed columns for keys, ownership and frequently queried fields. Validate evolving JSONB fields against a versioned schema. Test migration from an empty database and an earlier fixture before applying it to a live world.

### Porting LPC behavior

Keep a manifest mapping each source path to its extracted definition, behavior module, test case and any deliberate difference. A parsed definition alone counts as cataloged. Mark it playable only after testing its reachable actions.

| LPC behavior | Engine representation | First check |
| --- | --- | --- |
| Room flags and valid_leave | Server-side exit guards and effects | Block combat and premature departure at 灵池 |
| init and add_action | Entry hooks and contextual commands | Grant initial supplies once and enable distribute |
| heart_beat and call_out | Scheduled jobs with cancellation | A defeated NPC cannot counterattack later |
| set_skill, map_skill and perform | Learned levels, channel mappings and move handlers | Reject an unavailable move without spending resources |
| die and reward callbacks | One resolved encounter and transactional grants | Two simultaneous strikes cannot duplicate loot |

Review [NPC extraction limits](npc-architecture.md) before expanding the region. Flag unresolved macros, missing targets, commented-out exits and dynamic values. Keep manual corrections in source-controlled overrides outside generated JSON. Produce an explicit report of unsupported content at build time.

## Milestone 1 — Two players share a room

With Node 22.19 or later, run `npm ci` at the repository root. Start `npm run dev:server` and `npm run dev:web` in separate terminals. Open the Vite URL in independent tabs for separate guests. Use `?prototype` for the local combat demo. Run `npm test` and `npm run build` from the root.

- [x] Exercise the six-room guest route, chat isolation, attribute limits, session replacement and both inn exits with `npm test` in `server/`. Guest state expires after 60 seconds offline or on server restart. The preview uses versioned JSON snapshots and uniform starting attributes. See [protocol](../packages/protocol/index.ts) and [engine](../packages/engine/index.ts).

- [x] Establish workspace dependencies, server startup, protocol validation and an in-memory test world. Use isolated test identities locally until Milestone 2.
- [x] Validate the selected content bundle at startup. Refuse to serve a broken starting route.

- [x] Identify the original new-player entry point. [Login logic](../original/adm/daemons/logind.c#L803) selects [NEWBIE_ROOM](../original/include/login.h#L16), which resolves to [风云台](../original/d/welcome/newbie1.c) at `/d/welcome/newbie1`.
- [x] Test the opening route from 风云台 via `down` to 十戒碑, then `agree` to 故乡之路 and `down` to 灵池. Offer the same actions through web controls. Enforce the no-fighting rule throughout these four rooms.
- [x] Implement [灵池](../original/d/welcome/newbie4.c) attribute distribution. Require ten allocated points before leaving and enforce each attribute cap. Test invalid input and repeat submissions.
- [x] Test both newbie and veteran exits from [风云道](../original/d/welcome/newbie5.c) to [凤求凰客栈](../original/d/fy/fqkhotel.c). Verify both guest arrivals. Persistent login destinations belong to Milestone 2. During the pilot, neither branch should assign the postponed quest or block travel.
- [x] Validate exit targets, spawn references and unique instance IDs. Review the two explicit AREA_FY overrides in the tutorial loader.
- [x] Route text and buttons through the same validated command handlers. Move position, occupancy and chat routing out of React.
- [x] Send ordered updates and fresh snapshots on reconnect. Reject invalid commands and clean up stale sessions.
- [x] **Acceptance** — Two players see each other arrive, talk and leave. A third in another room receives no local chat. Reconnecting creates no duplicate occupant.

## Milestone 2 — Characters and equipment survive restarts

See [Supabase setup and acceptance steps](supabase-setup.md). The pilot supports one character per account. The local PostgreSQL suite uses test identities. Hosted Auth and database verification are pending.

Start with an empty player database. Everyone creates a new account and character. Legacy accounts, credentials and saves are excluded.

- [x] Verify a new character receives only the intended starting stats, skills and items. Keep the prototype's advanced loadout in test fixtures.
- [ ] Verify the implemented Supabase Auth flow for registration, login, password recovery and logout. Link each new character to the verified account ID.
- [ ] Verify the live Supabase access token on the server before accepting commands on each connection and reconnect. Check character ownership on selection and resume.
- [ ] Test token renewal, expiry and logout on an open socket. Reject commands after expiry until reauthenticated. Confirm a second account cannot resume the first player's character.
- [ ] Connect the game server to Supabase over TLS with a small shared connection pool. Prefer a [direct connection](https://supabase.com/docs/guides/database/connecting-to-postgres) over IPv6. Use the session pooler on IPv4-only networks.
- [ ] Keep game tables in a private schema and database credentials on the server. Verify browsers cannot write game state directly.
- [x] Save location, stats, learned skills and equipment with versioned database migrations.
- [x] Implement pickup, drop, inventory, wield and unwield. Commit ownership changes in transactions.
- [ ] **Acceptance** — Register two accounts against an empty database and create a character on each. Both race to pick up one sword. After a restart, both can sign back in, each sees only their own characters and exactly one owns the sword.

## Milestone 3 — Shared combat and recovery

At [凤求凰客栈](../original/d/fy/fqkhotel.c), use `fight waiter`, `hp` and `halt`. The pilot offers nonlethal sparring against [店小二](../original/d/fy/npc/waiter.c). The five tutorial rooms remain protected. Guests and signed-in characters fight in separate worlds.

- [x] Run a server heartbeat, shared opponent HP, counterattacks, equipment checks, dodge, parry, busy rounds, regeneration, knockout recovery and opponent respawn. Keep the UI independent of round timing.
- [x] Share the prototype's approximate skill power formula. Use [combatd](../original/adm/daemons/combatd.c#L1121) for the two defense rolls. HP, damage, regeneration, 15-second respawn and +1 XP per participant are provisional pilot rules.
- [x] Support `enable iron-cloth spring-water` and [冰纨天障](../original/daemon/class/huashan/spring-water/bingwantianzhang.c) for eligible characters. Test with trained fixtures. New accounts lack the required faction and skill. Reject unsupported performs without a damage fallback.
- [x] Test shared HP, disconnects during settlement, retrying a grant, spectator isolation, shield duration, halt and recovery. Verify two simultaneous browser sessions and the PostgreSQL reward ledger.
- [ ] Port the remaining skill mappings and perform handlers, including cooldowns and source-derived damage formulas. Provide in-game training and faction progression before enabling advanced moves for fresh accounts.
- [ ] Separate lethal attacks from sparring. Implement death, revival, disconnect handling, durable effects and NPC-specific behavior. Current attack aliases all initiate sparring.
- [ ] **Acceptance** — Verify lethal resolution and reward recovery across a server restart. The current ledger protects committed rewards against duplicate grants. In-progress fights and pending grants are in memory.

## Milestone 4 — A playable region

The pilot connects 凤求凰客栈 to 风云天下, 东地巷, 石巷尽头 and 城东小道. Follow the guide after asking the waiter about the alley. The [city route and optional clues](../packages/engine/city.ts) cover 18 street moves and one wall crossing.

- [x] Port [狗洞大侠](../original/d/fy/stone2.c) and its [return crossing](../original/d/fycycle/road6.c). The original requires no items, level or conversation. Only the first crossing grants one 评价 point. Preserve direct `enter` and provide optional dialogue and inspection clues.
- [x] Store each character's clue stage, score, room, skills and coins in the same revision-checked update. Test out-of-order commands, repeat crossings, separate player progress and restarts on local PostgreSQL.
- [x] Enable the full guest route with a shared practice sword. Guest inventory and progress are temporary. Verified the four original supplies across disconnects immediately before and after the grant.
- [x] Add pilot rules for inn meals, training and navigation. Players start with 30 copper, earn 5 per sparring victory and can practice one level of basic sword or unarmed per experience point. Meals restore HP immediately. The new hint dialogue and these balance rules are web adaptations.
- [x] **Local acceptance** — Two browser sessions sparred together. A character equipped the practice sword, trained, followed the clues and reconnected before completing the quest. The second character retained separate progress.
- [ ] Verify the live hosted flow after Milestone 2 configuration. Test physical touch devices. Unported side streets and unrelated NPC scripts remain outside the pilot.

## Milestone 4.1 — Fengyun City side streets

- [x] Add 21 rooms across ten branches, bringing the local world to 46 rooms. Validate both directions of each connection at startup. The active alley guide leads back to the main route.
- [x] Connect 鱼龙小巷 east to 红屋 and northwest through three 龙蛇广场 rooms to 小吃摊. Connect 石巷尽头 east to 安生棺材店. 乙成仙 and 胡英 offer optional directions without starting a quest.
- [x] Open 棉花坊、祭剑亭、倾城胭脂店、玉龙珠宝店、长乐坊、镇风兵器铺、浸龙堂 and three 浸龙走廊 rooms with their connecting streets. Preserve the active east exit in [huanyun5.c](../original/d/fy/huanyun5.c).
- [x] Restore inspectable NPCs and four 小吃摊 dishes. Use the pilot's instant meals and 15/30 copper prices. Other new shops currently support inspection only.
- [x] Test guide detours, guest leave/rejoin, location-specific purchases and separate player balances locally.
- [ ] Restore non-food vendor transactions, original prices, stock, quest items and scripted NPC behavior in later economy and quest work.

## Milestone 4.2 — Multi-stage quests

- [ ] Track separate quest stages per character and show active objectives in a journal.
- [ ] Check prerequisites, deadlines, item handoffs and one-time rewards on the server.
- [ ] Test isolation, duplicate commands, interrupted saves and restart recovery.

## Milestone 4.3 — 勇探地牢

- [ ] Restore the original trigger at 红屋 and timed coffin order at 安生棺材店.
- [ ] Verify the underground route and implement the entrance, encounters and 小仓房 completion.

## Milestone 5 — Pilot for 100 concurrent players

Keep total recurring infrastructure costs **under US$20 per month**. Start with one [Fly shared-cpu-1x Machine](https://docs.fly.io/about/pricing) with 1 GB RAM (example price $6.70/month) and [Supabase Free](https://supabase.com/pricing) for Postgres and Auth. Prices vary by region and usage. Capacity and total cost remain unverified.

- [ ] Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for public signup and recovery emails. Test with a non-team address.
- [ ] Monitor the 500 MB database limit and plan for a pause after a week of inactivity. Schedule encrypted off-site exports and test restoration because Free excludes automatic backups.
- [ ] Project monthly transfer from measured traffic and expected player hours. Include compute, transfers, backups, email and any domain costs. Recheck regional rates and set usage alerts. If the forecast reaches $20 or the load test fails, revise the pilot before launch.

- [ ] Build only the client, server and approved content bundle into the release image. Keep local and pilot secrets and databases separate.
- [ ] Expose liveness and readiness checks. Track active sockets, queue depth, reconnects, failed saves and database pool wait time. Exclude credentials and private chat from diagnostics.
- [ ] Test database unavailability, forced termination and a failed migration in isolation. Block conflicting writes during recovery. Verify a compatible previous image can start against the migrated schema.

- [ ] Run one Fly Machine with [automatic stopping disabled](https://docs.fly.io/reference/configuration) so timers continue when everyone logs out. Choose nearby Fly and Supabase regions and measure database latency. Review both providers' costs before provisioning.
- [ ] Test a deployment with connected players. Drain commands, save changes and stop the old world before starting its replacement. Verify reconnects and measure downtime.
- [ ] Configure TLS, rate limits, access controls, private secrets, logs and database backups. Exclude original accounts and credentials from deployment.
- [ ] Run the web build and lint checks, engine tests and multi-session browser tests. Record outstanding failures.
- [ ] Simulate 100 simultaneous sessions for 30 minutes across rooms and in one crowded encounter. Exercise movement, chat, combat and reconnect bursts.
- [ ] Record command latency, event-loop delay, memory, database load and errors. Proposed target is 95% of commands acknowledged within 250 ms on the test network, excluding intentional gameplay delays.
- [ ] **Acceptance** — Meet the agreed latency target with no lost committed rewards, duplicate items or private data leaks. Restore a backup in isolation and verify character and quest state.

## After the pilot — 新手入门 (deferred)

Revisit after the engine and starting area are complete and travel to Wudang and Guanwai is available. This quest does not block the 100-player pilot.

The original introduction crosses into Fengyun City. Its linked quest 新手入门 also requires other regions. The following are source references, not a verified walkable route.

| Stage | Source dependency |
| --- | --- |
| 1 | [风云道](../original/d/welcome/newbie5.c#L52) starts the quest on the newbie branch |
| 2 | [Wudang master](../original/d/wudang/npc/master.c#L165) advances progress |
| 3 | [Fengyun guide](../original/d/fy/npc/half_god.c#L439) advances progress |
| 4 | [Guanwai keeper](../original/d/guanwai/npc/keeper.c#L53) advances progress |
| Completion | [Guide reward](../original/d/fy/npc/full_god.c#L403) completes the quest |

- [ ] Restore the newbie-only trigger, verify each route and decide how existing pilot characters can opt in.
- [ ] **Acceptance** — Complete the original chain across reconnects, grant the reward once and verify the veteran route still skips the quest.


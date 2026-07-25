# `@hearthscale/db`

The Postgres schema for the whole system, plus the pool factory and migrator.
Shared by `apps/api` (which owns the product data) and `apps/broker` (which
reads and writes the device, pairing and presence rows).

It lives in a package rather than inside `apps/api` — where
[`ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) §5 originally put it — because
the broker needs the same tables and one app must not import another.

## ⚠ The instance is shared, and the boundary is not enforced

Production is a **PlanetScale Postgres instance shared with another live site**,
whose data sits in `public`. The connection authenticates as a PlanetScale-managed
role with broad rights across every schema; it **cannot** be locked down. Nothing
at the database will stop a stray query from reading or dropping the other site's
tables — the isolation is entirely in this code. Five rules hold it up:

1. **Every table is schema-qualified** via `pgSchema('hearthscale')` (`schema.ts`),
   so the SQL says `hearthscale.user` and can never resolve to `public.user`.
2. **`search_path` is pinned** to `hearthscale` on every connection, so a
   hand-written unqualified query also lands inside our schema.
3. **`schemaFilter: ['hearthscale']`** in `drizzle.config.ts`. Without it
   `drizzle-kit` introspects every schema and offers to drop the co-tenant's tables.
4. **`migrationsSchema: 'hearthscale'`**, so the migrator's journal cannot collide
   with the other project's default `drizzle` journal.
5. **Never reference `public`, and never point `db:generate` at the production URL.**

Pool `max` defaults to 5 rather than `pg`'s 10 for the same reason: the connection
budget belongs to both projects.

Suites that write must refuse a non-local `DATABASE_URL` — see `isLocalConnection`
and the guards in `apps/broker/test/support/postgres.ts`,
`apps/api/test/devices.test.ts`, `apps/api/test/conversations.test.ts` and
`apps/web/e2e/support/constants.ts`. The first three `truncate` the `hearthscale`
tables between cases; the e2e fixtures forge a signed-in identity. **A new suite
that touches the database needs the same guard** — the default connection string
is local, but an inherited environment variable silently overrides it.

## Tables

Everything is in a dedicated `hearthscale` Postgres schema. That is not
cosmetic: the database is shared with another project, so schema-qualifying
every table is what guarantees this one can neither read nor drop a co-tenant's
data. `schemaFilter` in `drizzle.config.ts` enforces the same boundary for
migrations — without it `drizzle-kit` would happily offer to drop their tables.

| Table                                        | Owner        | Notes                                                                 |
| -------------------------------------------- | ------------ | --------------------------------------------------------------------- |
| `user`, `session`, `account`, `verification` | Better Auth  | the broker only ever **reads** `session`                              |
| `device`                                     | api + broker | `token_hash` only, never the token; `revoked_at` gates `device.hello` |
| `pairing_code`                               | broker       | single-use, 10-minute TTL                                             |

## Migrations

```sh
docker compose up -d postgres          # from the repo root
pnpm --filter @hearthscale/db db:generate
```

Generated SQL is committed and **forward-only** — regenerate, never edit a
shipped migration. `migrateToLatest()` is idempotent and runs on startup in both
`apps/api` and `apps/broker`, so whichever process boots first brings the schema
up.

One deliberate exception to "never edit": migration `0000`'s `CREATE SCHEMA` is
hand-edited to `IF NOT EXISTS`, because Drizzle's migrator creates that schema
itself to hold its journal before applying the migration. The reason is written
into the SQL file — don't revert it.

## Connecting

`createPool()` handles three PlanetScale details that otherwise bite:

- Its connection strings carry `sslmode`/`sslcert` parameters that `pg` does not
  understand, so they're stripped and TLS is set through the client option.
- **TLS is decided by the host, not by the presence of `sslmode`** — otherwise
  trimming the query string silently dials a shared production database in
  plaintext. `sslmode=disable` still wins; localhost still connects without TLS.
- `search_path` is pinned to `hearthscale`, so an unqualified query cannot
  reach outside our schema.

# `@hearthscale/db`

The Postgres schema for the whole system, plus the pool factory and migrator.
Shared by `apps/api` (which owns the product data) and `apps/broker` (which
reads and writes the device, pairing and presence rows).

It lives in a package rather than inside `apps/api` — where
[`ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) §5 originally put it — because
the broker needs the same tables and one app must not import another.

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

`createPool()` handles two PlanetScale details that otherwise bite:

- Its connection strings carry `sslmode`/`sslcert` parameters that `pg` does not
  understand, so they're stripped and TLS is set through the client option.
- `search_path` is pinned to `hearthscale`, so an unqualified query cannot
  reach outside our schema.

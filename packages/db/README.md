# `@hearthscale/db`

The Postgres schema behind `apps/api` — accounts, the device directory, the
marketplace, the performance and install reports and the api's own usage
events — plus the pool factory and the migrator.

## Tables

Everything is in a dedicated `hearthscale` Postgres schema. The database is
shared with another project, so schema-qualifying every table is what
guarantees this one can neither read nor drop a co-tenant's data.
`schemaFilter` in `drizzle.config.ts` enforces the same boundary for
migrations — without it `drizzle-kit` would offer to drop their tables.

| Table                                                   | Owner       | Notes                                                                                                                                                                                                                  |
| ------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`, `session`, `account`, `verification`, `passkey` | Better Auth | Email OTP, configured social providers and passkeys                                                                                                                                                                    |
| `linked_device`                                         | api         | one row per iroh device linked to an account; `token_hash` only, never the token; a link ends a year after it is made; the row of its partner on the same computer                                                     |
| `sign_in_request`, `sign_in_mail`                       | api         | email-code rate limits and the encrypted, expiring mail queue                                                                                                                                                          |
| `market_*`                                              | api         | the Marketplace's entries, versions, scans, verified builds, download counts and ratings; a rating names its account and goes with it                                                                                  |
| `docs_feedback`                                         | api         | the documentation's good/bad votes and their notes                                                                                                                                                                     |
| `model_performance`                                     | api         | one row per model of a performance report; no report id, address or time                                                                                                                                               |
| `report_nonce`                                          | api         | the nonces of reports taken, to store a repeat once; deleted after 30 days                                                                                                                                             |
| `install_report`                                        | api         | one row per report a person sent from a failed installation, whole, with its time; no sender or address; not deleted on its own                                                                                        |
| `model_offer`, `model_part`, `model_setting`            | api         | the models a Server may be offered, the usual parts of each model family and how the models rank; an admin's pin, hide and graphics floor survive a refresh, and only a pin keeps a row canirun.ai marks as superseded |
| `usage_id`                                              | api         | one random id per account that its usage events carry; deleted with the account                                                                                                                                        |
| `excluded_device`                                       | api         | the device ids an admin left out of the usage dashboard's figures                                                                                                                                                      |
| `telemetry_outbox`                                      | api         | the api's own usage events until PostHog takes them; deleted after 30 days or with the account                                                                                                                         |

## Migrations

Generated SQL is committed and **forward-only** — regenerate, never edit a
shipped migration. `migrateToLatest()` is idempotent and runs on startup in
`apps/api`.

```sh
pnpm --filter @hearthscale/db db:generate
```

`docker compose up -d postgres` starts a disposable local Postgres on port
5433, the address `.env.example` gives `DATABASE_URL`. Port 5432 is often taken
by another project's Postgres, and silently talking to the wrong database is
worse than failing to connect.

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

`sign_in_request` holds keyed email/IP hashes and 32 days of rate-limit and
mail-budget reservations. `sign_in_mail` holds encrypted, expiring delivery
payloads. Migration `0017` removes credential accounts, password storage and
existing sessions/verification records; it touches only `hearthscale`.

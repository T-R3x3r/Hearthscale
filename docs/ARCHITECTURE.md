# Architecture

> **Superseded on `feat/greenfield` (2026-08-17).** This document describes
> the pre-greenfield stack (`apps/web`, `client/`, the WebSocket broker). On
> the greenfield branch, the current architecture lives in
> [`mvp/09-repo-structure.md`](mvp/09-repo-structure.md) and
> [`mvp/10-inference-plane.md`](mvp/10-inference-plane.md); the extension
> platform in [`mvp/13-extension-platform.md`](mvp/13-extension-platform.md).
> This file remains accurate for `main` only.

How the Hearthscale website and web app are built. This is the decided
architecture — follow it. Deploy specifics live in [`DEPLOY.md`](DEPLOY.md);
brand/visual rules in [`BRAND.md`](BRAND.md).

> **Current state:** the marketing site, shared Postgres layer, Google auth,
> broker, pairing flow, device dashboard, and chat persistence API plus
> streaming chat UI are built **and deployed**. Google sign-in, sign-out, and
> the browser → broker relay handshake were verified against production on
> 2026-07-25.
>
> The desktop client's daemon (`client/core`) followed on 2026-07-26, and the
> **whole demo loop now works against production** — a real Mac pairs, appears
> online, and answers chats from a phone on cellular. The Tauri shell, bundled
> engine, Developer ID signing, notarization, stapled DMG and release workflow
> are complete. The client was signed off for MVP distribution on 2026-07-26;
> the next web deploy exposes the latest stable private Release DMG to signed-in
> users from the Lightsail app image.

---

## 1. Stack (decided)

| Layer    | Choice                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo | **pnpm workspaces**, Node ≥ 22, TypeScript 5.6 strict everywhere — plus a **separate Cargo workspace** in `client/` that pnpm does not touch                        |
| Frontend | **Vite 5 + React 18** SPA (`apps/web`) — marketing site **and** the product UI (decided 2026-07-25, §7). Adds **react-router** and **Tailwind** for the app surface |
| Backend  | **Express** (`apps/api`) — one Node process serves the SPA _and_ `/api`                                                                                             |
| Hosting  | **AWS Lightsail Container Service** (nano) behind **Caddy** + a **Cloudflare Tunnel** — **the whole MVP, product included** (decided 2026-07-25; see §7)            |
| Database | **Drizzle ORM + node-postgres → PlanetScale Postgres**, in a dedicated `hearthscale` schema                                                                         |
| Auth     | **Better Auth**, **Google only** — no email/password for the MVP (decided 2026-07-25)                                                                               |
| Product  | **Zod** wire protocol + **WebSocket broker**; **Rust** daemon `client/core`, **Tauri** shell `client/app`, and signed/notarized DMG — all built                     |

Deliberately few, boring dependencies — no Next.js/Nest, no state library. Add
libraries only when a real need appears.

## 2. Repo layout

```
apps/
  web/            Vite + React SPA — marketing site + product UI            @hearthscale/web
  api/            Express — serves the SPA + /api + Better Auth             @hearthscale/api
  broker/         WebSocket relay — built                                   @hearthscale/broker
packages/
  db/             Shared Drizzle schema, migrations, pool factory           @hearthscale/db
  protocol/       Zod wire protocol — built                                 @hearthscale/protocol
  fake-device/    Device emulator / test fixture — built                    @hearthscale/fake-device
client/           SEPARATE CARGO WORKSPACE — no pnpm command builds or tests it
  core/           Rust daemon: protocol, hardware, catalog, download, engine, link — built
  core/sidecar-bin/  llama.cpp `llama-server`, fetched by script, never committed
  macos/          Tauri "Hearth" tray app — onboarding + menu bar, packaged and signed
  macos/ui/       four static onboarding screens; no JS toolchain, tokens vendored
infra/caddy/      public router container (Caddyfile + Dockerfile)
Dockerfile        builds apps/web + apps/api into one image (the site container)
apps/broker/Dockerfile   the broker container — build context is the REPO ROOT
docker-compose.yml  local mirror: caddy → app
docs/mvp/         product implementation plans + the wire-protocol spec
.github/workflows/  ci.yml (pnpm: typecheck+lint+test+build+Playwright)
                    client.yml (cargo: fmt+clippy+test, on client/ or protocol changes)
                    release.yml (signed/notarized macOS DMG on client-v* tags)
                    deploy.yml (Lightsail; skips paths that cannot change an image)
```

The `apps/` · `packages/` · `client/` split mirrors the `mvp` scaffold, so the
protocol/broker/client drop straight in. Brand assets and the original marketing
mockup live in `web/` at the repo root (source of truth for [`BRAND.md`](BRAND.md));
`apps/web` is the actual shipped site.

### `mvp/` merged into this workspace — done 2026-07-25

`mvp/` was a separate nested pnpm workspace with its own lockfile, its own CI job
and no linter. It is now one workspace: `apps/broker`, `packages/protocol`,
`packages/fake-device`, and the plans at `docs/mvp/`. One lockfile, one CI job
running typecheck + lint + test + build, root ESLint/Prettier over everything.

Two things the merge forced, worth knowing because they are load-bearing:

- **Backend packages override the base config.** The root `tsconfig.base.json`
  targets the bundler (`moduleResolution: bundler`, `verbatimModuleSyntax`); every
  Node package overrides to `NodeNext` exactly as `apps/api` already did (§4). Get
  this wrong and the container dies with `ERR_MODULE_NOT_FOUND`.
- **The root base is stricter than `mvp/`'s was** — it adds `noUnusedLocals`,
  `noUnusedParameters`, `noImplicitReturns` and `noImplicitOverride`. That is why
  product code needed fixes to land here, and it is the standard going forward.

## 3. What's built vs. what's next

**Built:**

- pnpm monorepo, strict TS, ESLint + Prettier, CI.
- `packages/db`: shared Drizzle schema, migrations, and pool factory; Postgres
  persistence for the broker and API.
- `apps/api`: Express + Better Auth (Google only), device/pairing routes,
  ownership-safe conversation/message persistence, authenticated macOS client
  download, security headers, static SPA serving, and fail-soft database handling.
- `apps/web`: on-brand landing page plus the authenticated app-host shell, core
  device dashboard with inline rename, pairing form, persisted streaming chat,
  and signed-in client download entry points.
- `apps/broker` + `packages/protocol`: durable WebSocket relay and wire protocol.
- App **and broker** containers + deploy pipeline (Dockerfile, Caddy,
  cloudflared, Lightsail workflow), all live in the same container set.
- `client/core` + `client/app`: the Rust daemon and Tauri shell — API-served
  catalog with a last-good cache, verified downloader, bundled `llama-server`,
  onboarding, tray, supervision, pairing and broker link. The signed,
  notarized, stapled DMG is produced by release CI and verified on a second Mac.

**Next code work:** accepted client follow-ups (launch-at-login, the sleep
toggle, onboarding automation and §8.12's update test), the web mobile pass, and
real marketing content. None blocks the signed-off MVP distribution.

**Verification boundary:** 222 Vitest tests pass locally (118 broker, 59
protocol, 45 API), including real-Postgres store/API suites, conversation
lifecycle constraints, and signed-session behavior. Separately, 84 Rust tests
cover `client/core` and the shell (`cargo test` — **not** part of `pnpm test`), including
serde round-trips of the shared protocol fixtures; further suites covering a
real `llama-server` and a real broker are opt-in and skip without them. 11 Playwright tests cover
the browser auth gate, a real signed seeded session, and the full Postgres +
broker + `fake-device` stream/stop/re-authenticate/reload path plus persistent
device rename and the authenticated DMG download. The chat/full-stack harness
commit passed on the GitHub runner.
Automated tests never call Google; that path was verified by hand in production
instead ([`DEPLOY.md`](DEPLOY.md)).

## 4. Conventions (load-bearing — match these)

- **Strict TypeScript**, the exact flags in `tsconfig.base.json`. Don't loosen them
  (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, etc.).
- **Import extensions differ by side.** Backend (`NodeNext`): relative imports use
  the **`.js`** output name (`import { x } from './config.js'`) even though the file
  is `.ts` — getting this wrong crashes the container with `ERR_MODULE_NOT_FOUND`.
  Frontend (`bundler`): import with `.ts`/`.tsx`. Don't mix.
- **`import type`** for type-only imports.
- **Prefix intentionally-unused params with `_`** — unused non-prefixed vars are build errors.
- **Env access is centralized** in `apps/api/src/config.ts`. Nothing else reads `process.env`.
- **Result objects, not exceptions**, for expected failures: `{ ok: true, … } | { ok: false, error }`.
- **Fail soft on reads.** No backend / no DB ⇒ return a fallback; the static site
  must always work. This is why the app boots and serves with no `DATABASE_URL`.
- **One process serves the SPA + API.** The `/api` catch-all 404 comes _before_ the
  SPA fallback so unknown API routes return JSON, never HTML.
- **Security headers on every response** (`nosniff`, `X-Frame-Options: DENY`, referrer
  policy); `x-powered-by` off.
- **Forward-only migrations** — regenerate, never edit shipped SQL.

## 5. Database (Drizzle → PlanetScale) — built 2026-07-25

The schema lives in [`packages/db`](../packages/db), because `apps/broker`
needs the same tables and one app must not import another. `apps/api` and
`apps/broker` both depend on that package; it owns the schema, migrations, pool
factory, and migrator.

> One further note for whoever regenerates migrations: the first migration's
> `CREATE SCHEMA` is hand-edited to `IF NOT EXISTS`, because Drizzle's migrator
> creates that schema itself to hold its journal before applying it. The reason
> is written into the SQL file; don't "fix" it back.

We share Simon's existing **PlanetScale Postgres** instance, isolated in a
dedicated `hearthscale` schema so this project cannot see another project's
tables:

1. **Schema** — `packages/db/src/schema.ts`. Every table is schema-qualified:
   ```ts
   import { pgSchema } from 'drizzle-orm/pg-core';
   export const hs = pgSchema('hearthscale');
   export const example = hs.table('example', {/* … */});
   ```
   It contains Better Auth, device/pairing, and conversation/message tables.
   Message ordering, request idempotency, stream revisions, and terminal-state
   constraints are durable database invariants rather than UI conventions.
2. **Client** — `packages/db/src/client.ts` strips PlanetScale's libpq TLS
   parameters, configures `pg` TLS, and pins
   `search_path=hearthscale`. `apps/api/src/db/client.ts` wraps it lazily and
   returns `null` without `DATABASE_URL`, preserving the fail-soft site.
3. **Drizzle config** — `packages/db/drizzle.config.ts` sets
   `schemaFilter: ['hearthscale']`; this prevents `drizzle-kit` from inspecting
   or offering to drop a co-tenant project's tables.
4. **Migrations** — `pnpm --filter @hearthscale/db db:generate` writes committed,
   forward-only SQL to `packages/db/drizzle/`. API and broker call the shared
   idempotent migrator on startup, with its journal in the same schema.
5. **Env/secret** — `DATABASE_URL` is the connection string for the dedicated
   `hearthscale_app` role.

## 6. Auth (Better Auth) — built 2026-07-25

[`apps/api/src/auth/auth.ts`](../apps/api/src/auth/auth.ts) owns a Google-only
Better Auth instance over the shared Drizzle schema. The handler is mounted at
`/api/auth/*` **before** `express.json()` because Better Auth requires the raw
body. Product routes resolve sessions through Better Auth's own `getSession`
API, so signature, expiry, and revocation semantics cannot drift.

The integration is fail-soft: it exists only when `DATABASE_URL`, a
high-entropy `BETTER_AUTH_SECRET` of at least 32 characters, and both Google
credentials are present. Without all four, auth routes stay unmounted while the
marketing site continues serving.

Production uses:

- `PUBLIC_URL=https://app.hearthscale.com` to construct Google's callback:
  `https://app.hearthscale.com/api/auth/callback/google`.
- `SITE_DOMAIN=hearthscale.com` so Better Auth's signed, `HttpOnly`, secure
  session cookie is shared with `broker.hearthscale.com`.
- The exact same `BETTER_AUTH_SECRET` in the API and broker. The broker accepts
  Better Auth's production `__Secure-` cookie name and verifies its HMAC with
  Better Auth's own crypto implementation before looking up the session row.
- The React client on `app.hearthscale.com` as the auth gate. Signed-out users
  are sent to `/login`; signed-in users enter through the device-aware root
  route described in §7.

Automated implementation coverage is complete: API tests exercise Better
Auth's session endpoint, the Google authorization URL, real-Postgres sessions,
and signed/tampered-cookie behavior; broker tests cover signature, expiry, and
the production cookie name. Playwright proves the browser gate with both no
cookie and a correctly signed seeded Better Auth session. This does **not**
prove Google's external callback or the cross-subdomain cookie on the real
hosts.

Remaining operator work is to create the Google OAuth web client, add its
credentials to GitHub, deploy, and execute the live callback/cookie/sign-out
checklist in [`DEPLOY.md`](DEPLOY.md). Until then auth is implemented but not
operationally complete.

## 7. The product layer (Andi's domain)

- **`packages/protocol`** — the built Zod wire protocol; single source of truth
  shared by the broker, browser, and future client.
- **`packages/db`** — the built shared Postgres schema, migrations, and pool
  factory used by API and broker.
- **`apps/broker`** — the built Node WebSocket relay. Its image is ready, but it
  is not in the Lightsail deployment yet. Rollout adds a second container
  behind Caddy + the tunnel at `broker.hearthscale.com`.
- **`client/core`** — the built Rust daemon (pairing, hardware, model catalog
  and download, `llama-server` supervision, broker link) plus `hearthd`, a
  headless CLI over it. It is a **separate Cargo workspace**: `pnpm` never
  builds or tests it, and its only tie to the TypeScript side is the fixture
  corpus in `packages/protocol/fixtures/` that both suites read. Since
  2026-08-04 it also carries the **agent layer** (`client/core/src/agent`):
  the tool-calling loop, the tool registry, and the risk-tier policy.
  **Superseded 2026-08-08** — the agent layer is being moved off the
  remotely reachable compute device; the daemon's decided role is inference
  only, and tools, permissions and credentials belong to a local desktop
  interface on the acting computer
  ([`docs/mvp/07-local-agent-rework.md`](mvp/07-local-agent-rework.md)). The
  code below `src/agent` remains as the implementation record and as
  potentially reusable work; do not extend it in place
  ([`docs/mvp/06-agent-harness.md`](mvp/06-agent-harness.md)).
- **`client/app`** — the Tauri shell, built and signed on macOS and Windows,
  and the surface the local agent interface grows into (Electron versus
  extending it is open — see the rework plan).

### Hosting the MVP here — decided 2026-07-25

The whole MVP targets **this one Lightsail service, alongside the marketing
site**. Both the app and the broker run there as of 2026-07-25.
That settles a contradiction: the `mvp` plans had previously named Hetzner/Fly.io
for the broker and Vercel for the web app. Postgres stays **PlanetScale** per §5 —
Lightsail container services are stateless, so the database was never going to live
on the box anyway.

Four consequences fall out of it, and they are not obvious:

1. **A deployment replaces the ENTIRE service** ([`DEPLOY.md`](DEPLOY.md) gotchas).
   The broker is a container here now, so shipping a one-word marketing copy change
   disconnects **every paired device** and kills every in-flight answer. There is no
   independent deploy of the site and the relay, and no zero-downtime path, because
   broker presence is in-memory and single-instance.
2. **Keepalive is load-bearing for the transport.** Devices have protocol
   heartbeats and the broker now pings both WebSocket planes. The behavior is
   tested locally; the real Cloudflare idle path remains a rollout check.
3. **`trustProxy` is concrete and implemented.** It is configurable and defaults
   on in production. Rollout must verify that Caddy's `X-Forwarded-For` derives
   from Cloudflare's real client IP, or the limiter silently becomes global.
4. **Nano is a demo size.** Thousands of long-lived sockets on 512 MB and a shared
   vCPU is not a launch configuration; it is fine for the YC demo.

### The product UI — decided 2026-07-25

**The product UI folds into the existing `apps/web` SPA.** Not a Next.js app —
that would have contradicted §1's explicit "no Next.js", run two frontend stacks,
and added a third container to a Nano box. The `mvp` plan's Next.js choice is
superseded.

```
apps/web/    Vite SPA + react-router + Tailwind
  hearthscale.com/       marketing site
  app.hearthscale.com/   auth + device-aware product entry
    /login               Google sign-in
    /pair                device-code confirmation
    /devices             paired-device dashboard
    /chat[/<id>]         persisted streaming chat
  admin.hearthscale.com/ operator console (admin accounts only)
    /                    overview — counts and 30-day activity
    /accounts            accounts, their devices and usage; role changes
    /devices             every paired device on the deployment
    /activity            conversation feed (size and outcome; never content)
apps/api/    Express — /api, Better Auth, authenticated client download,
                       device + conversation/message CRUD
apps/broker/ WebSocket relay (separate image/container, live at broker.hearthscale.com)
```

- **`app.hearthscale.com`** stays the product surface per [`PRODUCT.md`](PRODUCT.md);
  Caddy routes that hostname to the same app container, and the SPA renders the
  product shell for it. The app and broker are separate images/containers in
  the same service, with Caddy routing `broker.hearthscale.com` to the latter.
- **The hostname is the product namespace; there is no production `/app`
  prefix.** The app root checks the session and device list, then routes to
  `/login` when signed out, `/pair` with no paired devices, `/chat` with at
  least one online device advertising a model, or `/devices` when paired
  devices exist but none is usable. A failed device request stays on a retry
  state rather than being mistaken for an empty account. Old `/app/*` URLs
  redirect to their prefix-free equivalents. Localhost retains `/app/*` so the
  existing single-origin OAuth and Compose workflow keeps working.
- **`admin.hearthscale.com` is a third surface, not a route** (decided
  2026-07-31). It rides the same catch-all to the same container and the same
  apex-scoped session cookie, so it cost one Cloudflare hostname and
  `admin.<domain>` in `trustedOrigins`. Keeping it out of the product shell is
  the point: an operator console framed by the operator's own conversation
  sidebar reads as part of their account rather than a view over everyone's.
- **Auth lives in `apps/api`**, mounted per §6 — the Express app is already the
  place for it, and now there is no competing Next.js route handler.
- **The signed macOS client ships in the app image for the MVP** (decided
  2026-07-26 after client sign-off). A web deploy authenticates to this private
  repository with its job-scoped `GITHUB_TOKEN`, selects the newest published,
  non-prerelease `client-v*` Release, and stages its single `Hearth-*.dmg` before
  building. Express serves that file from outside the SPA static directory at
  authenticated `GET /api/downloads/macos`; the response is an attachment and
  is not cacheable. The release and deploy workflows are deliberately
  independent: publishing a client does not restart Lightsail, and the next
  ordinary web deploy picks it up. This adds the DMG to every app image and
  couples advancing the served installer to a web deploy, both accepted for the
  MVP.
- **Browser relay discovery is runtime configuration, not a Vite build-time
  secret.** Public `GET /api/config` returns only the browser WebSocket URL.
  `PUBLIC_BROKER_URL` can set it explicitly; otherwise development uses
  `ws://127.0.0.1:8080`, production derives
  `wss://broker.<SITE_DOMAIN>`, and an unconfigured production site returns
  `null` so the marketing surface still boots. The internal `BROKER_URL` remains
  separate because container DNS is not browser-reachable.
- **Tailwind is added for the app surface**, since hand-rolling a full chat UI in
  plain CSS is slow. shadcn/ui is optional; if used, theme it away from its
  defaults on day one — [`BRAND.md`](BRAND.md) is canon and the shadcn default look
  is explicitly the "before".
- **No SSR is lost.** The product is behind a login; SEO and first-paint SSR are
  irrelevant there, and token streaming happens over the WebSocket regardless.

### Auth scope — decided 2026-07-25

**Google only** for the MVP. The `mvp` plan's additional email/password is dropped:
it needs an email provider (an undecided vendor) for verification and reset flows,
which is real scope for no demo benefit. Revisit if design partners push back on
Google SSO — a plausible objection for a privacy-positioned product, and the
reason this is worth re-examining rather than settled forever.

## 8. Develop

```bash
pnpm install
pnpm dev         # Express :3001 + Vite :5173 (proxies /api)
pnpm typecheck   # both workspaces, strict
pnpm lint
pnpm build       # SPA (vite) + API (tsc)
# full container mirror (needs Docker running):
docker compose up --build   # → http://localhost:8080
```

The desktop client is a separate workspace with its own toolchain — none of the
above builds or tests it:

```bash
cd client
cargo test       # 84 tests; those needing a real engine or broker skip
cargo clippy --all-targets -- -D warnings
core/scripts/fetch-llama-server.sh   # the inference sidecar, once
```

See [`client/core/README.md`](../client/core/README.md) for pairing it and
running it against the live broker.

Ship: see [`DEPLOY.md`](DEPLOY.md).

# Plan: Web App (`apps/web`)

## Context

The web app is the product surface at **app.hearthscale.com** and shares the
existing Vite SPA with the root-domain marketing site. Today it contains the
Google auth gate, device dashboard, pairing flow, and conversation/message
persistence API; the ChatGPT-quality chat UI and client download are still
planned. It is developed against the `fake-device` harness so it can reach demo
quality before the macOS client exists. Depends on
[`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs
([broker plan](02-broker.md)).

> **Stack superseded 2026-07-25.** This plan originally specified Next.js at a
> standalone `apps/web`. The product UI now **folds into the existing Vite + React
> SPA** that already serves the marketing site, with auth and CRUD in `apps/api`
> (Express). See [`ARCHITECTURE.md`](../ARCHITECTURE.md) §7. The milestones
> below still hold — only the framework underneath them changed.

## Status — foundation and core device flows built; live auth and chat pending (2026-07-25)

| Milestone               | Status                                                                                                                                                                                                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation           | **Code complete:** shared Drizzle schema, Google-only Better Auth, `/app` auth gate, brand theme, cross-subdomain cookie configuration, broker signature verification, and a real-session Playwright harness. **Manual:** provision Google and live-test the callback/cookie. |
| 2. Device dashboard     | **Mostly complete:** list, pair, unpair, ownership enforcement, presence, and immediate broker disconnect are built. The rename API exists and is tested; its UI control is still missing.                                                                                    |
| 3. Chat UI              | **Not built.** The broker/protocol side, including `chat.cancel`, is ready.                                                                                                                                                                                                   |
| 4. Persistence & polish | **Backend built:** conversation/message tables, migrations, ownership-safe CRUD, incremental stream saves, rename/delete, and keyset pagination are complete. The UI integration, mobile pass, and download page remain.                                                      |
| 5. Deploy               | The app image/workflow exist. Auth credentials and live verification are pending; the broker container/hostname are also not deployed.                                                                                                                                        |

The current automated boundary is 36 API tests against real Postgres, the
broker's signed-session tests, and two Chromium tests for the unauthenticated
gate and a correctly signed seeded Better Auth session. There is no real Google
token exchange yet, and the full broker + fake-device browser loop remains.

## Stack

- **Vite 5 + React 18 SPA** (`apps/web`), the same app that serves the marketing
  site, with **react-router**; the product shell renders under `/app/*` and Caddy
  points `app.hearthscale.com` at the same container. _(Was: Next.js App Router.)_
- **`apps/api`** (Express) owns Better Auth plus device and chat-persistence
  REST endpoints. _(Was: Next.js API routes.)_
- Tailwind, **themed to [`BRAND.md`](../BRAND.md)**: Space Grotesk +
  JetBrains Mono (never Inter/system sans), flat/industrial, square corners,
  hard 1px hairlines instead of card shadows, and Molten Gold `#ff9d2e` as the
  sole accent. shadcn/ui is not currently used.
- Drizzle + Postgres, with the shared schema and migrations in `packages/db`
  for both API and broker.
- Better Auth: **Google only** for the MVP, self-hosted (decided 2026-07-25 — email/password is dropped; it needs an email provider for verification and reset, which is scope for no demo benefit)
- Streaming: browser ↔ broker WSS (per protocol); durable chat CRUD and stream
  checkpoints use `apps/api`.
- Deploy: **AWS Lightsail, same container service as the marketing site and the
  broker** (decided 2026-07-25 — _not_ Vercel as this plan originally said).
  Postgres is **PlanetScale**, per [`ARCHITECTURE.md`](../ARCHITECTURE.md) §5.
- **Built in the root workspace, not `mvp/`** — the workspace merge completed
  2026-07-25.

## What the broker already provides

The broker is built ([`02-broker.md`](02-broker.md) · [`apps/broker/README.md`](../../apps/broker/README.md)).
This is the contract it exposes and the wiring this app has to get right.

### Endpoints

| Endpoint                      | Notes                                                                                                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /internal/pair/confirm` | Called server-side from `/pair` with `{ code, userId, deviceName }` and the `x-hearthscale-internal-key` header. `404` = no such code, `409` = expired or already claimed — surface those differently, the user typed the code |
| `WS /ws/browser`              | Relay socket. Authenticated during the HTTP upgrade; an unauthenticated browser gets a `401`, not an open socket                                                                                                               |
| `GET /healthz`                | devices online, requests in flight                                                                                                                                                                                             |

`POST /pair/init` and `/pair/poll` are the client's, not this app's. The broker
accepts codes case-insensitively and with or without the dash, so `/pair` can
let people type `7gx k4p`.

### Configuration that must match

- ~~**The session cookie must be visible to the broker's subdomain.**~~
  **Implemented in code.** This app is
  at `app.hearthscale.com` and the broker at `broker.hearthscale.com`. A cookie
  set without a `Domain` attribute is host-only and **will not be sent on the
  relay WebSocket handshake**, so chat fails with a `401` at upgrade while
  everything else works fine. Better Auth now enables cross-subdomain cookies
  when `SITE_DOMAIN=hearthscale.com`; the broker accepts the HTTPS
  `__Secure-` prefix. Unit/integration coverage proves configuration and
  parsing, but the real browser handshake across both production hosts remains
  in [`DEPLOY.md`](../DEPLOY.md)'s manual checklist.
- **`ALLOWED_ORIGINS`** on the broker must include this app's origin. It
  permits allow-any for local development but now refuses to start with an
  empty list in production.
- **`INTERNAL_API_SECRET`** shared with the broker for `/internal/*`.
- ~~**`BETTER_AUTH_SECRET`** must be shared with the broker and used for cookie
  signature verification.~~ **Implemented and tested.** Production still needs
  one stable value supplied to both containers.

### The database handoff — complete

The shared schema, migrations, and pool factory live in `packages/db`, rather
than one app owning tables another app needs. `DrizzleStore implements Store`
and is selected whenever `DATABASE_URL` exists; production refuses to fall back
to memory. The identical store-contract suite runs against memory and real
Postgres, and a local restart verified that a device reconnects with its
original token without pairing again. [`SHORTCUTS.md`](SHORTCUTS.md) §1.1 is
closed.

## Milestones

### 1. Foundation — **code complete; operator verification pending**

The Vite/React routes, shared Drizzle schema and migrations, Google-only Better
Auth, sign-in gate, brand tokens, and broker cookie verification are built.
Better Auth is deliberately fail-soft: without the database, a ≥32-character
secret, and both Google credentials, auth routes stay unmounted while the
marketing site remains available.

Playwright global setup creates one test-only user and session in Postgres, and
the browser fixture signs that session token with Better Auth's own HMAC
implementation. Requests still traverse the real Vite proxy, Express auth
handler, and database lookup. There is no production bypass; the fixture
replaces only Google's external consent and code exchange.

Remaining work is external: create the Google OAuth web client, install
`BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`, then
execute the local and production checks in [`DEPLOY.md`](../DEPLOY.md). Do not
mark the live login complete until Google returns a real user session and the
production cookie reaches the broker hostname.

### 2. Device dashboard — **mostly built**

- `/app/devices`: device list with live online/offline status, hardware summary,
  installed models, and remove. The API supports rename, but the dashboard does
  not expose that control yet.
- `/app/pair`: enter the device code shown by the client → confirm via broker
  API → device appears in the list.

Two things the broker's current behaviour forces here:

- **"Remove" must do two things, in this order.** Set `revokedAt` on the device
  row, _then_ call `POST /internal/devices/:id/disconnect` on the broker. The
  column is authoritative and is checked at `device.hello`; the endpoint makes it
  immediate by closing the live socket. Doing it in that order means a failed
  endpoint call degrades to "revoked on next connect" rather than "not
  revoked". Both halves are implemented and covered by API/broker tests; see
  [`02-broker.md`](02-broker.md#7-device-revocation--built-2026-07-25).
- **The presence columns can drift.** Mirror writes from the broker are
  fire-and-forget, so a database blip leaves a device showing the wrong status
  with nothing to correct it ([`SHORTCUTS.md`](SHORTCUTS.md) §1.3). The current
  UI therefore shows "last seen" alongside online/offline rather than relying
  on a bare status dot.

### 3. Chat UI (the demo centerpiece) — **not built**

- ChatGPT-style layout: sidebar with conversation list, main streaming pane
- Streaming markdown rendering, stop-generation button
- Model + device selector (only online devices selectable)
- Graceful empty/error states — especially "all your devices are offline" with a pointer to setup
- WSS connection management: reconnect, resume UI state

The stop-generation protocol work is no longer a blocker: `chat.cancel` exists
in the schema and broker, with an integration test proving it cancels one
request without dropping the socket. This milestone is now frontend and chat
transport-integration work; the persistence API is ready.

The error states have concrete codes behind them, and they mean different
things to a user: `DEVICE_OFFLINE` (device asleep — the common one),
`MODEL_NOT_LOADED` (wrong model selected), `UNAUTHORIZED` (device isn't theirs),
`TIMEOUT`, `CANCELLED`, `INTERNAL`. Also note a device reconnecting mid-answer
fails the request with `DEVICE_OFFLINE` rather than resuming it, so a brief
Wi-Fi blip on the user's Mac destroys a long answer — a client-side retry that
reissues the prompt is worth having ([`SHORTCUTS.md`](SHORTCUTS.md) §4.2).

The broker behavior needed here is reachable against `fake-device`, which can
stream at a set rate, answer with scripted text, simulate a wedged engine, and
return `MODEL_NOT_LOADED`. The browser UI is not — see
[`packages/fake-device/README.md`](../../packages/fake-device/README.md).

### 4. Persistence & polish — **backend built; UI/polish pending**

- **Built:** `conversation` and `message` tables plus generated migration.
  Conversations retain their history if a device is later removed.
- **Built:** create/resume/rename/delete APIs with ownership in SQL predicates,
  stable keyset pagination, and explicit request-size limits.
- **Built:** every turn is one transaction containing the user message and a
  streaming assistant placeholder. The broker `requestId` makes retries
  idempotent, while an atomic sequence claim keeps concurrent turns ordered.
- **Built without locking a UX decision:** each assistant row records the
  device/model that actually answered it, while the conversation keeps the
  latest selection as its default. The UI can keep a chat fixed or allow
  per-turn changes without a future data migration.
- **Built:** stream checkpoints carry a monotonic revision; stale writes cannot
  move content backwards, and terminal complete/cancelled/error rows cannot be
  reopened. Postgres check constraints enforce the same lifecycle even outside
  the API.
- **Pending:** wire the chat UI to those APIs for resume, rename, delete, and
  incremental stream persistence.
- Mobile-responsive pass — **the phone demo must feel native-quality**, this is the money shot of the YC video
- Download page serving the signed DMG (static link for MVP)

### 5. Deploy — **app pipeline built; product rollout pending**

The app container and Lightsail workflow exist at `app.hearthscale.com`.
The workflow now passes PlanetScale and Google/Better Auth configuration, but
the three auth secrets have not been installed and the real login has not been
verified. The broker is not yet in the container set; its hostname, Caddy route,
environment, and health check remain milestone 6 of
[`02-broker.md`](02-broker.md).

Remember the service-wide deploy: once the broker container is added, shipping
the web app also restarts the broker and disconnects every device
([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

## Verification status

**Complete:**

- 36 API tests against real Postgres: health/config state, Better Auth session
  endpoint, Google authorization URL generation, signed/tampered session
  rejection, device ownership/pairing/revocation, plus conversation ownership,
  atomic and concurrent turns, request idempotency, stream revisions, terminal
  states, pagination, rename/delete, and database constraints.
- Broker tests independently cover Better Auth HMAC verification, the
  production `__Secure-` cookie name, session expiry/recheck, and socket close.
- Two Playwright/Chromium tests start the real API and Vite app against
  Postgres, proving both the unauthenticated sign-in gate and a seeded,
  correctly signed Better Auth session.
- `apps/web` typechecks and builds with the session gate and Google-only sign-in
  panel.

**Pending:**

- Provision Google OAuth and verify a real consent → callback → database session
  locally and at `app.hearthscale.com`.
- Verify the production cookie is `HttpOnly`, `Secure`, scoped to
  `hearthscale.com`, and accepted by `broker.hearthscale.com`.
- Extend Playwright from its current auth boundary to Postgres + broker +
  fake-device: pair → send chat → streamed tokens render → stop/reconnect →
  reload → history persists, including device rename.
- Manual mobile pass on a real phone (Safari iOS at minimum) for login, pairing,
  chat, sign-out, and revoked-session behavior.
- Confirm the Playwright-enabled commit on the GitHub runner, including its
  Postgres service and downloaded Chromium.

## Exit criterion

**Not met.** The full product loop — sign in, pair, chat with streaming, and
history — must work against `fake-device` on desktop and phone, deployed at
`app.hearthscale.com`, and look like Hearthscale rather than a component-kit
default. Foundation and the core device flow are built; the rename control,
live Google auth, chat UI/history integration, full-stack browser e2e, and
mobile pass remain.

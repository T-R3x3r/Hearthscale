# Plan: Web App (`apps/web`)

## Context

The web app is the product surface at **app.hearthscale.com** and shares the
existing Vite SPA with the root-domain marketing site. Today it contains the
Google auth gate, device dashboard, pairing flow, and conversation/message
persistence API plus the streaming chat surface. The client download is still
planned. It is developed and browser-tested against the `fake-device` harness
so it can reach demo quality before the macOS client exists. Depends on
[`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs
([broker plan](02-broker.md)).

> **Stack superseded 2026-07-25.** This plan originally specified Next.js at a
> standalone `apps/web`. The product UI now **folds into the existing Vite + React
> SPA** that already serves the marketing site, with auth and CRUD in `apps/api`
> (Express). See [`ARCHITECTURE.md`](../ARCHITECTURE.md) §7. The milestones
> below still hold — only the framework underneath them changed.

## Status — web chat loop built; live auth and device rename pending (2026-07-25)

| Milestone               | Status                                                                                                                                                                                                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation           | **Code complete:** shared Drizzle schema, Google-only Better Auth, `/app` auth gate, brand theme, cross-subdomain cookie configuration, broker signature verification, and a real-session Playwright harness. **Manual:** provision Google and live-test the callback/cookie. |
| 2. Device dashboard     | **Mostly complete:** list, pair, unpair, ownership enforcement, presence, and immediate broker disconnect are built. The rename API exists and is tested; its UI control is still missing.                                                                                    |
| 3. Chat UI              | **Built:** route/sidebar, online device and model selection, streamed Markdown, stop, reconnect without implicit replay, error/empty states, and prompt reuse.                                                                                                                |
| 4. Persistence & polish | **Core loop built:** conversation/message tables and ownership-safe APIs are wired to stream checkpoints, resume, rename/delete, and keyset pagination in the UI. The device-rename control, manual mobile pass, and download page remain.                                    |
| 5. Deploy               | The app image/workflow exist. Auth credentials and live verification are pending; the broker container/hostname are also not deployed.                                                                                                                                        |

The current automated boundary is 37 API tests against real Postgres, the
broker's signed-session tests, and six Chromium tests. The browser suite covers
the unauthenticated gate, a correctly signed seeded Better Auth session, a live
device/model, real broker streaming, stop, relay session re-authentication, and
history reload against Postgres + `fake-device`. There is no real Google token
exchange yet.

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

### 3. Chat UI (the demo centerpiece) — **built**

- `/app/chat` and `/app/chat/:conversationId`: conversation sidebar, streaming
  pane and composer; the route is code-split so Markdown tooling does not bloat
  the public landing-page bundle.
- Safe streaming Markdown rendering plus a per-request stop-generation button.
- Device and model selectors expose only currently online devices and their
  advertised models; presence continues polling from Postgres.
- Explicit no-device, all-offline, relay-unconfigured, unauthorized, reconnect,
  protocol, inference, and persistence-warning states.
- The WebSocket reconnects with bounded backoff. A dropped in-flight request is
  marked failed and is **never replayed automatically**, avoiding duplicate
  generations. The user can copy its prompt back into the composer explicitly.
- Conversation resume, inline rename/delete, keyset “load older”, per-turn
  target selection, 250 ms stream checkpoints, and terminal complete/cancel/error
  persistence are wired to the API.

`chat.cancel` travels over the same authenticated relay socket and cancels only
the active request. In addition to broker integration coverage, Playwright now
proves the visible stopped state survives a page reload.

The error states have concrete codes behind them, and they mean different
things to a user: `DEVICE_OFFLINE` (device asleep — the common one),
`MODEL_NOT_LOADED` (wrong model selected), `UNAUTHORIZED` (device isn't theirs),
`TIMEOUT`, `CANCELLED`, `INTERNAL`. Also note a device reconnecting mid-answer
fails the request with `DEVICE_OFFLINE` rather than resuming it, so a brief
Wi-Fi blip on the user's Mac destroys a long answer — a client-side retry that
reissues the prompt is worth having ([`SHORTCUTS.md`](SHORTCUTS.md) §4.2).

The full browser path runs against `fake-device`, which streams a deterministic
answer through the real broker; no WebSocket is mocked. See
[`packages/fake-device/README.md`](../../packages/fake-device/README.md).

### 4. Persistence & polish — **core persistence complete; final polish pending**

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
- **Built:** the chat UI uses those APIs for resume, conversation rename/delete,
  incremental stream persistence, cancellation, and terminal errors.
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

- 37 API tests against real Postgres: health/config state, Better Auth session
  endpoint, Google authorization URL generation, signed/tampered session
  rejection, device ownership/pairing/revocation, plus conversation ownership,
  atomic and concurrent turns, request idempotency, stream revisions, terminal
  states, pagination, rename/delete, and database constraints.
- Broker tests independently cover Better Auth HMAC verification, the
  production `__Secure-` cookie name, session expiry/recheck, and socket close.
- Six Playwright/Chromium tests start the real API, Vite app, production broker
  entrypoint, Postgres adapter, and `fake-device`. They prove the auth boundary,
  live device/model selection, streamed response, stop + persisted
  cancellation, relay-session rejection/re-authentication, and history reload.
- `apps/web` typechecks and builds with chat code split from the landing bundle;
  root lint is clean.

**Pending:**

- Provision Google OAuth and verify a real consent → callback → database session
  locally and at `app.hearthscale.com`.
- Verify the production cookie is `HttpOnly`, `Secure`, scoped to
  `hearthscale.com`, and accepted by `broker.hearthscale.com`.
- Add the device-dashboard rename control and cover it in the same real-stack
  Playwright harness.
- Manual mobile pass on a real phone (Safari iOS at minimum) for login, pairing,
  chat, sign-out, and revoked-session behavior.
- Confirm the Playwright-enabled commit on the GitHub runner, including its
  Postgres service and downloaded Chromium.

## Exit criterion

**Not met.** The seeded-session desktop loop works against real Postgres,
broker, and `fake-device` and looks like Hearthscale. The device-rename control,
real Google login/cross-subdomain production handshake, broker rollout, and a
manual physical-phone pass remain before the deployed demo meets this
criterion.

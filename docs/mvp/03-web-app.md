# Plan: Web App (`apps/web`)

## Context

The web app is the product surface at **app.hearthscale.com** and shares the
existing Vite SPA with the root-domain marketing site. Today it contains the
Google auth gate, device dashboard, pairing flow, and conversation/message
persistence API plus the streaming chat surface. The signed client download is
served to signed-in users from the Lightsail app image. The product loop is
browser-tested against the `fake-device` harness. Depends on
[`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs
([broker plan](02-broker.md)).

> **Stack superseded 2026-07-25.** This plan originally specified Next.js at a
> standalone `apps/web`. The product UI now **folds into the existing Vite + React
> SPA** that already serves the marketing site, with auth and CRUD in `apps/api`
> (Express). See [`ARCHITECTURE.md`](../ARCHITECTURE.md) §7. The milestones
> below still hold — only the framework underneath them changed.

## Status — web product loop built; client download wired; mobile pass pending (2026-07-26)

| Milestone               | Status                                                                                                                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation           | **Done and live:** shared Drizzle schema, Google-only Better Auth, app-host auth gate, brand theme, cross-subdomain cookie configuration, broker signature verification, and a real-session Playwright harness. Google is provisioned; login, sign-out, and the relay cookie were verified in production. |
| 2. Device dashboard     | **Built:** list, inline rename, pair, unpair, ownership enforcement, presence, and immediate broker disconnect.                                                                                                                                                                                           |
| 3. Chat UI              | **Built:** route/sidebar, online device and model selection, streamed Markdown, stop, reconnect without implicit replay, error/empty states, and prompt reuse.                                                                                                                                            |
| 4. Persistence & polish | **Core loop built:** conversation/message tables and ownership-safe APIs are wired to stream checkpoints, resume, rename/delete, and keyset pagination in the UI. The signed DMG download is built; the manual mobile pass remains.                                                                       |
| 5. Deploy               | **Done:** app and broker containers are both live behind Caddy + the tunnel, with all secrets installed and the auth and relay paths verified against production.                                                                                                                                         |

The current automated boundary is 45 API tests against real Postgres, the
broker's signed-session tests, and 11 Chromium tests. The browser suite covers
the unauthenticated gate, a correctly signed seeded Better Auth session, a live
device/model, real broker streaming, stop, relay session re-authentication, and
history reload, device rename, and the authenticated DMG download against
Postgres + `fake-device`. No automated test performs a real Google token
exchange; that was verified by hand against production instead.

## Stack

- **Vite 5 + React 18 SPA** (`apps/web`), the same app that serves the marketing
  site, with **react-router**; the hostname separates `hearthscale.com/`
  (marketing) from the prefix-free product routes on `app.hearthscale.com`, and
  Caddy points both at the same container. _(Was: Next.js App Router.)_
- **`apps/api`** (Express) owns Better Auth plus device and chat-persistence
  REST endpoints and the authenticated macOS download. _(Was: Next.js API routes.)_
- Tailwind, themed to the 2026-07 Claude Design study (see
  [`DESIGN.md`](../DESIGN.md) §7): warm neutrals with a system-preference dark
  palette, 6–12px radii, native UI font stack + JetBrains Mono, and the Molten
  Gold gradient as the sole accent. The marketing page keeps the
  [`BRAND.md`](../BRAND.md) industrial language. shadcn/ui is not currently
  used.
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
| `WS /ws/browser`              | Relay socket. Authenticated during the HTTP upgrade; an unauthenticated browser gets a `401`, not an open socket — though Cloudflare rewrites that to `502` in production ([`DEPLOY.md`](../DEPLOY.md) gotchas)                |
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
  `__Secure-` prefix. **Verified in production 2026-07-25:** a signed-in browser
  reports "Relay connected" across both hosts.
- **`ALLOWED_ORIGINS`** on the broker must include this app's origin. It
  permits allow-any for local development but now refuses to start with an
  empty list in production.
- **`INTERNAL_API_SECRET`** shared with the broker for `/internal/*`.
- ~~**`BETTER_AUTH_SECRET`** must be shared with the broker and used for cookie
  signature verification.~~ **Implemented, tested, and live.** `deploy.yml`
  passes one stable value to both containers.

### The database handoff — complete

The shared schema, migrations, and pool factory live in `packages/db`, rather
than one app owning tables another app needs. `DrizzleStore implements Store`
and is selected whenever `DATABASE_URL` exists; production refuses to fall back
to memory. The identical store-contract suite runs against memory and real
Postgres, and a local restart verified that a device reconnects with its
original token without pairing again. [`SHORTCUTS.md`](SHORTCUTS.md) §1.1 is
closed.

## Milestones

### 1. Foundation — **complete and verified in production**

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

### 2. Device dashboard — **built**

- `/devices`: device list with live online/offline status, hardware summary,
  installed models, inline rename, and remove.
- `/pair`: enter the device code shown by the client → confirm via broker
  API → device appears in the list.

The app root is a session/device-aware entry point: signed-out users go to
`/login`; signed-in accounts go to `/pair` with no devices, `/chat` with a
usable online device, or `/devices` when every paired device is offline. It
does not redirect on an API error, and the decision runs only at `/` so a later
presence transition never ejects the user from the page they chose. Legacy
`/app/*` production URLs redirect to the prefix-free routes; localhost keeps
the old mount for the single-origin development setup.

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

- `/chat` and `/chat/:conversationId`: conversation sidebar, streaming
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

**The waiting state is the mark itself (2026-07-31).** The three gold dots are
gone; `<HearthPulse>` — the five-bar mark, animating — replaced them. At rest it
is pixel-identical to `<Mark>` and its rAF loop cancels itself, so an idle one
costs zero frames. `medley` is the shipped default: it drifts randomly between
five behaviours so a long wait never visibly loops. `TypingDots` stays as a
deprecated alias for one minor version.

It is **anchored to the bottom of the reply it belongs to**, 16px under the
text, so it travels down the page as tokens land. It does not sit above the
composer: a fixed rail there was tried first and reads as a property of the app
rather than of the answer being written. Beside it runs a **generation timer**
in whole seconds — `12s`, `4m 18s`; a jittering decimal reads as instrumentation
rather than as how long the answer took. It freezes when the stream reaches a
terminal state, not when the save round-trip finishes: the wait it describes is
the model's, not Postgres'.

Then a live **token count**. `inference.done.usage` only
arrives at the end, so the count is tallied from the stream instead — one per
`inference.chunk`, which is exactly what an OpenAI-compatible engine emits and
what `fake-device` reports as `completionTokens` — and the device's own figure
replaces it outright when the run finishes. **Completion** tokens, not
prompt+completion: it is the number that can be known while the answer is still
being written, and the one the timer beside it makes sense of. Measured against
`fake-device` at 4 tok/s the live tally matched the device's final figure
exactly. That final swap is a plain jump on purpose — see
[`SHORTCUTS.md`](SHORTCUTS.md) §4.4 for why dressing it up was built and then
removed.

Only the most recent generation carries one; the next run mounts its own further
down and the previous turn falls back to its action row. Both numbers are
live-session state, deliberately not persisted, so a reopened conversation shows
no stopwatch against a reply it did not just run.

The "Streaming" banner now waits for the first token rather than appearing the
moment a request is sent — waiting and streaming are different facts, and each
has its own mark. The per-reply action row (copy · regenerate · edit, and the
model stamp) shrank and became hover-only: it is chrome for one reply, so it
appears over that reply and nowhere else, held by `opacity` so nothing reflows.
Keyboard focus and hover-less pointers still get it unconditionally.

**Caret fix, same day.** `.hs-caret` had drifted to an 8px solid block against
[`DESIGN.md`](../DESIGN.md) §5's "blinking 1px mono caret". At 8px plus its
margin it could not fit at the end of a full line, so the caret alone wrapped
and sat as an orange rectangle on an empty row until the next token landed —
38 frames out of 2075 during one measured stream. It is 1px again, and a
negative right margin cancels its own advance so it can never be the thing that
triggers a wrap: 0 frames out of 2102 after the fix.

**Scroll-anchoring fix, same day.** The transcript's auto-scroll ran in a
`useEffect`, which fires _after_ the browser paints — so every token that wrapped
the text painted one line too low and snapped up on the next frame. Measured
while pinned to the bottom: a steady 7px scroll lag with a single frame at 32px,
one line-height, per wrap. `useLayoutEffect` puts the growth and the scroll
correction in the same frame. Verified from a `MutationObserver`, which runs
after React's commit but before paint and is not subject to frame throttling:
76 of 77 samples read a lag of exactly 0.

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
- ~~Download page serving the signed DMG.~~ **Built 2026-07-26:** the signed-in
  product chrome and pairing page link to `GET /api/downloads/macos`. The API
  re-validates the Better Auth session and streams the non-cacheable attachment
  from outside the SPA's public directory. Each web deploy bakes in the newest
  stable `client-v*` private Release asset; a client release does not trigger a
  deploy.

### 4b. Admin console — **built 2026-07-31**

**Its own host**, `admin.hearthscale.com` (Overview · Accounts · Devices ·
Activity), built from `@hearthscale/ui` and code-split so an ordinary account
never downloads it. It started as `/admin` inside the app and was moved the
same day: the app's chrome put a list of the operator's own conversations
beside a table of other people's accounts, which is the wrong frame for the
job. `AdminShell` therefore replaces `AppShell` entirely — no sidebar, no
relay socket, no settings modal.

- **Serving it costs nothing new.** Caddy's `:80` block is a catch-all for
  everything but `broker.*`, so the third hostname reaches the same app
  container. The only external step is a Cloudflare Tunnel public hostname.
- **Auth works because the cookie is apex-scoped.** `SITE_DOMAIN` already
  scopes the session to `hearthscale.com`, the same mechanism that lets the
  browser relay authenticate against `broker.`. Signing in _on_ the admin host
  also works: Better Auth's Google redirect URI comes from `baseURL` (the app
  host) whichever surface starts the flow, so only `admin.<domain>` in
  `trustedOrigins` was needed.
- **Local development keeps a `/admin` path mount**, exactly the way it keeps
  `/app`, because a stock box resolves neither `app.localhost` nor
  `admin.localhost`.

- **Access** is `hearthscale.user.role` (`'user' | 'admin'`, DB default
  `'user'`), re-read from Postgres on every admin request so a promotion or a
  revocation lands on the next request rather than the next sign-in. The
  optional `ADMIN_EMAILS` allowlist grants the first administrator without a
  psql session against production — see
  [`DEPLOY.md`](../DEPLOY.md#granting-admin-access). Better Auth never writes
  `role`; the column is outside its declared schema.
- **The rule that shapes the whole surface: it reports activity, not content.**
  No route returns a message body, a conversation title or a device token —
  only counts, timestamps and the account they belong to. The product's claim
  is that a chat runs on the user's own hardware; an admin panel that rendered
  other people's chats would quietly retract it. `apps/api/test/admin.test.ts`
  asserts the absence directly, so relaxing it fails a test rather than
  slipping through review.
- Account counts come from correlated subqueries, not joins: three left joins
  onto one user row multiply each other's cardinality and return wrong numbers
  without failing.

### 5. Deploy — **complete**

The app and broker containers both run on the Lightsail service, at
`app.hearthscale.com` and `broker.hearthscale.com`. All secrets are installed,
and a real Google login, sign-out, and browser relay handshake were verified
against production on 2026-07-25.

Remember the service-wide deploy: shipping the web app also restarts the broker
and disconnects every device ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

## Verification status

**Complete:**

- 45 API tests against real Postgres: health/config state, Better Auth session
  endpoint, Google authorization URL generation, signed/tampered session
  rejection, device ownership/pairing/revocation, plus conversation ownership,
  atomic and concurrent turns, request idempotency, stream revisions, terminal
  states, pagination, rename/delete, and database constraints.
- Broker tests independently cover Better Auth HMAC verification, the
  production `__Secure-` cookie name, session expiry/recheck, and socket close.
- 11 Playwright/Chromium tests start the real API, Vite app, production broker
  entrypoint, Postgres adapter, and `fake-device`. They prove the auth boundary,
  live device/model selection, streamed response, stop + persisted
  cancellation, relay-session rejection/re-authentication, history reload, and
  persistent inline device rename. They also prove a signed-out installer
  request gets `401` while a signed-in user receives a download named
  `Hearth.dmg`.
- `apps/web` typechecks and builds with chat code split from the landing bundle;
  root lint is clean.

- **Verified live 2026-07-25:** a real Google consent → callback → database
  session, sign-out, and the production cookie — `HttpOnly`, `Secure`, scoped to
  `hearthscale.com` — accepted by `broker.hearthscale.com` on a relay socket.

**Pending:**

- Manual mobile pass on a real phone (Safari iOS at minimum) for login, pairing,
  chat, sign-out, and revoked-session behavior.
- A rejected relay handshake is reported as an endless reconnect rather than
  "Relay session rejected"; see [`../DEPLOY.md`](../DEPLOY.md) gotchas.

## Exit criterion

**Not met.** The seeded-session desktop loop works against real Postgres,
broker, and `fake-device` and looks like Hearthscale, including persistent
device rename. The real Google login/cross-subdomain production handshake,
broker rollout, and a manual physical-phone pass remain before the deployed
demo meets this criterion.

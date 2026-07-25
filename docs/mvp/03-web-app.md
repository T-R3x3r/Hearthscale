# Plan: Web App (`apps/web`)

## Context

The web app _is_ the product surface: a ChatGPT-quality chat UI at **app.hearthscale.com** that talks to the user's own devices, plus signup, device management, pairing, and the client download page. The marketing site is a separate deliverable at the root domain (built from the parent repo's `web/` mockup) — this app carries no landing/marketing pages. Developed entirely against the `fake-device` harness so it reaches demo quality before the macOS client exists. Depends on [`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs ([broker plan](02-broker.md)).

> **Stack superseded 2026-07-25.** This plan originally specified Next.js at a
> standalone `apps/web`. The product UI now **folds into the existing Vite + React
> SPA** that already serves the marketing site, with auth and CRUD in `apps/api`
> (Express). See [`ARCHITECTURE.md`](../ARCHITECTURE.md) §7. The milestones
> below still hold — only the framework underneath them changed.

## Stack

- **Vite 5 + React 18 SPA** (`apps/web`), the same app that serves the marketing
  site, with **react-router**; the product shell renders under `/app/*` and Caddy
  points `app.hearthscale.com` at the same container. _(Was: Next.js App Router.)_
- **`apps/api`** (Express) owns Better Auth, chat CRUD, and the device REST
  endpoints. _(Was: Next.js API routes.)_
- Tailwind + shadcn/ui, **themed to [`BRAND.md`](../BRAND.md)**: Space Grotesk + JetBrains Mono (never Inter/system sans), flat/industrial, square corners (radius ≤2px), hard 1px hairlines instead of card shadows, Molten Gold `#ff9d2e` as the sole accent (solid fills only — no gradients or glows). The shadcn default look is explicitly the "before"; theme it away from day one.
- Drizzle + Postgres — owns the schema and migrations for the whole system (users, sessions, devices, chats, messages)
- Better Auth: **Google only** for the MVP, self-hosted (decided 2026-07-25 — email/password is dropped; it needs an email provider for verification and reset, which is scope for no demo benefit)
- Streaming: browser ↔ broker WSS (per protocol); CRUD via `apps/api` routes
- Deploy: **AWS Lightsail, same container service as the marketing site and the
  broker** (decided 2026-07-25 — _not_ Vercel as this plan originally said).
  Postgres is **PlanetScale**, per [`ARCHITECTURE.md`](../ARCHITECTURE.md) §5.
- **Built in the root workspace, not `mvp/`** — `mvp/` merges into it first
  (decided 2026-07-25). Don't start this plan inside `mvp/`.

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

- **The session cookie must be visible to the broker's subdomain.** This app is
  at `app.hearthscale.com` and the broker at `broker.hearthscale.com`. A cookie
  set without a `Domain` attribute is host-only and **will not be sent on the
  relay WebSocket handshake**, so chat fails with a `401` at upgrade while
  everything else works fine. Better Auth needs its cross-subdomain cookie
  option set so the cookie is scoped to `.hearthscale.com`. Budget time for
  this one — it fails in a way that looks like a broker bug.
  ([`ARCHITECTURE.md`](../ARCHITECTURE.md) §6.6 already names the
  mechanism — `SITE_DOMAIN` "scopes the session cookie across subdomains" — so
  this is a matter of not dropping it, not of inventing it.)
- **`ALLOWED_ORIGINS`** on the broker must include this app's origin. It
  currently defaults to allow-any with a startup warning, which is exactly the
  kind of default that works in dev and is wrong in production.
- **`INTERNAL_API_SECRET`** shared with the broker for `/internal/*`.
- **`BETTER_AUTH_SECRET`** must be shared with the broker, and the broker's
  cookie-signature verification implemented, **in the same pass that wires
  Better Auth**. It was deliberately deferred to here (2026-07-25) because it
  cannot be written against anything real until Better Auth exists
  ([`SHORTCUTS.md`](SHORTCUTS.md) §3.3). Don't consider auth done without it.

### The handoff this app owns

**The broker has no database and is waiting on this app for one.** It talks to
a `Store` port ([`apps/broker/src/store/types.ts`](../../apps/broker/src/store/types.ts))
with only an in-memory implementation, because this plan owns the schema and
migrations and the broker shouldn't invent tables it doesn't own.

So milestone 1 below carries a deliverable that isn't in this plan's own scope
statement: once the Drizzle schema exists, write `DrizzleStore implements Store`
(eleven methods — devices, pairing codes, and a read of Better Auth's sessions
table) and swap one line in `apps/broker/src/main.ts`. The interface is fully
async so nothing else changes.

Until that lands the broker loses every paired device on restart, which is the
single **Blocker** in [`SHORTCUTS.md`](SHORTCUTS.md) §1.1.

## Milestones

### 1. Foundation

Scaffold, Drizzle schema + migrations, Better Auth wiring, signup/login pages, brand theme setup (fonts, tokens, hairline surfaces per `BRAND.md`). No landing page — that's the marketing site's job.

**Plus** `DrizzleStore implements Store` for the broker, and the cross-subdomain
cookie configuration — both described above. Doing the cookie setup here rather
than at milestone 3 means chat streaming works the first time it's wired up.

### 2. Device dashboard

- `/devices`: device list with live online/offline status (poll a REST endpoint backed by the presence tables), hardware summary, installed models, rename/remove
- `/pair`: enter the device code shown by the client → confirm via broker API → device appears in list

Two things the broker's current behaviour forces here:

- **"Remove" must do two things, in this order.** Set `revokedAt` on the device
  row, _then_ call `POST /internal/devices/:id/disconnect` on the broker. The
  column is authoritative and is checked at `device.hello`; the endpoint makes it
  immediate by closing the live socket. Doing it in that order means a failed
  endpoint call degrades to "revoked on next connect" rather than "not revoked".
  Neither exists in the broker yet — see
  [`02-broker.md`](02-broker.md#7-device-revocation--designed-2026-07-25-not-built).
- **The presence columns can drift.** Mirror writes from the broker are
  fire-and-forget, so a database blip leaves a device showing the wrong status
  with nothing to correct it ([`SHORTCUTS.md`](SHORTCUTS.md) §1.3). Worth a
  "last seen" timestamp in the UI rather than a bare online/offline dot, so a
  stale row is legible instead of confusing.

### 3. Chat UI (the demo centerpiece)

- ChatGPT-style layout: sidebar with conversation list, main streaming pane
- Streaming markdown rendering, stop-generation button
- Model + device selector (only online devices selectable)
- Graceful empty/error states — especially "all your devices are offline" with a pointer to setup
- WSS connection management: reconnect, resume UI state

**The stop-generation button is blocked on a protocol addition.** v1 has no
browser → broker cancel: the only way to stop a generation today is closing the
socket, which cancels _every_ in-flight request on it. Add `chat.cancel` first
([`01-protocol.md`](01-protocol.md#follow-up-work)) — the broker side already
exists, so it's a schema addition plus a case in `BrowserPlane`.

The error states have concrete codes behind them, and they mean different
things to a user: `DEVICE_OFFLINE` (device asleep — the common one),
`MODEL_NOT_LOADED` (wrong model selected), `UNAUTHORIZED` (device isn't theirs),
`TIMEOUT`, `CANCELLED`, `INTERNAL`. Also note a device reconnecting mid-answer
fails the request with `DEVICE_OFFLINE` rather than resuming it, so a brief
Wi-Fi blip on the user's Mac destroys a long answer — a client-side retry that
reissues the prompt is worth having ([`SHORTCUTS.md`](SHORTCUTS.md) §4.2).

All of this is reachable today against `fake-device`, which can stream at a set
rate, answer with scripted text, simulate a wedged engine, and return
`MODEL_NOT_LOADED` — see [`packages/fake-device/README.md`](../../packages/fake-device/README.md).

### 4. Persistence & polish

- Persist messages as they stream; resume, rename, delete conversations
- Mobile-responsive pass — **the phone demo must feel native-quality**, this is the money shot of the YC video
- Download page serving the signed DMG (static link for MVP)

### 5. Deploy

A container on the **existing Lightsail service**, alongside the marketing site and
the broker, at `app.hearthscale.com` — add the public hostname to the Cloudflare
Tunnel and a route in [`infra/caddy/Caddyfile`](../../infra/caddy/Caddyfile), the
way the broker block is already stubbed. Env wiring: PlanetScale `DATABASE_URL`,
broker URL, `INTERNAL_API_SECRET`, `BETTER_AUTH_SECRET`, and the cookie domain.

Remember the service-wide deploy: adding this container means shipping the web app
also restarts the broker and disconnects every device
([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

## Verification

- Playwright e2e against docker-compose (Postgres + broker) + fake-device: signup → pair → send chat → streamed tokens render → reload → history persists.
- Manual mobile pass on a real phone (Safari iOS at minimum) for the chat and pairing flows.

## Exit criterion

The full product loop — signup, pair, chat with streaming, history — works against `fake-device`, on desktop and phone, deployed at app.hearthscale.com, and looks like Hearthscale (brand canon), not like a component-kit default.

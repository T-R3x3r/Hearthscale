# Plan: Web App (`apps/web`)

## Context

The web app *is* the product surface: a ChatGPT-quality chat UI at **app.hearthscale.com** that talks to the user's own devices, plus signup, device management, pairing, and the client download page. The marketing site is a separate deliverable at the root domain (built from the parent repo's `web/` mockup) — this app carries no landing/marketing pages. Developed entirely against the `fake-device` harness so it reaches demo quality before the macOS client exists. Depends on [`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs ([broker plan](02-broker.md)).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind + shadcn/ui, **themed to [`BRAND.md`](../../docs/BRAND.md)**: Space Grotesk + JetBrains Mono (never Inter/system sans), flat/industrial, square corners (radius ≤2px), hard 1px hairlines instead of card shadows, Molten Gold `#ff9d2e` as the sole accent (solid fills only — no gradients or glows). The shadcn default look is explicitly the "before"; theme it away from day one.
- Drizzle + Postgres — owns the schema and migrations for the whole system (users, sessions, devices, chats, messages)
- Better Auth: email/password + Google OAuth, self-hosted
- Streaming: browser ↔ broker WSS (per protocol); CRUD via Next.js API routes
- Deploy: **AWS Lightsail, same container service as the marketing site and the
  broker** (decided 2026-07-25 — *not* Vercel as this plan originally said).
  Postgres is **PlanetScale**, per [`ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) §5.

> **Unresolved before this plan can start.** This plan specifies Next.js (App
> Router) at `apps/web`. The root repo's [`ARCHITECTURE.md`](../../docs/ARCHITECTURE.md)
> §1–§2 specifies `apps/web` as a **Vite + React SPA served by Express**, and that
> is what is deployed and live today. Same path, two stacks — and now the same
> Lightsail service. Someone has to decide whether the product UI is a third app,
> folds into the existing SPA, or replaces it. Co-hosting makes this immediate.
> Auth placement rides on the answer: `ARCHITECTURE.md` §6 mounts Better Auth in
> `apps/api` (Express) at `hearthscale.com/api/auth/*`, which is not where a
> Next.js app at `app.hearthscale.com` would put it.

## What the broker already provides

The broker is built ([`02-broker.md`](02-broker.md) · [`apps/broker/README.md`](../apps/broker/README.md)).
This is the contract it exposes and the wiring this app has to get right.

### Endpoints

| Endpoint | Notes |
|---|---|
| `POST /internal/pair/confirm` | Called server-side from `/pair` with `{ code, userId, deviceName }` and the `x-hearthscale-internal-key` header. `404` = no such code, `409` = expired or already claimed — surface those differently, the user typed the code |
| `WS /ws/browser` | Relay socket. Authenticated during the HTTP upgrade; an unauthenticated browser gets a `401`, not an open socket |
| `GET /healthz` | devices online, requests in flight |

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
  ([`ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) §6.6 already names the
  mechanism — `SITE_DOMAIN` "scopes the session cookie across subdomains" — so
  this is a matter of not dropping it, not of inventing it.)
- **`ALLOWED_ORIGINS`** on the broker must include this app's origin. It
  currently defaults to allow-any with a startup warning, which is exactly the
  kind of default that works in dev and is wrong in production.
- **`INTERNAL_API_SECRET`** shared with the broker for `/internal/*`.
- **`BETTER_AUTH_SECRET`** will need sharing too, once the broker verifies the
  cookie signature rather than only looking the token up ([`SHORTCUTS.md`](SHORTCUTS.md) §3.3).

### The handoff this app owns

**The broker has no database and is waiting on this app for one.** It talks to
a `Store` port ([`apps/broker/src/store/types.ts`](../apps/broker/src/store/types.ts))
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

- **"Remove" does not actually disconnect a device.** The device token is
  checked only at `device.hello`, so a removed device keeps its live socket and
  stays usable until it reconnects. The broker has no revocation mechanism at
  all yet — mechanism still to be decided in [`02-broker.md`](02-broker.md#7-device-revocation--not-designed).
  Don't ship a remove button that silently doesn't remove.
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
socket, which cancels *every* in-flight request on it. Add `chat.cancel` first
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
`MODEL_NOT_LOADED` — see [`packages/fake-device/README.md`](../packages/fake-device/README.md).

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

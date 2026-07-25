# Plan: Broker Backend (`apps/broker`)

## Context

The broker is the rendezvous point that makes "your hardware, cloud UX" work: devices hold a persistent outbound WebSocket to it, browsers connect to it for streaming, and it relays inference requests and token streams between them. It also owns device pairing and presence. Depends on [`packages/protocol`](01-protocol.md); independent of the web app and client beyond the shared Postgres schema.

**Design constraint for later:** the post-MVP OpenAI-compatible endpoint (`api.hearthscale.com/v1`, per-device API keys — see [`PRODUCT.md`](../../docs/PRODUCT.md)) will reuse this relay. Keep the request pipeline (route to device → stream chunks → lifecycle/timeouts) decoupled from the browser-WSS entry point, so an HTTP/SSE entry point with API-key auth can attach to the same pipeline without a rewrite.

## Stack

- Node 22 + TypeScript, `ws` for WebSockets, Fastify for HTTP (health, pairing, internal REST)
- Drizzle for Postgres access (schema/migrations owned by `apps/web`)
- Structured logging with pino
- **Single instance, in-memory presence map** — no Redis. Accepted MVP constraint; horizontal scaling is a later problem.

## Status — built (2026-07-25)

Milestones 1–5 are implemented in [`apps/broker`](../apps/broker) and
[`packages/fake-device`](../packages/fake-device); 56 tests pass, 12 of them
end to end over real sockets. Milestone 6 has a Dockerfile; the VPS and TLS
hostname are not provisioned. Implementation notes live in
[`apps/broker/README.md`](../apps/broker/README.md).

**One deviation from the stack below.** Drizzle/Postgres is *not* wired up yet.
This plan gives schema and migration ownership to `apps/web`, which doesn't
exist, so rather than invent tables it doesn't own the broker talks to a
`Store` port (`apps/broker/src/store/types.ts`) with an in-memory
implementation. A Drizzle adapter implements the same interface when `apps/web`
lands the schema — that is now part of the web app's work. Until then the
broker is not durable.

## Milestones

### 1. Scaffold
Fastify + ws server, env-based config, `/healthz`, graceful shutdown (close device sockets cleanly), pino logging.

### 2. Device plane
- WSS endpoint for devices; validate device token (hashed lookup) on `device.hello`
- Presence map: deviceId → socket + status + installed models
- Mirror online/offline + model list to Postgres so the web app can render the device dashboard without talking to broker memory
- Heartbeat timeout (e.g. 30 s) → mark offline, clean up

### 3. Pairing flow
- Issue short single-use codes with 10-minute TTL
- Poll endpoint for the client; confirmation endpoint called by the web app after the user enters the code
- Mint long-lived device tokens, store only the hash

### 4. Relay plane
- WSS endpoint for browsers, authenticated by validating the Better Auth session cookie against the shared sessions table
- Route `chat.send` to the target user's chosen online device (ownership check: device must belong to the session's user)
- Stream `inference.chunk` back to the originating browser socket
- Request lifecycle: per-request timeout, device disconnect mid-stream → `inference.error` to browser, browser disconnect → `inference.cancel` to device

### 5. Fake device harness (`packages/fake-device`)
CLI that speaks the full device side of the protocol: pairs with a code, reports fake hardware + models, answers inference requests with scripted or lorem-ipsum token streams at a configurable rate. This unblocks all web app development and becomes the permanent integration-test fixture.

### 6. Deploy — **not done**
Dockerfile ✅; rollout and hardening outstanding.

**Hosting decided 2026-07-25: AWS Lightsail, on the same container service as the
marketing site** — not Hetzner or Fly.io as this plan originally said. The broker
becomes a **second container** behind the existing Caddy + Cloudflare Tunnel at
`broker.hearthscale.com`; the routing block is already stubbed (commented out) in
[`infra/caddy/Caddyfile`](../../infra/caddy/Caddyfile) pointing at `localhost:3002`,
and containers in one Lightsail service share localhost. Postgres stays
**PlanetScale** ([`ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) §5) — Lightsail
container services are stateless, so the database was never going on the box.

Rollout steps: add the `broker.hearthscale.com` public hostname to the Cloudflare
Tunnel, uncomment the Caddyfile block, add the container to `deploy.yml` with its
env, and give it its own health check against `/healthz`.

Two consequences of co-hosting, both real:

- **A Lightsail deployment replaces the entire service.** Shipping a marketing copy
  change will disconnect every paired device and kill every in-flight answer. There
  is no independent deploy of site and relay. See [`SHORTCUTS.md`](SHORTCUTS.md) §2.1.
- **Idle browser sockets will be dropped.** Cloudflare closes idle proxied
  WebSockets. Device sockets stay warm on their 10-second heartbeat; the browser
  relay socket sends nothing while a user reads, and nothing pings it
  ([`SHORTCUTS.md`](SHORTCUTS.md) §2.6).

**Do not expose the broker publicly without these three.** Each is harmless in
local development and wrong the moment there is a proxy and a real user in
front of it (detail and severity in [`SHORTCUTS.md`](SHORTCUTS.md) §3.1–3.3):

- **`trustProxy`** — Fastify is constructed without it, so behind Caddy or
  Cloudflare `request.ip` is the *proxy's* address. Every client then shares one
  rate-limit bucket, turning the pairing limiter from a protection into a
  global denial-of-service switch.
- **`ALLOWED_ORIGINS`** — empty means any origin may open a relay socket. It
  warns at startup and continues. Make it fail closed in production; this is
  the check standing between a signed-in user and another site driving their
  device.
- **Session signature verification** — the broker looks the session token up in
  the sessions table but ignores Better Auth's cookie signature. Needs the
  shared `BETTER_AUTH_SECRET` (see [`03-web-app.md`](03-web-app.md)).

### 7. Device revocation — **designed 2026-07-25, not built**
Surfaced by the web-app plan: its device dashboard offers **rename/remove**
([`03-web-app.md`](03-web-app.md) milestone 2), and the broker has no answer for
removal today. The device token is checked only at `device.hello`, so a device
removed in the dashboard keeps its live socket and stays fully usable until it
happens to reconnect. `Store` also has no revoke or delete method.

**Mechanism: database state as the source of truth, plus an internal endpoint for
immediacy.** Both halves, because either alone is wrong — an endpoint alone leaves
a valid token behind if the call fails, and a column alone lets a revoked device
keep streaming until the next poll.

1. **`revokedAt` on the device row**, set by the web app. The broker checks it in
   `device.hello`, which already loads the device by token hash — so this costs
   nothing and is authoritative even if the broker restarts or was unreachable.
2. **`POST /internal/devices/:id/disconnect`**, called by the web app after it sets
   the column. Closes the live socket immediately and fails that device's in-flight
   requests. Same `x-hearthscale-internal-key` auth as `/internal/pair/confirm`.

Ordering matters: **set the column first, then call the endpoint.** That way a
failed or lost endpoint call degrades to "revoked when it next connects" rather
than "not revoked at all". Add `revokeDevice`/`getDevice` revocation state to the
`Store` port. Roughly 20 lines in the broker. See [`SHORTCUTS.md`](SHORTCUTS.md) §3.5.

## Verification

- Integration test (docker-compose Postgres): fake-device pairs → shows online → scripted chat streams end-to-end → heartbeat stops → marked offline.
- Lifecycle tests: disconnect mid-stream, cancel, timeout, invalid token, expired pairing code.

## Exit criterion

`fake-device` can pair, appear online in Postgres, and answer a chat streamed end-to-end (browser-side test client → broker → fake device → back), with all failure paths returning protocol errors rather than hanging.

**Met 2026-07-25**, with one substitution: "online in Postgres" is currently
"online in the `Store`", because the Postgres adapter is the web app's to write
(see the Status note at the top). Everything else holds — `test/integration.test.ts`
runs the full loop over real sockets, plus device-offline, wrong-owner,
model-not-loaded, device-drop-mid-stream, browser-disconnect, request-timeout,
unauthenticated-upgrade and garbage-input paths.

## Open questions

Flagged rather than decided, per [`AGENTS.md`](../../AGENTS.md) — these are open areas.

- ~~**Where the broker runs.**~~ **Decided 2026-07-25** — Lightsail, same container
  service as the marketing site; see milestone 6.
- **`trustProxy`, concretely.** The chain is Cloudflare → tunnel → Caddy → broker
  on localhost, so `request.ip` is `127.0.0.1` for every caller and the pairing
  rate limiter becomes one shared bucket. Trust Caddy's `X-Forwarded-For`, which
  must itself derive from Cloudflare's `CF-Connecting-IP`. Getting this chain
  wrong is silent — the limiter still "works", it just protects nothing.
- **Whether the relay stays single-instance past the demo.** In-memory presence
  means no failover and no zero-downtime deploys — now sharper, because on
  Lightsail a deploy of *anything* in the service restarts the broker
  ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

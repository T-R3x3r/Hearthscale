# Plan: Broker Backend (`apps/broker`)

## Context

The broker is the rendezvous point that makes "your hardware, cloud UX" work: devices hold a persistent outbound WebSocket to it, browsers connect to it for streaming, and it relays inference requests and token streams between them. It also owns device pairing and presence. Depends on [`packages/protocol`](01-protocol.md); independent of the web app and client beyond the shared Postgres schema.

**Design constraint for later:** the post-MVP OpenAI-compatible endpoint (`api.hearthscale.com/v1`, per-device API keys — see [`PRODUCT.md`](../PRODUCT.md)) will reuse this relay. Keep the request pipeline (route to device → stream chunks → lifecycle/timeouts) decoupled from the browser-WSS entry point, so an HTTP/SSE entry point with API-key auth can attach to the same pipeline without a rewrite.

## Stack

- Node 22 + TypeScript, `ws` for WebSockets, Fastify for HTTP (health, pairing, internal REST)
- Drizzle for Postgres access (schema/migrations owned by `packages/db`)
- Structured logging with pino
- **Single instance, in-memory presence map** — no Redis. Accepted MVP constraint; horizontal scaling is a later problem.

## Status — implemented and deployed (2026-07-25)

Live at `broker.hearthscale.com` as a third container on the Lightsail service.
A signed-in browser opens a relay socket against it in production, which is the
end-to-end proof that the cross-subdomain session cookie reaches the broker and
verifies. See [`DEPLOY.md`](../DEPLOY.md) for what the rollout verified, and for
two Cloudflare behaviours that will otherwise be re-learned the hard way.

Milestones 1–5 and 7 are implemented in
[`apps/broker`](../../apps/broker),
[`packages/fake-device`](../../packages/fake-device), and
[`packages/db`](../../packages/db). The 117 broker tests cover the relay over
real sockets plus identical `MemoryStore`/`DrizzleStore` contracts against real
Postgres. The broker selects `DrizzleStore` when `DATABASE_URL` is set, migrates
on startup, and refuses an in-memory production start.

Security work discovered during implementation is also complete: proxy-aware
configuration, a fail-closed production origin allowlist, socket keepalive,
signed Better Auth cookie verification, session rechecks, device revocation,
and per-user quotas.

Milestone 6 is the remaining boundary. The Docker image exists, but the broker
container, Caddy route, Cloudflare hostname, production environment, and live
proxy-chain tests are not deployed. Implementation notes live in
[`apps/broker/README.md`](../../apps/broker/README.md).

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

### 6. Deploy — **image ready, rollout not done**

The production Dockerfile builds cleanly. Application hardening is complete;
the external rollout is not.

**Hosting decided 2026-07-25: AWS Lightsail, on the same container service as the
marketing site** — not Hetzner or Fly.io as this plan originally said. The broker
becomes a **second container** behind the existing Caddy + Cloudflare Tunnel at
`broker.hearthscale.com`; the routing block is already stubbed (commented out) in
[`infra/caddy/Caddyfile`](../../infra/caddy/Caddyfile) pointing at `localhost:3002`,
and containers in one Lightsail service share localhost. Postgres stays
**PlanetScale** ([`ARCHITECTURE.md`](../ARCHITECTURE.md) §5) — Lightsail
container services are stateless, so the database was never going on the box.

Rollout steps:

1. Add the `broker.hearthscale.com` public hostname to the Cloudflare Tunnel.
2. Uncomment the Caddyfile broker block.
3. Add the broker container to `deploy.yml`, including `DATABASE_URL`,
   `BETTER_AUTH_SECRET`, `INTERNAL_API_SECRET`, and
   `ALLOWED_ORIGINS=https://app.hearthscale.com`.
4. Give it a health check against `/healthz`.
5. Verify WebSocket upgrade, cookie sharing, forwarded client IP, keepalive,
   session revocation, and device reconnect through the real Cloudflare → Caddy
   chain.

Two consequences of co-hosting, both real:

- **A Lightsail deployment replaces the entire service.** Shipping a marketing copy
  change will disconnect every paired device and kill every in-flight answer. There
  is no independent deploy of site and relay. See [`SHORTCUTS.md`](SHORTCUTS.md) §2.1.
- **Idle browser sockets need active keepalive.** The broker now sends WebSocket
  ping frames and terminates peers that stop answering. Unit coverage proves
  the behavior; Cloudflare's real idle path still needs the rollout test
  ([`SHORTCUTS.md`](SHORTCUTS.md) §2.6).

The production controls that used to block deployment are implemented:
`trustProxy` is configurable and defaults on in production,
`ALLOWED_ORIGINS` fails closed in production, and Better Auth's cookie HMAC is
verified before the session lookup. The rollout must still prove that the
proxy headers and origins supplied by the actual infrastructure match those
assumptions.

### 7. Device revocation — **built 2026-07-25**

The dashboard's remove action uses database state as the source of truth plus
an internal broker endpoint for immediacy. Both halves are required: an
endpoint alone leaves a valid token behind if the call fails, and a column
alone lets a revoked live device continue until it reconnects.

1. **`revokedAt` on the device row**, set by the web app. The broker checks it in
   `device.hello`, which already loads the device by token hash — so this costs
   nothing and is authoritative even if the broker restarts or was unreachable.
2. **`POST /internal/devices/:id/disconnect`**, called by the web app after it sets
   the column. Closes the live socket immediately and fails that device's in-flight
   requests. Same `x-hearthscale-internal-key` auth as `/internal/pair/confirm`.

Ordering is implemented and tested: **set the column first, then call the
endpoint.** A failed endpoint call therefore degrades to "revoked when it next
connects" rather than "not revoked at all". The broker rejects a revoked token
on `device.hello`; the internal endpoint closes an existing socket and fails
its in-flight work. See [`SHORTCUTS.md`](SHORTCUTS.md) §3.5.

## Verification

- **Automated:** 117 broker tests. The same store contract runs against
  `MemoryStore` and `DrizzleStore` on real Postgres. Real-socket integration
  covers pair → online → stream → terminal response, `chat.cancel`, heartbeat,
  device disconnect, timeout, invalid token, expired pairing, wrong owner,
  signed/unsigned/tampered/expired sessions, and the production
  `__Secure-` cookie name.
- **Manually verified locally:** stop/restart the broker, reconnect a device
  with its original token, and unpair through the web API so the socket closes
  with `4401` and the dashboard no longer lists it.
- **Still manual after deployment:** Cloudflare/Caddy WebSocket upgrade,
  cross-subdomain browser cookie, forwarded client IP, keepalive over the
  proxy, service-wide restart behavior, and a reconnect storm.

## Exit criterion

`fake-device` can pair, appear online in Postgres, and answer a chat streamed end-to-end (browser-side test client → broker → fake device → back), with all failure paths returning protocol errors rather than hanging.

**Met 2026-07-25 without substitution.** The Postgres store is implemented and
held to the same contract as memory. `test/integration.test.ts` runs the full
loop over real sockets, plus device-offline, wrong-owner, model-not-loaded,
device-drop-mid-stream, browser-disconnect, request-timeout,
unauthenticated-upgrade, signed-session, cancellation, and garbage-input paths.
Production rollout remains milestone 6, not part of this implementation exit
criterion.

## Open questions

Flagged rather than decided, per [`AGENTS.md`](../../AGENTS.md) — these are open areas.

- ~~**Where the broker runs.**~~ **Decided 2026-07-25** — Lightsail, same container
  service as the marketing site; see milestone 6.
- ~~**`trustProxy`, concretely.**~~ **Implementation decided and built:** it is
  configurable and enabled by default in production. The remaining task is
  operational verification that Caddy's `X-Forwarded-For` derives from
  Cloudflare's real client IP; getting that chain wrong is silent.
- **Whether the relay stays single-instance past the demo.** In-memory presence
  means no failover and no zero-downtime deploys — now sharper, because on
  Lightsail a deploy of _anything_ in the service restarts the broker
  ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

# `@hearthscale/broker`

The rendezvous point that makes "your hardware, cloud UX" work. Devices hold a
persistent **outbound** WebSocket to it, browsers connect to it for streaming,
and it relays inference requests and token streams between them. It also owns
device pairing and presence.

Plan: [`docs/mvp/02-broker.md`](../../docs/mvp/02-broker.md) · wire protocol:
[`docs/mvp/protocol.md`](../../docs/mvp/protocol.md) · known debt:
[`docs/mvp/SHORTCUTS.md`](../../docs/mvp/SHORTCUTS.md)

> **Implementation complete; production rollout pending.** `DrizzleStore` uses
> the shared `packages/db` schema and survives restarts; production refuses to
> start without Postgres. Proxy-aware rate limiting, a fail-closed origin
> allowlist, socket keepalive, session re-validation, device revocation,
> per-user quotas, and Better Auth cookie-signature verification are built and
> tested. The broker container/hostname and live Cloudflare → Caddy checks are
> still milestone 6 of the [broker plan](../../docs/mvp/02-broker.md).

## Surfaces

| Path                                    | Who calls it | What it does                                                     |
| --------------------------------------- | ------------ | ---------------------------------------------------------------- |
| `GET /healthz`                          | ops          | status, devices online, requests in flight                       |
| `POST /pair/init`                       | client       | issues a short pairing code                                      |
| `POST /pair/poll`                       | client       | `pending` / `complete` (+ device token) / `expired`              |
| `POST /internal/pair/confirm`           | web app      | binds a code to the signed-in user                               |
| `POST /internal/devices/:id/disconnect` | web app      | closes a revoked device's live socket (set `revokedAt` first)    |
| `WS /ws/device`                         | client       | device plane — `device.hello` first, then heartbeats and streams |
| `WS /ws/browser`                        | web app      | relay plane — authenticated by session cookie at upgrade         |

`/internal/*` is server-to-server and authenticated with the
`x-hearthscale-internal-key` header, not a user session.

## Configuration

All via environment; parsed once at startup, and a bad value fails the process
immediately.

| Variable                           | Default                     | Notes                                                   |
| ---------------------------------- | --------------------------- | ------------------------------------------------------- |
| `HOST` / `PORT`                    | `0.0.0.0` / `8080`          |                                                         |
| `LOG_LEVEL`                        | `info`                      | pino levels, or `silent`                                |
| `INTERNAL_API_SECRET`              | —                           | **required**, ≥ 16 chars; shared with the web app       |
| `ALLOWED_ORIGINS`                  | _(empty)_                   | comma-separated. Empty allows **any** origin — dev only |
| `HEARTBEAT_TIMEOUT_MS`             | `30000`                     | protocol-mandated device liveness window                |
| `HELLO_TIMEOUT_MS`                 | `10000`                     | how long an anonymous device socket may stay silent     |
| `PAIRING_CODE_TTL_MS`              | `600000`                    | protocol-mandated 10 minutes                            |
| `PAIRING_POLL_INTERVAL_SECONDS`    | `5`                         | advertised to the client                                |
| `IDLE_TIMEOUT_MS`                  | `120000`                    | device silent this long → `TIMEOUT`; chunks/parts re-arm |
| `SESSION_COOKIE_NAME`              | `better-auth.session_token` |                                                         |
| `BETTER_AUTH_SECRET`               | —                           | **required**, ≥ 32 chars; verifies the session HMAC     |
| `TRUST_PROXY`                      | on in production            | `true`/`false`, or a CIDR list to pin the hop           |
| `KEEPALIVE_INTERVAL_MS`            | `30000`                     | ping cadence for idle sockets                           |
| `KEEPALIVE_TIMEOUT_MS`             | `90000`                     | no pong within this → socket terminated                 |
| `SESSION_RECHECK_INTERVAL_MS`      | `300000`                    | how often a live relay socket re-checks its session     |
| `MAX_CONCURRENT_REQUESTS_PER_USER` | `8`                         | in-flight generations per account                       |
| `MAX_RELAY_CONNECTIONS_PER_USER`   | `10`                        | simultaneous relay sockets per account                  |

Four of these are load-bearing in production and easy to get silently wrong:

- **`BETTER_AUTH_SECRET`** — must be the exact same high-entropy value as the
  API. The broker verifies Better Auth's signed cookie before looking up its
  session row and refuses to boot without a ≥32-character value.
- **`ALLOWED_ORIGINS`** — WebSocket handshakes aren't covered by CORS but do
  carry cookies, so this is what stops another site opening a relay socket as a
  signed-in user. The broker **refuses to start** without it when
  `NODE_ENV=production`.
- **`TRUST_PROXY`** — behind Cloudflare → tunnel → Caddy, the socket peer is
  always localhost, so without this every caller shares one rate-limit bucket.
  Defaults on in production, but **verify the whole chain**: Caddy must forward
  `X-Forwarded-For` derived from Cloudflare's `CF-Connecting-IP`. A broken hop
  leaves the limiter looking functional while protecting nothing.
- **`KEEPALIVE_INTERVAL_MS`** — Cloudflare closes idle proxied WebSockets. Keep
  this comfortably under its idle window or browser sockets die mid-read.

## Design notes

**The relay pipeline is transport-agnostic on purpose.** `InferenceRouter`
knows nothing about WebSockets — it takes a request and an `InferenceSink`.
`BrowserPlane` is one implementation of that sink; the post-MVP
OpenAI-compatible endpoint at `api.hearthscale.com/v1` attaches an HTTP/SSE
entry point with API-key auth to the same pipeline, which is what
[`docs/mvp/02-broker.md`](../../docs/mvp/02-broker.md) asks for.

**Presence is in-memory, single-instance.** No Redis — the accepted MVP
constraint. Postgres holds a _mirror_ so the web app can render the device
dashboard without asking the broker what's online; the live map is the source
of truth for routing.

**Persistence is behind a port.** The shared schema, migrations, and pool
factory live in `packages/db`. `DrizzleStore` implements the broker's `Store`
interface and is selected whenever `DATABASE_URL` is set; production refuses
to fall back to memory. `MemoryStore` remains the fast unit-test fixture, and
the same contract suite runs against both implementations on real Postgres.

**Every request reaches a terminal state exactly once**, whether by success,
timeout, device loss, or caller disconnect. Callers never hang; that is the
plan's exit criterion and what most of the test suite is about.

## Running it locally

```sh
cp .env.example .env
# Fill BETTER_AUTH_SECRET (>=32 chars) and INTERNAL_API_SECRET (>=16 chars).
docker compose up -d postgres
pnpm install
pnpm --filter @hearthscale/broker dev
```

Then pair a fake device (see [`packages/fake-device`](../../packages/fake-device)):

```sh
node packages/fake-device/dist/cli.js --broker http://127.0.0.1:8080
```

It prints a code; confirm it the way the web app will:

```sh
curl -X POST http://127.0.0.1:8080/internal/pair/confirm \
  -H 'content-type: application/json' \
  -H 'x-hearthscale-internal-key: dev-secret-0123456789' \
  -d '{"code":"ABC-DEF","userId":"user-1","deviceName":"Mac mini"}'
```

`GET /healthz` then reports `devicesOnline: 1`.

For a real browser session, also configure the Google credentials in `.env` and
sign in through `http://localhost:5173/app`; the API and broker must share the
same `BETTER_AUTH_SECRET`. The integration suite exercises the relay without an
external Google call by inserting a session row and signing its cookie with
Better Auth's own crypto implementation.

## Tests

```sh
pnpm --filter @hearthscale/broker test
```

`test/integration.test.ts` is the plan's exit criterion end to end over real
sockets — pair, appear online, stream a chat — plus the failure paths: device
offline, wrong owner, model not loaded, device dropping mid-stream, browser
disconnect, request timeout, unauthenticated upgrade, and garbage input.

The broker currently has 117 tests. The Postgres half of the store-contract
suite requires the Compose database and fails rather than silently skipping
it; real-socket integration uses `MemoryStore`. Signed, unsigned, tampered,
unknown, expired, and production `__Secure-` session cookies are covered. The
real cross-subdomain browser handshake remains a deployment check, not an
automated claim.

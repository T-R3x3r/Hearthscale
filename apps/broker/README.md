# `@hearthscale/broker`

The rendezvous point that makes "your hardware, cloud UX" work. Devices hold a
persistent **outbound** WebSocket to it, browsers connect to it for streaming,
and it relays inference requests and token streams between them. It also owns
device pairing and presence.

Plan: [`docs/mvp/02-broker.md`](../../docs/mvp/02-broker.md) · wire protocol:
[`docs/mvp/protocol.md`](../../docs/mvp/protocol.md) · known debt:
[`docs/mvp/SHORTCUTS.md`](../../docs/mvp/SHORTCUTS.md)

> **Not production-ready.** Several things here are knowingly wrong for a public
> deployment — rate limiting counts the proxy rather than the client, the origin
> allowlist fails open, and there is no database. All of it is catalogued in
> [`SHORTCUTS.md`](../../docs/mvp/SHORTCUTS.md); read it before exposing this.

## Surfaces

| Path                          | Who calls it | What it does                                                     |
| ----------------------------- | ------------ | ---------------------------------------------------------------- |
| `GET /healthz`                | ops          | status, devices online, requests in flight                       |
| `POST /pair/init`             | client       | issues a short pairing code                                      |
| `POST /pair/poll`             | client       | `pending` / `complete` (+ device token) / `expired`              |
| `POST /internal/pair/confirm` | web app      | binds a code to the signed-in user                               |
| `WS /ws/device`               | client       | device plane — `device.hello` first, then heartbeats and streams |
| `WS /ws/browser`              | web app      | relay plane — authenticated by session cookie at upgrade         |

`/internal/*` is server-to-server and authenticated with the
`x-hearthscale-internal-key` header, not a user session.

## Configuration

All via environment; parsed once at startup, and a bad value fails the process
immediately.

| Variable                        | Default                     | Notes                                                   |
| ------------------------------- | --------------------------- | ------------------------------------------------------- |
| `HOST` / `PORT`                 | `0.0.0.0` / `8080`          |                                                         |
| `LOG_LEVEL`                     | `info`                      | pino levels, or `silent`                                |
| `INTERNAL_API_SECRET`           | —                           | **required**, ≥ 16 chars; shared with the web app       |
| `ALLOWED_ORIGINS`               | _(empty)_                   | comma-separated. Empty allows **any** origin — dev only |
| `HEARTBEAT_TIMEOUT_MS`          | `30000`                     | protocol-mandated device liveness window                |
| `HELLO_TIMEOUT_MS`              | `10000`                     | how long an anonymous device socket may stay silent     |
| `PAIRING_CODE_TTL_MS`           | `600000`                    | protocol-mandated 10 minutes                            |
| `PAIRING_POLL_INTERVAL_SECONDS` | `5`                         | advertised to the client                                |
| `REQUEST_TIMEOUT_MS`            | `120000`                    | no terminal message by now → `TIMEOUT`                  |
| `SESSION_COOKIE_NAME`           | `better-auth.session_token` |                                                         |

`ALLOWED_ORIGINS` matters more than it looks: WebSocket handshakes are not
covered by CORS but do carry cookies, so it is the check that stops another
site from opening a relay socket as a signed-in user.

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

**Persistence is behind a port.** The MVP plan gives schema and migration
ownership to `apps/web` (Drizzle), and that app does not exist yet, so the
broker talks to the `Store` interface in [`src/store/types.ts`](src/store/types.ts)
rather than inventing a schema it doesn't own. `MemoryStore` backs it today and
stays the test fixture; a Drizzle adapter implements the same methods once the
schema lands. **Until then the broker is not durable** — devices and pairing
codes live only as long as the process.

**Every request reaches a terminal state exactly once**, whether by success,
timeout, device loss, or caller disconnect. Callers never hang; that is the
plan's exit criterion and what most of the test suite is about.

## Running it locally

```sh
pnpm install
pnpm --filter @hearthscale/broker build
INTERNAL_API_SECRET=dev-secret-0123456789 node apps/broker/dist/main.js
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

Note that the **relay plane can't be exercised by hand yet**: it needs a
session row, and sessions are Better Auth's, which arrives with `apps/web`. The
integration test covers that path with a seeded session.

## Tests

```sh
pnpm --filter @hearthscale/broker test
```

`test/integration.test.ts` is the plan's exit criterion end to end over real
sockets — pair, appear online, stream a chat — plus the failure paths: device
offline, wrong owner, model not loaded, device dropping mid-stream, browser
disconnect, request timeout, unauthenticated upgrade, and garbage input.

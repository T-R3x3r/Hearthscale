# Plan: Wire Protocol (`packages/protocol`)

> **Status (2026-07-23): ✅ implemented.** All three milestones done; verification passing (18 tests: round-trips for every message type, malformed-input rejection, version/type handling). Spec lives at [protocol.md](protocol.md). The exit criterion (broker + fake-device exchanging every message type) is deferred to the broker phase by design, since it requires those components to exist.
>
> **Exit criterion met (2026-07-25)** with the broker phase. `apps/broker` and
> `packages/fake-device` both import this package and exchange **all eight**
> message types over real sockets in `apps/broker/test/integration.test.ts`.
> (`device.heartbeat` initially had no socket-level coverage — the harness's
> 10-second cadence never elapses inside a one-second test — so that test drives
> the device at a 50 ms interval and asserts the beat both lands and keeps the
> device alive across a sweep.)
>
> **One v1 gap has since been proven necessary**, not just theorised: the web
> app's stop-generation button needs a browser → broker cancel, which v1 does
> not have. See [Known gaps](protocol.md#known-gaps--candidates-for-v11) and
> "Follow-up work" below.

## Context

The protocol is the contract between browser, broker, and device client. It is built first because every other component implements one or both sides of it. Deliverables: a TypeScript package with Zod schemas (single source of truth for web + broker) and a human-readable spec (`docs/protocol.md`) that the Rust client mirrors with hand-written serde structs.

## Design

JSON messages over WebSocket. Every message has the envelope:

```json
{ "v": 1, "type": "inference.chunk", "id": "<uuid>", "payload": {} }
```

`v` is present from day one so the protocol can evolve without breaking installed clients.

### Edge 1: Device ↔ Broker

The device opens an **outbound** WSS connection to the broker — this is the NAT-traversal trick; no port forwarding, ever.

| Message             | Direction       | Payload                                                   |
| ------------------- | --------------- | --------------------------------------------------------- |
| `device.hello`      | device → broker | device token, hardware info (chip, RAM), installed models |
| `device.heartbeat`  | device → broker | load status                                               |
| `inference.request` | broker → device | requestId, model, chat messages, params                   |
| `inference.chunk`   | device → broker | requestId, token delta                                    |
| `inference.done`    | device → broker | requestId, usage stats                                    |
| `inference.error`   | device → broker | requestId, error code + message                           |
| `inference.cancel`  | broker → device | requestId                                                 |

### Edge 2: Browser ↔ Broker

Browser opens a WSS connection authenticated via the Better Auth session cookie. Sends `chat.send` (target device, model, messages) and receives the relayed `inference.chunk` / `done` / `error` stream. Chat persistence is _not_ the broker's job — the web app's API stores messages.

### Pairing (device-code flow, like a smart TV)

1. Client POSTs to broker → receives short user-facing code + poll URL
2. User enters the code at `hearthscale.com/pair`
3. Web app confirms the code with the broker
4. Client's poll returns a long-lived device token (stored hashed on the server side)

Codes have a short TTL (10 min) and are single-use.

## Milestones

1. ✅ `packages/protocol`: Zod schemas for every message, envelope helpers (parse/serialize with version check), exported TS types. Notable implementation choices: `parseMessage` never throws (typed `ParseResult` instead), `createMessage` validates payloads on construction, round-trip tests are kept exhaustive via a `Record<MessageType, payload>` so adding a message type without a test example fails compilation.
2. ✅ `docs/protocol.md`: full message reference with examples, plus conformance rules (heartbeat cadence 10 s / offline after 30 s, terminal-message semantics, unknown-field tolerance for forward compatibility).
3. ✅ Error-code catalog, split into wire codes (valid in `inference.error`) and parse-level codes (local only) — schemas reject wire messages that use parse-level codes.

## Verification

- Unit tests: schema round-trips (valid messages parse, malformed messages rejected with useful errors).
- Version-check tests: unknown `v` or `type` handled without crashing.

## Exit criterion

Broker and fake-device (see broker plan) both import this package and exchange every message type in an integration test. **Met 2026-07-25** — see the status note at the top for the one caveat.

## Follow-up work

Identified while building the broker and reading the web-app plan. None of it
breaks v1; adding message types is backward-compatible under conformance rule 4.

1. **`chat.cancel` (browser → broker)** — **needed for the web app's milestone 3.**
   Without it "stop generating" can only be implemented by closing the socket,
   which kills every other in-flight request on it. The broker side is already
   written; this is a schema addition plus a case in `BrowserPlane`.
2. **Flow control and payload bounds** — see [Known gaps](protocol.md#known-gaps--candidates-for-v11).
3. **A diagnostic path for rejected frames.** Rule 1 makes parsers silent by
   design, which is right for robustness and painful when bringing up a new
   client — precisely the position the Rust client will be in. Consider a
   debug-only echo of parse rejections.

Implementation note for whoever picks these up: `Message<T>` is a mapped type
indexed by `T`, so it expands to a union of per-type shapes and narrows on
`msg.type`. Keep that shape when adding types — writing it as a single object
with a union payload silently removes narrowing for every consumer.

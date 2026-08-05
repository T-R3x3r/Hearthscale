# Hearthscale Wire Protocol — v1

Normative spec for all Hearthscale wire communication. The TypeScript implementation in [`packages/protocol`](../../packages/protocol) is the reference; the Rust client mirrors this document with serde structs.

## Envelope

Every WebSocket message is a JSON object:

```json
{ "v": 1, "type": "<message type>", "id": "<uuid v4>", "payload": {} }
```

- `v` — protocol version. Receivers MUST reject other versions (`UNSUPPORTED_VERSION`) without crashing or closing the connection.
- `type` — one of the message types below. Unknown types MUST be rejected (`UNKNOWN_MESSAGE_TYPE`) without closing the connection, so newer peers can talk to older ones.
- `id` — fresh UUID per message, for logging/correlation. Request/response correlation uses `payload.requestId`, not `id`.

## Edge 1: Device ↔ Broker

The device opens an **outbound** WSS connection to the broker and MUST send `device.hello` first. The broker closes the socket if the token is invalid.

### `device.hello` (device → broker)

```json
{
  "deviceToken": "tok_abc123",
  "deviceName": "Mac mini (living room)",
  "hardware": { "platform": "macos", "chip": "Apple M4", "memoryBytes": 34359738368 },
  "models": [
    {
      "id": "qwen3-8b-q4_k_m",
      "name": "Qwen3 8B",
      "toolSupport": "native",
      "contextLength": 32768,
      "sizeBytes": 5030000000
    }
  ],
  "agentFolders": [{ "path": "/Users/simon/Documents", "write": true }],
  "mcpServers": [{ "name": "exa", "status": "ready", "toolCount": 1 }],
  "agentSkills": [
    { "name": "filing-expenses", "description": "Files an expense claim.", "loaded": true }
  ],
  "agentMemoryNotes": 3
}
```

`deviceName` is optional. `platform` ∈ `macos | windows | linux`.
`agentFolders`, `mcpServers` and `agentSkills` are display mirrors — the
device's `agent/policy.json`, `agent/mcp.json` and `agent/skills/` stay
authoritative, and every snapshot goes stale between connects. A skill that
failed to load is reported with `loaded: false` and an `error` saying why;
that row is most of the reason the mirror exists. `agentMemoryNotes` is a
**count only** — the notes themselves never leave the device, and are read
there with `hearthd agent memory`. `status` ∈
`disabled | connecting | ready | failed | skipped`; `skipped` means the
server is connected but over the loaded model's tool-definition budget, and
the optional `error` string carries the failure or skip reason.
`toolSupport` ∈ `native | generic | none` and is **required**: whether the
loaded model can drive the agent loop, answered by the running engine's
`GET /props` (never the catalog). `generic` works through the engine's
fallback handler — more tokens, less reliable — and is reported as its own
state so the composer can say so.

### `device.heartbeat` (device → broker)

```json
{ "activeRequests": 1, "memoryUsedBytes": 9000000000 }
```

Sent every 10 s. The broker marks a device offline after 30 s without a heartbeat.

### `inference.request` (broker → device)

```json
{
  "requestId": "0f8a…",
  "model": "qwen3-8b-q4_k_m",
  "messages": [
    { "role": "system", "content": "You are helpful." },
    { "role": "user", "content": "Hello!" }
  ],
  "params": { "temperature": 0.7, "topP": 0.9, "maxTokens": 512 }
}
```

`messages` is the full conversation (device is stateless). `role` ∈ `system | user | assistant`. `params` and each of its fields are optional.

`agent` is optional; its presence routes the device into the agent loop
(`docs/mvp/06-agent-harness.md`): `{ "agent": { "mode": "auto" } }`, with
`mode` ∈ `manual | auto | trusted | bypass`. Absence means plain chat.

### `inference.chunk` (device → broker)

```json
{ "requestId": "0f8a…", "delta": "Hel" }
```

One per token batch, in order. `delta` may be empty — and an agent turn uses
an empty delta as a deliberate keepalive while the model produces only
invisible output (reasoning, tool-call arguments), so the broker's idle
deadline reads the device as alive.

### `inference.part` (device → broker)

```json
{
  "requestId": "0f8a…",
  "partId": "call-1",
  "kind": "tool",
  "status": "running",
  "title": "Reading quarterly.xlsx",
  "detail": "- [x] find the spreadsheet\n- [ ] read it"
}
```

One entry in an agent turn's ordered part list. The same `partId` is re-sent
as the part changes state (`pending → running → completed | failed`); the
receiver **upserts by id** rather than appending. `kind` ∈ `tool` (later
phases add kinds, not messages). `detail` is optional. Text keeps flowing
over `inference.chunk` — text is a stream, tool calls are records. Only sent
during agent turns; never terminal.

### `inference.ask` (device → broker)

```json
{
  "requestId": "0f8a…",
  "askId": "3b71…",
  "kind": "permission",
  "title": "Write groceries.txt",
  "detail": "buy milk",
  "choices": "Q1
Q2"
}
```

A question the turn is blocked on: a permission card, a clarification, or a
directory request. `kind` ∈ `permission | clarify | directory`; `detail` and
`choices` are optional, and `choices` (newline-separated) is `clarify` only.
Never terminal — the turn stays open, and the device keeps the idle deadline
alive with empty `inference.chunk` deltas while the card waits. The answer
comes back as `chat.answer`, matched by `askId`.

### `inference.compacted` (device → broker)

```json
{
  "requestId": "0f8a…",
  "summary": "## Objective
- file the expense claim",
  "fromIndex": 0,
  "throughIndex": 9
}
```

A summary standing in for `messages[fromIndex..throughIndex]` **of the request
as the device received it**. The device cannot persist this itself — the
conversation routes authenticate with the browser's session cookie, and a
device holds a device token — so the browser stores it and stops sending what
it covers. `fromIndex` is always 0: the fold is a prefix, which is what lets
the browser record it as a single watermark. Never terminal.

### `inference.done` (device → broker)

```json
{
  "requestId": "0f8a…",
  "finishReason": "stop",
  "usage": { "promptTokens": 12, "completionTokens": 34 }
}
```

`finishReason` ∈ `stop | length | cancelled`. `usage` optional. Terminal: no further messages for this `requestId`.

### `inference.error` (device → broker)

```json
{ "requestId": "0f8a…", "code": "MODEL_NOT_LOADED", "message": "model qwen3-8b is not loaded" }
```

Terminal for the request. `code` MUST be a wire error code (see catalog).

### `inference.cancel` (broker → device)

```json
{ "requestId": "0f8a…" }
```

Device SHOULD stop generating and reply with `inference.done` (`finishReason: "cancelled"`). Cancelling an unknown/finished request is a no-op.

## Edge 2: Browser ↔ Broker

The browser opens a WSS connection authenticated by the Better Auth session cookie; the broker validates the session before accepting messages.

### `chat.send` (browser → broker)

```json
{
  "requestId": "0f8a…",
  "deviceId": "9d2c…",
  "model": "qwen3-8b-q4_k_m",
  "messages": [{ "role": "user", "content": "Hi" }],
  "params": { "temperature": 0.7 }
}
```

The `requestId` is minted by the browser and reused verbatim in the relayed stream. The broker MUST verify the device belongs to the session's user, then forwards as `inference.request` and relays `inference.chunk` / `inference.part` / `inference.done` / `inference.error` back unchanged. If the device is offline, the broker itself answers with `inference.error` (`DEVICE_OFFLINE`). The optional `agent` object travels through unchanged (see `inference.request`).

The broker's per-request deadline is **idle-based**: it re-arms on every chunk and part, so an agent turn that spends minutes in tool calls survives while a silent device still fails with `TIMEOUT`.

Chat persistence is the web app's job, not the broker's.

### `chat.answer` (browser → broker)

```json
{ "requestId": "0f8a…", "askId": "3b71…", "allow": true, "text": "Q2", "remember": true }
```

The reply to an `inference.ask`, relayed to the device unchanged. `allow` is
the decision; `text` carries a `clarify` reply; `remember` asks the device to
store the grant durably. The broker MUST check the request belongs to the
session's user. An answer for an unknown or finished `askId` is a no-op — a
card clicked after its turn ended must not affect a later one.

### `chat.cancel` (browser → broker)

```json
{ "requestId": "0f8a…" }
```

Stops one in-flight generation — the "stop generating" button. The broker MUST
verify the request belongs to the session's user before acting; `requestId`s
travel in payloads and are not secret, so without that check any signed-in
browser could stop a stranger's generation. Cancelling an unknown, finished, or
foreign request is a silent no-op.

The broker forwards `inference.cancel` to the device and answers the originating
browser with `inference.error` (`CANCELLED`), which is terminal. The device's
subsequent `inference.done` (`finishReason: "cancelled"`) is ignored under
conformance rule 3 — the browser gets exactly one terminal message either way.

Closing the socket still cancels everything on it; this exists so a browser can
stop **one** generation without dropping the others.

## Pairing (HTTPS, device-code flow)

1. `POST /pair/init` (client → broker) → `200`:
   ```json
   { "code": "7GX-K4P", "expiresAt": "2026-07-23T21:10:00Z", "pollIntervalSeconds": 5 }
   ```
2. User enters the code at `hearthscale.com/pair`; the web app confirms it with the broker, binding the code to the user's account.
3. `POST /pair/poll` with the code (client → broker) → one of:
   ```json
   { "status": "pending" }
   { "status": "complete", "deviceId": "9d2c…", "deviceToken": "tok_…" }
   { "status": "expired" }
   ```

Codes are single-use with a 10-minute TTL. The broker stores only a hash of the device token.

## Error-code catalog

**Wire codes** (valid in `inference.error`): `DEVICE_OFFLINE`, `MODEL_NOT_LOADED`, `TIMEOUT`, `CANCELLED`, `UNAUTHORIZED`, `INTERNAL`.

**Parse-level codes** (returned locally by parsers, never sent): `MALFORMED_MESSAGE`, `UNSUPPORTED_VERSION`, `UNKNOWN_MESSAGE_TYPE`.

## Conformance rules

1. Parsers MUST NOT throw/crash on any input; all failures map to a parse-level code.
2. Senders MUST validate payloads before sending (fail at the source).
3. After a terminal message (`inference.done` / `inference.error`), peers MUST ignore further messages for that `requestId`.
4. Unknown _fields_ in a payload are ignored (forward compatibility); unknown _types_ and _versions_ are rejected as above.

## Known gaps — candidates for v1.1

Non-normative. These are missing from v1 and known to be needed; implementers
should expect them rather than design around their absence. Adding message
types is backward-compatible by rule 4 above — an older peer rejects an unknown
type without dropping the connection.

- ~~**`chat.cancel` (browser → broker).**~~ **Added 2026-07-25** — documented
  under Edge 2 above and implemented in the broker.
- **Flow control (broker → device).** Nothing lets a receiver slow a producer,
  so a browser on a slow link makes the broker buffer a whole answer in memory.
- **Bounds on `chat.send`.** No cap on conversation length or message count,
  and no frame-size limit agreed between peers.

Tracked with severity in [`SHORTCUTS.md`](SHORTCUTS.md) §4.1, §2.4 and §3.8.

# Pairing, remote transport, the directory service, and the account — codebase digest

Research date: 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`. Repository root: `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale` (all paths below are relative to it unless absolute). Nothing in the repository was modified.

This digest answers five questions for a planner who will not read the code:

1. How is a device paired today?
2. What identity does each program hold, and where is it stored?
3. How does `hearthp` find `hearthd` today?
4. What is the directory service planned to be, and how much of it exists?
5. What would an account login (system-browser OAuth → authenticated desktop → `hearthp` and `hearthd` find each other through the account) have to add or replace?

---

## 1. Canon that binds this topic (verbatim)

### 1.1 `docs/archive/PLATFORM.md` §2 rules 3, 4 and 14

> 3. **Pairing is the only act that creates authority, and it happens on the platform machine.** A paired surface has full authority — a remote desktop and a local desktop are the same kind of thing. No wire message pairs a surface; nothing a surface says widens what pairing gave it.
> 4. **Every call carries a principal.** A surface, an app, or the core. The core knows the principal from the channel — the fork IPC channel for an app, the keychain token for the local desktop, the peer key for an iroh connection — never from a token the caller could copy.
> 14. **The iroh listener waits for a threat model.** `hearthp` binds no iroh listener before Slice 6, and none before a written threat model for a full-authority remote surface exists. That is a rule, not a schedule item.

### 1.2 §1 product statements that bind discovery and hosting

> - **The offline guarantee.** Same-machine discovery uses a well-known local port or a file, never the directory service; no online sign-in is required for local use; linking an account is optional and "api unreachable" is the normal unlinked state.
> - **Nothing leaves the machine unless the user made it so.** No telemetry, ever. We host nothing on the hot path; the two things we host — the device directory and the hash-pinned OAuth client document (§8) — carry no conversation, no file and no key.

### 1.3 §3.2 Start, discovery, lock (the parts that bind identity)

> Start reads the paths, takes the data-root lock, opens the index, scans `<data>/apps`, binds the loopback listener, starts the transport worker and binds the iroh listener, then writes `<data>/hearthp.json` with `{ pid, port, endpointId, instanceId }`.
>
> - **The token is not in that file.** The local desktop's bearer token lives in the OS keychain; a client running as the same user reads it there. A remote surface never uses a token: its identity is its peer key.
> - The keychain service name and the discovery file are namespaced by data root, because a scratch daemon and a real one exist at once during development.

### 1.4 §4.1 Principals

> ```ts
> type Principal =
>   | { kind: 'surface'; id: string } // a paired client; the peer key, or 'local'
>   | { kind: 'app'; id: string }
>   | { kind: 'core' };
> ```
>
> There is one kind of surface. The desktop that supervises the daemon pairs itself at first start. A second desktop, a laptop elsewhere, a phone later: each is paired once and is then a surface with **full authority** — it lists and opens every session, starts turns, answers every card, enables apps, grants folders, binds connectors, sets the skip. Local and remote are not treated differently, because a remote desktop is the user's own desktop somewhere else.

### 1.5 §4.2 Pairing

> - `hearthscale pair` on the platform machine (or the supervising desktop's settings page) prints a single-use, short-lived **ticket** and shows it as a QR code. The new surface dials with the ticket. Both screens show a short fingerprint of the dialling peer key; the person at the platform machine confirms it. A photographed QR alone pairs nobody.
> - The pairing is recorded in `surfaces.json` with the label the user saw. It does not expire. It is revoked from any paired surface's settings page or with `hearthscale unpair <id>`; revocation closes the live connection, not only the next call. A store error never revokes anything.
> - **While a surface other than the one on this machine is attached, the platform machine shows it** — a visible mark in the tray or status bar naming the surface — and revoking from that mark closes the connection at once. A standing full-authority pairing is acceptable because it can be seen and withdrawn.
> - Offline on one LAN works between already-paired devices: the daemon keeps and refreshes each surface's last known direct addresses on every successful connection. Pairing a new device on a LAN with no internet also works, because the ticket carries direct addresses. The Node iroh binding exposes no mDNS address lookup today, so "find an unpaired platform on this LAN" is not offered until it does.
> - The directory service (§11) lists the account's platform endpoints so a second device can offer "your computers" instead of a hand-copied ticket. Possession of the listing grants nothing; the ticket still pairs.

### 1.6 §4.6 Threat model for the remote surface (dated 2026-09-02)

> **What a paired surface is.** A paired surface is a full-authority client: over the session API it can read and write every granted root, run tools, answer its own consent, create and delete sessions, and revoke other surfaces. Pairing is the whole trust boundary. There is no lesser remote role; a read-only or scoped surface is a later idea (`SOMEDAY.md`), not this.
>
> **Assets.** The user's files under granted roots; the OS keychain secrets (tokens, connector credentials — reachable only through tools, never read out over the wire); the session log; the ability to spend local and cloud inference; the ability to run code on the platform machine through the shell and apps.
>
> 1. _A network attacker between two paired devices._ Every byte rides one iroh QUIC connection, encrypted and mutually authenticated by ed25519 endpoint keys; iroh's public relays carry ciphertext only and a direct path is preferred. The listener checks the dialing peer key against `surfaces.json` before the first HTTP byte is read, so an unpaired key reaches no route but the pre-auth `GET /hello`. TLS-stripping and replay do not apply: there is no bearer token on the iroh channel to steal — the peer key _is_ the principal, bound by the channel, never copyable from a request.
> 2. _A stolen pairing ticket._ A ticket is single-use, short-lived, and pairs nobody by itself: both screens show a short fingerprint of the dialing peer key and the person at the platform machine confirms it, so a photographed QR without the confirming human pairs no one. A ticket that carries direct addresses still cannot complete pairing without that confirmation.
> 3. _A malicious or compromised paired device._ This is the accepted residual risk, and it is bounded by visibility and withdrawal, not by scoping the authority: while any surface other than the one on this machine is attached, the platform machine shows it (a tray/status mark naming the surface), and revoking from that mark closes the live connection at once, not merely the next call. [...] The deny-read set is the one barrier the remote surface never crosses [...]
> 4. _A local attacker on the platform machine._ Out of scope [...]
>
> **Kill switches.** Revoke any surface from any other surface's settings or `hearthscale unpair <id>`; the connection closes immediately. Stop the listener with the daemon. Unpairing the last surface on a headless install is refused with the consequence named, so a fat-fingered revoke cannot orphan the machine.

### 1.7 §6.2 Handshake and versioning

> - ALPN `hearthscale/platform/1` carries the API major. The daemon also accepts `hearthscale/platform/*` and answers one message naming both majors, so an old client is told it is old and never looks unreachable. Every request carries `Hearthscale-Api: 1`; a mismatch answers 426 with both numbers.
> - `GET /hello` answers `{ api, instanceId, endpointId }` **before** authentication and nothing else — enough to detect a stale `hearthp.json`, naming no app and no connector. The full payload after authentication: `{ build, node, sqlite, identity, apps, connectors, models, catalogSeq, seq, index }`.

### 1.8 §6.5 Loopback now, iroh from the same code

> Node injects any `Duplex` into an `http.Server` through `server.emit('connection', duplex)`, and `@hono/node-server` exposes `getRequestListener`. The iroh listener accepts a connection, checks the peer key against `surfaces.json`, and wraps each accepted bi-stream as one HTTP connection — the mirror of `hearthd`'s `iroh_srv.rs`. The desktop dialling a remote platform needs no HTTP client change: a loopback TCP proxy in the client's main process pipes each socket into a fresh bi-stream.
>
> - `@number0/iroh` 1.1.0 (iroh 1.x, N-API, prebuilt for Windows, macOS and Linux) exposes byte payloads as `Array<number>`. [...] So the proxy pins a **64 KB maximum frame** in both directions, and **the endpoint lives in a `worker_threads` worker** talking to the main thread over a `MessagePort` with transferable buffers. [...]
> - Relay: iroh's public relays carry ciphertext only, and a direct path is tried first. Whether Hearthscale runs its own relays is open (§14).
> - iroh, not Tailscale [...]
> - A dial that fails gets a named error and a card — "the platform is not reachable on this network; open it on the platform machine and pair again" — so a stale ticket never looks like a slow connection.
> - The identity middleware attaches `{ kind, id }` to every request from the channel it arrived on. Routes learn only the resolved principal; nothing else in the daemon knows which listener a request came from.

### 1.9 §10 Inference — the remote engine bullet

> - **Loopback now, iroh with pairing.** On one machine `hearthd` is reached on its well-known loopback port. On another machine the platform is a requester of `hearthd` exactly like any device: it dials by endpoint id, is approved once on `hearthd`'s machine through `hearthd`'s own grant flow, and speaks the identical contract inside an iroh stream. One protocol, two transports, and the loop cannot tell them apart. The directory service (§11) offers the account's inference endpoints so the choice is a click.

### 1.10 §11 The directory service (whole section)

> `apps/api` and `packages/db` survive as the **device directory**, the download endpoints and the waitlist, and nothing else: an account maps to its devices' iroh public keys so a second device can offer "your computers" instead of a hand-copied ticket. Possession of the listing grants nothing; pairing (§4.2) and `hearthd`'s grants still gate every connection. Linking is optional; nothing local requires an account. On the platform the Account card is either unlinked (one "Sign in and link" button) or linked (account name, the account's other computers, Unlink), over the `/account/*` routes of §6.3.
>
> Device linking is poll-based and loopback-free because the daemon may have no browser and no trustworthy redirect; connector OAuth (§8) relays through the surface's loopback because a surface always has both. The two shapes are deliberate, not an inconsistency.
>
> - **The flow is kept whole**: loopback-free, poll-based (RFC 8628's shape), bound to the device key. `POST /api/link/start { endpointId, name, codeChallenge }` → `{ linkId, nonce }`; the device opens the browser; the signed-in user approves on a page the api serves; `POST /api/link/complete { linkId, codeVerifier, signature }` → `{ deviceToken }`. The link id proves nothing; completion needs the verifier and an ed25519 signature over `hearthscale-link:{linkId}:{nonce}`; approval needs a signed-in session (Better Auth, Google only); link ids are single-use, expire in ten minutes, burn on a failed attempt, and `start` is rate-limited per IP; the device token is bearer, device-scoped, hashed at rest and authorizes exactly listing the account's devices and unlinking itself.
> - **What changes.** The directory lists **`hearthp`** endpoints (and `hearthd` endpoints for inference pairing); a machine has two identities and the row gains a `kind`. The linking client moves from `hearthd/link.rs` into `hearthp`. The device token moves into the keychain under a `core:` prefix and the JSON file is deleted. The api-served approval page is permanent and is styled from the brand assets. The four relay-era tables (`device`, `pairingCode`, `conversation`, `message`) and the relay-era routes (`devices.ts`, the admin activity views) are pruned in Slice 1. `lastSeenAt` is dropped: a timestamp that leaves the machine is telemetry.
> - It has never run against the deployed api, because the api deploys from `main` and this branch does not merge. It gets a slice and a line in the release script. The domain that hosts it and the OAuth client document is one hardening decision (registry lock, CAA).
> - The operator-console question — whether a zero-knowledge product should have an admin view over other people's accounts at all — stays open (§14).

### 1.11 §13 Build status — the deferred lines that bind this topic

> - **The §11 directory service and accounts.** The cloud half exists (`apps/api` directory and link routes, `packages/db`'s `linkedDevice` table), but the platform's `/account/*` routes and the desktop Account card are not built, the RFC 8628 device-code flow named in §11 is not yet coded (auth today is device-token-hash only), and none of it has run against the deployed api, because the api deploys from `main` and this branch does not merge. This blocks the account-wide memory app.
> - **iroh remote surfaces are turned off.** The transport and boot wiring are complete, but every entry point that launches the platform — the desktop, `hearthp` and the dev runner — passes `iroh: false`, pending the desktop pair-by-ticket UI and the platform picker. The remote surface is dormant.
> - **The §10 remote engine.** `boot.ts` reads `<data>/inference.json` and dials a remote `hearthd` over iroh when it names one, but nothing writes that file; exercising it needs a second machine or GPU box.

### 1.12 §14 Open — the lines that bind this topic

> - Pricing numbers, legal, the trademark check, the enterprise per-seat rate.
> - Relay hosting: iroh's public relays or self-hosted; directory hosting.
> - Whether a zero-knowledge product should have an operator console over other people's accounts at all.
> - Account-wide memory: how entries get written, the entry format, and the surface where the user reads and prunes them.
>
> **Blocked on a human**, kept current:
> - The domain: registry lock and CAA, one decision for the api and the OAuth client document.
> - The design pass for the installer and the onboarding flow (the elevated step, self-pairing the supervising desktop, the chat app's enable card, the model-bundle choice, the data-root location check).

### 1.13 §17 reversals that bind this topic

> - **Authority created only on the local machine; the wire only narrows; a chat-only web grant; approvals answered on the machine that changes.** Replaced by rule 3: pairing is the one local act, and every paired surface has full authority. The web app itself is deleted.
> - **The web app and the phone app as surfaces.** Deleted and shelved; a native phone client cannot run app bundles until a declarative UI tier exists.

### 1.14 §15 rules that bind identity handling

> 3. A bootstrap credential becomes a revocable record on first use; standing tokens rotate; the durable revocation is written before the live-effect call.
> 15. One process reads a keychain item and the rest go through it; the accessibility class must survive a boot before unlock; a signing-identity change is a tested migration, verified by installing two signed builds.
> 22. A compromise is never marketed as the design.

### 1.15 `docs/SOMEDAY.md` entries adjacent to this topic

- "**Backup, export and delete-everything.** `hearthp` holds every pairing key, connector token, grant and transcript [...] An export and import of a data root plus a printed pairing recovery is the answer; history sync between the user's own machines is a stated limit (one writer, no replication), not an open question. _Trigger:_ the first install by someone outside the project." (lines 60-65)
- "**A native phone client.** A remote surface for the platform over iroh, with the same authority as any paired surface." (lines 169-173)
- "**Compute sharing across people.**" — unsolved disclosure; "_Constraint carried now:_ no copy describes it as a capability." (lines 132-137)
- "**Enterprise and a multi-user edition.** [...] a redesign, not a feature." (lines 139-142)

`docs/archive/DESKTOP.md` has no decision on a Devices page or an Account card. Its §4 table lists "Cross-surface unread state — A second paired surface ships; it needs a read cursor per surface and session." (line 974) and "Project memory — The account-wide memory app (`PLATFORM.md` §11)." (line 976). Its settings nav (D1, line 325) is: General, Appearance, Keybindings, Providers, Connectors, Permissions, Schedules; "The `Providers` page stays read-only" (line 245).

---

## 2. What exists today — the platform (`hearthp`) side

### 2.1 Identity of the platform machine

- **Keychain**: `KeychainSecretStore` (`packages/platform/src/secrets.ts:16-42`) over `@napi-rs/keyring`. Service name `hearthscale-platform (<dataRoot>)` (line 20). Two accounts are used:
  - `token` — the local surface's bearer token, a `randomUUID()` minted at first start (`boot.ts:109-113`).
  - `iroh-secret` — the machine's ed25519 secret, 32 random bytes as hex, minted lazily by `ensureIrohSecret()` (`boot.ts:149-157`) and only when the iroh listener binds or a remote engine is configured. **With `iroh: false` everywhere, no real install has an iroh identity yet.**
- **Dev runner**: `FixedSecretStore('dev')` (`secrets.ts:46-63`; `dev/serve.ts:19`) — the token is the literal string `dev`; other accounts live in memory.
- **Discovery file**: `<data>/hearthp.json` = `DiscoveryFile { pid, port, instanceId, endpointId? }` (`boot.ts:37-43`, written at `boot.ts:406-413`, deleted in `close()` at line 441). `endpointId` is present only when the listener bound. `readDiscovery()` (`boot.ts:85-96`) treats a dead pid as absent via `process.kill(pid, 0)`.
- **Data root**: `platformDataRoot()` (`paths.ts:9-23`): `%LOCALAPPDATA%\Hearthscale\platform`, `~/Library/Application Support/Hearthscale/platform`, `$XDG_DATA_HOME/hearthscale/platform`; `HEARTHSCALE_DATA_ROOT` overrides.
- **Lock**: `acquireDataRootLock(<data>/hearthp.lock, holderDescription)` (`boot.ts:102`); `describeHolder()` names the pid/port from the discovery file (`boot.ts:488-493`).

### 2.2 Surfaces, principals, and the identity middleware

- **`SurfaceRecord`** (`packages/contract/src/platform.ts:60-70`): `{ id: string; label: string; createdAt: string; peerKey?: string; lastAddresses?: string[] }`. The doc comment says the key is "base32"; iroh 1.x prints endpoint ids as 64 lowercase hex characters (the api regex at `apps/api/src/routes/link.ts:23` expects exactly that), so the comment is likely stale.
- **`SurfaceStore`** (`packages/platform/src/surfaces.ts`): whole-file JSON at `<data>/surfaces.json`; `list()`, `has(id)`, `byPeerKey(peerKey)`, `add`, `remove`, `noteAddresses(peerKey, addresses)`.
- **Self-pairing**: at first start `boot.ts:126-135` adds `{ id: 'local', label: 'This computer', createdAt }` with no `peerKey` and appends `surface.paired` to `<data>/authority.jsonl` (`AuthorityLog`, `authority.ts:30-41`; event union at lines 9-28 includes `surface.paired` and `surface.unpaired`).
- **Identity middleware** (`server.ts:224-245`): if the incoming socket carries `hsPrincipal` (set by the iroh bridge), that is the principal and no token is read. Otherwise the request must carry `authorization: Bearer <token>`; a match yields `{ kind: 'surface', id: 'local' }`; otherwise 401 unless the path is pre-auth (`GET /hello`, `/ui/*`, `/realm/:id`, `/app/:id/ui/*`; `server.ts:225-230`).
- **`GET /hello`** (`server.ts:247-260`): unauthenticated → `{ api: PLATFORM_API, instanceId }`; authenticated → `{ api, instanceId, identity, node, inference: 'ok'|'unreachable', sandbox, seq, catalogSeq, index, running }`. `PlatformHello` type at `contract/platform.ts:530-556`. `PLATFORM_API = 1` (`platform.ts:14`).
- **CORS** `origin: '*'` on the one Hono app (`server.ts:216`); the comment says the iroh listener answers no CORS headers, but both listeners share the same Hono app, so the header is emitted on iroh responses too (harmless: no browser sits on that channel).

### 2.3 The pairing flow as built (Slice 6, commits `1f6421c`, `779e00a`, `9606f88`, `ee96107`, `da14539`, all 2026-09-02)

**Routes** (`server.ts:713-753`):

| Route | Behaviour |
| --- | --- |
| `GET /surface` | `SurfaceRecord[]` from `surfaces.json`. |
| `GET /surface/pair` | `PendingPairing[]` — dials waiting on a fingerprint confirm: `{ pairingId, label, fingerprint }`. Not in the §6.3 table. |
| `POST /surface/pair/start { label? }` | 201 `{ pairingId, ticket }` where `ticket` is `JSON.stringify(IrohAddr)`; 409 `{ error: 'the remote listener is not bound' }` when the listener is off. |
| `POST /surface/pair/confirm { pairingId, accept }` | Returns `PairVerdict { ok, surfaceId? }`; bumps `catalogSeq`. |
| `DELETE /surface/:id` | 400 for `local`; 404 if unknown; else removes from `surfaces.json`, appends `surface.unpaired`, bumps `catalogSeq`, answers `{ unpaired: true }`. |

**`PairingBroker`** (`packages/platform/src/pairing.ts`):

- `PAIR_TTL_MS = 5 * 60_000` (line 19). `start(label?)` returns `null` when `addr()` is null (listener off), else `{ pairingId: randomUUID(), ticket: IrohAddr }` and schedules `expire` (lines 59-71). The default label is `'A paired device'`.
- `present({ peerKey, pairingId?, label? })` is called by the listener's `onPair`; it records `peerKey`, `fingerprint = fingerprintOf(peerKey)`, overwrites the label with the dialer's label if given, emits `{ type: 'surface/pairing' }`, and parks a promise until `confirm` (lines 75-85).
- `confirm(pairingId, accept)` writes `{ id: randomUUID(), label, createdAt, peerKey }` to `surfaces.json`, appends `surface.paired` with `{ surface: id }`, emits `surface/pairing`, and resolves the dialer's promise with `{ ok: true, surfaceId }` (lines 89-109).
- `fingerprintOf(peerKey)` = the first 12 alphanumerics of the key, lowercased, as `xxxx-xxxx-xxxx` (lines 47-50).
- The ticket is the platform's `IrohAddr { id, relayUrl, directAddresses }` (`iroh.ts:30-34`) — it carries direct addresses (LAN pairing with no internet, per §4.2). It is **not** single-use in itself: any number of dials may present against one `pairingId` within the TTL; the human confirm is the gate, and `confirm` deletes the entry.

**Wire shape of a pairing dial** (`packages/platform/host/iroh-endpoint.cjs:160-185`; exercised by `C:\Users\Bebob\hs-verify\slice6\pairing-test.mjs:52-64`):

1. The surface dials ALPN `hearthscale-pair/1` (the ungated pairing ALPN, `iroh-endpoint.cjs:41`) with its own ed25519 key.
2. It opens one bi-stream and writes one JSON object `{ "pairingId": "<uuid>", "label": "<text>" }` (read with `readToEnd(4096)`).
3. The worker posts `{ t: 'pair', pairId, peerKey, pairingId, label }` to the main thread; `IrohListener.onMessage` calls `options.onPair` → `PairingBroker.present` (`iroh.ts:119-128`).
4. After the human confirms, the worker writes back the `PairVerdict` JSON and closes the connection 500 ms later.
5. The surface then dials the main ALPN `hearthscale/1`; the worker posts `{ t: 'conn', connId, peerKey }`; the main thread answers `allow` when `surfaceFor(peerKey)` resolves (`iroh.ts:113-117`; `boot.ts:394-397` maps a `peerKey` to `{ kind: 'surface', id: surface.id }`). An unknown key gets `connection.close(0n, 'unpaired')` (`iroh-endpoint.cjs:142-145`).

**Who confirms today**: only the CLI. `hearthscale pair [label]` (`apps/hearthp/src/cli.ts:391-441`) calls `/surface/pair/start`, prints the ticket text, polls `GET /surface/pair` for the matching `pairingId`, shows `label` and `fingerprint`, asks `[y/N]` in the terminal, and posts `/surface/pair/confirm`. `hearthscale unpair <id>` (`cli.ts:444-458`) calls `DELETE /surface/:id`. There is no QR rendering anywhere, and the desktop renderer has no Devices or Account page (`apps/desktop/src/renderer/src/shell/settings/pages/` holds `App, Appearance, Connectors, General, Keybindings, Permissions, Providers, Schedules` only; no renderer file references `/surface` or `surface/pairing`).

### 2.4 The iroh transport

- **`IrohListener`** (`packages/platform/src/iroh.ts:69-193`): spawns `host/iroh-endpoint.cjs` in a `worker_threads` Worker with `workerData { secretKey, irohFrom }`. Messages up: `ready | conn | pair | open | data | end | closed | fatal` (`iroh.ts:36-44`). Each accepted bi-stream becomes a `TaggedDuplex` with `hsPrincipal` set, injected by `server.emit('connection', duplex)` (`iroh.ts:158-183`). `address()` resolves the bound `IrohAddr`. `close()` posts `stop` and terminates the worker.
- **The worker** (`iroh-endpoint.cjs`): `ALPN = 'hearthscale/1'`, `PAIR_ALPN = 'hearthscale-pair/1'`, `DIAL_ALPN = workerData.dialAlpn ?? 'hearthscale/1'`, `FRAME = 64 KB` (lines 38-45). Uses `iroh.presetN0(builder)` (n0's public relays and DNS discovery), `builder.alpns([ALPN, PAIR_ALPN])`, `endpoint.online()` before reporting `ready` (lines 60-75).
- **`IrohDialer`** (`iroh.ts:220-311`): the desktop's loopback proxy. `workerData { mode: 'dial', secretKey, dialAlpn? }`; on `ready` it posts `{ t: 'dial', addr }`; `listen()` binds `127.0.0.1:0` and returns `http://127.0.0.1:<port>`; each TCP socket is one outbound bi-stream (`bridge`, lines 288-299). The dial-failure text is the canon card text: "the platform is not reachable on this network; open it on the platform machine and pair again" (line 260). A request through the proxy carries **no** Authorization header and still arrives as the paired surface (`C:\Users\Bebob\hs-verify\slice6\proxy-test.mjs:52-59`).
- **Boot wiring** (`boot.ts:383-404`): the listener is created only when `options.iroh !== false`; `irohAddr` is `null` if binding fails (a warning, not a boot failure).
- **Every launcher passes `iroh: false`**: `apps/desktop/src/main/index.ts:73`, `packages/platform/dev/serve.ts:26`, `apps/hearthp/src/cli.ts:135`. The desktop does not depend on `@number0/iroh` and does not pass `irohWorkerPath`; `electron.vite.config.ts:19` externalizes only `@napi-rs/keyring` and `@anthropic-ai/sandbox-runtime`. `C:\Users\Bebob\hs-verify\slice6\DEFERRED.md` item 3 lists the exact desktop wiring still needed.
- **Verified on one machine over real iroh** (per `DEFERRED.md` and the three test scripts under `hs-verify\slice6`): accept → peer-key gate → Duplex bridge → response; pairing accepted and refused; the loopback proxy. **Not verified**: anything across two machines, LAN-offline reconnect, the remote engine.

### 2.5 How `hearthp` finds `hearthd` today

- **Loopback, by well-known port.** `LOOPBACK_PORT = 7283` (`packages/contract/src/index.ts:13`; mirrored `apps/inference/hearthd/src/contract.rs:10`). `LoopbackProvider` defaults `baseUrl = http://127.0.0.1:7283` (`packages/platform/src/inference.ts:31`). Handshake: `POST /hello { contractVersion: '0.1.0' }` → `HelloResponse { contractVersion, outdated? }` (`inference.ts:36-46`; `CONTRACT_VERSION` at `contract/index.ts:9`). Models come from `GET /control/bundle` → `TierBundle`; the chat model is `role === 'chat'`, the summary model `role === 'utility'` (`inference.ts:169-194`). `InferencePlane.probe()` runs once at boot; unreachable is a state, not a boot failure.
- **`providerId = 'hearthd:loopback'`** is a readonly constant (`inference.ts:156`) and is what every `assistant` entry records as `inference` (§5.2).
- **Remote engine seam** (`boot.ts:159-189`): if `<data>/inference.json` parses as `{ remote: { endpointId, relayUrl?, directAddresses?, alpn? } }`, boot builds an `IrohDialer` with the machine's `iroh-secret`, dials, and hands the proxy URL to `LoopbackProvider`. Nothing writes this file; no route reads or edits it. `DEFERRED.md` item 1 documents the by-hand recipe and warns that `alpn` must be `hearthd`'s (`hearthscale/contract/0`, `contract.rs:13`), not the worker's default `hearthscale/1`.
- **Relay routes** (`server.ts:282-320`): `GET /inference/:what` maps `health → /control/health`, `models → /control/bundle`, `usage → /control/usage`; `GET /v1/models` and `POST /v1/chat/completions` pass through. On fetch failure: 503 `{ error: 'inference-unreachable' }`.
- **Idle deadline**: 60 s without a chunk aborts a model stream with "the inference machine stopped responding" (`inference.ts:26-28, 80-101`).

### 2.6 The `hearthd` side (Rust, `apps/inference/hearthd/src`)

- **Identity**: `device.key` — 32 raw bytes at `%LOCALAPPDATA%\Hearthscale\inference\device.key` (`paths.rs:33-35`), created on first run by `iroh_srv::secret_key()` (`iroh_srv.rs:19-35`). A separate `client.key` exists for the binary's own dial subcommands (`paths.rs:39-41`). **Neither is in the OS keychain.** The public half is "the device's identity everywhere: grants, pairing, the directory service" (`iroh_srv.rs:17-18`). `AppState.endpoint_id` and `AppState.key` (`state.rs:52, 62`).
- **Listeners** (`daemon.rs:28-55`): the contract router on `127.0.0.1:7283` plus `local_router` merged and a permissive CORS layer; the same contract router on iroh via `iroh_srv::serve`. iroh endpoint: preset N0, `iroh-mdns-address-lookup` 0.4 for LAN discovery with no internet, ALPN `hearthscale/contract/0` (`iroh_srv.rs:40-48`; `Cargo.toml:26-27`).
- **Grants** (`grants.rs`): `grants.json` under the inference data dir — a flat list of endpoint ids; `is_granted`, `add`, `remove`. At connect, `serve_connection` checks `is_granted(remote)`; if not, `ask_consent` sends a `ConsentRequest { peer, reply }` over the `ConsentTx` channel and waits up to 120 s; approval writes the standing grant before the connection proceeds (`iroh_srv.rs:77-137`). With no consent channel (headless `hearthd run`), an ungranted peer is refused outright.
- **The consent UI**: the Tauri shell turns each request into a native `rfd` yes/no dialog: "A device asks to use this computer's models.\n\nDevice key:\n{peer}\n\nAllow it? This creates a standing grant you can revoke." (`apps/inference/shell/src/main.rs:105-124`). The tray has "Copy endpoint id" (`main.rs:195-196`).
- **Local-only management routes** (`server.rs:36-52`, never over iroh): `/local/host`, `/local/appearance`, `/local/plugins*`, `/local/grants`, `/local/revoke`, `/local/peers`, `/local/quit`, `/local/account`, `/local/link`, `/local/unlink`, `/local/directory`. `/control/endpoint` → `{ endpointId }` is on the shared router (`server.rs:25, 190-192`).
- **Connected peers**: `state.peers` (endpoint id → connect time) is inserted on connect and removed on disconnect (`iroh_srv.rs:94, 105`) and shown by the dashboard — this is `hearthd`'s equivalent of the "visible mark while attached".
- **CLI** (`main.rs`): `hearthd run | id [--client] | grant <id> | revoke <id> | grants | hello [--node <id>] | chat [--node <id>] ...`. `client.rs:26-32` dials **by endpoint id alone** (`endpoint.connect(id, IROH_ALPN)`), relying on n0 DNS discovery and mDNS — no relay URL or direct addresses are needed on the Rust side.

### 2.7 The account and directory as built

**Cloud half — `apps/api` (Express) + `packages/db` (Drizzle/Postgres)**

- Auth: Better Auth, Google only, fail-soft when env is incomplete (`apps/api/src/auth/auth.ts`; `config.ts:40-44, 70-74`). Session cookie scoped to `SITE_DOMAIN` apex. `resolveUserId(req)` (`auth/session.ts`).
- `linkRouter` (`apps/api/src/routes/link.ts`):
  - `POST /api/link/start { endpointId (64 hex), name (≤64), codeChallenge (64 hex) }` → `{ ok, linkId (16 B base64url), nonce (32 B base64url), expiresInSeconds: 600 }`. Rate limit 10 per IP per minute (lines 45-57). Pending links live **in process memory** (lines 34-36).
  - `GET /api/link/:id` — the api-served approval page (inline HTML/CSS with the brand mark; lines 100-133, `page()` at 215-237). Signed-out → "Sign in first ... Sign in to your Hearthscale account in this browser, then open this link again from the app." with a button to `/`. Signed-in → "Link this device? **{name}** asks to join your account's device list. Its key fingerprint is `{first8}…{last8}`. Linking only makes it visible to your devices — connecting still asks for approval on the device itself." with a POST form to `/api/link/:id/approve`.
  - `POST /api/link/:id/approve` — sets `approvedBy = userId`.
  - `POST /api/link/complete { linkId, codeVerifier, signature }` — `{ status: 'pending' }` until approved; then checks `sha256(codeVerifier) == codeChallenge` (timing-safe) and an ed25519 signature over `hearthscale-link:{linkId}:{nonce}` by the endpoint key; any failure burns the link (403). Success mints a 32-byte base64url `deviceToken`, stores `sha256(token)`, upserts by `endpointId` (re-link rotates the token and moves the row to the approver), answers `{ status: 'linked', deviceToken }` (lines 149-205).
- `directoryRouter` (`routes/directory.ts`): `GET /api/directory/devices` (bearer device token → `{ devices: [{ endpointId, name, self }] }` for the same `userId`, revoked rows excluded); `DELETE /api/directory/device` (revokes the caller's own row, 204).
- `linkedDevice` table (`packages/db/src/schema.ts:97-118`): `id, userId (FK user, cascade), endpointId (unique), name, tokenHash (unique), revokedAt, createdAt`. **No `kind` column.** No `lastSeenAt` (by design).
- Downloads are session-gated (`routes/downloads.ts:19-44`); the landing's Download button sends a signed-out visitor to `appHomeHref()` = `https://app.hearthscale.com/` (`apps/landing/src/download.ts:30-35`; `surface.ts:1, 46-48`) — the deleted web app.
- Admin routes exist (`routes/admin.ts`, `auth/admin.ts`) — accounts and roles only; the operator-console question is open (§14).
- Infra: one Caddy `:80` → `localhost:3001` behind a Cloudflare Tunnel (`infra/caddy/Caddyfile`); the api and the site are one origin. `AGENTS.md` "What is currently red": the api's static-dist path looks for a folder that no longer exists, and the landing still links to `app.hearthscale.com`.

**Device half — only in `hearthd` today**

- `apps/inference/hearthd/src/link.rs`: `api_base()` = `HEARTHSCALE_API` or **`https://app.hearthscale.com`** (line 14); the token is a plain JSON file `device-token.json` `{ token, apiBase }` in the inference data dir (lines 17-34); `link()` posts `start`, opens `{base}/api/link/{linkId}` with `open::that`, signs the nonce with the device key, polls `complete` every 2 s up to 300 times (lines 53-119); `directory()` forgets the token on 401 (lines 123-137); `unlink()` deletes the row then the file (lines 139-148); `name = COMPUTERNAME | HOSTNAME | "This device"`.
- `hearthd` local routes `/local/account` → `{ linked, linking: url|null }`, `/local/link` (starts the flow, returns the approval URL within 15 s or 502), `/local/unlink`, `/local/directory` (`server.rs:493-549`; `AppState.linking` at `state.rs:64`).
- Dashboard UI (`apps/inference/shell/ui/src/App.tsx:496-545`): "Sign in & link" → "Waiting for approval in your browser…" → "Linked to your account" + Unlink + a list of the account's other devices. The help modal says: "A Hearthscale account will pair your devices automatically — everything here works without one." (line 486).
- The inference README (`apps/inference/README.md`) records "the linking flow against a local api and Postgres" as verified on real hardware.

**Platform half — not built**

- No `/account/*` route in `server.ts`; no Account card in the desktop; no `core:`-prefixed keychain account; no `kind` on the directory; no linking client in TypeScript.

### 2.8 The desktop's connection bootstrap

- `connectPlatform()` (`apps/desktop/src/main/index.ts:49-80`): `readDiscovery(dataRoot)` → `GET /hello` → require `hello.instanceId === discovery.instanceId && hello.api === PLATFORM_API` → `KeychainSecretStore(dataRoot).get('token')` → attach (`close` is a no-op). Otherwise `startPlatform({ secrets, appHostPath, bundledAppsDir, uiDir, dev, iroh: false })` in-process and own it.
- `ipcMain.on('hs:conn')` returns `{ url, token }` synchronously (`index.ts:128-130`); the preload does `ipcRenderer.sendSync('hs:conn')` (`apps/desktop/src/preload/index.ts:25`) and exposes `window.hearthscale.{ harnessUrl, token }`; the renderer's `api.ts:25-35` sends `authorization: Bearer <token>` on every call and reconnects the SSE stream from `lastSeq`.
- The desktop is therefore always the `local` surface. It has **no surface key of its own**. When it drives a remote platform it will need one (the proxy test mints `iroh.SecretKey.generate()` and passes the hex to `IrohDialer`); no keychain account or service name for a client-side key is defined anywhere, and no canon sentence decides it.
- The CLI finds the daemon the same way (`apps/hearthp/src/cli.ts:41-59`): discovery file → `/hello` instance check → keychain token for the real root, `'dev'` for the scratch root.

---

## 3. What the directory service is planned to be

From §11 and §13, the directory is: an account (Better Auth, Google) → a list of the account's devices, each an iroh public key with a name and a `kind` (`platform` or `inference`). It is discovery only. It is optional. It never grants: a second desktop still pairs by ticket + fingerprint on the platform machine (§4.2), and `hearthp` as a requester of a remote `hearthd` is still approved on `hearthd`'s machine through `hearthd`'s consent knock (§10). The linking client moves from `hearthd/link.rs` into `hearthp`; the platform gains `GET /account`, `POST /account/link`, `POST /account/unlink`, `GET /account/directory` (§6.3); the device token moves to the keychain under `core:`; the api's approval page becomes permanent and branded; `lastSeenAt` is dropped. It must get a slice, a line in the release script ("link this computer to an account → the approval page, then the device listed in `GET /account/directory`; unlink → gone from both", §13), and a domain decision (§14).

---

## 4. What an account login would add or replace

The scenario given: system-browser OAuth, then the desktop is authenticated; then `hearthd` and `hearthp` discover each other through the account, with no manual iroh addresses.

### 4.1 How canon already shapes it

- **The device links, not the user session.** §11 binds linking to the device key (`hearthp`'s iroh public key), poll-based and loopback-free. The browser sign-in is the *approval* step, not a login the desktop holds. The desktop shows the Account card and drives `/account/*` on `hearthp`; it never holds an account token itself. "Desktop is authenticated" therefore means "the platform this desktop drives is linked".
- **The account removes address copying, never the trust act.** §4.2: "Possession of the listing grants nothing; the ticket still pairs." §11: "pairing (§4.2) and `hearthd`'s grants still gate every connection." A plan that makes "same account" equal "paired" contradicts rule 3, §4.2, §4.6 adversary 2 and §11 — that is a canon change, not a code change.
- **Same machine never touches the directory** (§1 offline guarantee). Loopback discovery stays the port file and `127.0.0.1:7283`.
- **A machine has two identities** (§11): the `hearthp` key (keychain `iroh-secret`) and the `hearthd` key (`device.key` file). Both link; the row carries `kind`.

### 4.2 Minimum set of pieces for the owner's account scope

**A. `hearthp` — the linking client and the `/account/*` group** (`packages/platform/src/server.ts`, new `account.ts`)

1. `GET /account` → `{ linked: boolean, linking: string | null (approval URL), account?: { name } }`.
2. `POST /account/link` → runs §11's flow with `ensureIrohSecret()` (so a platform with `iroh: false` still has a key to link), `kind: 'platform'`, name = hostname; returns the approval URL so the surface can open it; polls `complete` in the background; on `linked` stores the token in the keychain as `core:device-token` (plus the api base) and appends an authority line. `AuthorityEvent` (`authority.ts:9-28`) has no `account.linked` / `account.unlinked` today; §4.3's list of authority acts does not name linking either — decide whether linking is an authority act (it grants nothing) or only a log line.
3. `POST /account/unlink` → `DELETE /api/directory/device`, delete the keychain item.
4. `GET /account/directory` → the account's other devices with `kind`, `self` excluded or marked.
5. The api base URL: a constant in the platform, decided with the domain (§14); `HEARTHSCALE_API` override for verification.

**B. `apps/api` + `packages/db`**

1. `linkedDevice.kind: 'platform' | 'inference'`; `POST /api/link/start` accepts `kind`; `GET /api/directory/devices` returns it. (A migration, not an `ALTER` path in the platform — the api's Postgres is allowed migrations.)
2. Something that returns the account's display name for the Account card (§11: "linked (account name, ...)"). No route does today; `GET /api/directory/devices` returns devices only. Either extend that response or add `GET /api/directory/me`.
3. A sign-in page on the live origin. The approval page's signed-out branch links to `/`, which is the marketing site; the Better Auth client exists on the landing (`apps/landing/src/app/auth-client.ts`) but the sign-in destination is the deleted `app.hearthscale.com`. §11 says the approval page is "permanent and styled from the brand assets"; a sign-in step must exist beside it.
4. Persist pending links (or accept that a restart mid-flow means "start again", as `link.ts:34-36` states). Single api process today.

**C. Desktop**

1. An Account card in settings (unlinked: "Sign in and link"; linked: name, other computers, Unlink) over `/account/*`; open the approval URL with `shell.openExternal` (the desktop already opens connector OAuth in the system browser via `hs:connector-login`, `main/index.ts:390`).
2. A Devices page: `POST /surface/pair/start` + ticket text + QR, the pending fingerprint from `GET /surface/pair` on `surface/pairing`, confirm/refuse, the surface list with revoke — `DEFERRED.md` item 3.
3. The platform picker: local, or a paired remote from "your computers" (the directory) or from a pasted ticket; the remote path runs `IrohDialer` in the main process and sets the renderer's `harnessUrl` to the proxy URL. This needs a **desktop surface key** and a decision on where it lives (keychain under the client's own service name is the obvious shape; not decided).
4. Desktop wiring for iroh: `iroh: true`, `irohWorkerPath` from `@hearthscale/platform/host/iroh-endpoint.cjs?asset`, `@number0/iroh` added and externalized (`DEFERRED.md` item 3).

**D. `hearthp` → `hearthd` through the account**

1. Read the directory, filter `kind === 'inference'`, present "your computers" beside the local engine (§10: "the choice is a click").
2. On pick, write `<data>/inference.json` `{ remote: { endpointId, alpn: 'hearthscale/contract/0' } }` (or replace the file with a route + a keychain-free JSON the platform owns) and reconnect the `InferencePlane` without a restart (today it is built once at boot, `boot.ts:191-194`).
3. `hearthd` still shows its consent dialog on the inference machine and writes a standing grant; the directory changes nothing there. `hearthd`'s dial-by-id works on the Rust side (`client.rs:32`); on the Node side the dialer builds `EndpointAddr(id, relayUrl ?? null, [])` (`iroh-endpoint.cjs:96-101`) — whether the N-API binding resolves an id with no relay and no direct addresses through n0 discovery is unverified.
4. `providerId` must become a real resolved id (for example `hearthd:<endpointId>`) so the per-turn `inference` disclosure (§5.2) is true.

**E. `hearthd` — link as `kind: 'inference'`**

1. Keep or rewrite `link.rs` to send `kind`, and fix `api_base()`. Whether `hearthd` keeps its own linking UI (dashboard) or the platform links both identities is not decided by canon; §11 says the linking client moves into `hearthp` and the directory lists `hearthd` endpoints "for inference pairing", which implies `hearthd` still links itself on a machine with no `hearthp`.
2. The device token's storage on the `hearthd` side (`device-token.json`) and `device.key` as a plain file are outside §3.2's keychain rule, which names `hearthp` only. Decide.

### 4.3 What would be *replaced* if the owner wanted "account = pairing"

Nothing in the code prevents it, but every sentence in §1.1, §1.5, §1.6 and §1.10 above forbids it. The pairing broker, the fingerprint confirm, `surfaces.json` as the only authority store, and `hearthd`'s consent knock would all have to be re-decided in `PLATFORM.md` first. This digest lists it only so the plan says no explicitly.

---

## 5. Findings

Bugs, gaps, inconsistencies and dead code found while mapping. File:line as of HEAD `f7fbde2`.

1. **ALPN and versioning differ from §6.2.** The worker advertises `hearthscale/1` and `hearthscale-pair/1` (`packages/platform/host/iroh-endpoint.cjs:38-41`); canon says `hearthscale/platform/1` plus acceptance of `hearthscale/platform/*` with a both-majors message. No code reads a `Hearthscale-Api` header or answers 426 (grep over `packages/platform/src` and `apps/desktop/src`: no hits). A remote client on another major today fails as "unpaired", the exact failure §15 rule 1 forbids.
2. **Pre-auth `GET /hello` omits `endpointId`.** §6.2 says `{ api, instanceId, endpointId }`; `server.ts:249` answers `{ api, instanceId }`. The discovery file carries `endpointId` only when the listener bound (`boot.ts:411`).
3. **`DELETE /surface/:id` does not close the live connection.** `server.ts:742-753` removes the record and logs; `IrohListener` has no method to drop a connection by surface, and `connPrincipals` is never cleared (`iroh.ts:74, 113-117`). §4.2 and §4.6 "Kill switches" require an immediate close. The route's comment also claims "the last remote surface stays if it is the only one that can answer a headless install's asks", but no such check exists — the comment contradicts its code (§15 rule 20).
4. **No attached-surface indicator.** Nothing records which remote surfaces are connected right now, and `GET /hello` does not report it; the "visible mark in the tray or status bar naming the surface" (§4.2, §4.6 adversary 3) has no data source. `hearthd` has the equivalent (`state.peers`, `/local/peers`); `hearthp` does not.
5. **`SurfaceStore.noteAddresses` is dead code**, and §4.2's "refreshes each surface's last known direct addresses on every successful connection" is unimplemented. `noteAddresses` (`surfaces.ts:50-55`) has no caller anywhere in `packages/`, `apps/` or `bundled/`; `lastAddresses` is written only through `PlatformHandle.pairSurface` (`boot.ts:428`), which only the proxy test calls. Rule 2 (no dead code) applies.
6. **No rate limit on unknown-peer dials** (§6.1 "Dials from unknown peer keys are rate-limited with backoff"). The worker closes with `'unpaired'` and accepts the next dial at once (`iroh-endpoint.cjs:142-145`).
7. **The remote-engine dial defaults to the wrong ALPN.** `DIAL_ALPN` falls back to `hearthscale/1` (`iroh-endpoint.cjs:44`); `hearthd` speaks `hearthscale/contract/0` (`contract.rs:13`). An `inference.json` without `alpn` cannot connect. Already flagged in `DEFERRED.md` item 1.
8. **`providerId` is a constant `'hearthd:loopback'`** (`inference.ts:156`) even when the engine is a remote `hearthd` via `inference.json`. The per-turn `inference` disclosure (§5.2, §10 "Where a turn's inference runs is known before it runs") would be false for a remote engine.
9. **`GET /inference/usage` relays to `/control/usage`, which `hearthd` does not serve** (`server.ts:302-305`; `hearthd/src/server.rs:18-33` has no `usage` route). It always answers `hearthd`'s 404.
10. **The linking client points at the deleted web app.** `link.rs:14` defaults to `https://app.hearthscale.com`; `apps/landing/src/surface.ts:1-2, 46-53` still exports `app.` and `admin.` production origins; `download.ts:33` sends signed-out visitors there; the api approval page's signed-out button goes to `/` where no sign-in UI exists. There is no working sign-in page on any live origin (`AGENTS.md` "What is currently red").
11. **Device token and device key in plain files on the `hearthd` side.** `device-token.json` (`link.rs:17-19`) — §11 says the keychain under `core:`. `device.key` (`paths.rs:33-35`) is raw bytes on disk; §3.2's keychain rule names `hearthp` only, so this is a gap in canon as much as in code.
12. **`linkedDevice` has no `kind`**, and `POST /api/link/start` accepts none (`schema.ts:97-118`; `link.ts:78-97`). §11 requires it once `hearthp` links.
13. **False capability claim in shipped copy.** The inference dashboard says "A Hearthscale account will pair your devices automatically — everything here works without one." (`apps/inference/shell/ui/src/App.tsx:486`). §11 and §4.2 say the directory grants nothing and pairing still requires the confirm on the device. §15 rule 22 applies.
14. **Pending links are in-process memory** on the api (`link.ts:34-36`): one process, lost on restart; `start` throttle is per-IP in memory too. Acceptable for one Lightsail container; a second replica or a deploy mid-flow breaks in-flight links.
15. **`GET /surface/pair` is missing from the §6.3 route table** (docs drift; the route exists at `server.ts:718`).
16. **The dialer controls the recorded label.** `PairingBroker.present` overwrites the label with the peer's string (`pairing.ts:80`); it lands in `surfaces.json` and `authority.jsonl` as "the label the user saw". The CLI shows it before confirm, so §4.3 holds, but a UI must render it as untrusted text (§4.4 "Prose an app or a connector wrote is rendered as quoted untrusted text").
17. **`hearthd` revocation is checked at connect only.** `local_revoke` removes the id from `grants.json` (`server.rs:470-475`); `serve_connection` checks the grant once (`iroh_srv.rs:84`). The inference README claims "grant revocation closing the connection" was verified; the code path that closes a live connection is not visible in `hearthd/src`. Reconcile before the plan promises it.
18. **The `SurfaceRecord.peerKey` comment says "base32"** (`contract/platform.ts:63-64`); iroh 1.x prints ids as 64 hex characters and the api validates hex (`link.ts:23`). Likely a stale comment (§15 rule 20).
19. **The SSE stream sends no `hello` frame** (§6.4) — noted in `DEFERRED.md`; the desktop tracks `lastSeq` from entry frames and does not need it.
20. **The pairing ticket is not "single-use" in itself.** One `pairingId` accepts any number of `present` calls within five minutes (`pairing.ts:75-85`); each replaces the previous `peerKey` and `resolve` (the earlier dialer's promise is never settled, so it waits until the TTL). The human confirm is the gate, and `confirm` deletes the entry, so the security claim holds, but a second dial can silently displace the first.

---

## 6. Questions the plan must answer

Decisions that are open in canon and code (not derivable from either):

1. **Where does the api live, and what is its base URL constant in `hearthp`?** §14: "The domain: registry lock and CAA, one decision for the api and the OAuth client document." `link.rs` today points at a dead origin.
2. **Is an account linked per machine or per program?** §11 says both `hearthp` and `hearthd` endpoints are listed and "the linking client moves from `hearthd/link.rs` into `hearthp`". Does `hearthp` link both identities on a machine that has both, does `hearthd` keep its own dashboard link for a headless GPU box, or both? Who shows the Account card on a machine with only the server app?
3. **Where does the desktop's own surface key live** (for driving a remote platform), under which keychain service name, and is it minted at install or at first remote pairing? Canon is silent.
4. **Does the account also carry the account's display name to the device?** §11's Account card shows "account name"; no api route returns it. Which route, and is the name stored or fetched live?
5. **Should `hearthd`'s `device.key` and device token move to the OS keychain**, mirroring §3.2 for `hearthp`, or is a file acceptable for the inference plane? Canon names `hearthp` only.
6. **Relay hosting** (§14): n0's public relays or self-hosted. This decides what a "not reachable" card can promise and whether the directory should also carry relay URLs.
7. **Is linking an authority act?** It grants nothing (§11), yet it changes what other devices can see. Should `authority.jsonl` gain `account.linked` / `account.unlinked`, or is the platform log enough?
8. **Sign-in surface.** With the web app deleted, where does a new user sign in with Google before approving a link — a page on the api origin, on the landing, or the approval page itself starting the OAuth flow? Who designs it (the installer/onboarding design pass is blocked on a human, §14)?
9. **Onboarding order.** §3.5 lists first-run steps (data root, sandbox step, self-pairing, model bundle, chat enable card). Is "Sign in and link" offered in onboarding at all, or only in settings? §1 says linking is optional; the default must not look required.
10. **The operator console** (§14): keep `/admin` accounts-and-roles only, or remove it before launch.
11. **Paid plans, pricing, legal** (§1, §14): the directory is the only hosted per-account state. If a paid edition ever gates anything, the gate would sit here. Every number and the legal terms are open and must not be assumed; the plan should state that the owner's account scope for launch is discovery only.
12. **Should the pairing ticket be truly single-use** (one dial consumes it) as §4.2 states, or is "one confirm consumes it" the intended reading? Finding 20 shows the current behaviour.

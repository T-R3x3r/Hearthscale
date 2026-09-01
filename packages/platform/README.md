# @hearthscale/platform — identity, consent, the session API

The platform (`docs/PLATFORM.md` §12): everything between the engine and a
surface. It becomes the `hearthp` daemon's body; today the desktop's main
process hosts it in-process, and `dev/serve.ts` runs it headless.

## What it holds

| File               | Holds                                                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `src/boot.ts`      | the §3.2 start sequence: data root, lock, keychain token, stores, self-pairing, listener, `hearthp.json`; `readDiscovery` for clients   |
| `src/server.ts`    | the Hono session API on loopback: pre-auth `/hello`, sessions, asks, grants, trust, surfaces, plugins, confined `/fs/*`, the SSE stream |
| `src/consent.ts`   | the consent broker: the §4.4 decision ladder, asks with deadlines, the per-session `ToolGate`                                           |
| `src/grants.ts`    | durable grants (`grants.json`), scoped to the holding principal                                                                         |
| `src/trust.ts`     | the skip (`trust.json`), per app and global                                                                                             |
| `src/surfaces.ts`  | paired surfaces (`surfaces.json`); the local desktop self-pairs at first start                                                          |
| `src/authority.ts` | the append-only authority log (`authority.jsonl`)                                                                                       |
| `src/deny-read.ts` | the enumerated deny-read set: credentials, key stores, browser profiles, the data root                                                  |
| `src/lock.ts`      | the data-root lock: an exclusive SQLite handle the OS releases on death — never a pid in a file                                         |
| `src/secrets.ts`   | the `SecretStore` seam: the OS keychain (`@napi-rs/keyring`), and a fixed-token store for the dev runner                                |
| `src/inference.ts` | `LoopbackProvider` and `InferencePlane`: models resolved lazily, so an unreachable `hearthd` is a state, not a boot failure             |
| `src/plugins.ts`   | the in-process plugin host (replaced by one forked host per app in Slice 3)                                                             |
| `src/mcp.ts`       | local MCP servers from `mcp.json`, all tools outbound (replaced by the connector supervisor in Slice 4)                                 |
| `src/chat.ts`      | the built-in chat agent (becomes `bundled/chat` in Slice 3)                                                                             |
| `src/storage.ts`   | the free-space floor: below 500 MB new turns refuse while reads keep working                                                            |
| `dev/serve.ts`     | the dev runner: a scratch data root under the OS temp path, port 7301, token `dev`                                                      |
| `dev/fsck.ts`      | `pnpm fsck`: read-only checks over every log and the index; becomes `hearthscale fsck` with the CLI (Slice 6)                           |

## Traps

- Start the dev runner twice on one root to see `data-root-busy`; that is the
  lock working, not a bug.
- The keychain service name carries the data root, so a scratch daemon and a
  real one keep separate tokens.
- The token is never in `hearthp.json`; a client reads it from the keychain
  and verifies `instanceId` on `GET /hello` before trusting the port.

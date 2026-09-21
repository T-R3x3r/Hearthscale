# @hearthscale/platform — identity, consent, the session API

The platform: everything between the engine and a surface. The desktop's
main process hosts it in-process, and `dev/serve.ts` runs it headless.

## What it holds

| File                | Holds                                                                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/boot.ts`       | the start sequence: data root, lock, keychain token, stores, self-pairing, listener, `hearthp.json`; `readDiscovery` for clients; the two-phase `close({ drainMs, onDraining })` — stop accepting, drain the running turns, tear down             |
| `src/server.ts`     | the Hono session API on loopback: the pre-auth GETs (`/hello`, realm and ui files), sessions, asks, grants, levels, surfaces, apps, confined `/fs/*`, the SSE stream                                                                              |
| `src/consent.ts`    | the consent broker: the decision ladder, asks with deadlines, the per-session `ToolGate`                                                                                                                                                          |
| `src/grants.ts`     | durable grants (`grants.json`), scoped to the holding principal                                                                                                                                                                                   |
| `src/levels.ts`     | the permission level (`levels.json`), per app over a global default                                                                                                                                                                               |
| `src/surfaces.ts`   | paired surfaces (`surfaces.json`); the local desktop self-pairs at first start                                                                                                                                                                    |
| `src/authority.ts`  | the append-only authority log (`authority.jsonl`)                                                                                                                                                                                                 |
| `src/deny-read.ts`  | the enumerated deny-read set: credentials, key stores, browser profiles, the data root                                                                                                                                                            |
| `src/lock.ts`       | the data-root lock: an exclusive SQLite handle the OS releases on death — never a pid in a file                                                                                                                                                   |
| `src/secrets.ts`    | the `SecretStore` seam: the OS keychain (`@napi-rs/keyring`), and a fixed-token store for the dev runner                                                                                                                                          |
| `src/inference.ts`  | `ProviderRegistry` and `HttpProvider`: `providers.json`, the merged catalogue of `<providerId>/<modelId>` cards, and the resolver, so an unreachable provider is a state, not a boot failure                                                      |
| `src/apps.ts`       | the app supervisor: the folder scan, enable/disable with consented facts, needs-review on a changed manifest, quarantine, dev-link, the inference slots' plans on their Server, and the app's own model calls                                     |
| `src/harness.ts`    | `admitTools`: the tool-definition budget measured against the turn's own card, the mandatory floor, and the walk that admits or drops a whole connector                                                                                           |
| `src/host-rpc.ts`   | the JSON-RPC pipe to a forked app host, with per-call timeouts                                                                                                                                                                                    |
| `host/app-host.cjs` | the forked host an app's backend runs in, behind the Node permission fence, with the SDK served by a require shim                                                                                                                                 |
| `src/logs.ts`       | the daemon's local log, `logs/YYYY-MM/YYYY-MM-DD.log`, tailed by `hearthscale logs`                                                                                                                                                               |
| `src/connectors.ts` | the connector supervisor: the registry, states with backoff, slot bindings, the pinned tool set and its pending cards, the tool wrapping                                                                                                          |
| `src/market.ts`     | the catalogue: the seed in `bundled/registry.json`, the conditional GET behind `GET /market` and `POST /market/refresh`, and `market.json` holding the copy in force with its `ETag` and the ids taken from it                                    |
| `src/oauth.ts`      | the validated OAuth relay: discovery, client identity, PKCE, the single-use `loginId`, keychain tokens refreshed at half-life, `safeFetch` host checks                                                                                            |
| `src/sandbox.ts`    | the core sandbox: the bundled provider behind one interface, the two-tier bash (quiet then the violation card then consented), the Windows elevated setup                                                                                         |
| `src/review/`       | the Auto level's review: `judge.ts` parses a command with tree-sitter-bash and matches a rule table that checks its own examples at boot, `reviewer.ts` runs one turn on the session's chat card that answers risk, authorisation and correctness |
| `src/storage.ts`    | the free-space floor: below 500 MB new turns refuse while reads keep working                                                                                                                                                                      |
| `src/vision.ts`     | the described image: which attachments become image parts, and the vision model reading one for a chat model that takes none, cached under `vision-cache/`                                                                                        |
| `dev/serve.ts`      | the dev runner: a scratch data root under the OS temp path, port 7301, token `dev`                                                                                                                                                                |

## Traps

- Start the dev runner twice on one root to see `data-root-busy`; that is the
  lock working, not a bug.
- The keychain service name carries the data root, so a scratch daemon and a
  real one keep separate tokens.
- The token is never in `hearthp.json`; a client reads it from the keychain
  and verifies `instanceId` on `GET /hello` before trusting the port.
- A bus subscriber is not an attached surface: two internal fan-outs subscribe
  at boot and never leave, so the broker reads `AttachedStreams`, which only
  `GET /event` writes, before it parks an ask.
- The judge loads `tree-sitter-bash`'s wasm grammar through `web-tree-sitter`;
  both stay external to the desktop bundle and unpacked from its asar, because
  each loads its wasm relative to its own module file.

App realm documents load the app stylesheet in `hs.base`, so the desktop's
selected theme layer can restyle it. The realm CSP permits local data font
faces used by installed font sets; theme loading still rejects network CSS.

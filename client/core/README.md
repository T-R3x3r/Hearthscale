# `hearth-core`

The device side of Hearthscale: what turns a Mac into a device in someone's
account. It pairs, detects hardware, downloads a model, supervises
`llama-server`, and holds an outbound socket to the broker.

The plan this implements is [`docs/mvp/04-macos-client.md`](../../docs/mvp/04-macos-client.md);
the wire format is [`docs/mvp/protocol.md`](../../docs/mvp/protocol.md).

This crate is all the logic. `client/macos` (the Tauri tray + onboarding shell)
does not exist yet and, when it does, should be a thin layer over this.

## Quick start

```sh
# 1. Toolchain (once)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# 2. The inference sidecar (once; ~11 MB, not committed)
./scripts/fetch-llama-server.sh

# 3. Look around without touching anything
cargo run --bin hearthd -- models
cargo run --bin hearthd -- status
```

Against the live broker:

```sh
cargo run --bin hearthd -- pair          # prints a code to enter at app.hearthscale.com/app/pair
cargo run --bin hearthd -- download      # ~9 GB for a 32 GB Mac; resumable
cargo run --bin hearthd -- run --engine-binary sidecar-bin/llama-server
```

`download` is worth doing separately: `run` fetches weights _before_ it opens
the socket, so a first run leaves the device invisible in the web app until the
whole model has arrived (`SHORTCUTS.md` §8.17).

Against a local one:

```sh
docker compose up -d                     # from the repo root
cargo run --bin hearthd -- --broker-url http://127.0.0.1:8080 --ephemeral pair
```

`--ephemeral` keeps credentials in memory instead of the Keychain, so a local
experiment cannot disturb a real pairing.

## Layout

| Module        | Responsibility                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `protocol`    | Serde mirror of `packages/protocol`, plus the never-panicking parser                                                                 |
| `hardware`    | `sysctl` probe → the `hardwareInfoSchema` shape `device.hello` carries                                                               |
| `catalog`     | The compiled-in model list and the RAM-tier recommendation                                                                           |
| `download`    | Resumable, checksum-verified weight fetching                                                                                         |
| `engine`      | `llama-server`: process supervision (`LlamaServer`) and SSE (`LlamaClient`)                                                          |
| `pairing`     | The HTTPS device-code exchange                                                                                                       |
| `link`        | The persistent broker socket: hello, heartbeats, reconnect, revocation                                                               |
| `storage`     | Device credentials, in the Keychain                                                                                                  |
| `daemon`      | The state machine that runs all of the above                                                                                         |
| `bin/hearthd` | Headless CLI over `daemon` (`pair`, `download`, `run`, `status`, `models`, `unpair`) — a dev and test surface, not a shipped product |

## Portability

The MVP ships on macOS only, but Windows and Linux clients are on the roadmap,
so **this crate is meant to stay cross-platform** — and it already is: **73 of
the 75 tests pass on Linux**, the two exceptions being `hardware::tests`, which
read real `sysctl` values. CI runs on `ubuntu-latest` for exactly that reason:
it covers almost everything and fails the moment a macOS-only dependency or an
unguarded platform API creeps in.

**CI does not build the macOS-gated code.** There is no macOS runner (dropped
2026-07-26 as not worth 10x billing yet), so anything inside
`#[cfg(target_os = "macos")]` — the `sysctl` module, the Keychain store — is
never compiled by CI. A type error there passes CI and breaks for whoever next
builds on a Mac. Tolerable while everyone working on this uses one; not once
someone develops on Linux or packaging is automated. `client.yml` says how to
put the runner back.

Exactly two things are Apple-specific, and both sit behind traits so the rest of
the crate never sees them:

| Piece                    | Trait           | Non-macOS today       |
| ------------------------ | --------------- | --------------------- |
| `hardware::SysctlProbe`  | `HardwareProbe` | `UnsupportedPlatform` |
| `storage::KeychainStore` | `TokenStore`    | `UnsupportedPlatform` |

`security-framework` is declared under
`[target.'cfg(target_os = "macos")'.dependencies]`, so the crate builds
elsewhere. Porting is then a matter of implementing those two traits — a
`/proc/meminfo` + `/proc/cpuinfo` probe and a Secret Service or DPAPI store —
not of untangling platform assumptions from the protocol, downloader, engine
supervision or broker link. Keep it that way: if a new dependency is
macOS-only, scope it the same way, and the Linux job will tell you if you
forget.

## Known gaps

Read [`SHORTCUTS.md`](../../docs/mvp/SHORTCUTS.md) §8 before treating any of
this as production-ready. The three that will bite first:

- **§8.1** — a crashed `llama-server` is never restarted, and the device keeps
  reporting itself online while failing every request.
- **§8.2** — two daemons on one token replace each other forever, because close
  code `4000` is treated as transient.
- **§8.11** — none of this runs in CI, so the fixture contract below is only
  enforced when someone runs `cargo test` by hand.

## Two things that are easy to get wrong

**The protocol is not the source of truth here.** `packages/protocol` is; these
structs are a second, hand-written implementation of it. The two are held
together by `packages/protocol/fixtures/` — the Vitest suite asserts those files
still satisfy the Zod schemas, and `tests/fixtures.rs` round-trips the same
files through serde. After changing a schema:

```sh
UPDATE_FIXTURES=1 pnpm --filter @hearthscale/protocol test   # regenerate
cargo test --test fixtures                                   # see what it costs here
```

**The sidecar is a directory, not a binary.** `llama-server` links its dylibs
through `@rpath` with an `LC_RPATH` of `@loader_path`, so every `.dylib` must sit
beside the executable. Copying only `llama-server` into a bundle produces
something that dies at launch with a dyld error, and packaging has to sign each
dylib as well as the executable.

## Tests

```sh
cargo test          # 75 tests; the 8 that need a real engine or broker skip
```

Three suites need something extra and skip with a printed note otherwise:

```sh
# The real engine — needs the sidecar and any small .gguf
curl -L -o /tmp/tiny.gguf \
  https://huggingface.co/ggml-org/models/resolve/main/tinyllamas/stories15M-q4_0.gguf
HEARTH_TEST_MODEL=/tmp/tiny.gguf cargo test --test llama_server

# The real broker — pairs, connects, and checks that revocation is terminal
HEARTH_TEST_BROKER_URL=http://127.0.0.1:8080 \
HEARTH_TEST_INTERNAL_SECRET=$INTERNAL_API_SECRET \
HEARTH_TEST_USER_ID=<a user id that exists> \
  cargo test --test broker
```

To bring that broker up on the real store — which is what production runs, and
so the configuration worth testing against:

```sh
docker compose up -d postgres
psql "postgres://postgres:postgres@127.0.0.1:5433/hearthscale" -c \
  "insert into hearthscale.\"user\" (id, name, email, email_verified, created_at, updated_at)
   values ('<uuid>', 'Client test', 'client-test@example.com', true, now(), now());"

cd apps/broker && PORT=8099 NODE_ENV=development \
  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/hearthscale \
  BETTER_AUTH_SECRET=0123456789abcdef0123456789abcdef0123 \
  INTERNAL_API_SECRET=integration-test-secret-value node dist/main.js
```

`HEARTH_TEST_USER_ID` is that uuid — pairing writes a device row owned by it, so
without a real user the foreign key rejects it. Dropping `DATABASE_URL` falls
back to the in-memory store, which needs no seed but exercises `MemoryStore`
instead of `DrizzleStore`.

Note the pairing rate limit: `/pair/init` allows 10 per minute per IP, so
repeated runs of this suite will start failing at the `init` call. Wait a minute
rather than debugging the client.

A full inference round trip is not automated here: driving one needs a signed
Better Auth session on the broker's browser plane, which is `apps/web`'s
Playwright suite. The device half is covered by `tests/engine.rs` and
`tests/llama_server.rs`; the join is the manual demo loop in the plan.

## Environment

| Variable               | Default                                     |
| ---------------------- | ------------------------------------------- |
| `HEARTH_BROKER_URL`    | `https://broker.hearthscale.com`            |
| `HEARTH_APP_URL`       | `https://app.hearthscale.com`               |
| `HEARTH_DATA_DIR`      | `~/Library/Application Support/Hearthscale` |
| `HEARTH_ENGINE_BINARY` | `llama-server` next to the executable       |

Each has a matching `hearthd` flag, which wins.

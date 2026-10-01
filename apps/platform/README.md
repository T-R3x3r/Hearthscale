# platform — the Rust platform daemon

A Cargo workspace of its own. `hearthp` reads and writes the same data root
as the TypeScript daemon in `apps/hearthp`, file for file, and serves the
same session API for the parts it holds.

```
contract/    the wire types (serde + schemars): the session log's Entry
             union, the authority log, grants, levels, the attachment,
             /hello, the discovery file, the error shape, assets; `emit`
             writes their JSON Schema documents
ports/       the traits the crates reach the daemon through: the local log
store/       the JSONL session store and its SQLite index, the global
             sequence, the content-addressed assets, the data-root lock,
             atomic writes
authority/   the authority log, attachments and their tokens, grants,
             levels, principals and refusals, path containment, the OS
             keychain
models/      the model registry (providers.json, this device's Server, a
             paired Server dialled over iroh, Ollama and LM Studio found on
             their ports, OpenAI-compatible records), roles and app cards,
             the OpenAI v1 client, jobs, and the routes under /models
hearthp/     the binary: `serve` boots the data root and answers /hello,
             the attachments, the authority log, the grants, the event
             stream, /models and /shutdown
scripts/     the contract pipeline's Node half (its own npm package)
```

```
cargo build --release                        # target/release/hearthp(.exe)
cd scripts && npm install && npm run contract
```

`npm run contract` runs `emit` into `target/contract/`, writes a TypeScript
file beside each schema with json-schema-to-typescript, and type-checks
`compare.ts`, which pairs every generated type with the hand-written one in
`packages/contract`; it prints every difference and exits 1 on one. The
output stays in `target/`, uncommitted, because no package imports it.

The integration suite starts this binary in place of the bundle when
`HEARTHSCALE_HEARTHP` names it:

```
cd integration-tests
HEARTHSCALE_HEARTHP=../apps/platform/target/release/hearthp.exe node --experimental-transform-types --no-warnings --test tests/platform/00-smoke.test.ts
```

## Traps

- The keychain crates are the ones `@napi-rs/keyring` 2 links
  (keyring-core 1, windows-native-keyring-store 1.1), so a token one
  daemon writes is the token the other and the tests read: the Windows
  target is `<account>.<service>`.
- A session line is kept by the TypeScript rule (an object with a string
  `id` and a numeric `seq`) before it is read as a typed entry, and a line
  that passes and is no entry of this contract fails the read before the
  torn tail is cut, so a newer writer's line is never cut away.
- `rank` is a `JsNumber`: a whole value is written without a fraction, as
  JavaScript writes it.
- serde_json runs with `preserve_order`: an app's `data` and a tool's
  `structured` keep their key order through a read and a write.
- A replayed entry is sent as its file holds it, never parsed and written
  again.
- A transport failure of a provider reads in the words of Node's fetch
  (`connect ECONNREFUSED <ip>:<port>`, `getaddrinfo ENOTFOUND <host>`),
  because a row's message and the suite's assertions carry them.
- A paired Server is reached through a loopback proxy that pipes each
  socket through one iroh bi-stream, so the one HTTP client serves every
  provider. The dial waits until this machine's endpoint reaches its relay.

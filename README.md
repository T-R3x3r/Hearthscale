# Hearthscale

Local AI for people who know nothing about AI. One app; it works; nothing
leaves the machine unless the user made it so.

## State

`main` is a solo rebuild, on the real host since 2026-09-14 and not yet a
launch. The plan is [`docs/launch/`](docs/launch/), and its `NOT-BUILT.md` is
the register of what is still open; deferred ideas are in
[`docs/SOMEDAY.md`](docs/SOMEDAY.md); how to work here is in
[`AGENTS.md`](AGENTS.md).

What runs today: the Electron desktop app over the platform
(`@hearthscale/platform` hosted in its main process — identity, grants,
consent asks, the session API, chat with tools, MCP servers from a config
file, a plugin host — plus the in-app browser and file tree), the Rust
inference client `hearthd` (a llama.cpp supervisor serving the inference
contract over loopback and iroh, with a Tauri tray shell), the device
directory in `apps/api`, and the marketing site.

What it becomes: three programs — the desktop client, the `hearthp` platform
daemon that hosts apps and keeps every conversation, and `hearthd` — in two
downloads, any of which may run on a different machine.

## Layout

```
apps/desktop      the Electron client
apps/inference    the Rust inference client (its own Cargo workspace)
apps/api          the device directory, and the server behind the site
apps/landing      hearthscale.com
packages/ui       the design system
packages/contract the shared contracts: inference and the session API
packages/agent    the engine: loop, session store, compaction, core tools
packages/platform identity, consent, the session API, the boot sequence
packages/app-sdk  the app contract's published types
packages/db       the Postgres layer behind apps/api
examples/         reference plugins and theme
web/brand         brand assets
```

## Commands

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev
pnpm --filter @hearthscale/platform serve

cd apps/inference
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace
```

Personal use is free. Every price is open.

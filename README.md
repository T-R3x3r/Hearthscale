# Hearthscale

Local AI for people who know nothing about AI. One app; it works; nothing
leaves the machine unless the user made it so.

Three programs in two downloads, any of which may run on another machine:

- **The `hearthp` platform daemon** (`apps/hearthp`): every conversation,
  every app in its own environment, the permission levels and their cards,
  the capability bus between apps, connectors, the Marketplace, views, and
  the session API every surface speaks. The same program is the
  `hearthscale` command line.
- **The desktop client** (`apps/desktop`, Electron): a surface on the
  daemon. It attaches to a running daemon or starts one, draws the
  conversations, the cards, the panels, the settings, the onboarding and
  the documentation, and hosts each app's own page in a realm of its own.
- **The inference Server** (`apps/inference`, Rust, inside a Tauri shell):
  five runtime families in router or job shape, the model library, plans
  that install a runtime with a model, forks, iroh pairing and a dashboard.
- **The cloud service** (`apps/api`): accounts, the device directory, the
  marketplace and its scan, and the site with its documentation
  (`apps/landing`).

How to work here — the rules, the layout and the commands — is in
[`AGENTS.md`](AGENTS.md). What is not built is in
[`docs/BACKLOG.md`](docs/BACKLOG.md).

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev

cd apps/inference
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace
```

Personal use is free; the Supporter plan and the organisation licence are
priced as the site states them.

# Hearthscale

Local AI for people who know nothing about AI. One app; it works; nothing
leaves the machine unless the user made it so.

Three programs in two downloads, any of which may run on another machine:

- **The desktop client** (`apps/desktop`, Electron) over the **`hearthp`
  platform** (`packages/platform`, hosted in the client's main process):
  identity, grants, the permission level and its reviewer, the session API,
  chat with tools, connectors installed from the store, apps and plugins in
  their own hosts, schedules, the in-app browser, the files, diff and
  terminal panels, onboarding and the documentation.
- **The inference Server** (`apps/inference`, Rust, inside a Tauri shell):
  five runtime families in router or job shape, the model library, plans that
  install a runtime with a model, forks, iroh pairing and a dashboard.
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

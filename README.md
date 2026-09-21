# Hearthscale

Local AI for people who know nothing about AI. One app; it works; nothing
leaves the machine unless the user made it so.

## State

`main` is a solo rebuild, on the real host since 2026-09-14. The launch plan
[`docs/launch/`](docs/launch/) is built as of 2026-09-21; its `NOT-BUILT.md`
opens with the register of what stands outside the tree; deferred ideas are in
[`docs/SOMEDAY.md`](docs/SOMEDAY.md); how to work here is in
[`AGENTS.md`](AGENTS.md).

What runs: the Electron desktop client over the `hearthp` platform (identity,
grants, the permission level and its reviewer, the session API, chat with
tools, connectors installed from the store, apps and plugins in their hosts,
schedules, the in-app browser, files, diff and terminal panels, onboarding and
the documentation mode); the Rust inference Server `hearthd` inside the Tauri
Server app (five runtime families in router or job shape, the model library,
plans that install a runtime with a model, forks, iroh pairing, a dashboard);
the api behind the site (accounts, the device directory, the marketplace and
its scan); the site with its documentation; and the Windows installer that
sets both programs up. Two downloads, either of which may run on another
machine.

## Layout

```
apps/desktop      the Electron client
apps/hearthp      the platform daemon's CLI
apps/inference    the Rust inference Server and its Tauri shell (a Cargo workspace)
apps/installer    the Windows installer (a Cargo workspace)
apps/api          accounts, the device directory, the marketplace, the server behind the site
apps/landing      hearthscale.com and its documentation
packages/ui       the design system
packages/contract the shared contracts: inference, the session API, the app manifest, the market
packages/agent    the engine: loop, session store, compaction, core tools
packages/platform identity, consent, the session API, apps, connectors, the boot sequence
packages/app-sdk  the app contract's published types
packages/db       the Postgres layer behind apps/api
bundled/          the apps every install carries
tools/            the app scaffolder and the release scripts
examples/         the reference app
infra/            the deploy's container and proxy
.design-sync/     the design vocabulary's source of truth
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
cd apps/installer
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-installer-target" cargo check --workspace
```

Personal use is free; the Supporter plan and the organisation licence are
priced as the site states them (2026-09-18). Cloud models and every other paid
service are undecided.

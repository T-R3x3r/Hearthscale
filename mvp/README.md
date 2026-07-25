# Hearthscale MVP

**One click to bring your local AI online.** Install the Hearth client on your Mac mini, gaming PC, or laptop — then chat with your own models from any browser at app.hearthscale.com, as if they ran in the cloud.

Product canon: [`../docs/PRODUCT.md`](../docs/PRODUCT.md) · brand: [`../docs/BRAND.md`](../docs/BRAND.md) · plans: [`docs/`](docs/00-overview.md) · known debt: [`docs/SHORTCUTS.md`](docs/SHORTCUTS.md)

## Layout

> **Merging into the root workspace** (decided 2026-07-25). `mvp/` stops being a
> separate pnpm workspace; the product UI folds into the root's existing
> `apps/web` SPA rather than being a Next.js app. See
> [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) §2 and §7.

```
apps/
  web/            # Vite + React SPA — marketing site + product UI (root)
  broker/         # Node/TS WebSocket relay service
packages/
  protocol/       # Wire protocol: Zod schemas + TS types
  fake-device/    # CLI emulating a client device
client/
  core/           # Rust daemon logic                            (planned)
  macos/          # Tauri 2 macOS app                            (planned)
docs/             # Implementation plans + protocol spec
```

See [docs/00-overview.md](docs/00-overview.md) for the architecture and build order.

## Development

Requires Node ≥ 22 and pnpm.

```sh
pnpm install
pnpm test        # run all package tests
pnpm typecheck
pnpm build
```

To see the moving parts talk to each other, start the broker and pair a fake
device against it — see [`apps/broker/README.md`](apps/broker/README.md#running-it-locally).

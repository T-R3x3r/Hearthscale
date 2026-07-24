# Hearthscale MVP

**One click to bring your local AI online.** Install the Hearth client on your Mac mini, gaming PC, or laptop — then chat with your own models from any browser at app.hearthscale.com, as if they ran in the cloud.

Product canon: [`../docs/PRODUCT.md`](../docs/PRODUCT.md) · brand: [`../docs/BRAND.md`](../docs/BRAND.md) · plans: [`docs/`](docs/00-overview.md)

## Layout

```
apps/
  web/            # Next.js app at app.hearthscale.com           (planned)
  broker/         # Node/TS WebSocket relay service              (planned)
packages/
  protocol/       # Wire protocol: Zod schemas + TS types
  fake-device/    # CLI emulating a client device                (planned)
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

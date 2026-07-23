# Hearthscale

Run AI models on your own hardware with cloud UX. Install a lightweight client on your Mac mini, gaming PC, or laptop — then chat with your models from any browser at hearthscale.com, as if they ran in the cloud.

## Repository layout

```
apps/
  web/            # Next.js — UI + REST API + Better Auth        (planned)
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

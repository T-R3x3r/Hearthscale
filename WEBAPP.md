# Website + web app

The Hearthscale marketing site and dashboard, as one pnpm monorepo. This is the
foundation; the product pieces (wire protocol, broker, macOS client) slot in as
sibling workspaces later.

## Stack (decided)

| Layer | Choice | Source |
|---|---|---|
| Monorepo | pnpm workspaces | Andi's `mvp` scaffold |
| Frontend | Vite 5 + React 18 (SPA) | ARCHITECTURE-HANDOFF |
| Backend | Express — one process serves the SPA + `/api` | ARCHITECTURE-HANDOFF |
| Auth | Better Auth (Google) | Andi's choice |
| ORM / DB | Drizzle + node-postgres → PlanetScale (`hearthscale` schema) | both |
| Hosting | Lightsail Container Service + Cloudflare Tunnel | HOSTING-HANDOFF |
| Language | TypeScript 5.6, strict everywhere | ARCHITECTURE-HANDOFF |

Full rationale and conventions: [`docs/ARCHITECTURE-HANDOFF.md`](docs/ARCHITECTURE-HANDOFF.md).
How it ships: [`docs/DEPLOY.md`](docs/DEPLOY.md) and [`docs/HOSTING-HANDOFF.md`](docs/HOSTING-HANDOFF.md).

## Layout

```
site-frontend/   Vite + React SPA (marketing site + dashboard)   @hearthscale/frontend
site-api/        Express + Drizzle + Better Auth; also serves the SPA   @hearthscale/api
infra/caddy/     public router container
Dockerfile · docker-compose.yml · .github/workflows/   build + deploy
packages/* · apps/*   reserved for protocol / broker / client (not built yet)
```

## Develop

```bash
pnpm install
pnpm dev         # Express :3001 + Vite :5173 (proxies /api)
pnpm typecheck   # both workspaces, strict
pnpm lint
pnpm build       # SPA (vite) + API (tsc)
```

The app is **fail-soft**: with no `DATABASE_URL` it boots and serves the static
marketing site (auth + DB features report `not-configured` at `/api/health`).
That's the "basic static site" first-deploy state.

## Status

- ✅ Monorepo scaffold, strict TS, ESLint/Prettier, CI.
- ✅ Express app: health, security headers, `/api` JSON-404 before SPA fallback,
  static serving, graceful shutdown, migrate-on-startup (DB-optional).
- ✅ Vite/React landing page, on-brand (navy + Molten Gold).
- ✅ Full container/deploy pipeline (Dockerfile, Caddy, cloudflared, Lightsail workflow).
- ✅ Drizzle client (PlanetScale SSL + `hearthscale` search_path) and schema.
- ⏳ Better Auth is wired but **not yet run against a live DB** — verify first login
  once `DATABASE_URL` + Google creds are set, then generate the initial migration
  (`pnpm db:generate`).
- ⏳ Content API, real dashboard, and the broker/protocol/client are next.

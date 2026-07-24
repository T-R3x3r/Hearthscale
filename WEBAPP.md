# Website + web app

The Hearthscale site as one pnpm monorepo. **Scope right now: a static site** —
no database, no auth. The structure is ready to grow into the full dashboard (and
Andi's protocol/broker/client) without re-architecting.

## Stack (decided)

| Layer | Choice | Source |
|---|---|---|
| Monorepo | pnpm workspaces | Andi's `mvp` scaffold |
| Frontend | Vite 5 + React 18 (SPA) | ARCHITECTURE-HANDOFF |
| Backend | Express — one process serves the SPA + `/api` | ARCHITECTURE-HANDOFF |
| Hosting | Lightsail Container Service + Cloudflare Tunnel | HOSTING-HANDOFF |
| Language | TypeScript 5.6, strict everywhere | ARCHITECTURE-HANDOFF |

Deferred until the dashboard: **Better Auth (Google)** and **Drizzle → PlanetScale
(`hearthscale` schema)**. Both were wired and are recoverable from this branch's git
history. Full conventions: [`docs/ARCHITECTURE-HANDOFF.md`](docs/ARCHITECTURE-HANDOFF.md).
How it ships: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Layout

```
site-frontend/   Vite + React SPA (the marketing site)          @hearthscale/frontend
site-api/        Express: serves the SPA + /api/health          @hearthscale/api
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

## Status

- ✅ Monorepo scaffold, strict TS, ESLint/Prettier, CI.
- ✅ Express app: `/api/health`, security headers, `/api` JSON-404 before the SPA
  fallback, static SPA serving, graceful shutdown. No DB, no auth.
- ✅ Vite/React landing page, on-brand (navy + Molten Gold).
- ✅ Container/deploy pipeline (Dockerfile, Caddy, cloudflared, Lightsail workflow).
- ⏳ Next: real marketing content, then the dashboard (auth + DB come back then).

# syntax=docker/dockerfile:1
# The app container: build the packages the api and the site are made of,
# then ship a runner holding apps/api's compiled output, its production
# dependencies and the built site. One Node process serves both.

# ── Builder ───────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /app

COPY . .

# The whole context, then one install: pnpm reinstalls before it runs a script
# whose set of workspace projects has changed, so installing over a partial
# tree only means installing again, once per filtered build below.
# --ignore-scripts: nothing in this image runs Electron or links a native
# module, so no install script has work to do here.
RUN pnpm install --frozen-lockfile --ignore-scripts

# Five filtered builds in dependency order, never `pnpm -r run build`: the
# Electron client and the Rust workspace are outside this image and cannot be
# built inside it. The site's `build:site` skips the step that dates the
# documentation pages from git: the context carries no history, so the
# workflow writes `docs/last-updated.json` before this build starts.
RUN pnpm --filter @hearthscale/ui build \
  && pnpm --filter @hearthscale/db build \
  && pnpm --filter @hearthscale/contract build \
  && pnpm --filter @hearthscale/landing build:site \
  && pnpm --filter @hearthscale/api build

# A self-contained production copy of apps/api with its workspace dependencies
# de-symlinked into it. --legacy: pnpm otherwise refuses to deploy a workspace
# that does not set inject-workspace-packages.
RUN pnpm --filter @hearthscale/api deploy --prod --legacy /prod/api

# ── Runner ───────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /prod/api ./
COPY --from=builder /app/apps/landing/dist ./public
ENV FRONTEND_DIST=/app/public

USER node
EXPOSE 3001
# 127.0.0.1, not localhost: that name resolves to ::1 first in this image and
# the server binds IPv4, so `localhost` here is refused forever.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/api/health" || exit 1

# One process: migrate on startup, then serve. The contract package is
# TypeScript source, read with the types stripped.
CMD ["node", "--experimental-strip-types", "dist/server.js"]

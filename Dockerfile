# syntax=docker/dockerfile:1
# The app container: build the packages the api and the site are made of,
# then ship a runner holding the api, the workspace packages it imports with
# their production dependencies at the lockfile's versions, and the built
# site. One Node process serves both.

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

# The PostHog host and project token the site's analytics send to, written
# into the site's build.
ARG POSTHOG_HOST
ARG POSTHOG_PROJECT_TOKEN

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

# ── Production tree ───────────────────────────────────────────────────────────
# The api and the workspace packages it imports, with their production
# dependencies at the versions the lockfile pins, and the build output each
# one runs from. The workspace packages stay linked from packages/, outside
# node_modules, where Node strips the types of the contract's TypeScript
# source.
FROM node:22-alpine AS production
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/contract/package.json packages/contract/
COPY packages/db/package.json packages/db/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter @hearthscale/api...

COPY --from=builder /app/apps/api/dist apps/api/dist
COPY --from=builder /app/packages/contract/src packages/contract/src
COPY --from=builder /app/packages/db/dist packages/db/dist
COPY --from=builder /app/packages/db/drizzle packages/db/drizzle
COPY --from=builder /app/packages/ui/dist packages/ui/dist

# ── Runner ───────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production

COPY --from=production /app /app
COPY --from=builder /app/apps/landing/dist /app/public
ENV FRONTEND_DIST=/app/public
WORKDIR /app/apps/api

USER node
EXPOSE 3001
# 127.0.0.1, not localhost: that name resolves to ::1 first in this image and
# the server binds IPv4, so `localhost` here is refused forever.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/api/health" || exit 1

# One process: migrate on startup, then serve. The contract package is
# TypeScript source, read with the types stripped.
CMD ["node", "--experimental-strip-types", "dist/server.js"]

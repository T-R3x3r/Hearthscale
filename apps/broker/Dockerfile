# syntax=docker/dockerfile:1
# Broker container: the second app container on the Lightsail service, alongside
# the one serving the site. Build context is the REPO ROOT (`docker build -f
# apps/broker/Dockerfile .`), not this directory.

# ── Builder: install and build only the broker's dependency chain ──────────────
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /app

# Every workspace manifest has to be present for pnpm to resolve the workspace,
# even though the filter below installs only what the broker needs — no React or
# Vite ends up in this image.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/protocol/package.json ./packages/protocol/
COPY packages/fake-device/package.json ./packages/fake-device/
COPY packages/db/package.json ./packages/db/
COPY apps/broker/package.json ./apps/broker/
COPY apps/web/package.json ./apps/web/
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile --filter @hearthscale/broker...

COPY . .
RUN pnpm --filter @hearthscale/broker... run build

# Self-contained production copy. The broker depends on @hearthscale/protocol,
# a workspace package, so the deploy must inject it rather than symlink it.
RUN pnpm --filter @hearthscale/broker deploy --prod --legacy /prod/broker

# ── Runner: prod deps + built artifacts only ───────────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /prod/broker ./

USER node
EXPOSE 8080
# 127.0.0.1, not localhost: that name resolves to ::1 first in this image and the
# server binds IPv4, so `localhost` here fails with "connection refused" forever.
# Shell form, so the deployment can move the port (production runs 3002 next to
# the app's 3001) without the healthcheck still probing the build-time default.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-8080}/healthz" || exit 1

# Required at runtime: INTERNAL_API_SECRET (shared with the web app) and
# ALLOWED_ORIGINS (the web app's origin — without it any site may open a relay
# socket). See apps/broker/README.md.
CMD ["node", "dist/main.js"]

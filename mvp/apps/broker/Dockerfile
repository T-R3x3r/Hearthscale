# syntax=docker/dockerfile:1
# Broker container: builds the MVP monorepo, then ships a lean runner with only
# apps/broker's production dependencies. Build context is `mvp/`.

# ── Builder: install all deps and build the workspace ──────────────────────────
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /app

# Copy manifests first so the install layer caches until dependencies change.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/protocol/package.json ./packages/protocol/
COPY packages/fake-device/package.json ./packages/fake-device/
COPY apps/broker/package.json ./apps/broker/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm -r run build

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
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:8080/healthz || exit 1

# Required at runtime: INTERNAL_API_SECRET (shared with the web app) and
# ALLOWED_ORIGINS (the web app's origin — without it any site may open a relay
# socket). See apps/broker/README.md.
CMD ["node", "dist/main.js"]

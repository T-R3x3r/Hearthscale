# syntax=docker/dockerfile:1
# App container: builds the pnpm monorepo, then ships a lean runner with only
# apps/api's production deps + the built SPA. One Node process serves both.

# ── Builder: install all deps and build both workspaces ────────────────────────
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /app

# Copy manifests first so the install layer caches until dependencies change.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/web/package.json ./apps/web/
COPY apps/api/package.json ./apps/api/
COPY packages/db/package.json ./packages/db/
RUN pnpm install --frozen-lockfile

# Build the SPA (vite) and compile the API (tsc).
COPY . .
RUN pnpm -r run build

# Produce a self-contained, production-only copy of apps/api (deps de-symlinked).
# --legacy: pnpm v10+ otherwise refuses to deploy a workspace that doesn't set
# inject-workspace-packages. It includes the built @hearthscale/db workspace.
RUN pnpm --filter @hearthscale/api deploy --prod --legacy /prod/api

# The production workflow stages the newest private Release assets here. Keep
# an empty directory for local/container builds, where no distributables are
# expected; the authenticated endpoints report unavailable in that case. The
# Windows installer is additionally absent in images built from a release
# that predates the dual-artifact workflow.
RUN mkdir -p /prod/downloads && \
    if [ -f .release/Hearth.dmg ]; then \
      cp .release/Hearth.dmg /prod/downloads/Hearth.dmg; \
    fi && \
    if [ -f .release/Hearth-setup.exe ]; then \
      cp .release/Hearth-setup.exe /prod/downloads/Hearth-setup.exe; \
    fi

# ── Runner: prod deps + built artifacts only ───────────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

# apps/api (dist + node_modules), and the built SPA where the API serves it from.
COPY --from=builder /prod/api ./
COPY --from=builder /app/apps/web/dist ./public
COPY --from=builder --chown=node:node /prod/downloads ./downloads
ENV FRONTEND_DIST=/app/public
ENV CLIENT_DMG_PATH=/app/downloads/Hearth.dmg
ENV CLIENT_WINDOWS_EXE_PATH=/app/downloads/Hearth-setup.exe

USER node
EXPOSE 3001
# 127.0.0.1, not localhost: that name resolves to ::1 first in this image and the
# server binds IPv4, so `localhost` here fails with "connection refused" forever.
# Lightsail runs its own endpoint health check, which is why this went unnoticed.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/api/health" || exit 1

# One process: migrate on startup (no-op without a DB), then serve.
CMD ["node", "dist/server.js"]

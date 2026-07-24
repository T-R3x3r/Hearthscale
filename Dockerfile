# syntax=docker/dockerfile:1
# App container: builds the pnpm monorepo, then ships a lean runner with only
# site-api's production deps + the built SPA. One Node process serves both.

# ── Builder: install all deps and build both workspaces ────────────────────────
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /app

# Copy manifests first so the install layer caches until dependencies change.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY site-frontend/package.json ./site-frontend/
COPY site-api/package.json ./site-api/
RUN pnpm install --frozen-lockfile

# Build the SPA (vite) and compile the API (tsc).
COPY . .
RUN pnpm -r run build

# Produce a self-contained, production-only copy of site-api (deps de-symlinked).
RUN pnpm --filter @hearthscale/api deploy --prod /prod/api

# ── Runner: prod deps + built artifacts only ───────────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

# site-api (dist + node_modules), and the built SPA where the API serves it from.
COPY --from=builder /prod/api ./
COPY --from=builder /app/site-frontend/dist ./public
ENV FRONTEND_DIST=/app/public

USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3001/api/health || exit 1

# One process: migrate on startup (no-op without a DB), then serve.
CMD ["node", "dist/server.js"]

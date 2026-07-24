# Hosting & Deploy Architecture — Handoff Spec

**For the coding agent building the new website + webapp.**

This document describes a complete, proven hosting setup you should replicate for
this project. It is self-contained — you do **not** need access to any other repo.
Build the app however you like; just make it satisfy the **App contract** below and
add the infra files exactly as specified.

---

## 0. Fill these in first

Replace every placeholder throughout this document:

| Placeholder        | Meaning                                          | Example                         |
|--------------------|--------------------------------------------------|---------------------------------|
| `NEW_DOMAIN`       | the domain this project serves                   | `example.com`                   |
| `SERVICE_NAME`     | the Lightsail container-service name (lowercase, a–z 0–9 -) | `bikeclub`            |
| `AWS_REGION`       | Lightsail region                                 | `eu-west-2`                     |
| `APP_PORT`         | port your Node app listens on                    | `3001`                          |

Keep `SERVICE_NAME` **different** from any existing service so deploys never collide.

---

## 1. Architecture in one paragraph

One **AWS Lightsail container service** runs three containers on a single ~$7/mo bill,
sharing one `localhost` network namespace:

- **`app`** — your Node/Express server (frontend + API in one process).
- **`caddy`** — the only publicly-exposed container; a reverse proxy that routes by
  hostname to `app` over `localhost`.
- **`cloudflared`** — dials **out** to Cloudflare and holds a persistent tunnel.
  Cloudflare terminates TLS at its edge and carries every request for `NEW_DOMAIN`
  down the tunnel to Caddy with the real `Host` header intact.

TLS is entirely Cloudflare's (free). Caddy holds no certificates. There is **no**
Lightsail custom-domain configuration — the tunnel bypasses Lightsail's 4-domain cap
and its public endpoint is only used for health checks.

**Database:** a dedicated **PlanetScale Postgres** database, reached over the internet
via a `DATABASE_URL` connection string. Do **NOT** run Postgres as a container here —
Lightsail container services have **no persistent volumes**, so container data is wiped
on every deploy.

```
Internet ──TLS──> Cloudflare edge ──tunnel──> cloudflared ─┐
                                                           │ (shared localhost)
                                          Caddy :80 ───────┤──> app :APP_PORT ──> PlanetScale (internet)
                                          (public endpoint,
                                           health checks only)
```

---

## 2. App contract (what your Node app MUST provide)

The infra is app-agnostic, but it assumes four things. Make sure your app does all of them:

1. **Listens on `APP_PORT`**, reading it from `process.env.PORT` (default `3001`).
   Bind to `0.0.0.0`, not `127.0.0.1`.
2. **Serves `GET /api/health` returning HTTP 200** (any small JSON body). This is the
   Lightsail health check *and* the Docker healthcheck. If it ever returns non-200 the
   deployment is marked unhealthy and rolled back.
3. **Runs its own DB migrations on startup**, then serves. (One process, migrate → listen.)
   Read the DB connection from `process.env.DATABASE_URL`.
4. **Serves its built frontend itself** (static files) from the same process, OR is a
   pure API — either is fine. Caddy just forwards everything to it.

A minimal Express skeleton that satisfies (1) and (2):

```js
import express from 'express';
const app = express();
app.get('/api/health', (_req, res) => res.status(200).json({ ok: true }));
// ... your routes + static file serving ...
const port = Number(process.env.PORT) || 3001;
app.listen(port, '0.0.0.0', () => console.log(`listening on ${port}`));
```

---

## 3. Files to add to the repo

Create these exactly. Adjust only the build commands in the app `Dockerfile` to match
your project's layout (script names, output dirs, entrypoint).

### 3a. `Dockerfile` (app container)

Two-stage build: install + build in a fat image, copy only artifacts + prod deps into a
lean runner. Adapt the `RUN npm run build` line and the final `CMD` to your project.

```dockerfile
# syntax=docker/dockerfile:1

# ── Builder: install all deps and build the app ────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app

# Copy manifests first so `npm ci` is cached until dependencies change.
COPY package.json package-lock.json ./
RUN npm ci

# Build (adjust to your scripts, e.g. build frontend + compile TS server).
COPY . .
RUN npm run build

# ── Runner: production deps + built artifacts only ─────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy whatever your build produced (adjust paths):
COPY --from=builder /app/dist ./dist

USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3001/api/health || exit 1

# One process: run migrations on startup, then serve. Adjust entrypoint.
CMD ["node", "dist/server.js"]
```

> If `APP_PORT` is not `3001`, change `EXPOSE`, the healthcheck URL, and set `PORT`
> in the deploy env (section 5).

### 3b. `infra/caddy/Dockerfile`

```dockerfile
# syntax=docker/dockerfile:1
# Public router container. Tiny — just Caddy + our routing config.
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 80
```

### 3c. `infra/caddy/Caddyfile`

Caddy terminates nothing (Cloudflare does TLS) and routes by the real `Host` header.
The catch-all `:80` block forwards everything to the app. Add extra `{$SITE_DOMAIN}`
blocks later if you introduce subdomains or a second app container.

```caddyfile
# Public router. Cloudflare terminates TLS at its edge and carries traffic through a
# Cloudflare Tunnel to this Caddy over localhost:80, preserving the real Host header.
# Caddy holds no certificates of its own (auto_https off). Containers in the same
# Lightsail service share localhost, so the upstream is localhost:<APP_PORT> in prod;
# docker-compose overrides SITE_UPSTREAM to the service name for local dev.

{
	auto_https off
	admin off
}

# ── (Optional) add project subdomains here later ──────────────────────────────
# http://sub.{$SITE_DOMAIN} {
# 	encode zstd gzip
# 	reverse_proxy localhost:3002   # a second app container on its own port
# }

# ── Everything else: the app + its API + the Lightsail health check + the default
#    *.cs.amazonlightsail.com URL (whose Host header isn't a custom domain). ──────
:80 {
	encode zstd gzip
	reverse_proxy {$SITE_UPSTREAM:localhost:3001}
}
```

> If `APP_PORT` ≠ 3001, change `localhost:3001` above to your port.

### 3d. `docker-compose.yml` (local dev mirror — optional but recommended)

Lets you run the whole stack locally at `http://localhost:8080`. In compose each
container has its own network namespace, so Caddy reaches the app by **service name**
(`SITE_UPSTREAM=app:3001`) instead of the localhost it uses inside a Lightsail service.

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app
      POSTGRES_DB: app
    ports:
      - '5432:5432'
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U app']
      interval: 5s
      timeout: 5s
      retries: 10

  app:
    build:
      context: .
      dockerfile: Dockerfile
    environment:
      NODE_ENV: production
      PORT: '3001'
      DATABASE_URL: postgres://app:app@postgres:5432/app
      PUBLIC_URL: http://localhost:8080
    depends_on:
      postgres:
        condition: service_healthy

  caddy:
    build:
      context: ./infra/caddy
    environment:
      SITE_DOMAIN: localhost
      SITE_UPSTREAM: app:3001
    ports:
      - '8080:80'
    depends_on:
      - app
```

### 3e. `.github/workflows/deploy.yml`

Push to `main` → (optional test job) → build the two images → push them to Lightsail →
roll out the whole service. **Read the "whole-service replacement" note in section 6.**

```yaml
name: Deploy (AWS Lightsail)

on:
  push:
    branches: [main]
  workflow_dispatch:

concurrency:
  group: deploy-lightsail
  cancel-in-progress: false

env:
  AWS_REGION: AWS_REGION          # e.g. eu-west-2
  SERVICE_NAME: SERVICE_NAME      # e.g. bikeclub

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v4

      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ${{ env.AWS_REGION }}

      - name: Install Lightsail control plugin
        run: |
          sudo curl -sL "https://s3.us-west-2.amazonaws.com/lightsailctl/latest/linux-amd64/lightsailctl" -o /usr/local/bin/lightsailctl
          sudo chmod +x /usr/local/bin/lightsailctl

      - name: Ensure container service exists (Nano, scale 1)
        run: |
          set -euo pipefail
          if ! aws lightsail get-container-services --service-name "$SERVICE_NAME" >/dev/null 2>&1; then
            echo "Creating container service $SERVICE_NAME (nano, scale 1)…"
            aws lightsail create-container-service \
              --service-name "$SERVICE_NAME" --power nano --scale 1
            for _ in $(seq 1 40); do
              state=$(aws lightsail get-container-services --service-name "$SERVICE_NAME" \
                --query 'containerServices[0].state' --output text)
              echo "service state: $state"
              [ "$state" = "READY" ] && break
              sleep 15
            done
          fi

      - name: Build images
        run: |
          set -euo pipefail
          docker build -t app:latest .
          docker build -t caddy:latest infra/caddy

      - name: Prune old Lightsail images (keep latest 4)
        run: |
          set -euo pipefail
          images=$(aws lightsail get-container-images --service-name "$SERVICE_NAME" \
            --query 'containerImages[*].image' --output text || true)
          count=$(echo "$images" | wc -w)
          if [ "$count" -ge 5 ]; then
            for img in $(echo "$images" | tr '\t' '\n' | tail -n +5); do
              aws lightsail delete-container-image --service-name "$SERVICE_NAME" --image "$img" || true
            done
          fi

      - name: Push images to Lightsail
        id: push
        run: |
          set -euo pipefail
          parse_ref() { grep -oP '(?<=Refer to this image as ")[^"]+(?=" in deployments)' "$1"; }
          aws lightsail push-container-image --service-name "$SERVICE_NAME" \
            --label app --image app:latest 2>&1 | tee /tmp/app.txt
          aws lightsail push-container-image --service-name "$SERVICE_NAME" \
            --label caddy --image caddy:latest 2>&1 | tee /tmp/caddy.txt
          app_ref=$(parse_ref /tmp/app.txt); caddy_ref=$(parse_ref /tmp/caddy.txt)
          if [ -z "$app_ref" ] || [ -z "$caddy_ref" ]; then echo "Could not parse image refs"; exit 1; fi
          echo "app_ref=$app_ref"     >> "$GITHUB_OUTPUT"
          echo "caddy_ref=$caddy_ref" >> "$GITHUB_OUTPUT"

      - name: Create deployment
        env:
          APP_IMAGE: ${{ steps.push.outputs.app_ref }}
          CADDY_IMAGE: ${{ steps.push.outputs.caddy_ref }}
          PUBLIC_URL: ${{ secrets.PUBLIC_URL }}
          SITE_DOMAIN: ${{ secrets.SITE_DOMAIN }}
          DATABASE_URL: ${{ secrets.DATABASE_URL }}
          SESSION_SECRET: ${{ secrets.SESSION_SECRET }}
          GOOGLE_CLIENT_ID: ${{ secrets.GOOGLE_CLIENT_ID }}
          GOOGLE_CLIENT_SECRET: ${{ secrets.GOOGLE_CLIENT_SECRET }}
          ADMIN_EMAILS: ${{ secrets.ADMIN_EMAILS }}
          CLOUDFLARE_TUNNEL_TOKEN: ${{ secrets.CLOUDFLARE_TUNNEL_TOKEN }}
        run: |
          set -euo pipefail
          # Build the container set with jq so secret values are treated as data
          # (safe against quotes/newlines and shell/expression injection).
          containers=$(jq -n \
            --arg caddy_image "$CADDY_IMAGE" \
            --arg app_image "$APP_IMAGE" \
            --arg site_domain "$SITE_DOMAIN" \
            --arg public_url "$PUBLIC_URL" \
            --arg db_url "$DATABASE_URL" \
            --arg session_secret "$SESSION_SECRET" \
            --arg google_id "$GOOGLE_CLIENT_ID" \
            --arg google_secret "$GOOGLE_CLIENT_SECRET" \
            --arg admin_emails "$ADMIN_EMAILS" \
            '{
              caddy: {
                image: $caddy_image,
                ports: { "80": "HTTP" },
                environment: { SITE_DOMAIN: $site_domain, SITE_UPSTREAM: "localhost:3001" }
              },
              app: {
                image: $app_image,
                ports: { "3001": "HTTP" },
                environment: {
                  NODE_ENV: "production",
                  PORT: "3001",
                  PUBLIC_URL: $public_url,
                  SITE_DOMAIN: $site_domain,
                  DATABASE_URL: $db_url,
                  SESSION_SECRET: $session_secret,
                  GOOGLE_CLIENT_ID: $google_id,
                  GOOGLE_CLIENT_SECRET: $google_secret,
                  ADMIN_EMAILS: $admin_emails
                }
              }
            }')

          # Add the cloudflared container only once the tunnel token secret is set.
          # It dials OUT to Cloudflare (no ports). Until then the deploy still works;
          # the site is reachable via the raw *.cs.amazonlightsail.com URL.
          if [ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]; then
            containers=$(echo "$containers" | jq \
              --arg tunnel_token "$CLOUDFLARE_TUNNEL_TOKEN" \
              '. + {
                cloudflared: {
                  image: "cloudflare/cloudflared:latest",
                  command: ["tunnel", "--no-autoupdate", "run"],
                  environment: { TUNNEL_TOKEN: $tunnel_token }
                }
              }')
            echo "cloudflared container included."
          else
            echo "CLOUDFLARE_TUNNEL_TOKEN not set — deploying without the tunnel."
          fi

          endpoint=$(jq -n '{ containerName: "caddy", containerPort: 80,
                              healthCheck: { path: "/api/health", successCodes: "200" } }')
          aws lightsail create-container-service-deployment \
            --service-name "$SERVICE_NAME" \
            --containers "$containers" \
            --public-endpoint "$endpoint"
          echo "Deployment triggered. Service URL:"
          aws lightsail get-container-services --service-name "$SERVICE_NAME" \
            --query 'containerServices[0].url' --output text
```

> Replace the two `env:` placeholders (`AWS_REGION`, `SERVICE_NAME`) with literals, or
> wire them to repo **variables**. If `APP_PORT` ≠ 3001, change the `"3001"` port key,
> the `PORT` env, and `SITE_UPSTREAM: "localhost:<port>"`.

---

## 4. One-time infrastructure setup (do this in order)

### Step 1 — PlanetScale database
- Create a new **Postgres** database (its own database, not shared with anything else).
- Copy its connection string → this becomes the `DATABASE_URL` GitHub secret.

### Step 2 — AWS IAM user for deploys
- Create (or reuse) an IAM user with programmatic access and a policy allowing
  `lightsail:*` (can be scoped to this service). Save the access key id + secret key.

### Step 3 — Put the domain on Cloudflare (the domain is NOT on Cloudflare yet)
- In the Cloudflare dashboard: **Add a site** → enter `NEW_DOMAIN` → pick the Free plan.
- Cloudflare shows two nameservers. At your registrar, **replace the domain's
  nameservers** with those two. Save.
- Wait until Cloudflare shows the zone as **Active** (minutes to a few hours).

### Step 4 — Create the Cloudflare Tunnel
- Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel** →
  type **Cloudflared** → name it (e.g. `SERVICE_NAME`) → **Save**.
- On the "Install connector" screen, copy the **tunnel token** (the long string after
  `--token` in the shown command). This becomes `CLOUDFLARE_TUNNEL_TOKEN`.
  You do **not** run that install command anywhere — the `cloudflared` container uses
  the token.
- **Public Hostname** tab → **Add a public hostname**:
  - Subdomain: *(blank)* — Domain: `NEW_DOMAIN` — Path: *(blank)*
  - Service: **HTTP** → `localhost:80`
  - Add a second one for `www` (Subdomain `www`, same `HTTP localhost:80`) if you want www.

### Step 5 — Google OAuth credentials (this app has real users)
The app authenticates users with Google OAuth (see `ARCHITECTURE-HANDOFF.md` §5.7). Create
the OAuth client:
- Google Cloud console → **APIs & Services → OAuth consent screen**: External; add scopes
  `openid`, `email`, `profile`; add test users (or publish the app).
- **Credentials → Create OAuth client ID → Web application.**
- **Authorized redirect URI:** `https://NEW_DOMAIN/api/auth/google/callback` (must match
  exactly — it's built from `PUBLIC_URL`). Add your local dev origin too only if you test
  OAuth locally.
- Copy the **Client ID** and **Client secret** → `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
- Generate a strong random **`SESSION_SECRET`** (signs the session cookies), e.g.
  `openssl rand -hex 32`.
- Decide the **`ADMIN_EMAILS`** allowlist — comma-separated emails that get privileged/admin
  access (empty = nobody is an admin). This is how "admin" works now: a signed-in user whose
  email is on the list.

### Step 6 — GitHub repository secrets
In the new repo → Settings → Secrets and variables → Actions, add:

| Secret                     | Value                                                        |
|----------------------------|-------------------------------------------------------------|
| `AWS_ACCESS_KEY_ID`        | from Step 2                                                  |
| `AWS_SECRET_ACCESS_KEY`    | from Step 2                                                  |
| `DATABASE_URL`             | PlanetScale connection string (Step 1)                      |
| `PUBLIC_URL`               | `https://NEW_DOMAIN`                                         |
| `SITE_DOMAIN`              | `NEW_DOMAIN`                                                 |
| `SESSION_SECRET`           | random 32+ byte string (Step 5) — signs session cookies     |
| `GOOGLE_CLIENT_ID`         | Google OAuth client id (Step 5)                             |
| `GOOGLE_CLIENT_SECRET`     | Google OAuth client secret (Step 5)                         |
| `ADMIN_EMAILS`             | comma-separated admin allowlist (Step 5); may be empty      |
| `CLOUDFLARE_TUNNEL_TOKEN`  | tunnel token (Step 4) — add this **last**                   |

Add any further app-specific secrets your code needs, and wire them into the `app.environment`
block in `deploy.yml`.

### Step 7 — Deploy
- Push to `main` (or run the workflow manually). It creates the `SERVICE_NAME` service on
  first run and rolls out `caddy + app + cloudflared`.
- Verify: `https://NEW_DOMAIN/api/health` returns 200 with a valid Cloudflare certificate,
  and reports `db: configured`. Then test the login round-trip:
  `https://NEW_DOMAIN/api/auth/google` should bounce through Google and back to `/`.

---

## 5. Environment variables reference

| Var                       | Where            | Purpose                                           |
|---------------------------|------------------|---------------------------------------------------|
| `PORT`                    | app container    | port the app listens on (match `APP_PORT`)        |
| `DATABASE_URL`            | app container    | PlanetScale Postgres connection string            |
| `PUBLIC_URL`              | app container    | canonical origin, e.g. `https://NEW_DOMAIN`; builds the OAuth redirect URI |
| `SITE_DOMAIN`             | app + caddy      | apex domain; Caddy host matching + session-cookie scope across subdomains |
| `SESSION_SECRET`          | app container    | signs the session + OAuth-state cookies (`cookie-parser`) |
| `GOOGLE_CLIENT_ID`        | app container    | Google OAuth client id                            |
| `GOOGLE_CLIENT_SECRET`    | app container    | Google OAuth client secret                        |
| `ADMIN_EMAILS`            | app container    | comma-separated allowlist for privileged/admin users |
| `SITE_UPSTREAM`           | caddy            | where Caddy proxies: `localhost:3001` in prod     |
| `TUNNEL_TOKEN`            | cloudflared      | supplied from `CLOUDFLARE_TUNNEL_TOKEN` secret    |

---

## 6. Critical gotchas — read before you deploy

1. **A Lightsail deployment replaces the ENTIRE service.** Every
   `create-container-service-deployment` call swaps out *all* containers atomically.
   Keep all of this project's containers in this one workflow. Never point a second,
   independent workflow at the same `SERVICE_NAME` — it will clobber the running
   containers. (This is exactly why this project gets its **own** service, separate
   from any other.)

2. **No persistent storage in container services.** Containers are ephemeral; anything
   written to their filesystem is lost on redeploy. All durable state lives in
   PlanetScale. Never run a database container here.

3. **Shared localhost, shared RAM.** All containers in the service share one `localhost`
   network *and* the Nano's 512 MB / 0.25 vCPU. Three lightweight containers fit fine;
   if the app is memory-hungry, bump the service power to **Micro** (`--power micro`) in
   the "Ensure container service exists" step (and existing services via
   `aws lightsail update-container-service --power micro`).

4. **The health check gates the deploy.** If `/api/health` doesn't return 200 through
   Caddy, Lightsail rolls the deployment back and the new version never goes live. Test
   it locally with `docker compose up --build` → `curl http://localhost:8080/api/health`.

5. **Add the tunnel token last.** Deploy once without `CLOUDFLARE_TUNNEL_TOKEN` to prove
   the app is healthy on the raw `*.cs.amazonlightsail.com` URL, then add the token and
   redeploy to bring the custom domain online. Easier to debug in two steps.

6. **Cloudflare, not Caddy, does TLS.** Keep `auto_https off` in the Caddyfile. Set the
   Cloudflare SSL/TLS mode for the zone to **Full** (edge↔origin over the tunnel is
   already encrypted by Cloudflare; the tunnel origin is plain HTTP on localhost, which
   is correct and safe because it never leaves the box).

---

## 7. Local development

```bash
docker compose up --build
# open http://localhost:8080  — Caddy → app → local Postgres
curl http://localhost:8080/api/health   # expect 200
```

That mirrors production except TLS/tunnel (which only exist at the edge).

---

## 8. Adding subdomains or a second app later (future-proofing)

To add `sub.NEW_DOMAIN` pointing at another app container:
1. Add the container (own port, e.g. 3002) to the `deploy.yml` container set.
2. Add a Caddy block: `http://sub.{$SITE_DOMAIN} { reverse_proxy localhost:3002 }`.
3. Add a public hostname on the tunnel: `sub.NEW_DOMAIN` → `HTTP localhost:80`.
4. Redeploy. One tunnel, one Caddy, many hostnames — no extra Lightsail cost.

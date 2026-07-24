# Deploy runbook — Hearthscale website + web app

The stack, in one line: **one pnpm monorepo → one Docker image (Express serving a
Vite/React SPA) → AWS Lightsail Container Service → Cloudflare Tunnel → `hearthscale.com`.**
Database is **your existing PlanetScale Postgres, in a dedicated `hearthscale`
schema**. Auth is **Better Auth (Google)**. This runbook is the human half; the
build/deploy is automated in [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml).

Architecture background: [`ARCHITECTURE-HANDOFF.md`](ARCHITECTURE-HANDOFF.md) (how it's
built) and [`HOSTING-HANDOFF.md`](HOSTING-HANDOFF.md) (how it ships).

---

## What only you can do (one-time setup)

Do these in order. The first deploy can happen after step 6 — steps 4 (Google) and
the tunnel token in step 5 can come later, and the site still deploys without them
(it degrades to the static marketing page).

### 1. Database — PlanetScale `hearthscale` schema
On your existing PlanetScale Postgres, create an isolated schema + role (this is
what keeps it away from your personal site's tables):

```sql
CREATE SCHEMA hearthscale;
CREATE ROLE hearthscale_app LOGIN PASSWORD '<generate-a-strong-one>';
GRANT USAGE, CREATE ON SCHEMA hearthscale TO hearthscale_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA hearthscale
  GRANT ALL ON TABLES, SEQUENCES TO hearthscale_app;
REVOKE ALL ON SCHEMA public FROM hearthscale_app;
ALTER ROLE hearthscale_app SET search_path = hearthscale;
```

Your `DATABASE_URL` is the connection string for **`hearthscale_app`**. (If PlanetScale
won't let you create roles, use your existing credentials — the app already pins
`search_path=hearthscale` and `schemaFilter` keeps migrations scoped, so isolation
still holds at the schema level.)

### 2. AWS IAM user for deploys
Create an IAM user with programmatic access and a policy allowing `lightsail:*`
(scope it to the service if you like). Save the **access key id** + **secret**.

### 3. hearthscale.com onto Cloudflare
If the domain isn't on Cloudflare yet: Cloudflare dashboard → **Add a site** →
`hearthscale.com` → Free plan → switch the nameservers at your registrar → wait for
**Active**. Set the zone's SSL/TLS mode to **Full**.

### 4. Cloudflare Tunnel (new — separate from your personal site's tunnel)
Zero Trust → Networks → Tunnels → **Create a tunnel** → type **Cloudflared** →
name it (e.g. `hearthscale`) → **Save**. Copy the **tunnel token** (the long string
after `--token`). Don't run the install command anywhere — the `cloudflared`
container uses the token. Then **Public Hostname** → Add:
- Subdomain *(blank)* · Domain `hearthscale.com` · Service **HTTP** → `localhost:80`
- (later, for the broker: `broker.hearthscale.com` → HTTP `localhost:80`)

### 5. Google OAuth (only when you want login; skip for the first static deploy)
Google Cloud console → OAuth consent screen (External; scopes `openid email profile`)
→ Credentials → **Create OAuth client ID → Web application**. Authorized redirect URI:
`https://hearthscale.com/api/auth/google/callback`. Save the **client id** + **secret**.

### 6. GitHub repo variables + secrets
In the repo → Settings → Secrets and variables → Actions.

**Variables** (not secret — this is why `deploy.yml` needs no editing):

| Variable | Value |
|---|---|
| `SERVICE_NAME` | your new Lightsail container-service name |
| `AWS_REGION` | its region, e.g. `eu-central-1` |

**Secrets:**

| Secret | Value |
|---|---|
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | from step 2 |
| `DATABASE_URL` | PlanetScale `hearthscale_app` connection string (step 1) |
| `PUBLIC_URL` | `https://hearthscale.com` |
| `SITE_DOMAIN` | `hearthscale.com` |
| `BETTER_AUTH_SECRET` | `openssl rand -hex 32` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | step 5 (optional at first) |
| `ADMIN_EMAILS` | your email (comma-separated allowlist) |
| `CLOUDFLARE_TUNNEL_TOKEN` | step 4 — **add this last** |

### 7. Deploy
Merge to `main` (or run the workflow manually). First run **creates** the Nano service
and rolls out `caddy + app` (+ `cloudflared` once its token is set). Verify:
`https://hearthscale.com/api/health` → 200, reporting `db: configured`.

> **Tip (from the hosting doc):** deploy once **without** `CLOUDFLARE_TUNNEL_TOKEN` to
> confirm the app is healthy on the raw `*.cs.amazonlightsail.com` URL, then add the
> token and redeploy to bring the custom domain online. Easier to debug in two steps.

---

## Local development

```bash
pnpm install
pnpm dev          # Express :3001 + Vite :5173 in parallel
# full container mirror (needs Docker running):
docker compose up --build   # → http://localhost:8080
```

Health check: `curl http://localhost:8080/api/health` → 200.

---

## Gotchas (from HOSTING-HANDOFF §6 — real)

- **A Lightsail deployment replaces the ENTIRE service.** Keep all of this project's
  containers in this one workflow, and give it its **own** service — never point a
  second workflow at the same `SERVICE_NAME`.
- **No persistent storage in container services.** All durable state is in PlanetScale.
  Never run a DB container here.
- **Shared Nano RAM (512 MB).** caddy + app + cloudflared fit; if the app gets
  memory-hungry, bump to `--power micro`.
- **The health check gates the deploy.** Non-200 through Caddy → automatic rollback.
- **Cloudflare does TLS, not Caddy.** Keep `auto_https off`; zone SSL/TLS = **Full**.

# Deploy runbook — Hearthscale static site

The stack, in one line: **one pnpm monorepo → one Docker image (Express serving a
Vite/React SPA) → AWS Lightsail Container Service → Cloudflare Tunnel → `hearthscale.com`.**

Scope right now is a **static site** — no database, no auth. The build/deploy is
automated in [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml).
Architecture background: [`ARCHITECTURE-HANDOFF.md`](ARCHITECTURE-HANDOFF.md) and
[`HOSTING-HANDOFF.md`](HOSTING-HANDOFF.md). (PlanetScale + Better Auth wiring lived
here in git history on the `webapp` branch — pull it back when the dashboard lands.)

---

## What only you can do (one-time setup)

### 1. AWS IAM user for deploys
Create an IAM user with programmatic access and a policy allowing `lightsail:*`.
Save the **access key id** + **secret**.

### 2. hearthscale.com onto Cloudflare
If the domain isn't on Cloudflare yet: dashboard → **Add a site** → `hearthscale.com`
→ Free plan → switch the nameservers at your registrar → wait for **Active**. Set the
zone's SSL/TLS mode to **Full**.

### 3. Cloudflare Tunnel (new — separate from your personal site's tunnel)
Zero Trust → Networks → Tunnels → **Create a tunnel** → **Cloudflared** → name it
→ **Save**. Copy the **tunnel token**. Then **Public Hostname** → Add:
- Subdomain *(blank)* · Domain `hearthscale.com` · Service **HTTP** → `localhost:80`

### 4. GitHub repo variables + secrets
Repo → Settings → Secrets and variables → Actions.

**Variables** (this is why `deploy.yml` needs no editing):

| Variable | Value |
|---|---|
| `SERVICE_NAME` | your new Lightsail container-service name |
| `AWS_REGION` | its region, e.g. `eu-central-1` |

**Secrets:**

| Secret | Value |
|---|---|
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | from step 1 |
| `PUBLIC_URL` | `https://hearthscale.com` |
| `SITE_DOMAIN` | `hearthscale.com` |
| `CLOUDFLARE_TUNNEL_TOKEN` | from step 3 ✅ (already added) |

### 5. Deploy
Merge to `main` (or run the workflow manually). First run **creates** the Nano
service and rolls out `caddy + app + cloudflared`. Verify:
`https://hearthscale.com/api/health` → 200, and the landing page loads with a valid
Cloudflare certificate.

> **Tip (from the hosting doc):** if a domain-level thing misbehaves, the app is also
> reachable on the raw `*.cs.amazonlightsail.com` URL for debugging.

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
  containers in this one workflow, and give it its **own** service.
- **The health check gates the deploy.** Non-200 through Caddy → automatic rollback.
- **Cloudflare does TLS, not Caddy.** Keep `auto_https off`; zone SSL/TLS = **Full**.

# Deploy runbook — Hearthscale static site

The stack, in one line: **one pnpm monorepo → one Docker image (Express serving a
Vite/React SPA) → AWS Lightsail Container Service → Cloudflare Tunnel → `hearthscale.com`.**

Scope right now is a **static site** — no database, no auth. The build/deploy is
automated in [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml).
Architecture and the DB/auth build plans: [`ARCHITECTURE.md`](ARCHITECTURE.md).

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

- Subdomain _(blank)_ · Domain `hearthscale.com` · Service **HTTP** → `localhost:80`

### 4. GitHub secrets

Repo → Settings → Secrets and variables → Actions. The service name (`hearthscale`)
and region (`eu-west-2`) are hardcoded in `deploy.yml` — not secret, no variables
needed. So the only secrets are:

| Secret                                        | Value                          |
| --------------------------------------------- | ------------------------------ |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | from step 1                    |
| `CLOUDFLARE_TUNNEL_TOKEN`                     | from step 3 ✅ (already added) |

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

## Gotchas (real — learned the hard way)

- **A Lightsail deployment replaces the ENTIRE service.** Keep all of this project's
  containers in this one workflow, and give it its **own** service.
- **The health check gates the deploy.** Non-200 through Caddy → automatic rollback.
- **Cloudflare does TLS, not Caddy.** Keep `auto_https off`; zone SSL/TLS = **Full**.

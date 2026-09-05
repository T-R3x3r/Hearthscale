# Codebase digest: how `main` deploys, and what the merge costs

Topic: `main-deploy`. Date: 2026-09-05. Branches: `main` at `91b5c80`
(2026-08-13), `feat/greenfield` at `60e9f49`. Repository root:
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale` (paths are relative to it).
Everything on `main` was read with `git show main:<path>`; `main` was never
checked out and nothing in the repository was changed.

This digest maps the live pipeline that puts `hearthscale.com` and the api on
the internet today, states exactly what `feat/greenfield` deleted out from under
it, and lists the changes a merge needs. Simon decided on **2026-09-05** that
`feat/greenfield` merges into `main` once the launch plan is built, so this is
no longer a hypothetical.

---

## 0. The one fact that reframes everything

**The merge is a fast-forward.** `main` is an ancestor of `feat/greenfield`:

```
git merge-base main feat/greenfield  ->  91b5c804…  (= main's tip)
git rev-list --count feat/greenfield ^main  ->  229
git rev-list --count main ^feat/greenfield  ->  0
```

There is no conflict to resolve, no cherry-pick, and no split history. The merge
is one `git push` of 229 commits, and the moment it lands **`main`'s tree
becomes the branch's tree**. That is the danger, not the difficulty: the branch
deleted the whole deployment apparatus, so a fast-forward silently removes the
pipeline rather than breaking it loudly.

`docs/launch/03-account-and-pairing.md:1184-1191` (open question 2) frames this
as a choice between deploying from the branch and cherry-picking onto `main`.
The cherry-pick alternative is dead on the facts above: there is nothing to
cherry-pick onto, because `main` has no commits the branch lacks. The only
question left is what the pipeline becomes.

---

## 1. Canon that binds this topic

- `AGENTS.md:8-9` — "**It merges to `main` once the launch plan in `docs/launch/`
  is built, and not before.**"
- `AGENTS.md:12-13` — "There are **no CI workflows**. Nothing is checked
  automatically — run the commands below yourself."
- `AGENTS.md:107-111` — "`api/` Express — the §11 accounts and device-directory
  cloud service. It deploys from `main` (Lightsail); this branch reaches it by
  merging once the launch plan is built, so the platform's `/account/*` routes
  and the Account card are unbuilt and it has never run against this rebuild
  (PLATFORM.md §13)."
- `AGENTS.md:167-171` ("What is currently red") — "`apps/landing` still links to
  `app.hearthscale.com`, the deleted web app" and "`apps/api`'s static-dist path
  looks for a folder that no longer exists."
- `PLATFORM.md:142-146` (§2 rule 13) — "Four consumers render outside the
  Electron client: the installer, the api-served approval page, the server app's
  dashboard and `apps/landing`." Every one of them renders from `packages/ui`.
- `PLATFORM.md:1785-1787` (§11) — "`apps/api` and `packages/db` survive as the
  **device directory**, the download endpoints and the waitlist, and nothing
  else".
- `PLATFORM.md:1819-1822` (§11) — "It has never run against the deployed api,
  because the api deploys from `main` and this branch does not merge. It gets a
  slice and a line in the release script. The domain that hosts it and the OAuth
  client document is one hardening decision (registry lock, CAA)."
- `PLATFORM.md:1849` (§12 tree) — `landing/  hearthscale.com`; `PLATFORM.md:1860`
  — `infra/caddy/  the public router for the site and the api`. §12's tree names
  **no** `.github/`, no `Dockerfile` and no `docker-compose.yml`.
- `PLATFORM.md:1973-1980` (§13 Build status, Deferred) — "none of it has run
  against the deployed api, because the api deploys from `main` and this branch
  does not merge."
- `PLATFORM.md:2198` (§14 Open) — "The domain: registry lock and CAA, one
  decision for the api and the OAuth client document."
- `PLATFORM.md:771` and `PLATFORM.md:2342` (§17) — "The public OpenAI-compatible
  host `api.hearthscale.com/v1`. Struck; the endpoint is local, on `hearthp`."

Two of these stop being true the day the merge lands: `AGENTS.md:107-111` and
`PLATFORM.md:1819-1822` / `1973-1980` all describe the merge as the thing that
has not happened. They are the canon edits the merge itself carries.

---

## 2. The pipeline on `main`, end to end

One line, from `docs/DEPLOY.md:3-5`: "one pnpm monorepo → the app and broker
containers on one AWS Lightsail Container Service → Caddy → Cloudflare Tunnel →
Postgres on PlanetScale."

### 2.1 Four workflows

| File | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/deploy.yml` | `push: branches: [main]`, `workflow_dispatch` (`:11-24`) | The whole web deployment |
| `.github/workflows/ci.yml` | `pull_request`, `workflow_call`, `workflow_dispatch` (`:24-27`) | The suite. No `push` trigger, deliberately: `deploy.yml` calls it |
| `.github/workflows/release.yml` | `push: tags: client-v*`, `workflow_dispatch` (`:46-52`) | Builds and publishes the two **Tauri** desktop clients from `client/` |
| `.github/workflows/client.yml` | `pull_request` and `push: main`, path-scoped to `client/**` and `packages/protocol/**` (`:48-59`) | Rust checks on Linux and Windows |

`deploy.yml` is three jobs.

**`ci` (`deploy.yml:33-35`)** — `uses: ./.github/workflows/ci.yml`. Skipped only
on an explicit `skip_checks` dispatch. `ci.yml:61-71` runs, in order:
`pnpm install --frozen-lockfile`, `pnpm --filter @hearthscale/web exec playwright
install --with-deps chromium`, `pnpm typecheck`, `pnpm lint`, `pnpm test`,
`pnpm build`, `pnpm test:e2e`, against a `postgres:16-alpine` service on port
5433 (`ci.yml:35-52`).

**`shippable` (`deploy.yml:55-101`)** — a diff filter, separate from the trigger
on purpose (the header comment at `:1-10` records why: a `paths-ignore` on the
trigger once let an untested commit ship). It excludes `^docs/`, `^client/`,
`\.md$`, `^apps/web/e2e/`, `^apps/web/playwright\.config\.ts$` and
`^\.github/workflows/` (`:86-92`); anything else means "this commit can change
an image, deploy". The list is declared to mirror `.dockerignore`.

**`deploy` (`deploy.yml:103-403`)** — `environment: production`, concurrency
group `deploy-lightsail` with `cancel-in-progress: false` (`:112-118`).

### 2.2 The installer is fetched, not built

`deploy.yml:126-217` is the largest step in the workflow and it exists only to
put an installer inside the api image. It picks the newest published,
non-prerelease `client-v*` Release of the **same private repository**
(`:135-139`), requires exactly one matching asset, verifies its SHA-256 against
the digest GitHub recorded at upload (`:174-195`), and stages it under a stable
name in `.release/` (`:196-200`). The DMG is required; the Windows installer is
optional with a warning (`:210-217`). `docs/DEPLOY.md:174-177` records the
deliberate disconnect: "A `client-v*` release does not deploy or restart
Lightsail. Its DMG becomes the website's current download on the next ordinary
`main` web deploy."

### 2.3 Three images

`deploy.yml:261-271`:

```
docker build -t app:latest .                                # root Dockerfile
docker build -t broker:latest -f apps/broker/Dockerfile .
docker build -t caddy:latest infra/caddy
```

and, between them, an assertion that the staged installer actually landed inside
the app image (`:262-268`: `test -s /app/downloads/Hearth.dmg`). All three are
pushed to Lightsail's own registry (`:292-297`) and older images are pruned to
six (`:275-284`).

### 2.4 What is inside the app image — and whether `packages/ui/dist` reaches it

`Dockerfile:6-15` copies **four** manifests only — the root, `apps/web`,
`apps/api`, `packages/db` — then runs `pnpm install --frozen-lockfile`. Then
`Dockerfile:18-19` copies the rest of the context and runs `pnpm -r run build`.
Then `Dockerfile:24`:

```
RUN pnpm --filter @hearthscale/api deploy --prod --legacy /prod/api
```

The runner stage (`Dockerfile:40-50`) keeps three things:

```
COPY --from=builder /prod/api ./                     # api dist + prod node_modules
COPY --from=builder /app/apps/web/dist ./public      # the SPA
COPY --from=builder --chown=node:node /prod/downloads ./downloads
ENV FRONTEND_DIST=/app/public
ENV CLIENT_DMG_PATH=/app/downloads/Hearth.dmg
ENV CLIENT_WINDOWS_EXE_PATH=/app/downloads/Hearth-setup.exe
```

`Dockerfile:57-58` sets a container `HEALTHCHECK` on `/api/health` against
`127.0.0.1` (the comment records that `localhost` resolves to `::1` first in this
image and the server binds IPv4). `Dockerfile:61` runs `node dist/server.js`.

**Does `packages/ui/dist` reach the api image? Today: only as bundled bytes.**
`packages/ui` is not in the manifest list at `Dockerfile:11-15`, and the api does
not depend on it (`apps/api/package.json` on both branches lists `@hearthscale/db`,
`better-auth`, `drizzle-orm`, `express` and nothing else). It reaches the image
one way only: `apps/web` depends on it (`apps/web/package.json` on `main`,
`"@hearthscale/ui": "workspace:*"`), `pnpm -r run build` builds it, and Vite
bundles it into `apps/web/dist`, which becomes `/app/public`. There is no
`/ui/*` mount and no `packages/ui/dist` folder in the runner.

That is not a guess: the last green deploy's log (run `31651043436`, headSha
`91b5c80`, 2026-08-12) shows the builder's install at "Scope: all 4 workspace
projects", then `pnpm -r run build` widening to "Scope: all 8 workspace projects"
and running `packages/ui build$ tsc -p tsconfig.build.json && node
scripts/vendor-rig.mjs && tailwindcss -i src/theme.css -o dist/ui.css`. The
partial manifest copy survives because `--frozen-lockfile` links workspace
dependencies from the lockfile without needing the target directory to exist yet;
`COPY . .` then fills them in and the recursive build re-resolves. It works, but
it works by accident of ordering, and it is the exact mechanism plan 03 slice 7
needs to become deliberate.

### 2.5 The service, the router and the tunnel

`deploy.yml:235-238` creates the container service if absent: **`nano`, scale 1**,
in `eu-west-2`, named `hearthscale` (`:26-28`).
`docs/ARCHITECTURE.md:30-31` records the same two rows: "AWS Lightsail Container
Service (nano) behind Caddy + a Cloudflare Tunnel — the whole MVP, product
included (decided 2026-07-25)" and "Drizzle ORM + node-postgres → PlanetScale
Postgres, in a dedicated `hearthscale` schema".

The deployment is built as JSON with `jq` (`deploy.yml:326-374`) and holds four
containers:

| Container | Ports | Environment set by the workflow |
| --- | --- | --- |
| `caddy` (`:337-341`) | `80: HTTP` | `SITE_DOMAIN=hearthscale.com`, `SITE_UPSTREAM=localhost:3001` |
| `app` (`:342-360`) | `3001: HTTP` | `NODE_ENV`, `PORT`, `PUBLIC_URL=https://app.hearthscale.com`, `SITE_DOMAIN=hearthscale.com`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BROKER_URL=http://localhost:3002`, `INTERNAL_API_SECRET`, `ADMIN_EMAILS` |
| `broker` (`:361-374`) | `3002: HTTP` | `NODE_ENV`, `PORT`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `INTERNAL_API_SECRET`, `ALLOWED_ORIGINS=https://app.hearthscale.com,https://hearthscale.com` |
| `cloudflared` (`:377-391`) | none — it dials out | `TUNNEL_TOKEN`; added **only** when `CLOUDFLARE_TUNNEL_TOKEN` is set |

The public endpoint is `caddy:80` with a health check on `/api/health`
expecting 200 (`deploy.yml:395-400`), which is why `apps/api/src/routes/health.ts`
carries the comment "must return 200. This is the Lightsail health check AND the
Docker healthcheck".

`infra/caddy/Caddyfile` on `main` holds `auto_https off` and `admin off`
(`:7-10`), one vhost `http://broker.{$SITE_DOMAIN}` → `BROKER_UPSTREAM` (`:15-17`),
and one catch-all `:80` with `encode zstd gzip` → `SITE_UPSTREAM` (`:21-24`).
Cloudflare terminates TLS at the edge and the tunnel carries traffic to Caddy on
`localhost:80` with the real `Host` header preserved (`Caddyfile:1-5`).
`infra/caddy/Dockerfile:3-5` is `caddy:2-alpine` plus that one file.

Four Cloudflare public hostnames all point at `http://localhost:80`
(`docs/DEPLOY.md:69-78`): `hearthscale.com`, `app.hearthscale.com`,
`admin.hearthscale.com`, `broker.hearthscale.com`. The catch-all sends the first
three to the app container; the SPA picks its surface from the hostname alone
(`apps/landing/src/surface.ts:18-25`, still present on the branch).

### 2.6 Secrets and environment names that exist today

From `deploy.yml:222-225,312-321` and the table at `docs/DEPLOY.md:126-141`.
GitHub **environment**: `production`. GitHub **secrets**:

`AWS_ACCESS_KEY_ID` · `AWS_SECRET_ACCESS_KEY` · `CLOUDFLARE_TUNNEL_TOKEN` ·
`DATABASE_URL` (the PlanetScale URL for the `hearthscale_app` role) ·
`BETTER_AUTH_SECRET` · `GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET` ·
`INTERNAL_API_SECRET` · `ADMIN_EMAILS` (optional).

Non-secret values the deployment sets directly: `PUBLIC_URL`, `SITE_DOMAIN`,
`BROKER_URL`, `ALLOWED_ORIGINS`, `NODE_ENV`, `PORT`, `SITE_UPSTREAM`
(`docs/DEPLOY.md:146-158`).

`release.yml:23-32` holds a second, disjoint secret set for macOS signing and
notarization: `APPLE_CERTIFICATE_P12`, `APPLE_CERTIFICATE_PASSWORD`,
`APPLE_SIGNING_IDENTITY`, `APPLE_NOTARY_KEY_P8`, `APPLE_NOTARY_KEY_ID`,
`APPLE_NOTARY_ISSUER_ID`. Windows ships unsigned (decided 2026-07-29, recorded
in the same comment).

### 2.7 The local mirror

`docker-compose.yml` builds the same three images and adds a disposable
`postgres:16-alpine` on host port 5433 with a `tmpfs` data directory (`:61-77`).
Caddy reaches the app by **service name** there (`SITE_UPSTREAM: app:3001`,
`:41-52`), not by `localhost`, because compose gives each container its own
network namespace. `docs/DEPLOY.md:273-280`: `docker compose up --build`, then
`http://localhost:8080/app`.

### 2.8 Two operational rules worth keeping

- **A Lightsail deployment replaces the entire service** (`docs/DEPLOY.md:307-315`,
  and the `shippable` job's own comment at `deploy.yml:37-40`). Shipping a
  byte-identical image costs a real outage for nothing. That is why the filter
  exists at all.
- **A green deploy workflow does not mean the new image is live**
  (`docs/DEPLOY.md:225-229`). The final step only *creates* the deployment; the
  rollout is asynchronous, and both container sets serve through the same tunnel
  until the new one is healthy.

---

## 3. How the site is served — the same three lines on both branches

`apps/api/src/app.ts` is nearly identical either side of the merge. On
`feat/greenfield`, `:62-67`:

```ts
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));
const distDir = resolveFrontendDist();
if (distDir) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}
```

`resolveFrontendDist()` (`app.ts:19-26`) takes `config.frontendDist`
(`config.ts:18`, `FRONTEND_DIST`) if it exists, else a sibling `../web/dist`.
**That sibling is the branch's red item**: `apps/web` was deleted, so the second
branch can never resolve and `FRONTEND_DIST` is in practice the only input
(`AGENTS.md:170-171`).

Three consequences the launch plans already lean on, all verified in
`_research/ext-docs-help.md` §1.2 and restated at
`docs/launch/11-documentation.md:155-172`:

1. `express.static` runs **before** the SPA fallback, so a file emitted at
   `dist/docs/permissions/index.html` is served at `/docs/permissions/` with no
   change to Caddy, Cloudflare or DNS.
2. The fallback answers **HTTP 200** for every unmatched path, so a React "not
   found" page inside it lies to crawlers and link checkers. Plan 11 slice 1
   fixes this.
3. `vite preview` is not this server. Every check about serving order, redirects
   or status must run against `apps/api` with `FRONTEND_DIST` set.

The api's other public surfaces on the branch: `/api/health`
(`routes/health.ts:13`), `/api/downloads/macos` and `/api/downloads/windows`,
both session-gated with a 401 and a 503 when the file is absent
(`routes/downloads.ts:19-50`), the waitlist, the admin routes, and the §11
account routes `link.ts` and `directory.ts` (`app.ts:51-56`).

---

## 4. What the branch deleted that `main`'s pipeline still expects

`git diff --diff-filter=D --name-only main feat/greenfield`, collapsed to roots:

```
.dockerignore        Dockerfile          docker-compose.yml
.github/workflows/   (deploy, ci, release, client — all four)
apps/broker/         apps/web/           client/
packages/protocol/   packages/fake-device/
docs/ARCHITECTURE.md docs/DEPLOY.md      docs/BRAND.md docs/DESIGN.md
docs/NAMING.md       docs/PRODUCT.md     docs/mvp/
web/index.html web/favicon.* web/site.webmanifest
```

Confirmed absent from the branch's index: `git ls-files` matches nothing for
`Dockerfile`, `docker-compose`, `.dockerignore` or `.github`. The branch keeps
`infra/caddy/` (both files), `apps/api`, `packages/db` and `.env.example`.

What survives, changed: `git diff --stat main feat/greenfield -- apps/api
packages/db infra` is **1999 insertions, 3173 deletions across 30 files**. The
substance:

- **Deleted routes**: `catalog.ts`, `conversations.ts` (882 lines), `devices.ts`,
  `pair.ts`, `runtime.ts`, and 240 lines of `admin.ts`.
- **New routes**: `link.ts` (237 lines) and `directory.ts` (58 lines) — the §11
  device-linking half.
- **`packages/db`**: `schema.ts` loses 253 lines; two migrations added,
  `0009_linked_device.sql` and `0010_relay_era_pruned.sql`.
- **`infra/caddy/Caddyfile`**: the `broker.{$SITE_DOMAIN}` vhost is gone; one
  catch-all remains (`:11-16`). `SITE_DOMAIN` is no longer read by the file at
  all — only `SITE_UPSTREAM` is.
- **`apps/api/src/app.ts`**: the JSON body limit drops from `1mb` to `64kb`
  (`:49`), and the router list is rewritten.

Everything `main`'s pipeline reaches for that no longer exists:

| The pipeline expects | Where | Gone because |
| --- | --- | --- |
| `apps/broker/Dockerfile` | `deploy.yml:270` | `apps/broker` deleted |
| `apps/web/dist` | `Dockerfile:46` | `apps/web` deleted; the site is `apps/landing` |
| `apps/web/package.json` | `Dockerfile:12` | same |
| `@hearthscale/web` + Playwright | `ci.yml:62` | same; the branch's root `package.json` has no `test:e2e` script |
| `client/` | `.dockerignore:13`, `client.yml:51-58`, `release.yml` throughout | the desktop client is `apps/desktop` (Electron), not `client/` (Tauri) |
| `packages/protocol` | `client.yml:52` | deleted; `packages/contract` replaces it |
| a `client-v*` Release with a `Hearth*.dmg` | `deploy.yml:135-217` | the release train is Tauri's and is deleted |
| `apps/web/e2e/`, `playwright.config.ts` | `.dockerignore:20-21`, `deploy.yml:90-91` | deleted; no programmatic tests on this branch |
| `BROKER_UPSTREAM` in the Caddyfile | `docker-compose.yml:47` | the vhost is gone |

---

## 5. What breaks the day the merge lands

Ordered by how quietly each one fails.

1. **Nothing deploys, and nothing says so.** The branch has no `.github/`, so
   after the fast-forward the repository has no workflows at all. No run is
   queued, no run fails, no notification is sent. `hearthscale.com` keeps
   serving the image built from `91b5c80` on 2026-08-12 — the pre-greenfield
   relay product, with `app.`, `admin.` and `broker.` all live — **indefinitely**.
   This is the single most important consequence of the merge and the one the
   launch plan must not discover after the fact.
2. **The live site and the merged tree disagree about the whole product.** The
   deployed SPA is `apps/web`, which the branch deleted; the deployed api serves
   `/api/conversations`, `/api/devices` and `/api/pair`, which the branch
   deleted; the deployed database still carries the four relay-era tables that
   `0010_relay_era_pruned.sql` drops. The first deploy from the merged tree is
   therefore a **breaking** change to a live origin, not an update.
3. **If the workflows are restored unchanged, `ci` fails at its second step.**
   `ci.yml:62` runs `pnpm --filter @hearthscale/web exec playwright install`,
   and `@hearthscale/web` does not exist. `pnpm test:e2e` (`ci.yml:69`) is not a
   script on the branch's root `package.json`. A red `ci` blocks `deploy` by
   design (`deploy.yml:107-110`).
4. **If the Dockerfile is restored unchanged, the image build fails or bloats.**
   `Dockerfile:12` copies `apps/web/package.json`; `Dockerfile:46` copies
   `apps/web/dist`. Worse, `Dockerfile:19`'s `pnpm -r run build` would now try to
   build `apps/desktop` (`"build": "electron-vite build"`,
   `apps/desktop/package.json:9`), `apps/inference/shell/ui`, `bundled/*`,
   `examples/*` and `tools/*` inside a `node:22-alpine` image, with
   `pnpm-workspace.yaml`'s `allowBuilds: electron: true` pulling the Electron
   runtime down on install. The api image must build the api, `packages/db`,
   `packages/ui` and `apps/landing`, and nothing else.
5. **`.dockerignore` would silently empty the documentation tree.**
   `.dockerignore:5-7` excludes `docs`, `web` and **`*.md`**. Plan 11's sources
   are `apps/landing/docs/<path>.md`
   (`docs/launch/11-documentation.md:356-357,422-425`) and its build step reads
   them. With that line in place, `COPY . .` delivers zero markdown files,
   `build-docs.mjs` emits an empty `dist/docs/`, the image builds green, and
   every documentation URL the client ships 404s. This is the most dangerous
   single line in the merge.
6. **The `shippable` filter inverts.** Its exclusions (`deploy.yml:86-92`) name
   `^client/` and `^apps/web/e2e/`, both now gone, and nothing else large. After
   the merge, every commit to `apps/desktop`, `apps/inference`, `packages/agent`,
   `packages/platform`, `bundled/` or `examples/` counts as image-affecting and
   **replaces the whole Lightsail service** — an outage per desktop commit, for a
   change that cannot alter the api image. The filter must be rewritten as an
   allow-list (`apps/api`, `apps/landing`, `packages/db`, `packages/ui`,
   `infra/caddy`, the Dockerfile, the lockfile) rather than a deny-list.
7. **The installer staging step points at nothing.** `deploy.yml:126-217`
   requires exactly one `Hearth*.dmg` on a `client-v*` Release, and
   `deploy.yml:262-268` asserts it landed in the image. There will never be
   another `client-v*` release: `release.yml` builds `client/app` with Tauri, and
   `client/` is deleted.

---

## 6. The exact list of pipeline changes a merge needs

Written as the work, not as prose. Nothing here invents a hosting decision;
where one is missing it is named as a gap in §8.

**Delete outright.**

- `.github/workflows/client.yml` — its two path filters name deleted trees.
- `.github/workflows/release.yml` in its current form — it is the Tauri release
  train. Plan 10 slice 7 writes its replacement
  (`docs/launch/10-distribution-updates-performance.md:881-960`), which publishes
  Electron artefacts to a **separate public releases repository** and runs no
  tests.
- `deploy.yml:126-217` (the whole "Stage latest client release" step) and
  `deploy.yml:262-268` (the two image assertions).
- `Dockerfile:26-37` (the `.release/` staging), `:47` (the downloads copy) and
  `:49-50` (`CLIENT_DMG_PATH`, `CLIENT_WINDOWS_EXE_PATH`).
- `deploy.yml:270` (the broker image), `:294-295` and the broker's push/ref
  plumbing, and the whole `broker` container block at `:361-374`.
- The `docker-compose.yml` `broker` service (`:23-39`) and Caddy's
  `BROKER_UPSTREAM` (`:47`).
- The `INTERNAL_API_SECRET` and `ALLOWED_ORIGINS` names — both existed only for
  the app↔broker pair.
- The `broker.hearthscale.com` Cloudflare hostname (`docs/DEPLOY.md:69-78`), and
  `app.`/`admin.` if the branch's one-origin shape holds (§8).

**Rewrite.**

- `ci.yml` — either delete it (the branch has no programmatic tests, and
  `AGENTS.md:12-13` says so), or reduce it to `pnpm install --frozen-lockfile`,
  `pnpm typecheck`, `pnpm lint`, `pnpm build`. It must lose the Playwright step,
  `pnpm test:e2e`, and the Postgres service. Plan 10 already amends
  `AGENTS.md:12-13` to name exactly one workflow that "runs no tests"
  (`docs/launch/10-distribution-updates-performance.md:958-960,1746-1747`); a
  deploy workflow is a second one, and the same sentence must name both.
- `deploy.yml:86-92` — the deny-list becomes an allow-list, per §5 item 6.
- `Dockerfile:11-15` — copy the manifests the api image actually needs: root,
  `apps/api`, `apps/landing`, `packages/db`, `packages/ui`.
- `Dockerfile:19` — `pnpm -r run build` becomes a filtered build:
  `pnpm --filter @hearthscale/ui --filter @hearthscale/db --filter
  @hearthscale/api --filter @hearthscale/landing run build`. Order matters:
  `packages/ui` must build before `apps/landing`, and `apps/landing`'s docs step
  must run before the dist is copied.
- `Dockerfile:46` — `apps/web/dist` becomes `apps/landing/dist`.
- `.dockerignore` — delete the `*.md` line (§5 item 5), delete `client`, delete
  the `apps/web/e2e` pair, and **add** the branch's large trees:
  `apps/inference`, `apps/desktop`, `bundled`, `examples`, `tools`,
  `.design-sync`, `web/brand`. It must keep mirroring `shippable`'s list, which
  is the rule the original file's comment states.
- `app.ts:19-26` — the `../web/dist` sibling branch is deleted, leaving
  `FRONTEND_DIST` as the only input. Plan 11 already carries this
  (`docs/launch/11-documentation.md:1070-1078`) and code principle 3 forbids
  keeping it.
- `deploy.yml:342-360` — the `app` container's environment loses `BROKER_URL`
  and `INTERNAL_API_SECRET`, and `PUBLIC_URL` moves off
  `https://app.hearthscale.com` to whatever plan 03 open question 1 decides.
- `infra/caddy/Caddyfile` — already correct on the branch (`:11-16`). The only
  remaining work is that `deploy.yml:340` still passes `SITE_DOMAIN` to a file
  that no longer reads it; drop it.
- `docker-compose.yml` — reduce to `app` + `caddy` + `postgres`.

**Add.**

- A `packages/ui` build inside the api image that survives `pnpm deploy`. Plan 03
  makes `@hearthscale/ui` a real dependency of `apps/api`
  (`docs/launch/03-account-and-pairing.md:378-381`), which is what makes
  `Dockerfile:24`'s `pnpm --filter @hearthscale/api deploy --prod --legacy`
  carry `packages/ui/dist` into `/prod/api/node_modules`. That only works if the
  filtered build in the line above runs first. Without the dependency, the
  approval page has no stylesheet and no components.
- `react` and `react-dom` as api dependencies, for `renderToStaticMarkup`
  (`docs/launch/03-account-and-pairing.md:378-381`).
- A `main`-push deploy trigger that does not fire on desktop work, per §5 item 6.
- Whatever the merge commit itself must write into canon: `AGENTS.md:8-9`,
  `AGENTS.md:107-111`, `PLATFORM.md:1819-1822` and `PLATFORM.md:1973-1980` all
  describe a merge that has not happened.

**Do not change.**

- The Lightsail service name (`hearthscale`), its region (`eu-west-2`), its size
  (`nano`, scale 1), the public endpoint on `caddy:80` and the `/api/health`
  check, `PlanetScale` as the database, and the Cloudflare Tunnel. None of them
  depends on anything the branch deleted, and every one is a decision recorded in
  `docs/ARCHITECTURE.md:30-31` that the branch never reversed.
- `BETTER_AUTH_SECRET`, `DATABASE_URL`, `GOOGLE_CLIENT_ID`,
  `GOOGLE_CLIENT_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
  `CLOUDFLARE_TUNNEL_TOKEN`. `docs/DEPLOY.md:343-344` — never rotate
  `BETTER_AUTH_SECRET` casually; existing session cookies are signed with it.
- The `production` GitHub environment and the `deploy-lightsail` concurrency
  group.

---

## 7. Where `main` contradicts the branch's canon

| On `main` | The branch's canon | The contradiction |
| --- | --- | --- |
| `deploy.yml:348` sets `PUBLIC_URL=https://app.hearthscale.com`; `docs/DEPLOY.md:69-78` lists four hostnames | `PLATFORM.md:1849` — `landing/  hearthscale.com`; §17 struck the web app; `AGENTS.md:169-170` calls the `app.` link dead | The live origin is a host the rebuild does not have. Plan 03 open question 1 recommends the apex, with `app.` and `admin.` deleted |
| `docs/DEPLOY.md:231-250` documents `admin.hearthscale.com`, gated on `user.role`, with `ADMIN_EMAILS` as the bootstrap | `PLATFORM.md:1823-1824` (§11) — "The operator-console question — whether a zero-knowledge product should have an admin view over other people's accounts at all — stays open (§14)" | A console canon has not decided on is live and reachable today |
| `deploy.yml:126-217` + `Dockerfile:31-37` bake a signed installer into the api image; `downloads.ts` gates it behind a session | `PLATFORM.md:1785-1787` still names "the download endpoints" as one of three things `apps/api` survives as | Plan 10 strikes both canon lines and deletes the routes (`10-…:512-525`); Q92 recommends a public download. Until that lands, canon and the plan disagree |
| `release.yml` publishes `client-v*` assets to the **private source repository** | Plan 10 D-d: a public `T-R3x3r/hearthscale-releases` holding no source (`10-…:490-499`), with the feed name baked into every shipped `app-update.yml` | Two incompatible release destinations. Q83 decides |
| `.github/workflows/*` exist and gate `main` | `AGENTS.md:12-13` — "There are **no CI workflows**" | True today only because the branch deleted them; false again the moment either a deploy or a release workflow lands |
| `apps/api/src/routes/link.ts:214-236` hand-writes the approval page's HTML, CSS and mark | `PLATFORM.md:142-146` (§2 rule 13) — the api-served approval page is one of four `packages/ui` consumers | A live canon violation on the branch. Plan 03 slice 2b fixes it, and the fix is what makes `packages/ui` in the api image a requirement rather than a nicety |
| `PLATFORM.md` §12's tree names `infra/caddy/` but no `.github/` and no `Dockerfile` | — | The tree does not describe the repository either before or after the merge. Plan 10 already adds `.github/workflows/` (`10-…:1634`); the deploy artefacts need the same treatment |

---

## 8. What plans 03, 10 and 11 must say about deployment

`README.md:646` records the hole plainly: "An **owner for the marketing site**
and the `FRONTEND_DIST` deploy — Simon — **no launch plan owns it today**."
Q93 recommends splitting it: the deploy to plan 10, the copy pass to a twelfth
plan. This section states what each of the three plans must then carry, in the
words each plan already uses.

### 8.1 Plan 10 — distribution: it owns the deploy, so it owns the pipeline

Plan 10 already owns the release workflow, the signing, the feed and the download
page's mechanics (`10-…:1172-1181`). Taking the api and site deploy adds **one
more slice**, sequenced beside slice 7 (the release pipeline), and it must say:

1. **One workflow, `.github/workflows/deploy.yml`, restored and rewritten to
   §6.** It is the *second* workflow in the repository, beside the release
   workflow, and it runs no tests. The `AGENTS.md:12-13` amendment plan 10
   already writes (`10-…:1746-1747`) must name both, not one.
2. **What the app image contains**, explicitly, because it is the fact plan 03
   waits on: `apps/api`'s compiled `dist` and production `node_modules` (which
   now includes `@hearthscale/ui/dist`, `react` and `react-dom`), plus
   `apps/landing/dist` at `FRONTEND_DIST=/app/public`. No installer, no broker,
   no `apps/web`.
3. **The filtered build**, in order: `packages/ui` → `packages/db` →
   `apps/landing` (which includes the documentation build) → `apps/api`. Never
   `pnpm -r run build`, which would build the Electron client inside an Alpine
   image.
4. **The `.dockerignore` rules**, with the `*.md` exclusion deleted and the
   reason written beside it: the documentation sources are markdown, and the
   build context is where they come from.
5. **The `shippable` allow-list**, with the reason: a Lightsail deployment
   replaces the entire service, and desktop work cannot change the api image.
6. **The unchanged infrastructure**, so nobody re-decides it: Lightsail
   `hearthscale`, `eu-west-2`, `nano`, scale 1; Caddy as the public endpoint on
   `:80`; Cloudflare Tunnel; PlanetScale Postgres; the health check on
   `/api/health`; the `production` environment and its secret names.
7. **The deletion of `apps/api`'s download routes** — already at `10-…:512-525`
   — extended to the pipeline: `deploy.yml`'s staging step, the `Dockerfile`'s
   `.release/` block, `CLIENT_DMG_PATH` and `CLIENT_WINDOWS_EXE_PATH` all go in
   the same commit, and the download page becomes a plain link to
   `https://github.com/<owner>/hearthscale-releases/releases/latest/download/Hearthscale-Setup-x64.exe`
   (`10-…:529-532`).
8. **The merge itself, as a step with an order.** Named in §8.4 below.

### 8.2 Plan 03 — account and pairing: its open question 2 is answered by §0

`03-…:1184-1191` asks how `apps/api` reaches a deployed state "given this branch
never merges", and offers cherry-picking onto `main` as the alternative. Both
halves are now stale:

- The branch **does** merge, and the merge is a fast-forward, so the
  cherry-pick alternative cannot exist. Open question 2's second half should be
  struck and its first half — how `packages/ui/dist` reaches the container —
  kept, now answered concretely: `apps/api` gains `@hearthscale/ui`, `react` and
  `react-dom` as dependencies (`03-…:378-381`), the image builds `packages/ui`
  before running `pnpm --filter @hearthscale/api deploy --prod --legacy`
  (`Dockerfile:24`), and that command carries the built package into
  `/prod/api/node_modules`. Plan 10's slice owns the Dockerfile change; plan 03
  owns the dependency.
- `03-…:395-397` — "the deploy carries no workspace build today (there is no
  `Dockerfile` at HEAD)" — is correct about the branch and wrong about the
  destination: `main`'s `Dockerfile:19` **does** run a workspace build, and it is
  how `packages/ui` reaches the current image at all. The sentence should say
  that the branch has no Dockerfile and that the one being restored builds the
  workspace.
- Slice 7 ("The live origin", `03-…:1152-1166`) keeps all four of its blockers —
  the domain, the Google OAuth client, the legal URLs — but "a deploy path for
  `apps/api` that carries `packages/ui/dist`" stops being an unowned blocker and
  becomes a dependency on plan 10's deploy slice.
- One thing plan 03 must add: **the first deploy from the merged tree is
  breaking.** `0010_relay_era_pruned.sql` drops four live tables, and the api
  applies committed migrations on startup (`docs/DEPLOY.md:266-267`). Whether the
  production PlanetScale database is migrated or replaced is a real decision and
  it is not written anywhere.

### 8.3 Plan 11 — documentation: the host exists, and it is this container

`11-…:155-172` already establishes the decisive mechanism and `11-…:176-180`
already records the gap. What plan 11 must now say:

- **The host is the api container**, with `apps/landing/dist` at
  `FRONTEND_DIST`. Q93's recommendation ("the deploy goes to plan 10") is what
  makes slice 12 ("Publish, and verify on the real host") runnable, and slice 12
  should name the deploy slice it waits on rather than "no plan owns the site".
- **The static docs tree** is `dist/docs/<path>/index.html`, served by
  `express.static` ahead of the SPA fallback (`app.ts:65-66`), compressed at
  Caddy (`Caddyfile:14`) and again at Cloudflare's edge. No route, no vhost, no
  DNS record and no certificate is added — the claim at `11-…:1489` holds
  against the real pipeline.
- **The raw markdown sources must survive the build context.**
  `apps/landing/docs/*.md` are the input of the prerender step
  (`11-…:422-434`), and `.dockerignore:7`'s `*.md` excludes every one of them.
  Plan 11 should state this as a build-time requirement so plan 10's slice
  carries it, and slice 11's link check should run against the built image, not
  only against a local `dist`.
- **`/app.schema.json` is a copied build artefact.** Q94's recommendation is to
  serve it, "copied out of `packages/app-sdk` at build time so there is one
  source of truth". The mechanism is the same one: `apps/landing`'s build writes
  `dist/app.schema.json`, and `express.static` serves it at the `$id`
  `packages/app-sdk/app.schema.json:3` declares —
  `https://hearthscale.com/app.schema.json` — which is also the URL
  `tools/create-hearthscale-app/index.mjs:25` writes into every scaffolded
  manifest. This works only if the site is served from the **apex**, which is
  plan 03 open question 1's recommended default; if the api moves to its own
  subdomain, either the `$id` changes or the apex needs its own static host.
- **The installer download page** points at the GitHub releases repository, not
  at the api. Plan 10 owns the mechanics (§8.1 item 7); plan 11 owns
  `/docs/install/`, which must describe the same URL and the same asset name, and
  must not describe a sign-in gate if Q92 goes public.
- **Slice 12 gains one verification the plan does not have today**: every URL
  checked against the deployed container, not against a local `apps/api` with
  `FRONTEND_DIST` set. The two differ in exactly one way that matters — Caddy and
  Cloudflare sit in front — and `docs/DEPLOY.md:225-229` says a green workflow is
  not proof the new image is answering.

### 8.4 The merge sequence

Ten steps. The order is set by "nothing reaches a live origin before it can
serve it".

1. **Before the merge**, on `feat/greenfield`: land the deploy artefacts —
   `Dockerfile`, `.dockerignore`, `docker-compose.yml` and
   `.github/workflows/deploy.yml` — written to §6, and verify the whole thing
   locally with `docker compose up --build`. The branch is where they are
   authored, because after the fast-forward there is no other branch.
2. Land plan 03's api dependency on `@hearthscale/ui` and the `packages/ui`
   approval page in the same window, so the image being built is the image that
   is wanted.
3. Land plan 11's documentation build and plan 10's download-page rewrite, so
   `apps/landing/dist` is complete before anything publishes it.
4. Verify the built image by hand: `FRONTEND_DIST` serves the site, `/docs/`
   pages resolve with JavaScript disabled, `/app.schema.json` returns JSON,
   `/api/health` returns 200 and an unknown `/api/*` path returns the JSON 404.
5. **Merge.** `git push origin feat/greenfield:main` — a fast-forward of 229
   commits. The merge commit carries the canon edits of §7: `AGENTS.md:8-9`,
   `AGENTS.md:107-111`, `PLATFORM.md:1819-1822`, `PLATFORM.md:1973-1980`.
6. Decide the database before the first deploy, not after: the migration at
   `packages/db/drizzle/0010_relay_era_pruned.sql` drops four live tables and the
   api migrates on startup.
7. Re-point Cloudflare: keep the hostname the api will actually answer on,
   remove `broker.`, and remove `app.` and `admin.` if plan 03 open question 1
   chooses the apex. Re-register the Google redirect URI for the chosen origin
   before the first deploy, or every sign-in breaks.
8. Set or clear the secrets: keep `AWS_*`, `CLOUDFLARE_TUNNEL_TOKEN`,
   `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_*`; delete
   `INTERNAL_API_SECRET`; decide `ADMIN_EMAILS` with the operator-console
   question canon keeps open.
9. Deploy, then wait. `docs/DEPLOY.md:225-229`: poll something only the new build
   serves — here, a `/docs/` URL, which no image before this one has ever had.
10. Only then do plan 11 slices 5 and 6 ship in a client build. `README.md:404-406`
    already states this as the release gate: no client that ships a documentation
    URL reaches a user before the tree is live.

---

## 9. What this digest does not close

- **The origin.** Plan 03 open question 1 recommends the apex; canon
  (`PLATFORM.md:2198`) keeps the domain, its registry lock and its CAA record
  open. Nothing here decides it, and `PUBLIC_URL`, the Google redirect URI, the
  `app.schema.json` `$id` and the Cloudflare hostname list all move together when
  it is decided.
- **The database.** Whether the production PlanetScale database is migrated
  through `0010_relay_era_pruned.sql` or replaced with a fresh one is
  undecided and unwritten. It is a one-way step on live data.
- **The operator console.** `admin.hearthscale.com` is live today and canon
  (§11, §14) has not decided whether it should exist. The merge is the moment it
  either gets a hostname or loses one.
- **Who runs the deploy at all.** Q93 recommends plan 10; that is a
  recommendation, not a decision, and until it is decided the pipeline in §6 has
  no slice to live in.

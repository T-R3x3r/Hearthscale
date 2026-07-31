# Deploy runbook — Hearthscale MVP

The target stack, in one line: **one pnpm monorepo → the app and broker
containers on one AWS Lightsail Container Service → Caddy → Cloudflare Tunnel
→ Postgres on PlanetScale.** The app and the broker are both deployed.

The workflow lives in
[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). Architecture
and its tradeoffs are in [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## Current Google auth rollout status

- [x] Google-only Better Auth implementation in the API.
- [x] React app-host auth gate, device-aware root routing, and sign-in/sign-out
      controls.
- [x] Shared Drizzle auth tables and startup migrations.
- [x] Cross-subdomain cookie configuration and broker HMAC verification.
- [x] Local automated verification: 222 Vitest tests, including 45 API tests on
      real Postgres and broker coverage for signed/tampered/expired cookies,
      plus 11 Chromium tests.
- [x] Typecheck, lint, build, formatting, peer checks, and production app image.
- [x] Push the exact auth commit and confirm its 152-test GitHub Actions run.
- [x] Create the Google OAuth client and add demo test users.
- [x] Store `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, and
      `GOOGLE_CLIENT_SECRET` as GitHub secrets.
- [x] Deploy to Lightsail; `/api/health` reports `db` and `auth` configured.
- [x] Confirm Google accepts the deployed client: `/api/auth/sign-in/social`
      returns an authorization URL whose `redirect_uri` is
      `https://app.hearthscale.com/api/auth/callback/google`, and Google serves
      its Hearthscale-branded sign-in page for it rather than `invalid_client`
      or `redirect_uri_mismatch`.
- [x] Confirm the production cookie: `__Secure-better-auth.state` comes back
      `HttpOnly`, `Secure`, `SameSite=Lax`, `Domain=hearthscale.com`.
- [x] Complete a real Google login in a browser. A successful login is also the
      only proof the client _secret_ is right: it is used solely at the token
      exchange after Google redirects back.
- [x] Verify sign-out: `/api/auth/get-session` returns `null` afterwards in the
      live browser, and an API test on real Postgres asserts the `session` row
      itself is deleted — the browser check alone cannot tell a deleted row
      from a merely cleared cookie.
- [x] Deploy the broker. `broker.hearthscale.com/healthz` serves the broker,
      `/api/health` reports `broker: configured`, `/internal/*` refuses an
      unkeyed call, and a real WebSocket upgrade to `/ws/device` completes
      through Cloudflare → Caddy → broker.
- [x] Push the full-stack chat commit and confirm its Postgres + broker +
      `fake-device` Chromium run on GitHub Actions.
- [x] Verify the cross-subdomain cookie on a real relay socket: a signed-in
      browser at `/chat` reports **Relay connected**, which is only possible
      if the `hearthscale.com`-scoped session cookie reached
      `broker.hearthscale.com` and the broker verified its HMAC.

The Google auth and broker rollouts are complete. Automated tests never contact
Google, and Playwright uses a real seeded Better Auth session and HMAC-signed
cookie with no production bypass — which is why it could not stand in for the
external consent/callback check, or for the live relay handshake above.

---

## One-time setup only a human can do

### 1. AWS deploy credentials

Create an IAM user with programmatic access and a policy allowing
`lightsail:*`. Store its access key id and secret in GitHub as
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.

### 2. Cloudflare hostnames

The `hearthscale.com` zone must use Cloudflare with SSL/TLS mode **Full**. In
the project's Cloudflare Tunnel, point these public hostnames to
`http://localhost:80`:

- `hearthscale.com`
- `app.hearthscale.com`
- `admin.hearthscale.com`
- `broker.hearthscale.com`

The Caddy catch-all sends the first three hosts to the app container; a
dedicated vhost sends the last to the broker. The SPA picks its surface from
the hostname alone, so adding the admin console needed a tunnel hostname and
nothing else in `infra/caddy`. Cloudflare terminates TLS; Caddy
intentionally has `auto_https off`.

### 3. Google OAuth client

In Google Cloud Console:

1. Configure an OAuth consent screen for **Hearthscale**. For the demo, an
   External app in Testing mode is enough; explicitly add the Google accounts
   that will run the demo as test users. Do not request scopes beyond Better
   Auth's basic OpenID profile/email scopes.
2. Create **Credentials → OAuth client ID → Web application**.
3. Add authorised JavaScript origins:
   - `http://localhost:5173`
   - `http://localhost:8080`
   - `https://app.hearthscale.com`
   - `https://admin.hearthscale.com` _(added 2026-07-31 with the admin console)_
4. Add authorised redirect URIs:
   - `http://localhost:5173/api/auth/callback/google`
   - `http://localhost:8080/api/auth/callback/google`
   - `https://app.hearthscale.com/api/auth/callback/google`
5. Copy the client ID and client secret. They belong only in local `.env` and
   secret stores, never in tracked files.

**There is deliberately no `admin.hearthscale.com` redirect URI, and adding one
would not help.** Better Auth derives the redirect from `baseURL`, which is
`PUBLIC_URL` — the app host — no matter which surface began the flow. Signing
in on the console goes: browser posts to `admin.hearthscale.com/api/auth/…` →
Google returns to `app.hearthscale.com/api/auth/callback/google` → Better Auth
sets the apex-scoped cookie and redirects back to the console. What makes the
first and last hops legal is the API's `trustedOrigins` (`config.ts`, which
derives `admin.<SITE_DOMAIN>`), not anything in the Google console. If sign-in
from the console ever breaks with an origin error, that list is where to look.

Testing mode is deliberately the demo setup, not a launch decision. Before a
public launch, decide the consent-screen publishing and verification work
(including any required legal URLs) rather than inventing it here. Note that
Testing mode is currently doing unintended double duty: it limits sign-in to
explicitly added test users, which is the only thing keeping strangers off the
sign-in screen at all. Publishing the consent screen removes that, and the
admin console's own gate becomes the sole barrier — which is what it is
designed to be, but the change is worth making deliberately.

### 4. GitHub secrets

Repo → **Settings → Secrets and variables → Actions**. These names are consumed
by `deploy.yml`:

| Secret                                        | Value                                                         |
| --------------------------------------------- | ------------------------------------------------------------- |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | from step 1                                                   |
| `CLOUDFLARE_TUNNEL_TOKEN`                     | token for the project's tunnel                                |
| `DATABASE_URL`                                | PlanetScale URL for the dedicated `hearthscale_app` role      |
| `BETTER_AUTH_SECRET`                          | `openssl rand -base64 32`                                     |
| `GOOGLE_CLIENT_ID`                            | OAuth web client from step 3                                  |
| `GOOGLE_CLIENT_SECRET`                        | OAuth web client secret from step 3                           |
| `INTERNAL_API_SECRET`                         | `openssl rand -base64 32`; shared by the app and broker       |
| `ADMIN_EMAILS`                                | optional; see [Granting admin access](#granting-admin-access) |

`BETTER_AUTH_SECRET` must be stable and at least 32 characters. The workflow
passes this **same production value** to the broker container; that is how it
verifies Better Auth's session-cookie HMAC without calling back into the API.

The deployment sets the non-secret values directly:

```text
PUBLIC_URL=https://app.hearthscale.com
SITE_DOMAIN=hearthscale.com
```

The second value is load-bearing: it lets the signed session cookie reach
`broker.hearthscale.com` during the browser WebSocket handshake.
It also makes `/api/config` derive
`wss://broker.hearthscale.com/ws/browser` for the SPA. Set
`PUBLIC_BROKER_URL` only when the public relay origin differs; do not reuse the
internal container-only `BROKER_URL`.

### 5. macOS download input

No additional long-lived secret is needed. The deploy job grants its ephemeral,
same-repository `GITHUB_TOKEN` `contents: read`, then independently chooses the
newest published, non-prerelease `client-v*` GitHub Release. It requires exactly
one non-empty `Hearth-*.dmg`, verifies its SHA-256 against GitHub's Release-asset
digest, stages it as `.release/Hearth.dmg`, and only then builds the app image.

The versioned private Release asset is canonical; `.release/` is ignored and is
never committed. The image stores the file at `/app/downloads/Hearth.dmg`,
outside `FRONTEND_DIST`, and sets `CLIENT_DMG_PATH` for the authenticated API
route. A local container build without a staged artifact still succeeds, but
`GET /api/downloads/macos` returns `503` after authentication.

The workflows are intentionally **not connected**. A `client-v*` release does
not deploy or restart Lightsail. Its DMG becomes the website's current download
on the next ordinary `main` web deploy, or after a human manually dispatches
`deploy.yml`.

### 6. Deploy and verify

First push the implementation and require the repository's
typecheck/lint/test/build job to pass on that exact commit. Then merge to `main`
or run the workflow manually and verify:

1. `https://app.hearthscale.com/api/health` returns 200 with
   `"db":"configured"` and `"auth":"configured"`.
2. Opening `https://app.hearthscale.com/` while signed out redirects to
   `/login` and shows the Google sign-in entry point.
3. Google returns to `/`; the device-aware entry route then chooses `/pair`,
   `/devices`, or `/chat`. The user appears in the `hearthscale.user` table,
   and `/api/auth/get-session` returns that user.
4. The browser's session cookie is `HttpOnly`, `Secure`, and scoped to
   `hearthscale.com`.
5. Sign out removes the database session, and the broker's next session recheck
   closes any open relay socket.
6. A signed-in browser at `/chat` reports **Relay connected**, which proves
   the `hearthscale.com`-scoped cookie reached `broker.hearthscale.com`.
7. A signed-out `GET https://app.hearthscale.com/api/downloads/macos` returns
   `401`. After signing in, both the product-nav **Download** link and the
   pairing-page **Download Hearth for Mac** link download a non-empty file named
   `Hearth.dmg`. Mount it and re-run the Gatekeeper check before announcing a
   new client version.

The raw `*.cs.amazonlightsail.com` URL remains useful for health debugging, but
Google OAuth must use the configured `app.hearthscale.com` callback.

### Running the pipeline by hand

A push to `main` runs the suite and, if it passes and the diff can change a
container image, deploys. Both halves are also runnable on their own — the gate
is the default path, not the only one, because a pipeline you cannot take apart
during an incident gets worked around permanently instead.

| I want to…                       | Actions ▸                                             |
| -------------------------------- | ----------------------------------------------------- |
| run the suite on any ref         | **CI** ▸ Run workflow                                 |
| deploy exactly what is on main   | **Deploy (AWS Lightsail)** ▸ Run workflow             |
| deploy without running the suite | same, with **Deploy without running CI first** ticked |

A manual deploy always ships: `shippable` only consults a diff for `push`
events, and a dispatch means "deploy now". That is also the way to redeploy
after editing a workflow file, since `.github/workflows/` cannot change an
image and so never ships on its own.

**A deploy workflow reporting success does not mean the new image is live.**
The final step _creates_ the Lightsail deployment and returns; the containers
roll over afterwards. Poll something only the new build serves — after the
admin console shipped, `/api/admin/access` kept returning `404` from the old
image for several minutes after the workflow went green.

### Granting admin access

`admin.hearthscale.com` is gated on `hearthscale.user.role`, which every
account starts at `'user'`. An administrator promotes others from **Accounts**, so only
the _first_ one needs granting from outside the product. Two ways, either is
fine:

- Set the `ADMIN_EMAILS` GitHub secret to a comma-separated list and redeploy.
  Anyone listed is treated as an administrator whether or not their row says
  so, which also makes it the way back in if the last admin row is lost.
- Or run one statement against production:

  ```sql
  update hearthscale."user" set role = 'admin' where email = 'you@example.com';
  ```

The role is re-read from Postgres on every admin request, so both a promotion
and a revocation take effect on the account's next request — not at their next
sign-in. Removing an address from `ADMIN_EMAILS` needs a redeploy to take
effect; a row demotion does not.

---

## Local development

```bash
cp .env.example .env
# Replace both generated-secret placeholders and the Google credentials.
docker compose up -d postgres
pnpm install
pnpm dev
```

The backend dev scripts load the root `.env`. Vite serves
`http://localhost:5173` and proxies `/api` to Express, including Google's
callback. The API applies committed migrations on startup; without a database
or complete auth configuration it still serves the marketing site.

Local development normally has no distributable installer. Set
`CLIENT_DMG_PATH` to a test file only when exercising the download itself;
otherwise an authenticated request correctly reports `503`.

For the container mirror:

```bash
docker compose up --build
```

Open `http://localhost:8080/app`. Compose uses the same root `.env` values and
the `localhost:8080` callback listed in Google Cloud.

---

## Gotchas

- **Publishing a client is not deploying a client.** This is deliberate. The
  site keeps serving the DMG baked into its current image until the next web
  deploy selects the latest stable `client-v*` Release. For an urgent client
  fix, publish the release and then manually dispatch `deploy.yml`.

- **A green deploy workflow does _not_ mean the new code is live.** The job ends
  at `create-container-service-deployment`, which only _triggers_ the rollout;
  Lightsail then does it asynchronously and the workflow reports success
  immediately. For several minutes afterwards the old containers are still
  serving every request.

  This is easy to act on wrongly: after merging the keepalive fix on 2026-07-26
  the workflow was green while `broker.hearthscale.com` still reported an
  11-hour uptime, i.e. the old build. Testing against it then would have
  "reproduced" the bug that had just been fixed.

  **Check before trusting a deploy:** poll `https://broker.hearthscale.com/healthz`
  until `uptimeSeconds` _resets_ to a small number. That is the only signal from
  outside that the new container is the one answering. (`aws lightsail
get-container-service-deployments` shows the same thing from the inside.)

- **A Lightsail deployment replaces the entire service.** The broker is now in
  the container set, so every site deploy disconnects devices and in-flight
  chats.
- **A deploy serves a mix of old and new for a few minutes.** Both container
  sets run until the new one is healthy, and both dial the _same_ Cloudflare
  tunnel, so requests round-robin between them. Symptom: `broker.hearthscale.com`
  intermittently returns the marketing HTML, and `/api/health` flips between
  `broker: configured` and `not-configured`. Wait for it to settle before
  concluding a deploy is broken — verify repeatedly, not once.
- **Cloudflare turns a rejected WebSocket upgrade into a 502.** The broker
  answers 401/403/429 during the upgrade, which is exactly what it does behind
  Caddy locally, but a non-101 response to a WS request reaches the browser as
  `502`. The control still holds — no socket is established — but a client
  cannot distinguish "signed out" from "broker down" by status code.

  This has a live consequence in `useRelay`: it treats every close code except
  `4401` as transient and retries forever. The broker only sends `4401` on an
  _established_ socket (the session recheck), so a **rejected handshake** — the
  401 during upgrade — arrives as close `1006` and shows "Reconnecting to
  relay" indefinitely, never the "Relay session rejected" state the UI already
  has. Browsers never expose the handshake's HTTP status to JavaScript, so the
  only way to tell the two apart is to re-check `/api/auth/get-session` after
  repeated failures. Worth doing before a demo: if the cookie ever stops
  reaching the broker, every user retries silently with no diagnostic.

- **The health check gates deployment.** It intentionally stays 200 when DB or
  auth is absent so the marketing site remains fail-soft; inspect the `db` and
  `auth` fields, not only the status code.
- **Google callback paths are exact.** Better Auth uses
  `/api/auth/callback/google`, not `/api/auth/google/callback`.
- **Production cookies have a `__Secure-` name prefix.** The broker accepts both
  that production name and the prefix-free local HTTP name.
- **Whitespace in a pasted credential is invisible and fatal.** A single
  leading space in `GOOGLE_CLIENT_ID` made Google answer `invalid_client — The
OAuth client was not found`, which looks identical to a missing client.
  `config.ts` now trims all three auth credentials, but store them clean.
- **Never rotate `BETTER_AUTH_SECRET` casually.** Existing session cookies and
  in-progress OAuth state are signed with it.

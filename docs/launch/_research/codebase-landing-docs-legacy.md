# Codebase digest: landing, docs and legacy code

Topic: `landing-docs-legacy`. Date: 2026-09-05. Branch: `feat/greenfield` at
`f7fbde2`. Repository root: `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`
(all paths below are relative to it unless they start with a drive letter).

This digest maps the marketing site (`apps/landing`), states which of the
non-greenfield apps and packages are live and which are frozen or dead, and
maps how the desktop client can open help. Nothing in the repository was
changed.

---

## 1. Canon that binds this topic

The three canon documents are `docs/archive/PLATFORM.md`, `docs/archive/DESKTOP.md` and
`docs/SOMEDAY.md`. `AGENTS.md:21-22`: "Nothing else in `docs/` exists, and a
decision that is in neither plan is not decided." The `docs/` folder holds
exactly those three files (verified: `ls docs`). **Consequence:** user-facing
documentation cannot live in `docs/`; it must live inside the site app.

Quotes that bind the landing, the api and help:

- `AGENTS.md:112`: "`landing/     hearthscale.com — the marketing site.`"
- `AGENTS.md:108-111`: "`api/         Express — the §11 accounts and
  device-directory cloud service. It deploys from `main`; this branch does not
  merge, so the platform's `/account/*` routes and the Account card are unbuilt
  and it has never run against this rebuild (PLATFORM.md §13).`"
- `AGENTS.md:167-171` ("What is currently red"): "`apps/landing` still links to
  `app.hearthscale.com`, the deleted web app; the link is dead until the
  landing's own pass." and "`apps/api`'s static-dist path looks for a folder
  that no longer exists."
- `PLATFORM.md:1785-1787` (§11): "`apps/api` and `packages/db` survive as the
  **device directory**, the download endpoints and the waitlist, and nothing
  else".
- `PLATFORM.md:1828-1860` (§12 tree): `api/ the directory service, the download
  endpoints, the waitlist`; `landing/ hearthscale.com`; `infra/caddy/ the
  public router for the site and the api`; `docs/ PLATFORM.md and SOMEDAY.md`.
- `PLATFORM.md:143-146` (§2 rule 13): "Four consumers render outside the
  Electron client: the installer, the api-served approval page, the server
  app's dashboard and `apps/landing`." Every UI element comes from
  `packages/ui`.
- `PLATFORM.md:55-56` (§1): "An icon in the desktop's top row, beside help,
  opens the server app's dashboard." Repeated at `PLATFORM.md:2113` (Slice 6
  client wiring): "the top-row icon beside help that opens the server app's
  dashboard." Canon names a Help button but does not decide where Help goes.
- `PLATFORM.md` §13 Slice 1: "Prune the relay-era tables and routes from
  `apps/api`, and delete the landing's relay-era client code
  (`apps/landing/src/app/api.ts` calls to devices, pairing, conversations and
  the admin views) so the site keeps only the marketing pages, the download
  links and the link-approval page."
- `PLATFORM.md:1253-1257` (§7.5): "`@hearthscale/app` ships as published type
  definitions, the schema and documentation; the implementation stays inside
  the closed programs."
- `PLATFORM.md:88-91` (§1): "The core product is free: the client, the
  platform, the chat app, the curated models. Enterprise is a paid edition.
  Paid apps are the business. Every number is open. **Internal — do not
  communicate publicly**, like the store and the platform ambition, until the
  SDK is published on purpose."
- `PLATFORM.md:2306-2347` (§17, reversed): "**The public OpenAI-compatible host
  `api.hearthscale.com/v1`.** Struck; the endpoint is local, on `hearthp`."
  and "**The web app and the phone app as surfaces.** Deleted and shelved".
- `PLATFORM.md:2167-2205` (§14, open): "Pricing numbers, legal, the trademark
  check, the enterprise per-seat rate." and "The domain: registry lock and CAA,
  one decision for the api and the OAuth client document."
- `SOMEDAY.md`, "Product": "**The landing site's outstanding work.** Real
  marketing copy (the mockup text is placeholder), self-hosted fonts, the
  `www` redirect, and the removal of the link to the deleted web app. Frontend
  work, when the landing gets its pass."
- `SOMEDAY.md`, "Platform": "**Deep links (`hearthscale://`).** ... _Trigger:_
  a second emitter outside the client — the website's feedback button, or an
  app that registers a route." Also "**Feedback through the agent.** ... the
  website's button is a deep link that opens a new chat with a prefilled
  prompt."
- `SOMEDAY.md`, "Release engineering": "CI for build, packaging and signing
  only (not tests) ... Payload hosting."
- `DESKTOP.md:33-36` (D1): "a row shows a second line only when that line is
  data (a schedule's last run), never an explanation — an explanation goes
  behind a `HelpTip` or nowhere".
- `DESKTOP.md:287`: the icon roles list starts with `help`, so an icon set can
  replace the Help mark.
- `AGENTS.md:224-226`: "Each package keeps a short README of what it holds
  today and the traps that have already cost a day."

---

## 2. `apps/landing`: the site

### 2.1 Framework, build, dev

- Package `@hearthscale/landing` 0.0.0 (`apps/landing/package.json`). Scripts:
  `dev` = `vite`; `build` = `tsc --noEmit && vite build`; `preview`;
  `typecheck`. Output `dist/` (gitignored by `.gitignore:21`).
- Stack: Vite 5, React 18, `react-router-dom` 7, Tailwind 4 through
  `@tailwindcss/vite`, `better-auth` 1.6 (client only), `@hearthscale/ui`
  (workspace).
- `apps/landing/vite.config.ts:13-15` aliases `@hearthscale/ui` to
  `packages/ui/src/index.ts` (source, not `dist`). Lines 18-25: dev port
  `5174`; `/api` is proxied to `VITE_API_PROXY` or `http://localhost:3001`.
  `apps/landing/.env.local` (gitignored) sets `VITE_API_PROXY=http://localhost:3011`.
- `apps/landing/tsconfig.json:10` still maps `@hearthscale/protocol` to
  `../../packages/protocol/src/index.ts`. That package is deleted (see §3).
  Nothing imports it, so `tsc` is green, but the alias is dead.
- `apps/landing/index.html:6-9`: title "Hearthscale — Local AI. Without the
  setup."; description "Sign in, install the Hearthscale client, and use your
  own AI from any browser. Personal use is free." Lines 18-23 load JetBrains
  Mono from Google Fonts (SOMEDAY names self-hosted fonts as outstanding).
- `apps/landing/public/`: favicons, `icon-*.png`, `mark.svg`,
  `site.webmanifest` (description "One click to bring your local AI online.",
  an older tagline).
- No README in `apps/landing` (contrary to `AGENTS.md:224-226`).

### 2.2 Routes and page structure

`apps/landing/src/main.tsx:10-20` defines three routes with
`createBrowserRouter`:

| Path       | Component                                | Note                                    |
| ---------- | ---------------------------------------- | --------------------------------------- |
| `/`        | `App` (lazy, `src/App.tsx`)              | the one marketing page                  |
| `/roadmap` | `RoadmapPage` (lazy, `src/RoadmapPage.tsx`) | chrome only; `<main>` is empty (line 25) |
| `*`        | `<Navigate to="/" replace />`            | every unknown path goes home            |

**There is no docs section, no docs route and no markdown content anywhere in
the site.** The file comment at `main.tsx:6-9` reads: "The marketing site:
hearthscale.com only. It links to the product download and never routes to a
product page."

`src/App.tsx` (about 1,580 lines) is one page of sections with ids:

| Anchor       | Line | Content source                                                 |
| ------------ | ---- | -------------------------------------------------------------- |
| `#top`       | 1143 | `<main id="top">`: hero, `DownloadCta`, `WaitlistCta`, `AppMockup` |
| (features)   | 1226 | `FEATURES` (836-846), no id                                    |
| `#how`       | 1260 | `STEPS` (848-869)                                              |
| `#why`       | 1370 | `WHY_CARDS` (877-900)                                          |
| `#security`  | 1454 | `CONNECTION_SPEC` (903-908)                                    |
| `#pricing`   | 1517 | `PLANS` (1023-1051) drawn by `PlanCard` (1053)                 |
| `#questions` | 1548 | `FAQ_ITEMS` (910-921) drawn by `Faq` (940)                     |

Header links (`src/components/SiteHeader.tsx:15-20`): "How it works" `/#how`,
"Pricing" `/#pricing`, "Questions" `/#questions`, "Roadmap" `/roadmap`. The
header also draws **Log in** (lines 82-90, `window.location.assign(loginHref)`
where `loginHref = appHomeHref()`, line 24) and **Download** (91-99,
`useDownloadHref()`). `SiteFooter.tsx` is an empty band (lines 6-11).

`src/site.css:33-36` already handles anchor offset under the fixed 68 px
header: `.site section[id] { scroll-margin-top: 68px; }`. This covers
`<section id>` only, not headings.

Styling: the page is styled inline and from `src/site.css`, scoped under
`.site`. `src/app/app.css:14` imports `packages/ui/src/theme.css` by relative
path; lines 16-35 hold sidebar-rail rules for the deleted web app
(`aside[data-sb='rail']`), which nothing on the site renders.

### 2.3 What the site still says and links to (pre-greenfield product)

The copy describes the deleted relay product (browser chat through
`app.hearthscale.com`), not the greenfield desktop product:

- Hero (`App.tsx:1190-1197`): "Sign in, install the Hearthscale client, and
  use your own AI from any browser. Personal use is free." then "Get on the
  waitlist for Hearth Agent — fully local, fully private. GPT Work / Claude
  Cowork / Grokbot, coming soon."
- `AppMockup` (438-439): "A still of app.hearthscale.com, rebuilt from the
  shipped app's own layout." Caption at 1223: "app.hearthscale.com — your AI,
  in any browser".
- `STEPS` (848-869): step 1 "Log in to Hearthscale ... Use your Google
  account"; step 3 (864) "Open app.hearthscale.com in a browser. Your request
  travels over encrypted connections to the Hearthscale client for local
  inference."
- `FEATURES` (836-846) and `#security` copy (about 1475-1480): "Requests pass
  through the Hearthscale relay to the client"; "TLS protects traffic between
  your browser, the relay, and the Hearthscale client."
- `PLANS` (1023-1051): Personal "Free", "1 account", "Up to 3 devices", "Web
  chat in any browser"; Pro "Soon", "Unlimited devices", "OpenAI-compatible
  endpoint for agentic models"; Enterprise "Soon", "Pricing per seat", "Roles
  and access control", "Shared billing". `PlanCard` "Get started" (1054,
  1084-1092) goes to `appHomeHref()`.
- `FAQ_ITEMS` (910-921): "Which platforms are supported? macOS and Windows,
  with Linux coming soon." and "How much does Hearthscale cost? Personal use is
  free. Pro and Enterprise are coming soon."

Link and auth plumbing that targets the deleted web app:

- `src/surface.ts:1-2`: `PRODUCTION_APP_ORIGIN = 'https://app.hearthscale.com'`,
  `PRODUCTION_ADMIN_ORIGIN = 'https://admin.hearthscale.com'`. `webSurface()`
  (18-25), `appHomeHref()` (46-48), `adminHomeHref()` (51-53, no caller),
  `cleanLegacyAppPath()` (56-59, no caller).
- `src/download.ts:31-35`: `useDownloadHref()` calls
  `authClient.useSession()`; signed out returns `appHomeHref()` (the dead
  host); signed in returns `/api/downloads/macos` or `/api/downloads/windows`.
- `src/app/auth-client.ts:7`: `createAuthClient()` from `better-auth/react`,
  which calls same-origin `/api/auth/get-session` on every page load.
- `src/app/api.ts`: `MACOS_CLIENT_DOWNLOAD_URL`, `WINDOWS_CLIENT_DOWNLOAD_URL`
  (9-10), `detectPlatform()` (20-29), `request<T>()` (31-57). This file is the
  trimmed result of Slice 1; the waitlist form posts through it
  (`App.tsx:290`, `POST /api/waitlist`).

### 2.4 Hosting and deploy (what exists, what is gone)

On this branch there is **no Dockerfile, no `.dockerignore` and no `.github/`
folder** (verified). `AGENTS.md:12-13`: "There are **no CI workflows**." The
only infrastructure file is `infra/caddy/`:

- `infra/caddy/Caddyfile:1-16`: `auto_https off`, `admin off`; `:80` with
  `encode zstd gzip` and `reverse_proxy {$SITE_UPSTREAM:localhost:3001}`. Its
  comment: "Cloudflare terminates TLS at its edge and carries traffic through
  a Cloudflare Tunnel to this Caddy over localhost:80 ... Containers in the
  same Lightsail service share localhost".
- `infra/caddy/Dockerfile:1-5`: `FROM caddy:2-alpine`, copies the Caddyfile.

How the site was served (pre-greenfield, still the model `main` deploys):

- One Node container runs `apps/api` (Express). `apps/api/src/app.ts:62-67`
  serves the built SPA with `express.static(distDir)` and a `*` fallback to
  `index.html`. `resolveFrontendDist()` (19-26) reads `FRONTEND_DIST`, else
  `../web/dist`. The site was `apps/web` before commit `4f8b47d` renamed it to
  `apps/landing`; that is the AGENTS.md red item.
- The deleted root `Dockerfile` (readable with
  `git show 4f8b47d^:Dockerfile`) built the monorepo, copied `apps/web/dist` to
  `/app/public`, set `FRONTEND_DIST=/app/public`,
  `CLIENT_DMG_PATH=/app/downloads/Hearth.dmg`,
  `CLIENT_WINDOWS_EXE_PATH=/app/downloads/Hearth-setup.exe`, exposed 3001.
- The deleted `.github/workflows/deploy.yml` (`git show
  4f8b47d^:.github/workflows/deploy.yml`) deployed on push to `main` to the
  AWS Lightsail container service `hearthscale` in `eu-west-2`, after `ci.yml`
  and a `shippable` diff check, and staged the newest `client-v*` GitHub
  Release DMG/EXE into `.release/`.
- The deleted `docs/DEPLOY.md` (`git show 4f8b47d^:docs/DEPLOY.md`) records:
  Cloudflare zone for `hearthscale.com` with Tunnel hostnames
  `hearthscale.com`, `app.hearthscale.com`, `admin.hearthscale.com`,
  `broker.hearthscale.com`, all to `http://localhost:80`; Postgres on
  PlanetScale; Google OAuth client; GitHub secrets `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`, `CLOUDFLARE_TUNNEL_TOKEN`, `DATABASE_URL`,
  `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `INTERNAL_API_SECRET`, `ADMIN_EMAILS`; env `PUBLIC_URL=https://app.hearthscale.com`,
  `SITE_DOMAIN=hearthscale.com`.

**Consequence for the plan:** the site that is live at `hearthscale.com`
today is whatever `main` last deployed, which is the pre-greenfield
`apps/web` plus the web app. Nothing on `feat/greenfield` can reach the public
host: there is no build recipe, no workflow and no container definition on
this branch. A launch that ships the greenfield site needs a new deploy path.

Root `package.json:10-19` still carries api-era scripts: `start` =
`node apps/api/dist/server.js`; `dev:session` =
`pnpm --filter @hearthscale/api dev:session`; `test` = `pnpm -r run test`.

---

## 3. Live versus frozen: the per-package verdict

Evidence: `pnpm-workspace.yaml` (`apps/*`, `apps/inference/shell/ui`,
`packages/*`, `tools/*`), presence of `package.json`, `git ls-files`,
`git status --ignored`, and the canon quoted in §1.

| Path                          | Verdict                                             | Evidence                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop`                | **Live greenfield**                                 | The Electron client. `AGENTS.md:100-103`.                                                                                                                                                                                                                                                                                      |
| `apps/hearthp`                | **Live greenfield**                                 | Package `hearthp` 0.1.0, `bin.hearthscale = ./bin/hearthscale.mjs`, `src/cli.ts`, `src/fsck.ts`, README dated Sep 2. Depends on `@hearthscale/platform` and `@hearthscale/contract`.                                                                                                                                             |
| `apps/inference`              | **Live** (separate Cargo workspace)                 | `AGENTS.md:105-107`. One dead reference: `apps/inference/hearthd/src/link.rs:13-15` defaults `HEARTHSCALE_API` to `https://app.hearthscale.com`. §11 says this linking client moves into `hearthp`.                                                                                                                              |
| `apps/landing`                | **Canon-live, code frozen**                         | Named in §12 and rule 13. Last touched by `7402a27` (Slice 1). Content is pre-greenfield product copy (§2.3). SOMEDAY defers its pass.                                                                                                                                                                                          |
| `apps/api`                    | **Survives (§11), deferred, never run here**        | Routes: `/api/health` (health.ts:13), `/api/downloads/{macos,windows}` (downloads.ts:46-50, session-gated, 503 when the file is unset), `POST /api/waitlist` (waitlist.ts:13), `/api/admin/{access,overview,users}` and `PATCH /api/admin/users/:id` (admin.ts:47,55,83,116), `/api/link/{start,:id,:id/approve,complete}` (link.ts:73,102,135,149), `/api/directory/devices` and `DELETE /api/directory/device` (directory.ts:29,51), `/api/auth/*` (Better Auth, app.ts:43-45). Vitest suites `test/admin.test.ts` (needs Postgres at `127.0.0.1:5433`) and `test/waitlist.test.ts` are frozen (`AGENTS.md:70-72`). `dist/` is a stale Jul 29 build. No README. |
| `apps/webapp`                 | **Deleted from git; ignored leftovers on disk**     | `PLATFORM.md:8-9`: deleted "together with the web app (`apps/webapp`)". `git ls-files apps/webapp` is empty; `git status --ignored` shows `!! apps/webapp/`. On disk: `.env.local`, `dist/`, `node_modules/`. No `package.json`, so pnpm ignores it.                                                                             |
| `apps/broker`                 | **Deleted from git; ignored leftovers on disk**     | Relay-era WebSocket broker. Only `dist/` and `node_modules/` remain, both ignored. No `package.json`.                                                                                                                                                                                                                             |
| `packages/db`                 | **Survives (§11), frozen tests**                    | `src/schema.ts`: schema `hearthscale` (13); Better Auth tables `user` (20), `session` (41), `account` (61), `verification` (79); `linked_device` (97); `waitlist` (127). Migrations `0000`..`0010_relay_era_pruned.sql`. `test` = `vitest run --passWithNoTests`. README present.                                                    |
| `packages/fake-device`        | **Deleted from git; ignored leftovers on disk**     | Only `dist/cli.*` and `node_modules/`. No `package.json`.                                                                                                                                                                                                                                                                       |
| `packages/harness`            | **Deleted from git; ignored leftovers on disk**     | Slice 1: "Split `packages/harness` into `packages/agent` and `packages/platform`." Only `node_modules/` remains.                                                                                                                                                                                                                 |
| `packages/protocol`           | **Deleted from git; ignored leftovers on disk**     | Only `dist/` and `node_modules/`. Still referenced by `apps/landing/tsconfig.json:10`.                                                                                                                                                                                                                                          |
| `packages/{ui,contract,agent,platform,app-sdk}` | **Live greenfield**               | `AGENTS.md:114-127`.                                                                                                                                                                                                                                                                                                           |
| `bundled/*`, `examples/*`, `tools/create-hearthscale-app` | **Live greenfield**     | `AGENTS.md:129-140`. The scaffolder has no README.                                                                                                                                                                                                                                                                              |
| `infra/caddy`                 | **Canon-live (§12), no consumer on this branch**    | Describes the `main`-branch container layout.                                                                                                                                                                                                                                                                                  |
| `web/brand`                   | **Live**                                            | Mark, icons, scripts. `social-preview.html:143-144` still shows `curl -fsSL hearthscale.com/install \| sh` and the `social-preview.png` is rendered from it.                                                                                                                                                                       |

Because `apps/webapp`, `apps/broker`, `packages/fake-device`,
`packages/harness` and `packages/protocol` have no `package.json`, `pnpm
install`, `typecheck`, `lint`, `build` and `test` never see them. They are
local disk residue only, safe to delete on the machine, and not a repository
concern.

`pnpm typecheck`, `pnpm lint`, `pnpm build` do include `apps/landing`,
`apps/api` and `packages/db`. `pnpm test` runs the frozen vitest suites;
`apps/api/test/admin.test.ts` opens a real Postgres, so `pnpm test` is not
green on a machine without one. AGENTS.md lists only typecheck, lint, format
and cargo check as clean (`AGENTS.md:171-173`).

---

## 4. How the desktop could open help

### 4.1 The Help button today

`apps/desktop/src/renderer/src/shell/TitleBar.tsx`:

- `UtilityButton` (26-62): props `label: string`, `active?: boolean`,
  `onClick?: () => void`, `children`. A 34x34 `span.hs-utilbtn.hs-tipwrap`
  with `WebkitAppRegion: 'no-drag'` and a `Tip` (from `@hearthscale/ui`)
  under it showing `label`.
- Lines 168-176:
  ```tsx
  <UtilityButton label="Help">
    <HelpGlyph size={20} />
  </UtilityButton>
  <UtilityButton label="Profile">
    <PersonGlyph size={18.5} style={{ transform: 'translateY(0.4px)' }} />
  </UtilityButton>
  <UtilityButton label="Settings" active={settingsOpen} onClick={onSettings}>
    <GearGlyph size={18} />
  </UtilityButton>
  ```
  **Help and Profile have no `onClick`.** They are drawn, tooltipped, and
  inert. Only Settings is wired.
- `TitleBar` props (122-128) are `settingsOpen` and `onSettings` only. It is
  mounted once at `shell/Shell.tsx:776-779` with exactly those two props.
- `HelpGlyph` is `remix('help', 'question-fill')`
  (`packages/ui/src/shell-icons.tsx:109`). The `help` role is first in the
  DESKTOP.md icon-role list, so an installed icon set may replace it.

### 4.2 Existing bridges a Help action can use

- Renderer to system browser: `window.hearthscale.openExternal(url)`
  (`apps/desktop/src/preload/index.ts:92`, typed at
  `renderer/src/env.d.ts:41`). Main handler at
  `apps/desktop/src/main/index.ts:310-313`: refuses anything not matching
  `^https?://`, then `shell.openExternal(url)`. Already used by
  `shell/RightPanel.tsx:913` and `:1007` for browser-tab URLs.
- App realm to system browser: `hs:realm:open` (`main/realms.ts:275-280`),
  same http(s) filter. So an app UI can open a docs URL too.
- There is **no application menu** (`main/index.ts:225`:
  `Menu.setApplicationMenu(null)`), so there is no native Help menu to hook.
- There is **no `hearthscale://` protocol handler** (no
  `setAsDefaultProtocolClient` anywhere in `apps/desktop/src`). SOMEDAY holds
  deep links behind a trigger.
- There are **zero references to `hearthscale.com` in `apps/desktop`** (ripgrep
  across the repo, §3). The client links to the site nowhere today.
- Settings pages present (`renderer/src/shell/settings/pages/`): `General`,
  `Appearance`, `Keybindings`, `Permissions`, `Connectors`, `Providers`,
  `Schedules`, `App` (per app). There is no About page and no version display
  for the product itself (only the per-app `Version` fact row at
  `pages/App.tsx:169`).
- In-window explanation is by design minimal: `HelpTip` at
  `packages/ui/src/settings.tsx:110` renders a 13 px `HelpGlyph` with a text
  tip; D1 says an explanation "goes behind a `HelpTip` or nowhere".

### 4.3 Markdown rendering already in the workspace

- The desktop depends on `react-markdown` ^10.1.0 and `remark-gfm` ^4.0.1
  (`apps/desktop/package.json`) and renders with them at
  `shell/ChatView.tsx:25-26, 1875`.
- `packages/ui/src/theme.css:885-949+` defines `.chat-markdown` typography
  (headings, lists, blockquote, table, links).
- The app contract has a `'markdown'` panel kind
  (`packages/contract/src/app.ts:50, 59`), rendered by the host for app UIs.
- `apps/landing` does not depend on `react-markdown` yet; adding it reuses a
  dependency already in the project (`AGENTS.md:83-87`).

---

## 5. Findings

### 5.1 Bugs, gaps and inconsistencies

1. **The live site is not this branch.** Nothing on `feat/greenfield` deploys
   anywhere (no Dockerfile, no workflow, no `.dockerignore`). The public
   `hearthscale.com` is the `main`-branch `apps/web` build with the web app.
   Launch must create a deploy path for `apps/landing` on this branch or
   decide to ship the site from `main`.
2. **Dead `app.hearthscale.com` links** (the AGENTS.md red item), concretely:
   header "Log in" (`SiteHeader.tsx:82-90`), header and menu "Download" when
   signed out (`download.ts:33`), `PlanCard` "Get started" (`App.tsx:1084-1092`),
   step-3 copy (`App.tsx:864`), mockup caption (`App.tsx:1223`),
   `surface.ts:1`.
3. **The Download button depends on Better Auth at runtime.** `useDownloadHref`
   calls `authClient.useSession()`, which fetches same-origin
   `/api/auth/get-session`. On any host without `apps/api` the fetch fails, the
   session is null, and every Download goes to the dead host. The
   pre-greenfield gate existed because the installer was a private demo asset
   (`downloads.ts:9-18`). The plan must decide whether downloads are public
   files or stay behind sign-in.
4. **Public copy contradicts canon.** The site sells a browser relay product
   (§17: "The web app ... Deleted and shelved"); Pro lists an
   "OpenAI-compatible endpoint" (§17: struck); plan tiers state "Up to 3
   devices" and "Pricing per seat" while §14 leaves pricing open and §1 says
   "Every number is open"; the hero names competitor products ("GPT Work /
   Claude Cowork / Grokbot"); the FAQ promises "Linux coming soon" while the
   greenfield sandbox is Windows-only (§13 Build status). The waitlist is for
   "Hearth Agent", while §12 naming says user-facing names carry the full
   brand and the `App.tsx:6-8` header comment says "Hearth" names only the
   avatar.
5. **`resolveFrontendDist` looks for `../web/dist`** (`apps/api/src/app.ts:23`);
   `apps/web` became `apps/landing` in `4f8b47d`. The second AGENTS.md red
   item.
6. **Slice 1's landing clean-up is incomplete.** PLATFORM.md Slice 1 says the
   site "keeps only the marketing pages, the download links and the
   link-approval page". `api.ts` was trimmed, but `surface.ts` still exports
   `adminHomeHref`, `cleanLegacyAppPath`, `PRODUCTION_ADMIN_ORIGIN` and the
   `admin` branch of `webSurface` with no caller; `app/app.css:16-35` keeps
   web-app sidebar rules; `tsconfig.json:10` aliases the deleted
   `@hearthscale/protocol`. All are dead code under `AGENTS.md` principle 2.
7. **The link-approval page is not on the site.** Slice 1 says the site keeps
   "the link-approval page", but that page is api-served HTML
   (`apps/api/src/routes/link.ts:215-237`, `page()`), styled by hand with
   brand hex values, and `link.ts:100-101` calls it "the one Hearthscale page
   that renders outside the design system". Rule 13 lists "the api-served
   approval page" as a design-system consumer. The two statements disagree;
   the page is not built from `packages/ui`.
8. **`web/brand/social-preview.html:143`** advertises
   `curl -fsSL hearthscale.com/install | sh`. No install script exists, and
   §3.5 says the payload is streamed "with our own progress UI" through an
   installer. The rendered `social-preview.png` carries the same text.
   `public/site.webmanifest` carries the older tagline "One click to bring
   your local AI online."
9. **`https://hearthscale.com/app.schema.json` is not served.**
   `packages/app-sdk/app.schema.json:3` sets that `$id`, and
   `tools/create-hearthscale-app/index.mjs:25` writes it as `$schema` into
   every scaffolded manifest. The landing has no such public file and the api
   has no such route. Serving it is one static file in `apps/landing/public/`,
   but the SDK and the platform ambition are marked Internal until the SDK is
   "published on purpose" (§1).
10. **`hearthd/src/link.rs:14`** defaults to `https://app.hearthscale.com`, a
    dead host; §11 moves this client into `hearthp` anyway.
11. **Missing READMEs**: `apps/landing`, `apps/api`,
    `tools/create-hearthscale-app` (AGENTS.md conventions).
12. **Canon drift:** `PLATFORM.md:1855` says `docs/ PLATFORM.md and SOMEDAY.md`;
    `AGENTS.md:15-21` and `docs/` on disk have three files including
    `DESKTOP.md`.
13. **Help is inert.** `TitleBar.tsx:168-170` draws a Help button with a
    tooltip and no action. A user who clicks it gets nothing. Canon names the
    button (§1, Slice 6) but decides no destination.
14. **`pnpm test` is red without Postgres** (`apps/api/test/admin.test.ts`
    connects to `127.0.0.1:5433`). Not listed under "What is currently red".

### 5.2 The simplest path to markdown docs on the site with deep anchors

Everything below reuses what is in the workspace; the only new dependency is
one small rehype plugin for heading ids.

1. **Content location.** Markdown files under `apps/landing/content/docs/`
   (for example `getting-started.md`, `permissions.md`, `connectors.md`). Not
   under `docs/`, which canon reserves for the three plans. Each file's `##`
   headings are the anchor targets.
2. **Loading.** In the landing, `import.meta.glob('../content/docs/*.md', {
   query: '?raw', import: 'default', eager: true })` returns the raw strings at
   build time. No server, no runtime fetch, no content pipeline.
3. **Rendering.** Add `react-markdown` and `remark-gfm` to
   `apps/landing/package.json` (same versions the desktop pins) plus
   `rehype-slug` so every heading gets a stable, GitHub-style `id`. One
   `DocsPage` component draws `SiteHeader`, a left list of pages, the article,
   `SiteFooter`.
4. **Routes.** Add `/docs` (index, or redirect to the first page) and
   `/docs/:slug` to `main.tsx:10-20`, lazy like the two existing routes. Keep
   `*` → `/`.
5. **Anchors under the fixed header.** Widen `site.css:34` from
   `.site section[id]` to `.site [id]` so headings also stop 68 px short.
   `createBrowserRouter` does not scroll to `location.hash` on a lazy route by
   itself; `DocsPage` needs one `useEffect` that, after the markdown mounts,
   finds `document.getElementById(hash)` and calls `scrollIntoView`. Without
   it a deep link opens the page at the top.
6. **Typography from the design system.** Rule 13 requires every UI element to
   come from `packages/ui`. Add a `.hs-doc` (or reuse `.chat-markdown`,
   `theme.css:885+`) block to `packages/ui/src/theme.css` and wrap the article
   in it, rather than styling the article inline in the landing.
7. **Hosting requirement.** `/docs/<slug>` is a client route, so the host must
   serve `index.html` for unknown paths (the api's `*` fallback at
   `app.ts:66` does this; a static host needs its SPA-fallback setting). If
   `/docs` must be indexable by search engines, prerendering is an extra step
   and is not the simplest path.
8. **The client side of the deep link.** One constant module in the desktop
   (for example `renderer/src/shell/help.ts`) exporting `HELP_ROOT =
   'https://hearthscale.com/docs'` and a small map from a shell context to a
   `slug#anchor`. `TitleBar` gains an `onHelp` prop (or calls
   `window.hearthscale.openExternal(HELP_ROOT)` directly), wired at
   `Shell.tsx:776`. The `hs:open-external` filter already accepts the URL.
   Settings pages that want a "Learn more" can call the same map. This is the
   contract: **the heading ids in the markdown are the API the client depends
   on**; renaming a heading breaks a deep link, so the plan should name the
   anchors it will link to and keep them fixed.
9. **Deploy.** `pnpm --filter @hearthscale/landing build` produces `dist/`.
   The deploy path itself does not exist on this branch and must be decided
   (Question 1 below). SOMEDAY names "CI for build, packaging and signing only
   (not tests)" as the accepted CI shape.

### 5.3 Dead weight for launch

Delete under principle 2 (no dead code) and principle 3 (no fallbacks), or at
least do not ship:

- In `apps/landing`: `src/surface.ts` (whole file once the dead host goes;
  `appHomeHref` has no valid target), `src/app/auth-client.ts` and the
  `better-auth` dependency if downloads become public, `src/app/app.css:16-35`
  (sidebar rail), the `@hearthscale/protocol` alias in `tsconfig.json:10`, the
  `AppMockup` still of the deleted web app (`App.tsx:439-830`), the `PLANS`
  Pro/Enterprise cards and the "OpenAI-compatible endpoint" line, the
  competitor-naming hero line, the empty `RoadmapPage` if no roadmap content
  lands, the `useDownloadHref` sign-in branch.
- In `apps/api`: `routes/admin.ts` and `auth/admin.ts` if the operator
  console question (§14) is answered "no"; the `resolveFrontendDist` sibling
  fallback (`app.ts:22-24`) once the real static path is set explicitly (an
  invented default is a fallback under principle 3); the stale `dist/`.
- Repository root: `package.json` `start` and `dev:session` scripts if the api
  is not run from the root; `.env.example:18-21` (`BROKER_URL`,
  `PUBLIC_BROKER_URL`, `ALLOWED_ORIGINS`) and `:34-36` (the
  `app.hearthscale.com`/`broker.hearthscale.com` comment) are relay-era.
- `web/brand/social-preview.html` and `.png`: the `curl ... | sh` line.
- `apps/inference/hearthd/src/link.rs` default host.
- Local disk only (not tracked): `apps/webapp`, `apps/broker`,
  `packages/fake-device`, `packages/harness`, `packages/protocol`,
  `apps/api/dist`, `packages/db/dist`, `apps/landing/dist`.

Keep for launch: `infra/caddy` only if the Lightsail/Caddy shape is kept;
`apps/api` `health`, `downloads`, `waitlist`, `link`, `directory` routes and
`packages/db` per §11.

---

## 6. Questions the plan must answer

1. **Where does `hearthscale.com` deploy from at launch, and how?** The branch
   does not merge to `main` during the trial, `main` deploys the old site, and
   this branch has no deploy path. Options: recreate a container build for the
   greenfield `apps/api` + `apps/landing`; or host `apps/landing/dist` on a
   static host with an SPA fallback and run the api separately; or ship the
   site from `main` by cherry-pick. Canon does not decide this.
2. **Are the installers public downloads or sign-in gated?** §11 keeps "the
   download endpoints" on the api, and today they require a Google session.
   §1 promises no online sign-in for local use. A public download removes
   Better Auth from the landing entirely.
3. **Does the launch site have accounts UI at all** (Log in button, Google
   sign-in, the waitlist), given accounts are deferred in §13 Build status and
   the waitlist targets "Hearth Agent"?
4. **What does the pricing section say?** §1 says the core is free and "Every
   number is open"; §14 lists pricing as open and Internal. Remove the section,
   or state only "free for personal use"?
5. **Docs scope at launch**: user docs only, or also developer docs for
   `@hearthscale/app`? §7.5 says the SDK ships "documentation", and §1 marks
   the store and platform ambition Internal until the SDK is published on
   purpose. Should `https://hearthscale.com/app.schema.json` be served?
6. **Help button destination and behaviour**: the docs root, a context-aware
   deep link (settings page → its section), or a small menu (Docs, Roadmap,
   Feedback, About with version)? Open in the system browser
   (`openExternal`) or inside the in-app browser panel? Does the Profile
   button also get a destination, or is it removed until accounts exist?
7. **Which anchors are contract?** The plan should name the docs pages and
   heading ids the client will link to, because a heading rename breaks a
   deep link and there is no redirect layer.
8. **Platform claims on the site**: the FAQ says "macOS and Windows, with Linux
   coming soon"; sandbox enforcement is Windows-only and the macOS and Linux
   providers report `none`. What does the launch site claim, and how does it
   state the sandbox difference (§4.4 says the settings page is honest about
   it)?
9. **Roadmap and feedback**: keep the empty `/roadmap` page, fill it, or
   remove it? SOMEDAY's "Feedback through the agent" needs a website button
   that is a deep link, and the deep-link trigger is that very button.
10. **The operator console** (`/api/admin/*`, §14): remove for launch or keep?
11. **The domain decisions** in §14 (registry lock, CAA), the `www` redirect,
    and self-hosted fonts: do these land in the launch slice or stay in
    SOMEDAY?
12. **The api-served link-approval page**: rebuild it from `packages/ui` (rule
    13) or accept the hand-styled HTML in `link.ts:215-237` until accounts
    ship?

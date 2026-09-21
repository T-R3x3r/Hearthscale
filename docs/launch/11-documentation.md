# 11 — Documentation and help

## State against the code — 2026-09-21

The design and build order below describe the site deleted on 2026-09-17; the
2026-09-18 and 2026-09-19 sections describe what ships: 47 pages under five
roots, slashless URLs, a `<path>.md` twin, `meta.json` ordering, search, Copy
Markdown, feedback, sixteen captures, and a Help button that opens the client's
own documentation mode. Not built: `llms-full.txt`, `app.schema.json` at its
`$id` (the scaffolder's `$schema` URL answers 404), the build-time link check
over `shell/docs/map.json`, and the publish on the live host since the
rebuild. Every Help target in `map.json` resolves. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Planned 2026-09-05 against `feat/greenfield` at `60e9f49`, revised 2026-09-06 at
HEAD `0002c8d`. This is a plan. It contains no implementation code. Simon's
answers of both rounds are folded in: the decisions dated 2026-09-05 are the
first, and those dated 2026-09-06 the second.

---

## The ask

### Folder-only documentation sidebars — 2026-09-19

Documentation sidebars group pages in collapsible folders. They contain no
separator headings. Icons identify documentation roots and linked pages;
ordinary pages and folders have no decorative icons. Developers groups its
reference pages under Apps, Extensions and Publish to the Marketplace, with
the first-app walkthrough directly below the root page.

Publishing and Marketplace guides use the same short introductions, numbered
steps and direct instructions as the desktop and Server guides. Preserve the
implemented publishing behavior from plan 13 while correcting inaccurate
instructions against the packer, scanner and registry. Do not change the
shared renderer or navigation merely to repair content metadata.

### Task-led desktop, Server and developer guides — 2026-09-18

The public documentation is rewritten around workflows in the implemented
product. Desktop, Server and Developers are separate roots. CLI and Marketplace
retain short availability pages until their distribution and publishing flows
are ready. Existing desktop Help destinations remain addressable.

Pages use short introductions, descriptive headings, concrete steps, focused
examples and relevant next-page links. Light-mode product screenshots sit next
to the instructions they illustrate, with descriptive alternative text and
captions; figures use the shared documentation renderer. Screenshots must come
from the real product, contain no credentials or personal work, and never
illustrate an unimplemented state. LM Studio's Bionic documentation is the
editorial and visual reference, not a source of Hearthscale product claims.

Server coverage includes installation, model discovery and downloads, library
management, load settings, memory residency, runtimes, sharing, the local HTTP
API and troubleshooting. Developer coverage explains the app/plugin/connector
distinction, a complete minimal app, manifests, tools, permissions, UI panels,
storage, skills and app-backed and MCP connectors. Source-checkout workflows
are identified as such; unpublished packages, headless installers and direct
SDK model operations are not presented as available.

> docs/help markdown based on website and then linking it up the client

## Where we stand

Sources: `_research/codebase-landing-docs-legacy.md`, `_research/ext-docs-help.md`,
`_research/ext-docs-markdown-sites.md`, `_research/codebase-main-deploy.md`,
`_research/codebase-canon-digest.md`, `_research/codebase-desktop-shell.md`. Every
file path is repository-relative to
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale` on `feat/greenfield` at
`60e9f49`.

### There is no documentation anywhere

`docs/` holds `docs/launch/`, `SOMEDAY.md` and `docs/archive/`, which carries the
two plans this one replaced. `AGENTS.md:22` says "Nothing else in `docs/`
exists." So user documentation cannot live there. The landing site has no docs route, no markdown and no
content directory: `apps/landing/src/main.tsx:10-20` declares three routes —
`/` (`App.tsx`), `/roadmap` (`RoadmapPage.tsx`, whose `<main>` is empty) and
`*` → `<Navigate to="/" replace />`. The file comment says the site "links to
the product download and never routes to a product page."

### The landing app

`@hearthscale/landing` is Vite 5.4, React 18.3, `react-router-dom` 7.18 and
Tailwind 4.3, with `@hearthscale/ui` aliased to `packages/ui/src/index.ts`
(`apps/landing/vite.config.ts:13-15`). `build` is `tsc --noEmit && vite build`
(`package.json:8`). It is a client-rendered SPA: one `index.html` with an empty
root element. No SSR, no SSG, no MDX, no content collections.

`App.tsx` is about 1580 lines of one marketing page. `ThemeRoot theme="dark"
className="site"` wraps it (`App.tsx:1130`), so the site is dark only.
`ThemeRoot` renders `<div class="hs-app site" data-theme="dark">` and the
palette tokens live on `.hs-app`. Page styling is inline plus `src/site.css`,
which already handles the fixed 68 px header with
`.site section[id] { scroll-margin-top: 68px; }` (`site.css:33-36`) — sections
only, not headings.

`vite.config.ts:17` sets `build.outDir: 'dist'`, and `dist/` is git-ignored
(`.gitignore`). `apps/landing/tsconfig.json:19` sets
`"include": ["src", "vite.config.ts"]`, so a new config file at the app root is
not typechecked unless it is added there.

### The marketing header cannot be prerendered, and cannot work without JavaScript

This is the fact that shapes the whole design, so it is stated in full.

- `SiteHeader.tsx:24` calls `appHomeHref()`. `surface.ts:46` declares
  `appHomeHref(location: Location = window.location)`, and a default parameter
  is evaluated at call time, so the call throws `ReferenceError: window is not
defined` in Node.
- `SiteHeader.tsx:25` calls `useDownloadHref()`, which calls
  `authClient.useSession()` (`download.ts:31-32`) — a session fetch during
  render.
- `SiteHeader.tsx:82-99` draws **Log in** and **Download** as `<Button
onClick={() => window.location.assign(…)}>`. `:101-110` draws a burger driven
  by `useState`, and on a phone the four nav links live only inside the menu it
  opens.

So `SiteHeader` cannot render in a Node prerender, and even if it could, every
one of its controls would be dead on a page that ships no JavaScript.
`SiteFooter.tsx` is an empty band whose own comment says it is "deliberately
empty… until footer content exists". `ThemeRoot` is safe: `systemTheme()` guards
`typeof window === 'undefined'`, `theme="dark"` never calls it, and
`renderToStaticMarkup` runs no effects.

`SiteHeader.tsx:15-20` has four links: "How it works", "Pricing", "Questions",
"Roadmap".

### The marketing chrome's CSS forbids the header a docs page needs

`site.css:322-325` is `@media (max-width: 879px) { .site a.site-link { display:
none } }`, because the marketing header moves its links into the burger, and
`.site .site-nav-inner` is a fixed `height: 68px` flex row. A header built out
of `.site-link` anchors therefore shows **no links at all** on a phone, and
links cannot wrap inside a row whose height is fixed. `site.css:167-169` also
carries `.site .site-menu.is-open > a:nth-child(4)`, a transition delay for the
fourth menu link — the Roadmap link.

### There is not one stylesheet, and an SSR build emits none

`main.tsx:4` imports `./app/app.css`, which imports `packages/ui/src/theme.css`,
so those rules belong to the **client entry**. `site.css` is imported only by
`src/components/SiteHeader.tsx:13`, which sits inside the lazily imported `App`
chunk, so `.site`, `.site-link` and `.site-nav-inner` land in a second,
chunk-level stylesheet. Vite emits no CSS from an SSR build
(`build.ssrEmitAssets` is false by default), so a stylesheet imported only by
`src/docs/*` produces no asset at all. Any rule a documentation page needs must
be reachable from `src/main.tsx`, or the page renders with no styling and the
failure is silent until somebody opens it.

`apps/landing/index.html` carries `lang="en"`, a charset, a viewport meta, a
title, a description, five icon links, `site.webmanifest`, `theme-color` and the
Google Fonts links for JetBrains Mono. A hand-written template that drops the
viewport meta renders every documentation page zoomed out on a phone.

### A plugin is not an app, and both take a `p-` page id

`packages/contract/src/app.ts:213`'s `isPlugin()` is true for a manifest that
publishes a connector and has no agent and no main view.
`shell/settings/SettingsNav.tsx:165` draws a separate **Plugins** header for
those entries. Both an app's page and a plugin's page are `p-<id>`, and the
browser plugin makes a plugin page reachable on a clean install.
`Shell.tsx:117` already holds the catalogue (`apps`), in scope at the `TitleBar`
mount, and `shell/settings/corePages.tsx:19-21`'s `appOfPage(page, apps)`
already resolves a `p-` id to its entry.

### Four pages carry a platform difference inside them

`shell/keybindings.ts:82-85` renders modifiers as `⌃ ⇧ ⌥ ⌘` on darwin and as
`Ctrl / Shift / Alt / Win` elsewhere, so a keyboard page that prints one
rendering is wrong beside a client on another platform. And
`packages/platform/src/paths.ts:9-23` resolves the data root to
`%LOCALAPPDATA%\Hearthscale\platform` on Windows,
`~/Library/Application Support/Hearthscale/platform` on macOS and
`$XDG_DATA_HOME/hearthscale/platform` elsewhere, so "`<data root>`" is a
placeholder no reader can act on. The installer and the sandbox provider differ
the same way. Windows, macOS and Linux all ship at launch, so the install page,
the keyboard page, the troubleshooting page and the permissions page each write
the difference out rather than defer it.

### The typecheck this repository runs

`tsconfig.base.json` sets `noUncheckedIndexedAccess: true` (`:16`), so an index
read yields `T | undefined`, and `noUnusedLocals: true` (`:20`), so a binding
kept only to satisfy a check is an error. `resolveJsonModule` is on (`:10`). Any
shape this plan writes must compile under all three.

### The site deploys from `main`, and this branch merges into it

`feat/greenfield` merges into `main` once the launch plan is built (decided
2026-09-05; `AGENTS.md:8-9` carries the rule), and the merge is a
**fast-forward** — `main` is an ancestor of this branch, so the branch's tree
becomes `main`'s tree in one push (`_research/codebase-main-deploy.md` §0).
`main` carries the pipeline that puts `hearthscale.com` on the internet today:
`.github/workflows/deploy.yml` on a `main` push, images on one AWS Lightsail
container service (`eu-west-2`, `nano`, scale 1), Caddy, a Cloudflare Tunnel,
and PlanetScale Postgres behind the api. The app image sets
`FRONTEND_DIST=/app/public` and copies the built site into it.

So the host every URL in this plan resolves on exists and is decided: **the api
container, with `apps/landing/dist` at `FRONTEND_DIST`.** Three facts about the
merge bind this plan, all from the same digest:

- **The `.dockerignore` on `main` excludes `*.md`** (§5 item 5). This plan's
  sources are `apps/landing/docs/*.md`. With that line in place the image builds
  green, `dist/docs/` comes out empty, and every documentation URL a shipped
  client carries answers 404. It is the most dangerous single line in the merge.
- **The `Dockerfile` on `main` copies `apps/web/dist`** and runs
  `pnpm -r run build`. `apps/web` is deleted and the site is `apps/landing`,
  whose build must run the documentation step **before** its `dist` is copied
  into the image.
- **Nothing deploys on the day of the merge**, because this branch has no
  `.github/` at all. Restoring and rewriting that pipeline is plan 10's work,
  which already owns the release pipeline and the signing. This plan states what
  the image must contain, and verifies the result on the real host.

Today's marketing copy contradicts what the documentation will say — `App.tsx:915`
answers "Which platforms are supported?" with "macOS and Windows, with Linux
coming soon" while all three ship, `App.tsx:920` and `:1021-1050` price a product
whose numbers canon leaves open, and `App.tsx:848-855`'s `STEPS` and
`:1191-1192`'s hero still sell the deleted relay product ("Log in to
Hearthscale… use your AI elsewhere"). **None of it is this plan's to correct.**
Decided 2026-09-06: the marketing page is replaced whole — design and content —
after the build, and until then nothing rewrites it. What the origin owes the
launch is two things: **the documentation tree**, which is this plan, and **the
public download URL**, which is plan 10's rewrite of
`apps/landing/src/download.ts` (`download.ts:26-28` hands a Linux visitor the
macOS build today). This plan touches `App.tsx` not at all.

### How the site is served — the decisive fact

`apps/api/src/app.ts:62-67` serves the SPA:

```ts
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));
const distDir = resolveFrontendDist();
if (distDir) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}
```

`express.static` runs **before** the SPA fallback and serves `index.html` for a
directory request. `infra/caddy/Caddyfile:14` reverse-proxies with
`encode zstd gzip`, behind a Cloudflare Tunnel. So a file emitted at
`dist/docs/permissions/index.html` is served at `/docs/permissions/` with **no
change to Caddy, Cloudflare or DNS**, already compressed at the edge. This is
verified in `ext-docs-help.md` §1.2.

The same middleware already carries the other two content types this plan
emits. `apps/api` resolves `express@4.22.2`, `send@0.19.2` and `mime@1.6.0`,
whose table maps `md` to `text/markdown` and `txt` to `text/plain`, and `send`
appends `; charset=UTF-8` to every `text/*` type. So `dist/docs/<path>/index.md`
is served as `text/markdown; charset=UTF-8` and `dist/llms.txt` as
`text/plain; charset=UTF-8`, with no middleware and no change to `apps/api`
(`ext-docs-markdown-sites.md` §4.1-4.2). Caddy's `encode` matches `text/*`, so
both compress at the edge, and `app.ts:35` sets
`X-Content-Type-Options: nosniff`, so a markdown file served from the site's own
origin can never be re-interpreted as HTML.

Two facts about the fallback matter. It answers **HTTP 200** for every unmatched
path, so a React "not found" page inside it still tells a crawler and a link
checker that the URL exists. And `vite preview` is not this server: it serves
`dist` through sirv, resolves `/docs/install` straight to
`docs/install/index.html` with 200, and issues no redirect. Any check about
serving order, redirects or status must run against `apps/api` with
`FRONTEND_DIST` set (`apps/api/src/config.ts:18`), never against `vite preview`.

One known defect sits on that path: `resolveFrontendDist()`
(`apps/api/src/app.ts:19-26`) falls back to `../web/dist`, a folder renamed to
`apps/landing` in commit `4f8b47d` — one of the two red items in
`AGENTS.md:167-171`.

### The Help button is drawn and inert

`apps/desktop/src/renderer/src/shell/TitleBar.tsx:163-176`:

```tsx
{/* The three marks fill their 24-unit boxes unevenly: the circle
    overshoots to read as the hexagon's size, and the profile mark's
    path is a unit shorter than the hexagon's, so its box is a unit
    larger and drops by half that unit, putting its ink on the same top
    and bottom as the settings mark. */}
<UtilityButton label="Help">
  <HelpGlyph size={20} />
</UtilityButton>
<UtilityButton label="Profile">
  <PersonGlyph size={18.5} style={{ transform: 'translateY(0.4px)' }} />
</UtilityButton>
<UtilityButton label="Settings" active={settingsOpen} onClick={onSettings}> … </UtilityButton>
```

`UtilityButton` (26-62) already takes `onClick?: () => void`. Only Settings
passes one. `TitleBar` is mounted once, at `Shell.tsx:776-779`, with
`settingsOpen` and `onSettings`. `settings.page` is in scope at that call site.
`HelpGlyph` is `remix('help', 'question-fill')`
(`packages/ui/src/shell-icons.tsx:109`), so the mark already obeys the icon
rule. The comment above the marks describes **three** of them and the profile
mark's optical box, so it is part of any change that removes one.

The bridge exists: `window.hearthscale.openExternal(url)`
(`apps/desktop/src/preload/index.ts:92`) invokes `hs:open-external`, handled at
`main/index.ts:310-313`, which refuses anything that does not match
`^https?://` and then calls `shell.openExternal`. `RightPanel.tsx:913` and
`:1007` already use it. There is no application menu
(`Menu.setApplicationMenu(null)`), no `hearthscale://` handler, and **zero
references to `hearthscale.com` anywhere in `apps/desktop`**.

### The contextual help channel already exists

`packages/ui/src/settings.tsx:110` defines `HelpTip({ text })`: a 13 px
`HelpGlyph` with a `Tip` up to 340 px wide, `cursor: 'help'`. `ToggleRow` (236)
and `InfoRow` (287) take `help?: string` and render
`{help && <HelpTip text={help} />}`. `HelpTip` is exported from
`@hearthscale/ui`, so any page can render one directly. The client's own rule,
at `docs/archive/DESKTOP.md:35-37`, is that a row "shows a second line only when that
line is data … an explanation goes behind a `HelpTip` or nowhere", and that
"Section headings carry no marks: icons belong to the nav alone". This plan
keeps both.

### The settings rows are five different shapes

`shell/settings/corePages.tsx:9-17` fixes seven page ids:
`general | appearance | keys | providers | connectors | permissions | schedules`,
typed today as `{ id: string; name: string; icon: ReactNode }[]`. An app's page
is `p-<appId>`. A connector's own page is `connectors/<id>`
(`SettingsView.tsx:152`, and the file comment at `:5`), so a settings page id is
not always one segment.

`shell/settings/search.ts`'s `FIXED` array hand-writes the row ids, and the DOM
shapes that carry them differ:

| page          | row id                                                                | what draws it                                                                                   |
| ------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `general`     | `launch`, `minimized`, `updates`                                      | `ToggleRow`, all three `comingSoon` (`General.tsx:9-11`) — dimmed to 0.45 and taking no input   |
| `appearance`  | `scheme`, `colourway`, `icons`, `font`, `glass`, `uisize`, `chatsize` | `colourway` is a `<span data-row>` inside a `SettingsSection` heading (`Appearance.tsx:696`)    |
| `providers`   | `device`                                                              | `InfoRow` (`Providers.tsx:17`)                                                                  |
| `connectors`  | `install`                                                             | a bare `<div data-row="install">` (`Connectors.tsx:306`)                                        |
| `permissions` | `sandbox`                                                             | a bare `<div className="hs-setrow" data-row="sandbox">` (`Permissions.tsx:79-83`)               |
| `permissions` | `level`                                                               | plan 05 slice 1's level control, which replaces the `skip` `ToggleRow` at `Permissions.tsx:107` |
| `permissions` | `access`, `readers`                                                   | `<span data-row>` wrapping a `SettingsSection` heading (`:115`, `:238`)                         |
| `permissions` | `grant`                                                               | a `<span data-row="grant">` around a `SettingsButton` (`:134`)                                  |
| `keys`        | `k-<command>`                                                         | generated in `search.ts` from `COMMANDS`, not hand-written                                      |

The deep-link identifier is therefore already built, but only a `ToggleRow` and
an `InfoRow` can take a new prop; the rest are bare markup or section headings.

### Markdown tooling is already resolved

`pnpm-lock.yaml` already carries `unified@11.0.5`, `remark-parse@11.0.0`,
`remark-gfm@4.0.1`, `remark-rehype@11.1.2`, `mdast-util-to-hast@13.2.1` and the
rest of the pipeline, pulled in by the desktop's `react-markdown@^10.1.0` and
`remark-gfm@^4.0.1` (`apps/desktop/package.json:32-33`). It also already
resolves **`js-yaml@4.3.0`**. `packages/ui/src/theme.css:885-979` already styles
`.chat-markdown` (headings, lists, blockquote, table, links, code).

`packages/ui/src/shell-icons.tsx` has **no link or anchor role**. The nearest
are `go` (`arrow-right-up-line`) and `globe`.

### Dead weight the digests name

`codebase-landing-docs-legacy.md` §3 and §5.3:

| Item                                                                                          | State                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/webapp`, `apps/broker`, `packages/fake-device`, `packages/harness`, `packages/protocol` | deleted from git; only ignored `dist/` and `node_modules/` remain on disk. No `package.json`, so pnpm never sees them                                                                                                                         |
| `apps/landing/tsconfig.json:10`                                                               | aliases the deleted `@hearthscale/protocol`                                                                                                                                                                                                   |
| `apps/landing/src/surface.ts`                                                                 | `PRODUCTION_ADMIN_ORIGIN`; `adminHomeHref` and `cleanLegacyAppPath` have no callers. Deleting `adminHomeHref` also strands `siblingHref`'s `subdomain: 'app' \| 'admin'` parameter and the `'admin'` member of the exported `WebSurface` type |
| `apps/landing/src/app/app.css:16-35`                                                          | sidebar-rail rules for the deleted web app. Its file comment (`:1-13`) describes "the product surface (app.hearthscale.com)" and "this shell", which the deletion makes false                                                                 |
| `apps/landing/src/site.css:1-2`                                                               | the file comment says "landing and roadmap"                                                                                                                                                                                                   |
| `apps/landing/src/RoadmapPage.tsx`                                                            | chrome with an empty `<main>`                                                                                                                                                                                                                 |
| `main.tsx` `path: '*'`                                                                        | redirects every unknown URL to the marketing hero                                                                                                                                                                                             |

### Canon that binds this plan

- `docs/archive/PLATFORM.md` §2 rule 13: "Four consumers render outside the Electron client:
  the installer, the api-served approval page, the server app's dashboard and
  `apps/landing`." Every UI element comes from `packages/ui`.
- `docs/archive/PLATFORM.md` §1: "An icon in the desktop's top row, beside help, opens the
  server app's dashboard." Canon names a Help button and decides no
  destination.
- `docs/archive/PLATFORM.md` §1: "99% of people never learn that three programs exist."
- `docs/archive/PLATFORM.md` §1: "The core product is free … Every number is open.
  **Internal — do not communicate publicly**, like the store and the platform
  ambition, until the SDK is published on purpose."
- `docs/archive/PLATFORM.md` §1: "Nothing leaves the machine unless the user made it so. No
  telemetry, ever."
- `docs/archive/PLATFORM.md` §12 line 1849 lists `landing/  hearthscale.com`, and line 1857
  lists `docs/` as "PLATFORM.md and SOMEDAY.md".
- `AGENTS.md:112`: "`landing/` hearthscale.com — the marketing site."
- `docs/archive/PLATFORM.md` §15 rule 20: "A stale note is worse than the path it
  describes." Rule 22: "a compromise is never marketed as the design."
- `AGENTS.md:66-73`: a tool a person runs is not one of the programmatic tests
  rule 4 forbids.
- `docs/archive/DESKTOP.md:197-200`: a change that adds or removes a `packages/ui` class
  or component updates `packages/ui/CLASSES.md` and `.design-sync/config.json`
  in the same commit, and rebuilds `packages/ui`.
- `SOMEDAY.md:165-167`: "The landing site's outstanding work. Real marketing
  copy (the mockup text is placeholder), self-hosted fonts, the `www` redirect,
  and the removal of the link to the deleted web app."

## What we copy, and from whom

| Source                                                                 | What we take                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Verified                                                                                                                                                                   |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **unified / remark / rehype** (MIT)                                    | The markdown pipeline: `unified` → `remark-parse` → `remark-gfm` → `remark-heading-id` → `remark-rehype` → `rehype-slug` → `rehype-autolink-headings` → `rehype-stringify`                                                                                                                                                                                                                                                                                                                   | Core packages verified present in `pnpm-lock.yaml`; the pipeline shape is inferred                                                                                         |
| **`remark-heading-id`** (MIT)                                          | The `{#id}` syntax itself. Nothing else in the pipeline reads it: GFM does not define it, and `rehype-slug` would slug the literal text, so `## Skip approvals {#skip}` would print `{#skip}` on screen and take the id `skip-approvals-skip`. This plugin runs on the mdast, before `remark-rehype`, strips the marker from the heading text and sets the node's id; `rehype-slug` then only fills in the headings that have none                                                           | The need is verified from the pipeline; the current API is read when the dependency is added                                                                               |
| **`js-yaml` 4.3.0**                                                    | Front matter parsing. `remark-frontmatter` only adds a YAML node to the tree and exposes no values, and `js-yaml` is **already resolved in `pnpm-lock.yaml`**, so the rule "reach for the dependencies already in the project" picks it. `markdown.ts` splits the leading fence itself and parses it with `js-yaml`, and `remark-frontmatter` is not used at all                                                                                                                             | Lockfile presence verified                                                                                                                                                 |
| **`rehype-slug` / `github-slugger`**                                   | GitHub's heading-slug algorithm, so `## Colour scheme` gives `id="colour-scheme"` for every heading that is not a contract anchor                                                                                                                                                                                                                                                                                                                                                            | Permissive licence family; the notice travels in the notices file plan 06 slice 1 builds, and nothing waits on a check                                                     |
| **LM Studio** (`lmstudio.ai/docs`)                                     | Two things. The URL contract: an HTML page, the same page as raw markdown, `/llms.txt`, `/llms-full.txt`, and a real 404 for a miss in either shape. And the **page structure**: a left sidebar of sections and the pages inside them, the article column and the on-this-page column. **Not** its renderer: its `.md` twins are a re-serialised MDX tree that has lost its heading markers and prints unevaluated components, and its copy button and its search field both need JavaScript | The URL contract measured 2026-09-05 in `ext-docs-markdown-sites.md` §1; the four regions measured 2026-09-06 in §1.8; the sidebar's sections-and-pages convention is §1.7 |
| **`llmstxt.org`**                                                      | The `llms.txt` shape: an H1 with the project name, a blockquote summary, then H2 sections of `[name](url): note` lines. And its own recommendation to serve "a clean markdown version of those pages at the same URL as the original page"                                                                                                                                                                                                                                                   | Quoted from the specification                                                                                                                                              |
| **Obsidian help** (`github.com/obsidianmd/obsidian-help`)              | The permalink rule, copied as a principle: "This permalink functions as a unique ID and path" — the stable id is the permalink, never the filename or the title. Also the shape: plain markdown, rendered by the product's own site, no docs framework. Their developer docs are a separate property (`docs.obsidian.md`)                                                                                                                                                                    | Verified                                                                                                                                                                   |
| **Raycast** (`manual.raycast.com`)                                     | Short per-feature slugs, so a surface in the app can open its own page without guessing a fragment. Their API docs are a separate property                                                                                                                                                                                                                                                                                                                                                   | Verified                                                                                                                                                                   |
| **Linear**                                                             | The idea that a Help control is eventually a small searchable surface rather than a raw link. We take the idea and defer the surface                                                                                                                                                                                                                                                                                                                                                         | Verified                                                                                                                                                                   |
| **T3 Code** (`C:\Users\Bebob\AppData\Local\t3code-src\apps\marketing`) | Only the separation its slugs record: `legal`, `privacy-policy`, `security-policy`, `terms-of-service` are top-level pages, outside any docs tree. Its six-page Astro site has **no user documentation at all**, so it is a comparison point, not a model                                                                                                                                                                                                                                    | Verified                                                                                                                                                                   |

Rejected, with the reason:

- **Astro Starlight** (MIT): search, sidebar, ToC and versioning out of the box,
  but it is a second framework, a second app, a second Tailwind theme and a
  second implementation of the brand. Rule 13 says every UI element comes from
  `packages/ui`; a Starlight theme is a second design system by construction.
  Its `llms.txt` plugin also emits no per-page markdown, which is half of what
  the ask needs.
- **Docusaurus** (MIT): its headline is versioning, which its own docs warn
  against — versioning "will just increase your build time, and introduce
  complexity to your codebase". Its default search is Algolia DocSearch, a
  hosted index that sees every query: the exact third-party surface a product
  that promises "no telemetry, ever" must not have.
- **Fumadocs**: right philosophy (docs inside a larger app), wrong base
  (Next.js in a Vite repository) — and it is the tool LM Studio uses, which is
  the proof that a framework does not give the markdown layer away. Its own
  guidance leaves the `.md` route, the `llms.txt` route and the copy button to
  the site author.
- **VitePress**: Vite-native, but the theme and component model are Vue. Shared
  Vite is not shared components.
- **Mintlify**: hosted SaaS with per-seat pricing and its own analytics.
  Pointing the Help button of a local-first product at a SaaS docs host is an
  own goal, and it adds a recurring cost in the area canon marks as open.
- **Pagefind** (MIT, 1.5.2): the right search engine, at the wrong time. It is a
  new binary dependency, a second rollup input, a hydrated island and a set of
  `data-pagefind-*` attributes, in exchange for finding one of nineteen pages
  that the sidebar already lists in full. The ask does not contain search, rule
  5 forbids the machinery, and this plan's own trigger for a search surface is
  about thirty pages. It is deferred with that trigger, and the prerendered
  static tree it needs is built now anyway.

**The framework that fits the landing app is no framework.** The landing is a
Vite and React SPA; the pipeline that renders its markdown is already in the
lockfile; the prerender is Vite's own SSR build of React components we already
own; and the markdown twin, `llms.txt` and `llms-full.txt` are three strings
derived from data the same build step already holds. That is the answer both
digests reach and the answer rule 5 forces.

## Design

### Documentation is markdown in the landing app, prerendered to static HTML

**Decided 2026-09-05.** Sources live at `apps/landing/docs/<path>.md`. The
landing's build renders each one to `dist/docs/<path>/index.html`.
`express.static(distDir)` already serves that tree ahead of the SPA fallback, so
nothing in Caddy, Cloudflare or DNS changes, and the documentation shares the
apex origin with the marketing page. A documentation page is **not** a client
route inside the SPA.

Reasoning, in the order the reasons carry weight. A prerendered page is
crawlable and readable with no JavaScript, which is what `/docs/privacy/` — the
page a sceptical reader opens first — and every link preview need. The emitted
tree is a plain folder of HTML, which is the one shape that can later be copied
into an installer for the offline help this plan defers, and the one shape a
search index (Pagefind) reads. And it adds no framework and no second design
system.

**A documentation page ships zero JavaScript.** That is the constraint every
other decision here obeys, and it has two consequences that must be written
down:

1. A component the docs template renders must touch no `window`, no `document`
   and no session during render, or the Node prerender throws.
2. A control the docs template draws must work with no handler attached, or it
   is dead on the page. So the chrome carries plain `<a href>` links and
   nothing else — no `<button>`, no burger, no menu.

`SiteHeader` fails both (see "Where we stand"), so the docs template does **not**
mount it. `src/docs/DocsHeader.tsx` is the docs chrome, and **decided 2026-09-06
it holds one thing: the `Lockup` from `packages/ui`, linking `/`.** It carries no
marketing links, because the marketing page is replaced whole after the build and
a link to `/#pricing` or `/#how` is a link into a section that redesign may not
keep; a shipped documentation page may not carry a link that goes stale on a day
this plan has no say in. It carries no Log in and no Download either: both are
session-dependent controls that belong to the marketing page, which the lockup
reaches in one click. Rule 13 still holds — every element in `DocsHeader` comes
from `packages/ui`; what differs is that this header has no state, because a page
with no JavaScript cannot have any.

The way **in** — a Docs entry in the marketing header — is therefore not built
here. It belongs to the redesign, and it is recorded in Deferred with its
trigger. Until then the documentation is reached from the client's Help
button, from `/llms.txt`, from `/sitemap.xml` and from a search engine, all of
which this plan builds.

**`DocsHeader` cannot reuse `site.css`'s header rules**, and the plan does not
claim it can. `.site a.site-link` is `display: none` below 880 px because the
marketing header has a burger to move its links into, and `.site-nav-inner` is a
fixed `height: 68px` row that nothing can wrap inside. So the docs chrome has its
own class:

- `.docs-nav` is a **static** band at the top of the document. It is not fixed
  and not sticky, so it scrolls away with the page.
- It has no fixed height and nothing in it is hidden at any width.
- Because the band is static, **no scroll offset is needed anywhere**: a deep
  link lands on its heading at the top of the viewport. There is no header
  height for a `scroll-margin-top` rule to have to agree with, which is the
  failure a wrapping header inside a fixed 68 px row would guarantee.

`ThemeRoot theme="dark" className="site"` and `SiteFooter` are both
prerender-safe and are shared unchanged.

The mechanism is one extra Vite SSR build:

```
apps/landing/
  docs/                       markdown sources; the file path is the URL path
    index.md  install.md  conversations.md  panels.md  models.md  apps.md
    connectors.md  permissions.md  schedules.md  appearance.md  keyboard.md
    settings.md  privacy.md  troubleshooting.md  marketplace.md  skills.md
    account.md  themes.md  server.md
  src/docs/
    markdown.ts               splits the front matter (js-yaml), runs the unified
                              pipeline, returns { html, headings, frontmatter }
    DocsHeader.tsx            the JavaScript-free chrome
    DocPage.tsx               ThemeRoot + DocsHeader + sidebar + article + ToC
                              + prev/next + SiteFooter
    prerender.tsx             SSR entry: exports pages() and render(slug)
  scripts/build-docs.mjs      runs the SSR bundle, writes the HTML and the
                              markdown twins, emits the sitemap, robots.txt,
                              llms.txt and llms-full.txt, and checks the links
  vite.docs.config.ts         the SSR build config
```

Build order in `apps/landing/package.json`:

```jsonc
"build": "tsc --noEmit && vite build && pnpm docs",
"docs":  "vite build --config vite.docs.config.ts && node scripts/build-docs.mjs"
```

**The authoring loop is that second script, on its own.** A copy edit to one of
the nineteen pages must not cost a `tsc --noEmit` and a full Tailwind and React
build of the 1,580-line marketing page. `pnpm --filter @hearthscale/landing docs`
runs the SSR build and the emit only, reusing the client build already in
`dist`; the writer refreshes the page in the browser. It reads
`dist/.vite/manifest.json`, so it fails with a named error when no client build
has run yet, which is correct: there is no stylesheet to link.

`vite.docs.config.ts` sets `build.ssr` with `src/docs/prerender.tsx` as the
entry and **`build.outDir: 'dist-ssr'`**. Naming it is not decoration: Vite
empties `outDir` by default, so an SSR build writing to `dist` would delete the
client build and the manifest the next step reads, and the failure would be
silent until a page loaded with no CSS. `dist-ssr/` is added to `.gitignore`,
and `vite.docs.config.ts` is added to `apps/landing/tsconfig.json`'s `include`
list, which today is `["src", "vite.config.ts"]` only.

**Every rule a documentation page needs is reachable from the client entry.**
An SSR build emits no CSS, and `site.css` is inside the lazily imported `App`
chunk, so neither can supply a stylesheet the docs template links. So:

- `.hs-doc`, the article body — headings, lists, tables, code, links and the
  heading anchor mark — goes in `packages/ui/src/theme.css`, which
  `src/app/app.css` imports and `src/main.tsx` imports in turn. It is modelled
  on the existing `.chat-markdown` block at `theme.css:885-979` but is a
  separate class: the chat body and a documentation page are different measures
  and different rhythms, and sharing one class would couple a docs edit to the
  transcript.
- `.docs-nav`, this site's docs chrome, goes in `src/app/app.css`, which
  `src/main.tsx` imports directly, and is scoped `.site .docs-nav` like the rest
  of the landing's chrome. It is the landing's own chrome, not a design-system
  component, so it does not take the `hs-` prefix, does not go in `packages/ui`
  and gets no `CLASSES.md` row — `CLASSES.md` is the versioned `hs-*` API that
  themes select on.
- Nothing the docs need may live in `site.css`. That file is only reachable
  through the lazily imported `App` chunk, so a rule placed there is absent
  from every documentation page.

`vite.config.ts` gains `build.manifest: true`. `build-docs.mjs` reads
`dist/.vite/manifest.json`, takes the entry for `src/main.tsx`, and links every
file in that entry's `css` array, in order. It **fails with a named error** when
the manifest, the entry, or a non-empty `css` array is absent, because the
alternative is a page that ships with tokens and no chrome and looks fine to the
build.

Docs components are otherwise written the way the marketing page is written
today: tokens and inline styles.

**The emitted document, written out.** These pages exist to be read with no
JavaScript and to be crawled, so the head is part of the design, not an
implementation detail:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title} — Hearthscale</title>
    <meta name="description" content="{description}" />
    <link rel="canonical" href="https://hearthscale.com/docs/{path}/" />
    <link rel="alternate" type="text/markdown" href="/docs/{path}/index.md" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png" />
    <link rel="apple-touch-icon" href="/icon-180.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta name="theme-color" content="#050a13" />
    <!-- one <link rel="stylesheet"> per entry in the manifest's css array -->
  </head>
  <body>
    {renderToStaticMarkup(<DocPage … />)}
  </body>
</html>
```

`{title}` and `{description}` are the front matter's, and `{path}` is the page's
URL path. The canonical link carries the trailing slash the URL scheme's rule 1
fixes.

**The head carries no font link.** The four JetBrains Mono faces are vendored in
`packages/ui/src/fonts/` and declared by `@font-face` in
`packages/ui/src/theme.css`, which `src/app/app.css` imports and `src/main.tsx`
imports in turn, so the typeface arrives on the stylesheet the manifest already
links. A page that promises no telemetry does not open a connection to a third
party to draw its own text, and an offline copy of the tree keeps its face. The
interface face plan 09 slice 12 vendors arrives the same way; the lockup in
`DocsHeader` keeps `--font-brand`, which that slice states is never derived from
`--font-app`.

**There is exactly one source for the page's `<h1>`: the front matter's
`title`.** A markdown file carries **no** `#` heading — its headings start at
`##`. Two sources that can disagree is the defect §15 rule 20 names, and the
template writes the `<h1>` itself. This is also why `description` is not dead
data: it is the `<meta name="description">` above, the blockquote of the
markdown twin, and the note beside the page's entry in `llms.txt`.

There is no script tag of any kind.

The anchor mark that `rehype-autolink-headings` appends is the character `#`,
styled by `.hs-doc`. It is not an icon: `shell-icons.tsx` has no link or anchor
role, and a text character draws the mark perfectly, so the icon vocabulary
gains nothing.

### Every page is also raw markdown, and the site carries `llms.txt`

**Decided 2026-09-05.** Every documentation page is downloadable as raw
markdown at a fixed URL, and the site root carries `llms.txt` and
`llms-full.txt`, so an agent can read the documentation without parsing HTML.
This is LM Studio's contract, and `llmstxt.org`'s: the page, the page as
markdown, an index, and a corpus.

```
https://hearthscale.com/docs/<path>/            the page          text/html
https://hearthscale.com/docs/<path>/index.md    the same page     text/markdown
https://hearthscale.com/llms.txt                the index         text/plain
https://hearthscale.com/llms-full.txt           every page        text/plain
```

**Why `index.md` and not `<path>.md`.** Page URLs carry a trailing slash, so
`llmstxt.org`'s "append `.md`" spelling would produce `/docs/permissions/.md`,
and `serve-static`'s `dotfiles` option ignores a dotted segment without ever
touching the disk, so that request would fall through to the SPA fallback and 404. `index.md` is the page URL with a fixed suffix appended: an agent derives
it with one concatenation, it sits in the folder the page already owns, and it
cannot collide with the HTML, because `serve-static`'s `index` option only ever
considers `index.html` for a directory request.

**The twin's bytes are the source file, verbatim**, with the front matter
replaced by the two things it carried:

```
# {title}

> {description}

{the source body, byte for byte}
```

Three properties follow, and each is why a rule elsewhere exists. The injected
`#` heading restores the one heading the source deliberately lacks, so the HTML
and the markdown have the same outline. The explicit `{#level}` anchors survive
into the twin, so an agent reading the markdown can construct
`/docs/permissions/#level` — the same deep link the client uses — without
guessing a slug; this is exactly the information LM Studio's re-serialised MDX
loses. And because nothing is re-serialised, there is no `remark-stringify`, no
round trip, and no way for the twin to disagree with the page.

**One authoring rule this imposes:** every link and image path in a markdown
source is absolute from the site root (`/docs/permissions/`, `/mark.svg`), never
relative. A twin is fetched from a different depth than it is stored at and may
be read far from the site, so a relative path in the source is a broken link in
the twin. The link check enforces it.

**`llms.txt`** is written to `dist/llms.txt`, at the site root as the
specification requires: an H1 with the project name, a blockquote that is the
`description` of `apps/landing/docs/index.md`, then one H2 per documentation
section — the same four the sidebar draws — with one line per page inside it,
ordered by the `order` key that already drives the sidebar:

```
- [Install](https://hearthscale.com/docs/install/index.md): Download, install, first run, what goes where, uninstall.
```

Entries link the **twin**, not the page, which saves an agent a hop through HTML
it cannot use. There is no `## Optional` section: nineteen pages are all
primary. The blockquote is never invented by the build and never copied from the
marketing page's own description, which prices the product; it is the index
page's `description`, written with the index page in slice 2.

**`llms-full.txt`** is every twin, in `order`, joined by a blank line, `---` and
a blank line, with one substitution on each section's first line: `# {title}`
becomes `# [{title}](https://hearthscale.com/docs/<path>/)`. That single change
makes the corpus citable — every section carries the canonical URL of the page a
human can read — and the file stays a pure function of the twins. At nineteen
pages it is well under 200 kB; the number to watch is the file's size, not the
page count.

**Discoverability, without a script.** The head carries
`<link rel="alternate" type="text/markdown" href="/docs/<path>/index.md" />`, and
the article header carries one plain `Markdown` anchor pointing at `index.md`,
relative, so it also resolves inside a copied offline tree. Both work with
JavaScript off.

**No copy button. Decided 2026-09-06.** LM Studio draws one, and it is the only
part of its page that needs JavaScript. The stated purpose is that an agent can
parse the page, and an agent fetches a URL rather than pressing a button; a human
follows the `Markdown` link. A clipboard button would be the only script on a
documentation page and would cost the crawlable, previewable, offline-copyable
properties that the zero-JavaScript rule buys. The page copies LM Studio's
structure and its URL contract; the button is the one control it does not copy.

**Nothing outside `/docs/` gets a twin.** The reserved `/legal/` namespace
publishes in one representation only, so there is never a question of which copy
is the text.

This layer adds **no dependency**: the twin is a file copy with a header,
`llms.txt` is a template string, `llms-full.txt` is a join, and every one of them
comes out of the loop `build-docs.mjs` already runs over the same front matter.

### The URL scheme, frozen before the first client ships

```
https://hearthscale.com/docs/                     the index
https://hearthscale.com/docs/<path>/              a page
https://hearthscale.com/docs/<path>/#<anchor>     a row or a heading
https://hearthscale.com/docs/<path>/index.md      the same page as markdown
```

Rules:

1. Lowercase, hyphenated, **trailing slash**. `express.static` resolves the
   slashed form to `index.html` with no rewrite, and redirects the unslashed
   form with a 301. (`vite preview` does neither; this rule is checked against
   `apps/api`.)
2. `<path>` is one or more segments and mirrors the file path under
   `apps/landing/docs/`. Launch ships one segment per page. A later section is
   a folder; existing URLs do not move.
3. **No version segment.** The client updates itself and there is one shipped
   version. Versioning would fragment the contract and a shipped client cannot
   be told which prefix to use.
4. **No query parameters.** There is no analytics to receive a `from`
   parameter, and a `?v=` staleness banner is a versioning system in miniature.
5. A language prefix is reserved now: a translated tree would be
   `/<lang>/docs/<path>/` with the same `<path>`, which is Obsidian's permalink
   rule. Nothing is translated at launch; reserving the shape costs nothing and
   cannot be retrofitted into shipped links.
6. **Anchors are written explicitly** in the markdown as
   `## Permission level {#level}`, read by `remark-heading-id`, and the id equals
   the settings row's `data-row`. A copy edit to a heading must never break a
   shipped link.
7. A page slug is frozen at publication. There is no redirect layer, so a
   rename is a break, not a migration.
8. **`/docs/` is product behaviour, never legal copy.** A privacy policy, terms
   and a security policy are a separate top-level namespace, `/legal/<name>/`,
   and `/docs/privacy/` explains what the software does with the user's data,
   not what the company undertakes. This plan writes nothing under `/legal/`;
   it reserves the namespace so that `/docs/privacy/`, which is a shipped link
   and cannot move, never collides with it.
9. **A page URL plus `index.md` is that page's markdown**, always, with no
   exception and no second spelling. `/llms.txt` and `/llms-full.txt` sit at
   the site root, not under `/docs/`, because that is where an agent looks for
   them.
10. Every URL under `/docs/`, in either representation, is either a file on disk
    or a **404**. There is no redirect, no index fallback and no rewrite.

### The launch page set

Eighteen pages and the index, nineteen files. Settings pages map onto concept
pages instead of duplicating them, which is the Raycast lesson: one short slug
per feature.

The set is the client **the launch ships**, not the client on this branch today,
so it carries the surfaces the sibling launch plans add. The "Owner" column names
the plan whose wording the page waits on; a page with no owner is written from
the shipped UI and from canon. **No page waits on Simon**: the index and the
privacy page are written from `docs/archive/PLATFORM.md`, and the marketing page they sit
beside is not this plan's.

Four sections, in this order, and every page carries the name of its own in front
matter:

| URL                      | Section              | What it holds                                                                                                                                                                                                                                                                                                                              | Anchors that are contract | Owner                                                             |
| ------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- | ----------------------------------------------------------------- |
| `/docs/`                 | Start here           | What Hearthscale is, what it does on the user's machine, and where to start. It does **not** describe the three programs: `docs/archive/PLATFORM.md` §1 says "99% of people never learn that three programs exist"                                                                                                                         | —                         | —                                                                 |
| `/docs/install/`         | Start here           | Download for Windows, macOS and Linux, install, first run and its onboarding, what goes where, uninstall                                                                                                                                                                                                                                   | —                         | plan 10, plan 12                                                  |
| `/docs/account/`         | Start here           | Signing in, linking a computer, the account menu on the title bar, and what an account is not needed for                                                                                                                                                                                                                                   | —                         | plan 03                                                           |
| `/docs/conversations/`   | Everyday use         | Starting and renaming a session, generated titles, projects, pins and archive, the composer and its `+` menu, attachments, Regenerate and Edit, branches and fork                                                                                                                                                                          | —                         | —                                                                 |
| `/docs/panels/`          | Everyday use         | The browser panel and its tabs, the files panel, the diff panel, the terminal panel, and the sidebar. The diff section carries the one line that says **`git` is the user's own prerequisite**: a machine with no `git` on PATH gets a named error in the panel, and installing `git` is the reader's step, not something the product runs | —                         | plan 06 (diff and terminal tabs)                                  |
| `/docs/apps/`            | Everyday use         | What an app is, installing one, the enable card, workspaces and projects. Ash, the chat app, is installed from the marketplace like any other app                                                                                                                                                                                          | —                         | plan 07                                                           |
| `/docs/schedules/`       | Everyday use         | What a schedule is, who creates one, how to revoke it                                                                                                                                                                                                                                                                                      | —                         | —                                                                 |
| `/docs/marketplace/`     | Extending            | The Marketplace page: what the registry lists, installing from it, publishing to it, and what an install does not grant                                                                                                                                                                                                                    | —                         | plan 07                                                           |
| `/docs/connectors/`      | Extending            | What a connector is, installing one, attaching it to an app, what a connector may do, what a **plugin** is — an app that publishes a connector with no agent and no main view — and the one line that says why a connector we cannot authorise cannot be added yet                                                                         | `plugins`                 | plan 07                                                           |
| `/docs/skills/`          | Extending            | What a skill is and where it comes from                                                                                                                                                                                                                                                                                                    | —                         | plan 08 (the page), plan 04 (the concept)                         |
| `/docs/models/`          | Extending            | What runs on the hardware, the bundle, loading, the picker, the disclosure ladder for a turn that does not run locally, why a card can be listed and disabled, and how a model is chosen when an app states a requirement instead of naming one                                                                                            | `device`                  | plan 02                                                           |
| `/docs/themes/`          | Extending            | Writing a theme: the folder shape, the 42 tokens, the four cascade layers, the `hs-*` classes a theme may select on, what a theme cannot change, and the lint that refuses a bad one                                                                                                                                                       | —                         | plan 09                                                           |
| `/docs/server/`          | Extending            | Hearthscale Server: what a machine lends when it runs one, the second download and its two-step install, the dashboard window, opening it from the client, and how a new version is installed                                                                                                                                              | —                         | plan 10, plan 01                                                  |
| `/docs/settings/`        | Settings and privacy | The settings mode, its nav groups and its search, the Updates section (the version, Check now, Download, Restart) and the General row that re-opens onboarding. Launch at startup and Start minimized are the two rows that stay **designed and not built** — rule 22 forbids marketing a compromise as the design                         | —                         | plan 10 (Updates), plan 08 (groups), plan 12 (the onboarding row) |
| `/docs/appearance/`      | Settings and privacy | Scheme, colourways, the maker, icon sets, themes, fonts, glass, sizes                                                                                                                                                                                                                                                                      | —                         | plan 09 (themes)                                                  |
| `/docs/keyboard/`        | Settings and privacy | The commands `COMMANDS` holds in `shell/keybindings.ts`, their combinations on each platform, and how to change one. The page lists the commands and states no total, so a plan that adds one adds a line and nothing else                                                                                                                 | —                         | plan 06 (the `terminal.open` command)                             |
| `/docs/permissions/`     | Settings and privacy | Silent reads and consented mutations, the cards, the three levels, the sandbox on each platform, the terminal grant, the authority log                                                                                                                                                                                                     | `sandbox`, `level`        | plan 05 (+ plan 06 for the terminal grant)                        |
| `/docs/privacy/`         | Settings and privacy | What leaves the machine, and when — including the one line about the marketplace catalogue and the pictures its rows carry. Product behaviour only; the legal policy lives at `/legal/privacy/`                                                                                                                                            | —                         | plan 07 (the catalogue line)                                      |
| `/docs/troubleshooting/` | Settings and privacy | The client cannot reach the daemon; `hearthscale doctor` and `hearthscale logs`; where the log file is on each platform                                                                                                                                                                                                                    | —                         | —                                                                 |

`/docs/privacy/` is the highest-leverage page. It is what a sceptical reader
opens first.

Every page also writes a heading anchor for each named row of its surface, using
the same ids as `shell/settings/search.ts` so there is one vocabulary. Only the
four anchors in the table above are a **contract** — the ones a shipped client
names and the build therefore checks.

**What a page may not say.** Fifteen of these pages are written by an agent
against a running client, and the two areas canon marks as not decided are one
careless sentence away. So, as a rule of this plan: **no page states a price, a
tier, a device limit, a store or marketplace fee, an SDK, or a roadmap promise.**
`docs/archive/PLATFORM.md` §1 marks all of them "Internal — do not communicate publicly", and
§14 leaves every number open. A free-for-local-use claim is allowed only as a
quotation of a canon sentence — "no online sign-in is required for local use" —
and never as a price. The marketing page's own "Personal use is free", "Up to 3
devices" and "Pricing per seat" are placeholder copy that the site redesign
replaces after the build; they are not a source the documentation may copy from,
and the documentation does not wait for them either.

**Platform differences are stated on the page that carries them, because all
three platforms ship at launch.** `/docs/keyboard/` prints each combination in
both renderings — `Ctrl+B` on Windows and Linux, `⌘B` on macOS — because
`shell/keybindings.ts:82-85` renders both and the defaults stay Control-based
everywhere. `/docs/troubleshooting/` prints the real log path for each platform,
`%LOCALAPPDATA%\Hearthscale\platform\logs\<month>\<day>.log` on Windows and its
two siblings from `packages/platform/src/paths.ts:9-23`, and never the
placeholder "`<data root>`" that no reader can act on. `/docs/install/` carries
one section per platform, and `/docs/permissions/` states what the sandbox
enforces on each — the providers differ, the promise does not.

**All three platforms are written now, and two of them are checked twice.**
Decided 2026-09-06: no page waits for a macOS or a Linux machine. The macOS and
Linux sections are written from the source that produces the difference —
`shell/keybindings.ts:82-85`, `packages/platform/src/paths.ts:9-23`, and the
installer and sandbox facts plans 10 and 05 fix — and every command in them is
checked as far as this machine allows: Linux under WSL2 and a Hyper-V guest,
macOS by reading the code path that produces the string, because nothing here
runs macOS. Simon then walks each page on the real Mac and the real Linux box and
the corrections land as an edit to one markdown file. A page that a check cannot
reach says what the software does, never a hedge: rule 22 forbids marketing a
compromise as the design, and "may differ on your platform" is one.

`hearthscale` is on the user's PATH after an install, so
`/docs/troubleshooting/` opens with `hearthscale doctor` and `hearthscale logs`
(`apps/hearthp/src/cli.ts:499-504`) before it describes a log path at all.

Front matter is four keys and no more:

```yaml
---
title: Permissions
description: What asks, what runs silently, and how to change it.
section: Settings and privacy
order: 150
---
```

`order` is one global sequence: it drives the sidebar, the index list, prev/next,
and the order of both `llms.txt` and `llms-full.txt`. `section` groups the
sidebar rows and names one of the four above; a section sits where its first page
sits, so there is one ordering source and never two that can disagree.
`description` is the meta description, the twin's blockquote and the `llms.txt`
note. There is no `updated` key: a stale date is worse than no date.

### The page's shape is `lmstudio.ai/docs`'s shape

**Decided 2026-09-06.** `DocPage` lays a documentation page out the way LM
Studio's does — the four regions
`_research/ext-docs-markdown-sites.md` §1.8 measures — and the structure is part
of the decision, not the template's private business:

| Region            | What it holds                                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| the band          | `DocsHeader`: the lockup, linking `/`                                                                                               |
| the left column   | the whole documentation tree — every section, and every page inside it — with the current page marked. Not the current section only |
| the middle column | the article: the `<h1>` from the front matter's `title`, the `Markdown` link, then the rendered body                                |
| the right column  | **On this page**: the article's `##` and `###` headings, as anchors                                                                 |
| the article foot  | previous and next, in `order`                                                                                                       |
| the page foot     | `SiteFooter`, shared with the marketing page                                                                                        |

Four differences from LM Studio, each deliberate. Two are forced by the
zero-JavaScript rule. The on-this-page column **does not follow the reader** — a
scroll-spy that highlights the heading in view is a script, and a static list of
anchors is the whole of what the column is for. And below the width where three
columns stop fitting, the two navigation columns **stack**, the tree above the
article and the on-this-page list below it, because a drawer that opens and
closes is a script too; LM Studio instead hides its right column outright
(`max-xl:hidden`, §1.8). Nothing is hidden at any width here.

The other two are additions. The left column carries the **whole** tree, where
LM Studio's carries the current top-level section only and puts the rest behind
a control that opens a dialog (§1.8) — nineteen pages fit, and a reader should
never need a script to learn what else exists. And both feet are ours: LM Studio
serves no previous/next pair and no `<footer>` element at all, while a page set
with one `order` has an obvious next page and one site footer to share.

The left column is sections and pages, so the sidebar reads as a structure rather
than a list of nineteen. The four sections are the ones the launch page set
fixes, and a page's `section` key puts it in one.

**There is no search field.** LM Studio has one; with nineteen pages, all of
them in the sidebar of every page, an index and a hydrated island buy nothing.
Search returns when the page count makes a full list stop working. The trigger,
recorded in `SOMEDAY.md`, is about thirty pages, and it is the same trigger as
the in-client help popover, because both would read the same static index.

### The client side: one module owns every URL

New file `apps/desktop/src/renderer/src/shell/docs.ts`, with the table beside it
as `shell/docs-map.json` so the landing's build can read it. It is JSON rather
than TypeScript because `scripts/build-docs.mjs` is a Node script and cannot
import a `.ts` module; `tsconfig.base.json:10` already sets
`resolveJsonModule: true`, so `docs.ts` imports it directly.

```json
{
  "pages": {
    "general": { "path": "settings", "rows": [] },
    "appearance": { "path": "appearance", "rows": [] },
    "keys": { "path": "keyboard", "rows": [] },
    "providers": { "path": "models", "rows": ["device"] },
    "connectors": { "path": "connectors", "rows": ["plugins"] },
    "permissions": { "path": "permissions", "rows": ["sandbox", "level"] },
    "schedules": { "path": "schedules", "rows": [] },
    "marketplace": { "path": "marketplace", "rows": [] },
    "skills": { "path": "skills", "rows": [] }
  },
  "concepts": {
    "app": { "path": "apps", "rows": [] }
  }
}
```

`pages` is keyed by settings page id. `concepts` holds the targets the client
names that are not settings pages — today exactly one, `/docs/apps/`, which an
app's own settings page opens. Both objects are read by the build check, so
**every** target the client can produce comes out of this one file.

`rows` is a **deliberate subset**, not a copy of `shell/settings/search.ts`. It
lists exactly the anchors a shipped control names, so the build check has
something exact to verify. `grant`, the generated `k-<command>` ids, and every
`appearance` and `general` row are excluded because nothing in the client links
them: a page-level concept is reached by the Help button, which needs no anchor.

**The map is typed against the page list, so it cannot go stale.**
`shell/settings/corePages.tsx` gains one exported type and uses it:

```ts
export type CorePageId =
  | 'general' | 'appearance' | 'keys' | 'providers'
  | 'connectors' | 'permissions' | 'schedules'
  | 'marketplace' | 'skills';

export const CORE_PAGES: {
  id: CorePageId; name: string; icon: ReactNode; group: string;
}[] = [ … ];
```

`group` is already on every record: 08-6 adds it in phase 10 and derives the four
nav headers from it, so this slice adds only the `CorePageId` type and the
annotation. Adding a settings page without a documentation page then fails
`tsc --noEmit` in `apps/desktop`, which is the direction the build check cannot
cover. The union and the map are written in slice 4 against the settings nav as
it stands in phase 13, which is nine pages: the seven that ship today plus the
Marketplace page plan 07 slice 7 adds and the Skills page plan 08 slice 7 adds.
Because 11-4 lands after both, neither plan writes a `CorePageId` member; the
same-slice rule binds only a plan that adds a settings page after 11-4.

The module is `apps/desktop/src/renderer/src/shell/docs.ts`, and it has to compile
under `noUncheckedIndexedAccess` and `noUnusedLocals`. Its shape:

```ts
type DocsEntry = { path: string; rows: string[] };

export function docsUrl(page: string, row?: string): string;
export function helpUrl(page: string | null, apps: AppCatalogEntry[]): string;
```

The root is not exported. Every URL the client can produce comes out of these two
functions, which is the whole point of the module; a second way to build one is a
second place a URL can be wrong.

Four properties it must satisfy, and each one is why a line exists:

1. **The `satisfies` clause is the staleness check.** `docs-map.json`'s `pages`
   object is read as `Record<string, DocsEntry>` — an index read yields
   `T | undefined` under `noUncheckedIndexedAccess`, so a plain lookup would not
   compile — and is written `satisfies Record<CorePageId, DocsEntry>`, which is
   what fails `tsc --noEmit` when a settings page has no documentation page.
2. **An unknown page or an unknown row throws, by name.** Rule 3 forbids "an
   invented default hiding a missing input", so a silent link to the index is
   not available: the error names the page id or the `<page>/<row>` pair.
3. **A `connectors/<id>` page id is split on the first slash.**
   `SettingsView.tsx:152` produces `connectors/<id>` whenever a connector's own
   page is open, and without the split the Help button throws inside its own
   click handler and does nothing.
4. **A plugin resolves to `connectors#plugins`.** A plugin has no agent and no
   main view: it is a connector with a manifest, so it is documented as one. An
   app resolves to the `app` concept page, because an app documents itself.

**The Help button.** `TitleBar` gains `onHelp: () => void` (required, not
optional — an inert control is dead code). `Shell.tsx:776` passes it, and the
catalogue is already in scope there (`Shell.tsx:117`):

The prop it is given is
`onHelp={() => void window.hearthscale.openExternal(helpUrl(settings?.page ?? null, apps))}`.

Four cases: no settings, the index; a core settings page, its page; an app's own
page, `/docs/apps/`; a plugin's own page, `/docs/connectors/#plugins`. That is
predictable and is one prop. `hs:open-external` already accepts an `https://`
URL and opens the system browser.

**Contextual tips.** `HelpTip` gains one optional prop:

```tsx
export function HelpTip({ text, onOpen }: { text: string; onOpen?: () => void });
```

`text` stays mandatory: the tip must answer the question on its own, and the
link is depth. This extends the client's existing tip rule rather than inventing
a second explanation surface. When `onOpen` is set the glyph is a `<button>` and
the cursor is `pointer` instead of `help`. `packages/ui` never imports Electron
(`docs/archive/PLATFORM.md` §12), so the opener is injected: `ToggleRow` and `InfoRow` gain
`helpOpen?: () => void`, forwarded to `HelpTip`.

**Three rows get a link, and no more.** The budget is the rows a user can get
wrong _and_ that canon allows a mark on _and_ that have somewhere legal for the
mark to hang. Section headings carry no marks, so `access`, `readers` and
`colourway` get no `?`, and this plan does not weaken that rule. Their depth is
one click away through the Help button, which opens the whole page.

| page          | row       | shape, and where exactly the mark hangs                                                                                                                                                                                                                                                                                     | why                                                      |
| ------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `permissions` | `sandbox` | bare `<div className="hs-setrow">` (`Permissions.tsx:79-93`), whose first child is the status `<span>`. The status span and a `<HelpTip text=… onOpen=… />` are wrapped in one flex row, `alignItems: center`, gap 6, so the mark sits at the end of the status line. `HelpTip` is imported from `@hearthscale/ui` directly | enforcement differs by platform                          |
| `permissions` | `level`   | the level control plan 05 slice 1 builds in `packages/ui` and mounts above the groups, on each app group and on each app page. The `?` hangs on the control's own label, and the component takes `helpOpen` from plan 05's own prop list                                                                                    | one dial silences every ask for an app or for everything |
| `providers`   | `device`  | the **This device** row plan 02 slice 5 leaves — `helpOpen`                                                                                                                                                                                                                                                                 | how a model is chosen, and what runs locally             |

`ToggleRow` gains `helpOpen` only if a `ToggleRow` still carries a `?` when this
slice runs; if plan 05's level control is the only remaining call site, the prop
is not added and `HelpTip`'s `onOpen` reaches it directly, because a prop with no
consumer is the stub principle 2 forbids.

Two of the three shapes are rewritten before this slice runs — plan 05 replaces
the skip with the level, and plan 02 slice 5 turns the Providers page read-write.
This slice is built against the pages as they then stand, and the rule that
decides where each mark hangs does not change: a `?` hangs on a row's own label
or on the status line inside a bare row, and never on a section heading. If plan
02 leaves **This device** as a section heading rather than a row, the `device`
mark is not drawn, the anchor stays in `docs-map.json` because the Help button
still opens `/docs/models/#device`, and the budget is two.

`connectors`/`install` is deliberately **not** in the budget, and the reason is
the shape. `Connectors.tsx:306-370` is a bare dashed card whose first child is an
`<input placeholder="id (e.g. gmail)">`; it has **no label**. Its only label is
the `<SettingsSection>Install a connector</SettingsSection>` above it, which the
section-heading rule forbids a mark on. The one legal place left is the card's
foot, beside the **Install** button — a `?` after a submit button, explaining the
page rather than the control. The honest answer is the one this plan already
gives for section-level depth: the Help button, which on that page opens
`/docs/connectors/`. So the `connectors` map entry carries `plugins`, the anchor
the Help button needs for a plugin's page, and no row anchor.

`general`/`updates` is deliberately **not** in the budget either. The row is
`comingSoon` — dimmed and taking no input — and a `?` that explains "what the
client updates, and when" on a control that does nothing markets a compromise as
the design. Plan 10 replaces that row with a built Updates section inside this
same launch; **it owns whether any of its new rows carries a `?`**, and it adds
the row to `docs-map.json` and to `/docs/settings/` in the same slice if it
does.

### A build-time link check, not a test

`scripts/build-docs.mjs` reads
`../../desktop/src/renderer/src/shell/docs-map.json` and fails the build when a
page or an anchor the client names is missing from the emitted HTML. One
repository, one relative read, no dependency edge; if the file moves the build
fails loudly, which is correct.

This is not a programmatic test under rule 4. It is a build step, in the same
class as `hearthscale fsck` and `hearthscale doctor`: a tool a person runs, that
refuses to produce a broken artifact (`AGENTS.md:66-73`). It exists because a
shipped client's links cannot be patched.

It reads both `pages` and `concepts`, so `/docs/apps/` and
`/docs/connectors/#plugins` are checked exactly like a settings page's URL. Four
more assertions ride in the same pass, each failing the build rather than
warning:

1. Every emitted `index.html` has an `index.md` beside it.
2. Every link in `llms.txt` resolves to a file that was emitted.
3. No markdown source contains a relative link or image path.
4. `dist/app.schema.json` exists and parses.

The page check runs one way only — it catches a target the client names that the
documentation lacks. The other direction, a settings page with no documentation,
is caught by the `satisfies Record<CorePageId, DocsEntry>` clause in `docs.ts`,
which fails `apps/desktop`'s typecheck. Between them the two directions are
closed.

**The rule this imposes on every other plan:** a plan that adds, renames or
removes a settings page or a named row adds or amends its documentation page
and its map entry in the same change, or the landing stops building and the
desktop stops typechecking.

That rule lives in this plan only, so it binds nothing until it is carried into
the plans it names. **The exact addition each one needs** — one markdown file
and one `docs-map.json` key, in the same slice as the surface:

| Plan                                        | Slice that adds the surface                                 | What it must also add                                                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 07 plugins, connectors, marketplace         | the slice where `corePages.tsx` gains a Marketplace page    | `'marketplace'` in `CorePageId`, `"marketplace": { "path": "marketplace", "rows": [] }` in `pages`, and `apps/landing/docs/marketplace.md`                                                       |
| 08 settings and UI polish                   | the slice where `corePages.tsx` gains `{ id: 'skills', … }` | `'skills'` in `CorePageId`, `"skills": { "path": "skills", "rows": [] }` in `pages`, and `apps/landing/docs/skills.md`. Its `group` field also changes what `/docs/settings/` says about the nav |
| 06 coding and workspace surfaces            | the diff panel and the terminal                             | the diff and terminal tabs in `apps/landing/docs/panels.md`, and the terminal's grant in `permissions.md`                                                                                        |
| 03 account and pairing                      | the profile mark and the account menu                       | `apps/landing/docs/account.md`. **If** the account becomes a settings page rather than a menu, also a `CorePageId` member and a `pages` key                                                      |
| 10 distribution, updates, performance       | the General page's Updates section                          | the Updates rows in `apps/landing/docs/settings.md`, and a `rows` entry for any row that gains a `?`                                                                                             |
| 02 cloud subscriptions and the model picker | the read-write Providers page                               | the `device` anchor stays; any new named row it links gains a `rows` entry                                                                                                                       |
| 09 design system, themes, appearance        | themes as folders                                           | themes in `apps/landing/docs/appearance.md`                                                                                                                                                      |

Nothing in that column is optional: without it the landing stops building or the
desktop stops typechecking on the day the sibling plan lands.

### Deleted and replaced

In `apps/landing`, deleted outright:

- `src/RoadmapPage.tsx` and the `/roadmap` route and header link. Its `<main>`
  is empty; under rule 2 that is dead code. If a roadmap ships it comes back as
  a marketing page with content in it, in the site redesign. The decision
  to drop it is recorded in `SOMEDAY.md` with its trigger, so it does not vanish
  from canon. The Roadmap link is the fourth in the burger menu, so
  `site.css:167-169`'s `.site .site-menu.is-open > a:nth-child(4)`
  transition-delay rule goes with it, and `site.css:1-2`'s file comment stops
  saying "landing and roadmap".
- The `@hearthscale/protocol` alias in `tsconfig.json:10` — the package is
  deleted.
- `src/app/app.css:16-35` — sidebar-rail rules for the deleted web app. That
  leaves the file's comment (`:1-13`) describing "the product surface
  (app.hearthscale.com)" and "this shell", which nothing in the file is any
  more, so the comment is rewritten to describe what the file then holds: the
  landing's own rules, including `.docs-nav`. Rule 1 and §15 rule 20 make a
  comment that contradicts its file a defect, not a leftover.
- In `src/surface.ts`: `PRODUCTION_ADMIN_ORIGIN`, `adminHomeHref`,
  `cleanLegacyAppPath` and the `admin` branch of `webSurface` — no callers.
  That strands two more things, which go in the same change: `siblingHref`'s
  `subdomain: 'app' | 'admin'` parameter collapses to the single app case, and
  `'admin'` leaves the exported `WebSurface` union. An exported member with no
  producer and no consumer is dead code.
- `resolveFrontendDist()`'s sibling branch, `path.resolve(process.cwd(),
'../web/dist')` (`apps/api/src/app.ts:22-24`). The folder was renamed to
  `apps/landing` in `4f8b47d`, so it is an invented default hiding a missing
  input, which rule 3 forbids and `AGENTS.md:167-171` already marks red. It goes
  in slice 1, beside the 404 status, because every docs URL a shipped client
  carries depends on `distDir` resolving to the right tree. After it,
  `FRONTEND_DIST` is required to serve the site, and a `FRONTEND_DIST` that
  names a path that does not exist fails at startup with the path in the message
  rather than starting with no site — a server that quietly serves nothing is
  the same failure in another shape.
- `main.tsx`'s `{ path: '*', element: <Navigate to="/" replace /> }`, replaced
  by a real 404 page. A retired or mistyped docs URL must say it does not
  exist. Sending it to the marketing hero is exactly the invented default rule
  3 forbids, and the risk is real: a docs URL that misses lands on
  `express.static`, misses, falls to `app.get('*')`, and reaches the SPA. The
  404 page is a client route with JavaScript, so it mounts the ordinary
  `SiteHeader` and `SiteFooter`; it has no reason to borrow the docs chrome,
  which exists only because a prerendered page cannot run a handler.

**And the status must be honest.** A React 404 page inside a 200 response tells
the reader it does not exist while telling every crawler and link checker that
it does, and the sitemap this plan emits would feed it to them. So
`apps/api/src/app.ts:66` changes in the same slice:

```ts
app.get('*', (_req, res) => res.status(404).sendFile(path.join(distDir, 'index.html')));
```

This is exact, not a guess: after slice 1 the landing has **one** client-side
route, `/`, and every other page — every asset, every documentation page and
every markdown twin — is a real file that `express.static` answers first.
Anything reaching the fallback is by definition unknown. The rule that keeps it
exact: **a plan that adds a second client-side route to `apps/landing` serves
that path by name in `apps/api/src/app.ts` in the same change.** A miss under
`/docs/`, in either representation, therefore answers 404 with the site's own
404 page; LM Studio answers plain text there, but the status is the whole
requirement and a second fallback for a cosmetic difference would take the
friendly page away from the human who mistyped a URL.

Deleted from the machine, not from the repository (they are untracked residue
with no `package.json`, so pnpm, typecheck, lint and build never see them):
`apps/webapp/`, `apps/broker/`, `packages/fake-device/`, `packages/harness/`,
`packages/protocol/`, plus the stale `apps/api/dist/`, `packages/db/dist/` and
`apps/landing/dist/`. One `rm -rf` on Simon's machine. They are named here
because the digest calls them dead weight, and the honest answer is that they
are not a repository concern at all.

Named but **not owned by this plan**: `web/brand/social-preview.html:143`'s
`curl -fsSL hearthscale.com/install | sh` line, which advertises an install
script that does not exist, and `apps/inference/hearthd/src/link.rs:14`'s dead
default host. `download.ts`'s session branch and its two-platform link set are
plan 10's, with the public release URLs. The `app.hearthscale.com` links in
`SiteHeader` and `PlanCard`, the pricing section, the hero, the steps and the FAQ
are the site redesign's, which happens after the build.

### What this plan does not build

- **No search.** Nineteen pages, all in the sidebar, against a binary
  dependency and a hydrated island.
- **No in-app documentation viewer.** Every link opens the system browser
  through `openExternal`. A second markdown renderer inside the shell is a
  second surface to keep correct, and the client's own rule already says an
  explanation goes behind a `HelpTip` or nowhere.
- **No offline copy at launch.** Plan 10 builds the installer inside this
  launch, but the `SOMEDAY.md` trigger needs its second half too: a support
  answer that needs a page the reader could not reach. When the client is
  offline the system browser shows its own error page. The seam is built
  properly: the docs are a plain static tree beside a plain markdown tree, which
  are the two shapes an installer and an in-app viewer respectively want.
- **No copy button on a page.** The `Markdown` link and the `rel="alternate"`
  deliver the stated purpose with no script.
- **No help popover, no `help.open` keybinding.** `Shift+/` is free and legal
  in the keybinding format, and Linear's pattern is a good one. With nineteen
  pages, "open the page for what you are looking at" is a better answer than a
  menu whose first item is a search field.
- **Developer documentation lives under `/docs/developers`.** The decision
  **Task-led desktop, Server and developer guides — 2026-09-18** makes the
  implemented extension contract public through source-checkout guides.
  Unimplemented SDK capabilities stay out of those guides.
- **No legal copy.** `/legal/` is reserved so `/docs/privacy/` never has to
  move; Simon writes what goes there, and nothing in this plan waits for it.
- **No analytics.** No Google Analytics, no Plausible, no Algolia. There is no
  index and no server to log a query. Cloudflare already sits in front and
  gives request counts with no client beacon if a number is ever wanted.
- **No deploy pipeline.** The site deploys from `main`'s pipeline once the
  branch merges, and restoring and rewriting that pipeline is plan 10's slice.
  This plan states what the image must contain, and verifies the live result.
- **No marketing copy, and no change to the marketing page beyond dead code.**
  Decided 2026-09-06: `App.tsx`'s hero, steps, FAQ and pricing section are
  replaced whole — design and content — after the build, by Simon. Rewriting them
  now would be work thrown away, and the documentation does not depend on them:
  it is forbidden to state a price, so the two surfaces cannot contradict each
  other through anything this plan writes. What the launch needs from the origin
  is the documentation tree, which is this plan, and the public download URL,
  which is plan 10's.

### Process boundaries

Everything is in the shell, `packages/ui`, the landing and one function in
`apps/api`. `hearthp` and `hearthd` are not touched: no new route, no new event,
no new capability. The desktop change is one new module, one new type export in
`corePages.tsx`, one new prop on `TitleBar`, one new optional prop on `HelpTip`,
`ToggleRow` and `InfoRow`, and three call sites — two through the row prop
(`level`, `device`), one rendering `HelpTip` directly inside the bare `sandbox`
row.

### What this plan assumes from others, and gives back

**Assumes.**

- **The merge, and plan 10's deploy slice.** `apps/landing/dist` reaches
  `hearthscale.com` through `main`'s pipeline with `FRONTEND_DIST` set, and the
  image's `.dockerignore` must not exclude `*.md` or the documentation sources
  never reach the build. Until that runs, every docs URL a client ships is dead,
  which is why publishing is the release gate for the two client slices.
- **Distribution and the installer** own what `/docs/install/` can describe, on
  all three platforms, and plan 10 also replaces the General page's updates row
  with a built Updates section, so `/docs/settings/` waits on it too.
- **Onboarding**, plan 12, owns the first run: the account step with its Skip
  button, and installing Ash from the marketplace. Onboarding and the installer
  are one designed surface, so `/docs/install/` describes the installer's own
  walk-through rather than inventing one, and it waits for that design on all
  three platforms.
- **Distribution** also owns the Hearthscale Server download and its dashboard
  host, so `/docs/server/` waits on plan 10 slice 13 and plan 01 slice 7.
- **The public download URL** is plan 10's, with the release assets. The site's
  own way in from the marketing page — a Docs entry in its header — belongs to
  the redesign that replaces that page after the build.
- **Accounts and pairing** owns `/docs/account/`, the title bar's Profile
  button, and the sign-in the approval page carries. The site links none of it
  once the download is public, and the documentation never waited on it:
  `DocsHeader` carries no session-dependent control.
- **Permissions**, **plugins and connectors**, and **cloud subscriptions and the
  model picker** decide the final wording of the Permissions, Connectors,
  Marketplace and Providers surfaces, so those pages wait for them.
- **Coding and workspace surfaces** adds the diff and terminal panels and the
  terminal's grant, so `/docs/panels/` and `/docs/permissions/` wait for it.
- **Settings and UI polish** and **the design system** own `corePages.tsx`, the
  settings pages this plan adds props to, the Skills page and the themes half of
  `/docs/appearance/`. The `.hs-doc` block lands after the design system's first
  slice, or it is written against tokens that then move.

**One rule per plan that moves a row this plan anchors.** A plan that renames or
replaces an anchored control renames the anchor with it, in its own slice:

| Plan                                    | The slice                                         | What it also changes here                                                                                                                   |
| --------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 05 permissions and approvals            | the slice that replaces the skip with the level   | the `level` anchor in `apps/landing/docs/permissions.md`, the `level` entry in `docs-map.json`, and whether the level control carries a `?` |
| 06 coding and workspace surfaces        | the slice that adds `terminal.open` to `COMMANDS` | that command's line in `apps/landing/docs/keyboard.md`                                                                                      |
| 09 design system, themes and appearance | the theme format, its loader and its lint         | the themes section of `apps/landing/docs/appearance.md` and the whole of `apps/landing/docs/themes.md`                                      |

**Gives.** A URL for every user-facing explanation, and one function that
produces it. A second representation of every page — raw markdown, an index and
a corpus — that an agent can read without a scrape, an API or a browser. A `?`
that can carry depth, so no plan needs to add a second line to a settings row. A
build that refuses to ship a link to a page that does not exist, and a typecheck
that refuses a settings page with no documentation. A place for the user-facing
half of every other plan. A truthful 404, with a truthful status. And a
documentation tree the site redesign inherits rather than has to invent.

## Build order

**1. Clear the landing of dead code, and make an unknown URL a real 404.**
`[agent]`
Goal: the site tells the truth about a URL it does not have, in the page and in
the status line, and the api resolves its site from one named input.
Changes, in `apps/landing`: `src/main.tsx` — replace the `*` redirect with a
`NotFound` route that mounts `SiteHeader`, a short "This page does not exist"
block with a link home, and `SiteFooter`; delete the `/roadmap` route and
`src/RoadmapPage.tsx`; delete the Roadmap link in
`src/components/SiteHeader.tsx:15-20` and `site.css:167-169`'s
`.site .site-menu.is-open > a:nth-child(4)` rule that delays it; rewrite
`site.css:1-2`'s comment so it stops naming a roadmap; delete
`PRODUCTION_ADMIN_ORIGIN`, `adminHomeHref`, `cleanLegacyAppPath` and
`webSurface`'s `admin` branch from `src/surface.ts`, collapse `siblingHref` to
the single app case and drop `'admin'` from the exported `WebSurface` union;
delete the `@hearthscale/protocol` path in `tsconfig.json:10`; delete
`src/app/app.css:16-35` and rewrite that file's comment (`:1-13`) to describe
what the file then holds. In `apps/api/src/app.ts`: the SPA fallback answers
`res.status(404)`, and `resolveFrontendDist`'s `'../web/dist'` sibling branch is
deleted, so `FRONTEND_DIST` is the only input and a `FRONTEND_DIST` naming a
missing path fails at startup with that path in the message. Also delete the
untracked residue directories from the machine.
Verify: `pnpm --filter @hearthscale/landing build` is green, and so is
`apps/api`'s typecheck. Then run `apps/api` with `FRONTEND_DIST` pointed at
`apps/landing/dist` and open `/`, `/roadmap` and `/nonsense`: the first is 200
and works; the other two render the 404 page and answer **404** — read the
status in the network panel, not the page. Start the api once with
`FRONTEND_DIST` unset and once naming a path that does not exist, and read both
messages.

**2. The pipeline, the docs chrome, the template, the markdown twin, and the
first two pages.** `[agent]`
Goal: `/docs/` and `/docs/keyboard/` are real static HTML that reads with
JavaScript disabled, at every width, and each has a markdown twin beside it.
Changes: add `remark-heading-id`, `rehype-slug`, `rehype-autolink-headings`,
`rehype-stringify`, `js-yaml`, `unified`, `remark-parse`, `remark-rehype`,
`remark-gfm` to `apps/landing/package.json` — the last four and `js-yaml` are
already resolved in the lockfile, the first four are new. New
`src/docs/markdown.ts` (front matter split plus `js-yaml`, then the pipeline
with `remark-heading-id` before `remark-rehype`); `.hs-doc` in
`packages/ui/src/theme.css`, authored from the `.chat-markdown` block plan 09
slice 1 deletes and quotes into its own commit message — read it out of that
commit message; it is not in the tree — as a `.hs-app`-scope class of its own
and not `.hs-md`; `src/docs/DocsHeader.tsx` (the
lockup, linking `/`, and nothing else), `src/docs/DocPage.tsx` — the four regions
the design fixes: the tree of sections and pages, the article with its `Markdown`
link, the on-this-page column, and prev/next above `SiteFooter` —
`src/docs/prerender.tsx`, `vite.docs.config.ts` (SSR, `outDir: 'dist-ssr'`),
`scripts/build-docs.mjs` (the SSR run, the head written out, the manifest read
for `src/main.tsx`'s `css` array, and `index.md` beside every `index.html`).
`vite.config.ts` gains `build.manifest: true`. `tsconfig.json`'s `include` gains
`vite.docs.config.ts`. `.gitignore` gains `dist-ssr/`. `package.json` gains the
`docs` script and calls it from `build`. New `docs/index.md`, written in full —
its opening paragraph and its `description` say what Hearthscale is and what it
does on the user's machine, from `docs/archive/PLATFORM.md` §1 and never from the marketing
page, and the `description` is also `llms.txt`'s blockquote — and
`docs/keyboard.md`, which prints both renderings of every combination. New
`.hs-doc` block in `packages/ui/src/theme.css`, with `packages/ui/CLASSES.md`
and `.design-sync/config.json` updated in the same commit and `packages/ui`
rebuilt; new `.docs-nav` block in `src/app/app.css`, which takes no `CLASSES.md`
row because it is not a `packages/ui` class.
Verify: build, then serve `dist` through `apps/api` with `FRONTEND_DIST`. Open
`/docs/` and `/docs/keyboard/`: the sidebar, the ToC and prev/next work; **view
source shows the whole article as HTML**, **no `<script>` tag**, and a `<title>`,
a description, a canonical link, the `rel="alternate"` markdown link, a viewport
meta and at least one stylesheet link in the head; `/docs/keyboard` without the
slash answers 301 to the slashed form. Open `/docs/keyboard/index.md` and read
the response header: `text/markdown; charset=UTF-8`, the body byte-identical to
the source under its injected title and description. Open
`/docs/keyboard/#<some-heading>` cold and confirm the heading sits at the top of
the viewport with nothing over it. Confirm a heading written `## X {#y}` shows
"X" and carries `id="y"`. Resize to **390 px wide** and confirm the three columns
stack — the tree above the article, the on-this-page list below it — with no
burger, no drawer and nothing hidden. Disable JavaScript and reload: the page is
unchanged, the lockup still navigates home, and every sidebar and on-this-page
link still works. Delete `dist/.vite/manifest.json` and run
`pnpm --filter @hearthscale/landing docs`: it fails naming the manifest rather
than emitting an unstyled page.

**3. The pages the shipped UI already fixes.** `[agent]`
Goal: everything a user can see in the client today, on the surfaces no other
plan is still deciding, is written down.
Changes: `docs/conversations.md`, `panels.md` (the browser panel, the files
panel and the sidebar; the diff and terminal tabs are plan 06's, slice 9),
`apps.md`, `schedules.md`, `appearance.md` (themes are plan 09's, slice 9), and
the index's page list. Each `{#anchor}` matches the `data-row` id in
`shell/settings/search.ts`. Every path in every source is absolute from the site
root. Every page obeys the writing rule: no price, no tier, no device limit, no
store, no SDK, no roadmap promise.
Verify: `pnpm --filter @hearthscale/landing docs`, then serve. Walk every page
beside the running client with the settings mode open and check each statement
against the real UI. Open each page's `#anchor` cold, and fetch each page's
`index.md`.

_2026-09-09:_ the global `order` sequence is `index` 0, `install` 10,
`account` 20, `conversations` 30, `panels` 40, `apps` 50, `schedules` 60,
`marketplace` 70, `connectors` 80, `skills` 90, `models` 100, `themes` 110,
`server` 120, `settings` 130, `appearance` 135, `keyboard` 140, `permissions`
150, leaving 160 and 170 for `privacy` and `troubleshooting`. Nineteen pages
at a step of ten do not put `keyboard` on 140 and `permissions` on 150, which
are the two numbers already written — one in `docs/keyboard.md`, one in this
plan's front-matter example — so `appearance` takes 135 and every other page
keeps its ten. The index's page list names the seventeen pages that exist
after slice 9; slice 10 adds its own two lines to it when it writes them.

_2026-09-09:_ this slice's pages describe surfaces in the conversation as well
as in settings, and the settings-mode walk its verification names covers only
the second half. The composer's `+` menu, the level mark beside it and the
permission cards were read from `Shell.tsx`, `ChatView.tsx` and
`packages/ui/src/PermissionCard.tsx` rather than from the window, because the
onboarding flow of 12-2 landed in the dev instance mid-pass and its first-run
overlay held the chat. The panel launcher, its four rows and their key chips
were seen in the window before that.

**4. The URL map, and the type that closes one direction.** `[agent]`
Goal: a settings page cannot exist without a documentation page, and one module
owns every URL the client can produce.
Changes: new `apps/desktop/src/renderer/src/shell/docs-map.json` (`pages` and
`concepts`, exactly as the design writes them) and `shell/docs.ts`, exporting
`docsUrl` and `helpUrl` over a module-private `DOCS_ROOT`;
`shell/settings/corePages.tsx` exports `CorePageId` and types `CORE_PAGES` with
it.
Verify: `pnpm --filter @hearthscale/desktop typecheck` is green. Add an eighth
id to `CORE_PAGES` and confirm the typecheck fails on the `satisfies` clause in
`docs.ts`; remove it. Delete the `connectors` key from `docs-map.json` and
confirm the same; put it back. The build-time check on the other direction is
slice 11, because until slices 9 and 10 land there are pages the map names that
nothing has written.

_2026-09-09:_ the settings page the nav calls Marketplace carries the id
`market`, not `marketplace` (`corePages.tsx`), so the `pages` key is `market`
and its `path` stays `marketplace`. The union is the nine ids the nav draws, so
the staleness check is confirmed by adding a tenth rather than an eighth.

**5. Wire the Help button.** `[agent]`
Goal: the Help button opens the documentation for what is on screen.
Changes: `TitleBar.tsx` — `onHelp: () => void` on `TitleBarProps`, passed to the
Help `UtilityButton`; `Shell.tsx:776-779` passes
`helpUrl(settings?.page ?? null, apps)`. **The Profile button, its `PersonGlyph`
import and the three-mark comment are not touched**: plan 03 gives that button
its `onClick` and its `active` state inside this same launch, so it is neither
dead nor this plan's to change.
Verify (today, without a live host): click Help with settings closed, then on
each of General, Appearance, Keybindings, Providers, Connectors, Permissions and
Schedules, then on an app's own page, then on the browser **plugin's** page,
then with a **connector's own detail page** open. Read the URL the system
browser opens each time and compare it character for character with the page set
and the map. Eleven clicks, eleven URLs, no throw; the plugin's page must give
`/docs/connectors/#plugins` and the app's page `/docs/apps/`.
**Release gate:** no client build built from this slice reaches a user before
slice 12 is verified. Until the docs tree is on the host, every one of these
URLs lands on the marketing hero.

**6. `HelpTip` carries a link, on three rows.** `[agent]`
Goal: a row that can be misunderstood offers depth without a second line.
Changes: `packages/ui/src/settings.tsx` — `HelpTip` gains `onOpen?: () => void`
and renders a `<button>` with `cursor: 'pointer'` when it is set; `ToggleRow`
and `InfoRow` gain `helpOpen?: () => void`, forwarded. `CLASSES.md` and
`.design-sync/config.json` updated in the same commit; `packages/ui` rebuilt.
Three call sites: plan 05's level control on `Permissions.tsx` (`helpOpen`),
`Permissions.tsx` `sandbox` (the status `<span>` and a `HelpTip` wrapped in one
centred flex row inside the bare `hs-setrow` div), and the **This device** row
plan 02 slice 5 leaves on `Providers.tsx` (`helpOpen`, or none if that slice
makes it a section heading).
Verify: run the client; hover each of the three `?` marks and read the tip;
click each and compare the opened URL with the row table; confirm every other
`?` in settings still shows a tip, keeps `cursor: help`, and does nothing on
click; confirm no `?` appears on a section heading, and none on the Connectors
page's install card; confirm the settings search still finds the level row under
its own id.

_2026-09-09:_ plan 05 built the level control in two parts —
`PermissionLevelControl` in `packages/ui`, which draws the mark and its menu and
carries no label of its own, and `LevelRow` in `apps/desktop`, which draws the
words _Permission level_ above the groups, on each app group and on each app
page. The `?` hangs on `LevelRow`'s label, so `LevelRow` takes the `helpOpen`
and `Permissions.tsx` passes it; `PermissionLevelControl`'s props are unchanged,
and the two app-scoped mountings draw no mark, which keeps the budget at three.
`ToggleRow` gains no `helpOpen`, because none of the three call sites is one.

**7. The machine-readable surface: the sitemap, `robots.txt` and the two
`llms` files.** `[agent]`
Goal: a crawler and an agent can both find the whole documentation from the site
root.
Changes: `scripts/build-docs.mjs` emits `dist/sitemap.xml` (pages only — a twin
is the same resource in another representation, and `rel="alternate"` is where
that is declared), `dist/robots.txt` (allow everything, name the sitemap),
`dist/llms.txt` and `dist/llms-full.txt`, in the shapes the design fixes.
`robots.txt` gains no rule about the twins: `rel="canonical"` on the HTML
already carries the duplicate signal.
Verify: build and serve. `/sitemap.xml` lists every docs URL exactly once, each
with a trailing slash, and does not list the 404 page; `/robots.txt` names the
sitemap; `/llms.txt` is `text/plain; charset=UTF-8`, opens with the project
heading and the index page's description as its blockquote, carries one H2 per
documentation section in the sidebar's order, and every link in it resolves to a
file; `/llms-full.txt` carries every page in `order`, each section
headed by a link to its canonical page.

**8. `app.schema.json` at its `$id`.** `[agent]`
Goal: the URL every scaffolded manifest points at returns a schema.
Changes: `scripts/build-docs.mjs` copies `packages/app-sdk/app.schema.json` into
`dist/app.schema.json` at build time — copied, never duplicated by hand, because
`app.schema.json:3` sets the `$id` every scaffolded manifest points at
(`tools/create-hearthscale-app/index.mjs:25` writes it) and a second hand-edited
copy would be the one nobody updates.
Verify: `GET /app.schema.json` returns JSON with the right `content-type`, not
`index.html`. Open a scaffolded `app.json` in an editor and confirm the schema
resolves.

**9. The pages other plans decide.** `[blocked: plans 02, 03, 05, 06, 07, 08,
09, 10 and 12]`
Goal: the surfaces still being designed get their pages once their wording is
frozen.
Changes, each waiting on the plan beside it — the same table the link check
hands to those plans, read from this side:

| Page                                                                                                                                 | Waits on                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/permissions.md` (anchors `sandbox`, `level`)                                                                                   | plan 05 for the cards, the three levels and the sandbox on each platform; plan 06 for the terminal's grant                                                                                          |
| `docs/connectors.md` (anchor `plugins`)                                                                                              | plan 07 for what a connector may do, how one is installed, what a plugin is, and the one line that says why a connector we cannot authorise cannot be added yet                                     |
| `docs/marketplace.md`                                                                                                                | plan 07 for the registry, the install and the publishing paths                                                                                                                                      |
| `docs/models.md` (anchor `device`)                                                                                                   | plan 02 for how a model is chosen                                                                                                                                                                   |
| `docs/skills.md`                                                                                                                     | plan 08 for the page, plan 04 for the concept                                                                                                                                                       |
| `docs/account.md`                                                                                                                    | plan 03                                                                                                                                                                                             |
| `docs/settings.md`                                                                                                                   | plan 10 for the Updates section, plan 08 for the nav groups, plan 12 for the General row that re-opens onboarding. Only **Launch at startup** and **Start minimized** stay "designed and not built" |
| the diff and terminal sections of `docs/panels.md`, **including the `git` prerequisite line** the diff panel's named error points at | plan 06                                                                                                                                                                                             |
| the themes section of `docs/appearance.md`, and the whole of `docs/themes.md`                                                        | plan 09 for the theme format, its loader and its lint                                                                                                                                               |
| the sixth command in `docs/keyboard.md` — `terminal.open`, ``Control+` ``                                                            | plan 06 for the terminal panel                                                                                                                                                                      |
| `docs/server.md`                                                                                                                     | plan 10 for the second download, its two-step install and the replace-in-place line; plan 01 for the dashboard window and the local plane's pending-knock answer                                    |

Why blocked: an agent writing any of them first would write copy the next plan
deletes. Each row lands as its plan lands, so this is twelve small changes, not one.
Verify: `pnpm --filter @hearthscale/landing docs`, then serve; walk each page
beside the running client; open every contract anchor cold.

_2026-09-09:_ every row of the table is written, because plans 02, 03, 05, 06,
07, 08, 09, 10 and 12 are built. Four sentences of `docs/marketplace.md` wait
on 07-8 and 07-13 and are absent from it: that the public `hearthscale/registry`
repository holds the catalogue and that a crawler fills it; the address the
catalogue is served from, which today is a scratch Pages host; that publishing
is open to everyone, and its three author steps — install the registry App,
`hearthscale pack`, publish a release tagged with the manifest version; and the
developer policies, the `Contents: read` disclosure and the "a private
repository is not a private app" paragraph. What the page says instead is what
exists: the catalogue that ships inside the build and its three rows, the
conditional fetch and what it carries, the install path and its four phases,
the two things a listing asserts and the review it does not claim, and
`hearthscale pack` as the packaging step. No registry hostname is printed
anywhere. The `docs/connectors.md` sentence 07-13 also names — that a server
accepting only a client secret cannot be added, with Slack named — **is**
written, because the refusal it describes shipped in 07-2 and is true today;
only its formal handover was 07-13's.

_2026-09-09:_ three places where the plans and the shipped surface disagree,
each resolved in favour of the surface. Plan 02 gives 11-9 the Providers row
ids `device`, `computers`, `runtimes`, `subscriptions`, `cloud`, `add`,
`defaults`; the shipped page carries `device`, `add`, `role-chat` and
`role-utility`, and an "Add a computer" section the list never names — so
`docs/models.md` is written from the page, which is what plan 02 itself
directs. Plan 09 states the theme vocabulary as 42 new tokens in one place and
as 113 and 114 in two others; `docs/themes.md` prints 42 and no total, which is
the number 09's own handover and this plan's page table give it. And plan 08
decision 19 writes the General row as **Onboarding** with a **Re-open** button;
12-2 shipped it as **Show onboarding** with **Show**, and `docs/settings.md`
carries the shipped words.

_2026-09-09:_ `docs/server.md` states that a computer you approved may list and
run models and may not change the host, and says nothing about a paired remote
surface. Plan 10 writes that the launch build binds no iroh accept listener and
that a second machine cannot reach a Server until the accept half ships, while
plan 01 D7 and plan 03 slice 6 build and verify the knock, the popup and a
remote engine record. The two are reconcilable — `hearthd` accepts on its own
contract ALPN, `hearthp` accepts nothing — and the page is written to the half
both agree on. A paired remote **surface** is described nowhere.

**10. The pages that make claims.** `[blocked: the installer and the onboarding
flow]`
Goal: the pages that describe the product rather than the UI.
Changes: `docs/install.md`, `docs/privacy.md`, `docs/troubleshooting.md`.
`/docs/install/` carries one section per platform — Windows, macOS and Linux —
the download link plan 10 fixes, the first run and its onboarding, what is
written where, and how to uninstall. From plan 10 it also carries: the versioned
package behind each download, for the machine that cannot run a bootstrapper;
the Linux `apt` line for `bubblewrap`, `socat` and `ripgrep`; the AppArmor
profile command; the libfuse2 line; the "run the AppImage, do not extract it"
sentence; the one `ln -s` line that puts `hearthscale` on PATH on macOS and
Linux; and the line that says a new version is installed by running the current
installer over the old one. `/docs/troubleshooting/` opens with
`hearthscale doctor` and `hearthscale logs`, then prints the real log path for
each platform, never the placeholder "`<data root>`". `/docs/privacy/` describes
what leaves the machine and when, and nothing about what the company undertakes.
Why blocked: there is no installer, no uninstaller and no first-run flow to
describe; plan 10 builds the first and plan 12 designs the second, and the two
are one surface, so the install page describes one walk-through and not two. The
privacy page's catalogue line waits on plan 07 slice 3, which decides what the
registry client fetches.
**Not blocked on a Mac or a Linux machine**: all three sections are written now.
Verify, in two passes. Now: read all three against `docs/archive/PLATFORM.md` §1, §4.4 and §9
line by line and against the writing rule; install on Windows and follow the
Windows section step by step; run the Linux section's commands — the package
install, the PATH link, the log path, `hearthscale doctor` — under WSL2 and
again in a Hyper-V guest, which is where the AppImage and the desktop entry
behave like a real desktop; check every macOS string against the source that
produces it (`packages/platform/src/paths.ts:9-23`, `shell/keybindings.ts:82-85`)
because no macOS runs here. Open `/docs/privacy/` from the client and confirm it
answers the question the Permissions page raises. Later, Simon: install on the
real Mac and the real Linux box, follow each section end to end, and report the
lines that are wrong; each correction is one markdown edit and one rebuild.

_2026-09-09:_ both blocks are gone and the three pages are written. The
installer is 10-6 and 10-13, and the first-run flow is 12-2, built today
against 12-1's **placeholder** step list — so `/docs/install/`'s first-run
section is one line per step, in the order the flow draws them: the
installer's two install lines on Windows, then Command sandbox (Windows only),
Account, Models and Install Ash, with **Welcome to Hearthscale**, the step
counter, Back, Skip and Finish named as the controls. Simon's design pass
replaces that list, and replacing it here is one edit to four bullets.
`privacy` is 160 and `troubleshooting` 170, the numbers slice 9's note
reserved, and both are in the index's page list.

_2026-09-09:_ **the Windows section was walked on the installed product**, on
12-2's scratch profile against the mock feed, and it corrected four lines. The
bootstrapper's window opened in our design with no NSIS or MUI2 panel at any
moment, installed in about 37 s and handed over to the client. **The two
install lines are drawn under every stage**, not only under the download — the
section said "while the payload comes down" and now says "under whichever step
it is at". The flow read **Step 1 of 4** and its four steps were Command
sandbox, Account, Models and Install Ash, in that order and with the wording
the section lists; the foot button reads **Next** on a step this computer has
answered and **Skip** on one it has not, which the section had as Skip alone.
The Command sandbox step on a machine whose fence is already provisioned draws
the status line and no **Set up (administrator)**, so the bullet now says it
states what the sandbox enforces and offers the step where it has not been set
up. And the uninstaller is `Uninstall Hearthscale.exe`, whose first page is the
quoted one with **Next >** and **Cancel** — Cancel left the tree whole, and the
silent run then removed the program folder and the `Path` entry and nothing
else.

_2026-09-09:_ what the walk confirmed unchanged: `hearthscale` resolved to
`…\Programs\Hearthscale\bin\hearthscale.cmd` from a PATH rebuilt out of the
registry, and `hearthscale doctor` printed the daemon, the providers, the
engine line with its log path, the apps and the connectors — the five things
`/docs/troubleshooting/` says it prints. The platform's log landed at
`…\Hearthscale\platform\logs\2026-09\2026-09-09.log` and the engine's at
`…\Hearthscale\inference\logs\hearthd.log`, both as printed. The market line in
that log — "nothing here came from the catalogue; the periodic fetch stays off"
— is `/docs/privacy/`'s catalogue paragraph, observed. `%LOCALAPPDATA%\Hearthscale`
stood at 612 entries before the run and 612 after it.

_2026-09-09:_ **Help on the Permissions page opened
`https://hearthscale.com/docs/permissions/`**, read from the system browser's
own history because `window.hearthscale` is a frozen `contextBridge` object and
cannot be instrumented from the renderer. On the live host that URL still lands
on the marketing hero, which is slice 12's block and not a fault. Against the
locally served `dist` it answers 200, its sidebar lists Privacy, and Privacy is
its `rel="next"` — so the page the Permissions page raises a question on is one
click from the page the client opens.

_2026-09-09:_ the Linux section ran under WSL2 Ubuntu 24.04 as far as a
machine with no desktop session allows. `apt install bubblewrap socat ripgrep`
resolves all three (they were already the newest versions, and `bwrap`,
`socat` and `rg` are on the PATH); `apparmor_parser -Q` accepts
`apps/desktop/linux/hearthscale.apparmor` with exit 0, warning only that the
WSL2 kernel keeps no cache; `--appimage-mount` put the 0.1.0 AppImage at
`/tmp/.mount_HearthzrUaC2`, which is the fresh-path-per-run the section's "no
`ln -s` line" paragraph rests on; and `hearthscale doctor`, run through
`resources/bin/hearthscale` inside that mount and inside `keyctl session`,
started and answered "no running daemon was found", which is 10-12's own
finding about a second shell rather than a fault in the shim. The data root is
`~/.local/share/hearthscale` with `inference/logs/hearthd.log` in it, exactly
as `/docs/troubleshooting/` prints it. Nothing was left running or mounted.
Every macOS string is read from the source that produces it —
`packages/platform/src/paths.ts`, `apps/desktop/src/main/platform/macos`,
`apps/inference/hearthd/src/paths.rs`, and 10-10's note for the shim's path
inside the bundle.

_2026-09-09:_ `/docs/privacy/` carries one paragraph no page had: the engine
binds an iroh endpoint at every start, and `iroh::endpoint::presets::N0`
(`hearthd/src/iroh_srv.rs`) is a `PkarrPublisher` and the default relay mode,
so this computer's endpoint key and addresses are published to a public
discovery service whether or not anyone approved anything. The platform binds
none (`apps/desktop/src/main/index.ts` passes `iroh: false`). Saying so is what
lets the page list every route off the machine instead of claiming there are
seven.

_2026-09-09:_ found while serving `dist` through `apps/api` and belonging to
plan 10 slice 9 rather than here: a **relative** `FRONTEND_DIST` serves every
file but answers 500 on the SPA fallback, because `app.ts:77`'s `sendFile` is
given a relative path. With an absolute one, `/docs/nonsense/` and
`/docs/nonsense/index.md` both answer 404 as slice 12 requires. The deployed
image sets an absolute path, so nothing shipped is wrong.

**11. The build-time link check.** `[agent]`
Goal: a link the client will ship cannot point at a page or an anchor that does
not exist, and a page cannot ship without its twin.
Changes: `scripts/build-docs.mjs` reads
`../../desktop/src/renderer/src/shell/docs-map.json`, walks both `pages` and
`concepts`, and fails the build naming any page or anchor that is missing from
the emitted HTML; plus the four assertions the design lists — a twin beside
every page, every `llms.txt` link resolving, no relative path in any source, and
`dist/app.schema.json` present and parsing.
Why here and not beside slice 4: the map names `/docs/models/`,
`/docs/connectors/`, `/docs/permissions/` and `/docs/settings/`, and the anchors
`device`, `plugins`, `sandbox` and `level` — and slices 9 and 10 are what write
them. Turning the check on any earlier stops the landing building until those
plans land.
Verify: build — green. Rename one anchor in `permissions.md`, build again, and
confirm the build fails naming the missing anchor; put it back. Delete
`docs/apps.md` and confirm the build fails naming `concepts.app`; put it back.
Put a relative link in one source and confirm the build names the file.

_2026-09-09:_ the check is the last block of `scripts/build-docs.mjs`, after
the schema copy, and it collects every failure into one `broken` list so a
build reports all of them rather than the first. The map is read at the
literal path this slice names, through `new URL(…, import.meta.url)`, so the
script's own location is what resolves it. The three negative runs, each
undone:

```
pages.permissions names /docs/permissions/#sandbox, which that page does not carry
concepts.app names /docs/apps/, which the documentation does not emit
docs/troubleshooting.md carries the relative path ../permissions/#sandbox
```

_2026-09-09:_ three things the assertions do that the design does not spell
out. The relative-path pass reads each page's `body`, which `prerender.js`
already carries, rather than re-reading `docs/` — every source becomes exactly
one page, so the two sets are the same set. The `llms.txt` pass resolves a
link by stripping the site origin and asking the filesystem, and a link that
is not on that origin fails as loudly as one that is and was not emitted. And
the anchor test is `id="<row>"` in the emitted HTML, which a heading whose id
`rehype-slug` derived satisfies as readily as an explicit `{#id}` — the check
is that a shipped link lands, not how the id was written.

_2026-09-09:_ the deleted-page run must be the whole `build` and not the
`docs` script alone. `vite build` is what empties `dist`; `build-docs.mjs`
only writes into it, so a page deleted from `docs/` leaves its directory of
the previous run behind and the check passes over a tree the next real build
would not produce.

**12. Publish, and verify on the real host.** `[blocked: the merge to main and
plan 10's deploy slice]`
Goal: every URL the client ships resolves on `hearthscale.com`.
Changes: none in this plan. It needs `apps/landing`'s `dist` inside the api
image with `FRONTEND_DIST` set, which is plan 10's deploy slice after the merge.
Two conditions on that image belong to this plan and must be stated in its
slice: the build context keeps `*.md`, so the documentation sources reach
`build-docs.mjs`, and `apps/landing`'s build (including its `docs` step) runs
before its `dist` is copied.
Verify against the **deployed container**, not a local `apps/api`: from the
installed client, click Help on every settings page and follow each of the three
`?` links; every one loads a real page over HTTPS and lands on the right heading
with nothing over it. Fetch one `index.md`, `/llms.txt`, `/llms-full.txt` and
`/app.schema.json` and read each content type. Check that `/docs/nonsense/` and
`/docs/nonsense/index.md` both answer **404**, not the marketing hero at 200.
Check that the docs HTML is served compressed. A green deploy workflow is not
proof: poll a `/docs/` URL, which no earlier image has ever had. The client half
of that walk is done from the Windows client; Simon repeats it from the macOS and
the Linux client when he checks those installs, and a URL that resolves on one
platform resolves on all three, so what he is checking is the client's link and
not the host's.
**This slice is the release gate for slices 5 and 6.** With plan 10's release
assets it is also the whole of what the origin owes the launch: the documentation
tree and the download URL.

_2026-09-14:_ The host half is verified on the deployed container, the day the
branch reached `main` (plan 10, slice 9's dated note carries the cutover):
every URL shape above answers with its content type, the two `nonsense` URLs
answer 404, and the docs HTML arrives zstd-encoded. The client half — Help on
every settings page and the three `?` links from an installed client — waits
on the first release, since no installed build exists yet.

## Open questions for Simon

**None.** The four this plan carried are decided, all on 2026-09-06:

- **The marketing page and its Pricing section.** Out of scope. The whole site
  is replaced, in design and in content, after the build; this plan writes no
  marketing copy and touches `App.tsx` not at all. The copy pass has left the
  build order and sits in Deferred with that trigger.
- **A "Copy Markdown" button.** No. The `Markdown` link in the article header and
  the `rel="alternate"` line in the head deliver the whole stated purpose, and a
  documentation page ships no script. The rest of `lmstudio.ai/docs`'s shape —
  the sections-and-pages sidebar, the article column, the on-this-page column,
  the page footer — is copied.
- **`https://hearthscale.com/app.schema.json`.** Served, copied out of
  `packages/app-sdk/app.schema.json` by `scripts/build-docs.mjs` so there is one
  source of truth. Slice 8 was already written to it.
- **macOS and Linux.** Written now, checked as far as this machine allows, and
  verified by Simon on the real machines afterwards. No page and no slice waits
  for a machine.

## What the older documents say that this plan supersedes

Statements in the three older documents that this plan makes false. No wording
is proposed for them here; the plan itself is the record. The launch plan is
approved: `PLATFORM.md` and `DESKTOP.md` are archived under `docs/archive/` and
`docs/launch/` is the plan of record (2026-09-06), so this list is a record of
what was retired.

**`docs/archive/PLATFORM.md`**

- §12, the repository tree, line 1849: "`landing/         hearthscale.com`".
  `apps/landing` also carries the user documentation, its markdown sources and
  twins, `llms.txt`, `llms-full.txt` and `app.schema.json`.
- §12, the repository tree, line 1857: "`docs/              PLATFORM.md and
SOMEDAY.md`". The tree names two files where four entries exist, and user
  documentation is deliberately not one of them.
- §2 rule 13, lines 142-146: "Four consumers render outside the Electron client:
  the installer, the api-served approval page, the server app's dashboard and
  `apps/landing`." The count still holds, but the sentence describes a
  consumer that renders in a browser; `apps/landing`'s documentation pages
  render the same components in Node, at build time, and ship no JavaScript at
  all.
- §15 has **no** record of the SPA fallback, `express.static`, the landing's
  serving or `apps/api`'s static path — nothing there is made false, and the
  404 status, the one-client-side-route rule and the `FRONTEND_DIST`-only
  resolution are stated in this plan instead.

**`docs/archive/DESKTOP.md`**

- Nothing in it becomes false. This plan keeps its `HelpTip` rule (line 35-37)
  and its section-heading rule, keeps the `person` icon role (line 287) because
  plan 03 wires the Profile button, and adds a Help destination the file never
  names.

**`docs/SOMEDAY.md`**

- Lines 165-167, "The landing site's outstanding work. Real marketing copy (the
  mockup text is placeholder), self-hosted fonts, the `www` redirect, and the
  removal of the link to the deleted web app." Slice 1 removes the dead link, so
  one of the four items is no longer deferred. Real marketing copy, self-hosted
  fonts and the `www` redirect stand, and the copy entry grows: the site is
  redesigned whole after the build, not edited.

**`AGENTS.md`**

- Line 112: "`landing/` hearthscale.com — the marketing site." Same as
  §12's tree line: the landing also carries the user documentation.

## Deferred

| Left out                                                                                                                                                                    | Trigger that brings it back                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The site's copy pass — the hero, the steps, the FAQ, the pricing section, the footer's contact line, and the Docs entry in the marketing header that is the way in from `/` | The build is done and Simon redesigns the site, in design and in content. The documentation tree and the download URL are what the origin owes the launch; the marketing words are not, and rewriting them before the redesign is work thrown away |
| Search across the documentation, and the Pagefind index behind it                                                                                                           | About thirty pages, so a full page list in the sidebar stops being a complete answer                                                                                                                                                               |
| A help popover and a `help.open` keybinding inside the client                                                                                                               | The same thirty pages; it reads the same static index                                                                                                                                                                                              |
| A "Copy Markdown" button on a documentation page                                                                                                                            | The deferred search lands, which is the page's first script anyway, so the zero-JavaScript property is already spent                                                                                                                               |
| An offline copy of the documentation                                                                                                                                        | The installer exists and a support answer needs a page the reader could not reach; the static tree and the markdown twins are both already emitted                                                                                                 |
| An in-app markdown viewer                                                                                                                                                   | The offline copy lands; `react-markdown` is already a direct dependency of the desktop, so it is nearly free at that point                                                                                                                         |
| A markdown twin for anything outside `/docs/`                                                                                                                               | Never for `/legal/`: legal copy publishes in one representation only, so there is never a question of which one is the text                                                                                                                        |
| A `?` on `connectors`/`install`                                                                                                                                             | Never in its present shape: the row is a bare dashed card with no label, and its only label is a section heading, which carries no marks. If the card ever grows a labelled row, the budget re-opens                                               |
| A `?` on a section heading (`access`, `readers`, `colourway`)                                                                                                               | Never while section headings carry no marks; the Help button opens the page instead                                                                                                                                                                |
| Documentation versioning                                                                                                                                                    | Two supported client majors at once                                                                                                                                                                                                                |
| A second language                                                                                                                                                           | A market decision; the URL shape `/<lang>/docs/<path>/` is reserved now so nothing has to be retrofitted                                                                                                                                           |
| A public documentation repository and community contributions                                                                                                               | The repository becomes public                                                                                                                                                                                                                      |
| Short recordings in the pages                                                                                                                                               | The UI stops moving; every image is a maintenance cost that the stale-note rule punishes                                                                                                                                                           |
| A "Report a problem" route inside the client                                                                                                                                | `SOMEDAY.md`'s feedback entry gets its server, its public list and its moderation answer                                                                                                                                                           |
| Legal copy under `/legal/`                                                                                                                                                  | Simon writes it; the namespace is reserved now so `/docs/privacy/` never has to move                                                                                                                                                               |
| A roadmap page                                                                                                                                                              | The site redesign has a roadmap worth reading; it returns as a marketing page with content in it, not as chrome                                                                                                                                    |
| Analytics of any kind                                                                                                                                                       | Never, unless a decision reverses "no telemetry, ever"; Cloudflare already gives request counts with no client beacon                                                                                                                              |

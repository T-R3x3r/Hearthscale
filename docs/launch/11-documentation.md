# 11 — Documentation and help

## The ask

> docs/help markdown based on website and then linking it up the client

## Where we stand

Sources: `_research/codebase-landing-docs-legacy.md`, `_research/ext-docs-help.md`,
`_research/codebase-canon-digest.md`, `_research/codebase-desktop-shell.md`. Every
file path is repository-relative to
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale` on `feat/greenfield` at
`f7fbde2`.

### There is no documentation anywhere

`docs/` holds exactly `PLATFORM.md`, `DESKTOP.md` and `SOMEDAY.md`.
`AGENTS.md:22` says "Nothing else in `docs/` exists." So user documentation
cannot live there. The landing site has no docs route, no markdown and no
content directory: `apps/landing/src/main.tsx` declares three routes —
`/` (`App.tsx`), `/roadmap` (`RoadmapPage.tsx`, whose `<main>` is empty) and
`*` → `<Navigate to="/" replace />`. The file comment says the site "links to
the product download and never routes to a product page."

### The landing app

`@hearthscale/landing` is Vite 5.4, React 18.3, `react-router-dom` 7.18 and
Tailwind 4.3, with `@hearthscale/ui` aliased to `packages/ui/src/index.ts`
(`apps/landing/vite.config.ts:13-15`). `build` is `tsc --noEmit && vite build`.
It is a client-rendered SPA: one `index.html` with an empty root element. No
SSR, no SSG, no MDX, no content collections.

`App.tsx` is about 1580 lines of one marketing page. `ThemeRoot theme="dark"
className="site"` wraps it (`App.tsx:1130`), so the site is dark only.
`ThemeRoot` renders `<div class="hs-app site" data-theme="dark">` and the
palette tokens live on `.hs-app`. Page styling is inline plus `src/site.css`,
which already handles the fixed 68 px header with
`.site section[id] { scroll-margin-top: 68px; }` (`site.css:33-36`) — sections
only, not headings.

`vite.config.ts:17` sets `build.outDir: 'dist'`, and `dist/` is git-ignored
(`.gitignore`). `apps/landing/tsconfig.json:20` sets
`"include": ["src", "vite.config.ts"]`, so a new config file at the app root is
not typechecked unless it is added there.

### The marketing header cannot be prerendered, and cannot work without JavaScript

This is the fact that shapes the whole design, so it is stated in full.

- `SiteHeader.tsx:24` calls `appHomeHref()`. `surface.ts:46` declares
  `appHomeHref(location: Location = window.location)`, and a default parameter
  is evaluated at call time, so the call throws `ReferenceError: window is not
  defined` in Node.
- `SiteHeader.tsx:25` calls `useDownloadHref()`, which calls
  `authClient.useSession()` (`download.ts:31`) — a session fetch during render.
- `SiteHeader.tsx:82-99` draws **Log in** and **Download** as `<Button
  onClick={() => window.location.assign(…)}>`. `:98-108` draws a burger driven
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
links cannot wrap inside a row whose height is fixed. `site.css:167` also
carries `.site .site-menu.is-open > a:nth-child(4)`, a transition delay for the
fourth menu link — the Roadmap link.

### There is not one stylesheet, and an SSR build emits none

`main.tsx:4` imports `./app/app.css`, which imports
`packages/ui/src/theme.css`, so those rules belong to the **client entry**.
`site.css` is imported only by `src/components/SiteHeader.tsx:13`, which sits
inside the lazily imported `App` chunk, so `.site`, `.site-link` and
`.site-nav-inner` land in a second, chunk-level stylesheet. Vite emits no CSS
from an SSR build (`build.ssrEmitAssets` is false by default), so a stylesheet
imported only by `src/docs/*` produces no asset at all. Any rule a documentation
page needs must be reachable from `src/main.tsx`, or the page renders with no
styling and the failure is silent until somebody opens it.

`apps/landing/index.html` carries `lang="en"`, a charset, a viewport meta, a
title, a description, five icon links, `site.webmanifest`, `theme-color` and the
Google Fonts links for JetBrains Mono. A hand-written template that drops the
viewport meta renders every documentation page zoomed out on a phone.

### A plugin is not an app, and both take a `p-` page id

`packages/contract/src/app.ts:213`'s `isPlugin()` is true for a manifest that
publishes a connector and has no agent and no main view.
`SettingsNav.tsx:165` draws a separate **Plugins** header for those entries, and
`DESKTOP.md` lines 349-352 make the client print "published by the Browser
plugin". Both an app's page and a plugin's page are `p-<id>`, and the bundled
browser plugin makes a plugin page reachable on a clean install.
`Shell.tsx:117` already holds the catalogue (`apps`), in scope at the `TitleBar`
mount, and `corePages.tsx:20`'s `appOfPage(page, apps)` already resolves a `p-`
id to its entry.

### Two pages carry a platform difference inside them

`shell/keybindings.ts:82-85` renders modifiers as `⌃ ⇧ ⌥ ⌘` on darwin and as
`Ctrl / Shift / Alt / Win` elsewhere, so a keyboard page that prints one
rendering is wrong beside a client on the other platform. And
`packages/platform/src/paths.ts:9-21` resolves the data root to
`%LOCALAPPDATA%\Hearthscale\platform` on Windows,
`~/Library/Application Support/Hearthscale/platform` on macOS and
`$XDG_DATA_HOME/hearthscale/platform` elsewhere, so "`<data root>`" is a
placeholder no reader can act on.

### The typecheck this repository runs

`tsconfig.base.json` sets `noUncheckedIndexedAccess: true`, so an index read
yields `T | undefined`, and `noUnusedLocals: true`, so a binding kept only to
satisfy a check is an error. Any shape this plan writes must compile under both.

### No launch plan owns the marketing site

There are eleven launch plans and none of them is a landing or site plan.
`10-distribution-updates-performance.md:724` pushes the work away — "The landing
plan owns the download page and the copy" — and never names `apps/landing`,
`FRONTEND_DIST`, Caddy or a container. So the host this plan's URLs resolve on
is owned by nobody, and today's marketing copy contradicts what the
documentation will say: `App.tsx:910-921`'s `FAQ_ITEMS` claims "macOS and
Windows, with Linux coming soon" and "Personal use is free. Pro and Enterprise
are coming soon", `App.tsx:848-869`'s `STEPS` and `:1190-1197`'s hero still sell
the deleted relay product.

### `DESKTOP.md` ends at D18, and six plans each claim D19

`docs/DESKTOP.md`'s §1 runs to **D18** (`Revoke is honest`). Plans 02, 04, 05,
06, 09 and this one each write a decision numbered D19, and plan 08 records the
collision at its line 1341. Whichever lands second writes a duplicate number
into canon, so no plan may name its own number.

### How the site is served — the decisive fact

`apps/api/src/app.ts:59-66` serves the SPA:

```ts
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));
const distDir = resolveFrontendDist();
if (distDir) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}
```

`express.static` runs **before** the SPA fallback and serves `index.html` for a
directory request. `infra/caddy/Caddyfile` reverse-proxies with
`encode zstd gzip`, behind a Cloudflare Tunnel. So a file emitted at
`dist/docs/permissions/index.html` is served at `/docs/permissions/` with **no
change to Caddy, Cloudflare or DNS**, already compressed at the edge. This is
verified in `ext-docs-help.md` §1.2.

Two facts about that fallback matter. It answers **HTTP 200** for every
unmatched path, so a React "not found" page inside it still tells a crawler and
a link checker that the URL exists. And `vite preview` is not this server: it
serves `dist` through sirv, resolves `/docs/install` straight to
`docs/install/index.html` with 200, and issues no redirect. Any check about
serving order, redirects or status must run against `apps/api` with
`FRONTEND_DIST` set (`apps/api/src/config.ts:18`), never against `vite preview`.

Two known defects sit on that path. `resolveFrontendDist()`
(`apps/api/src/app.ts:19-26`) falls back to `../web/dist`, a folder renamed to
`apps/landing` in commit `4f8b47d` — one of the two red items in
`AGENTS.md:167-171`. And nothing on `feat/greenfield` deploys: there is no
Dockerfile, no `.dockerignore` and no `.github/` on this branch. The live
`hearthscale.com` is whatever `main` last built, and it has no `/docs/` tree.

### The Help button is drawn and inert

`apps/desktop/src/renderer/src/shell/TitleBar.tsx:162-176`:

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

### The contextual help channel is already decided

`packages/ui/src/settings.tsx:110` defines `HelpTip({ text })`: a 13 px
`HelpGlyph` with a `Tip` up to 340 px wide, `cursor: 'help'`. `ToggleRow` (236)
and `InfoRow` (287) take `help?: string` and render `{help && <HelpTip
text={help} />}`. `HelpTip` is exported from `@hearthscale/ui`, so any page can
render one directly. `DESKTOP.md` D1 makes it canon: a row "shows a second line
only when that line is data … an explanation goes behind a `HelpTip` or
nowhere." The same D1 paragraph, at line 37, also says: **"Section headings
carry no marks: icons belong to the nav alone."**

### The settings rows are five different shapes

`settings/corePages.tsx:9-17` fixes seven page ids:
`general | appearance | keys | providers | connectors | permissions | schedules`,
typed today as `{ id: string; name: string; icon: ReactNode }[]`. An app's page
is `p-<appId>`. A connector's own page is `connectors/<id>`
(`SettingsView.tsx:152`, and the file comment at `:5`), so a settings page id is
not always one segment.

`settings/search.ts`'s `FIXED` array hand-writes the row ids, and the DOM shapes
that carry them differ:

| page | row id | what draws it |
| --- | --- | --- |
| `general` | `launch`, `minimized`, `updates` | `ToggleRow`, all three `comingSoon` (`General.tsx:9-11`) — dimmed to 0.45 and taking no input |
| `appearance` | `scheme`, `colourway`, `icons`, `font`, `glass`, `uisize`, `chatsize` | `colourway` is a `<span data-row>` inside a `SettingsSection` heading (`Appearance.tsx:696`) |
| `providers` | `device` | `InfoRow` (`Providers.tsx:17`) |
| `connectors` | `install` | a bare `<div data-row="install">` (`Connectors.tsx:305-315`) |
| `permissions` | `sandbox` | a bare `<div className="hs-setrow" data-row="sandbox">` (`Permissions.tsx:79-83`) |
| `permissions` | `skip` | `ToggleRow` (`Permissions.tsx:107`) |
| `permissions` | `access`, `readers` | `<span data-row>` wrapping a `SettingsSection` heading (`:115`, `:238`) |
| `permissions` | `grant` | a `<span data-row="grant">` around a `SettingsButton` (`:134`) |
| `keys` | `k-<command>` | generated in `search.ts` from `COMMANDS`, not hand-written |

The deep-link identifier is therefore already built, but only a `ToggleRow` and
an `InfoRow` can take a new prop; the rest are bare markup or section headings.

### Markdown tooling is already resolved

`pnpm-lock.yaml` already carries `unified@11.0.5`, `remark-parse@11.0.0`,
`remark-gfm@4.0.1`, `remark-rehype@11.1.2`, `mdast-util-to-hast@13.2.1` and the
rest of the pipeline, pulled in by the desktop's `react-markdown@^10.1.0` and
`remark-gfm@^4.0.1`. It also already resolves **`js-yaml@4.3.0`**.
`packages/ui/src/theme.css:885-980` already styles `.chat-markdown` (headings,
lists, blockquote, table, links, code).

`packages/ui/src/shell-icons.tsx` has **no link or anchor role**. The nearest
are `go` (`arrow-right-up-line`) and `globe`.

### Dead weight the digests name

`codebase-landing-docs-legacy.md` §3 and §5.3:

| Item | State |
| --- | --- |
| `apps/webapp`, `apps/broker`, `packages/fake-device`, `packages/harness`, `packages/protocol` | deleted from git; only ignored `dist/` and `node_modules/` remain on disk. No `package.json`, so pnpm never sees them |
| `apps/landing/tsconfig.json:10` | aliases the deleted `@hearthscale/protocol` |
| `apps/landing/src/surface.ts` | `PRODUCTION_ADMIN_ORIGIN`; `adminHomeHref` and `cleanLegacyAppPath` have no callers. Deleting `adminHomeHref` also strands `siblingHref`'s `subdomain: 'app' \| 'admin'` parameter and the `'admin'` member of the exported `WebSurface` type |
| `apps/landing/src/app/app.css:16-35` | sidebar-rail rules for the deleted web app. Its file comment (`:1-13`) describes "the product surface (app.hearthscale.com)" and "this shell", which the deletion makes false |
| `apps/landing/src/site.css:1-2` | the file comment says "landing and roadmap" |
| `apps/landing/src/RoadmapPage.tsx` | chrome with an empty `<main>` |
| `main.tsx` `path: '*'` | redirects every unknown URL to the marketing hero |

### Canon that binds this plan

- `PLATFORM.md` §2 rule 13: "Four consumers render outside the Electron client:
  the installer, the api-served approval page, the server app's dashboard and
  `apps/landing`." Every UI element comes from `packages/ui`.
- `PLATFORM.md` §1: "An icon in the desktop's top row, beside help, opens the
  server app's dashboard." Canon names a Help button and decides no
  destination.
- `PLATFORM.md` §1: "99% of people never learn that three programs exist."
- `PLATFORM.md` §1: "The core product is free … Every number is open.
  **Internal — do not communicate publicly**, like the store and the platform
  ambition, until the SDK is published on purpose."
- `PLATFORM.md` §1: "Nothing leaves the machine unless the user made it so. No
  telemetry, ever."
- `PLATFORM.md` §12 (line 1857) lists `docs/` as "PLATFORM.md and SOMEDAY.md" —
  drift, as `DESKTOP.md` also exists — and (line 1849) `landing/
  hearthscale.com`. §12 is "Repository and naming"; §11 (line 1783) is "The
  directory service" and has nothing to do with documentation.
- `AGENTS.md:112`: "`landing/`     hearthscale.com — the marketing site."
- `PLATFORM.md` §15 rule 20: "A stale note is worse than the path it
  describes." Rule 22: "a compromise is never marketed as the design."
- `DESKTOP.md` D1 line 37: "Section headings carry no marks: icons belong to the
  nav alone."
- `SOMEDAY.md`: "The landing site's outstanding work. Real marketing copy (the
  mockup text is placeholder), self-hosted fonts, the `www` redirect, and the
  removal of the link to the deleted web app."

## What we copy, and from whom

| Source | What we take | Verified |
| --- | --- | --- |
| **unified / remark / rehype** (MIT) | The markdown pipeline: `unified` → `remark-parse` → `remark-gfm` → `remark-heading-id` → `remark-rehype` → `rehype-slug` → `rehype-autolink-headings` → `rehype-stringify` | Core packages verified present in `pnpm-lock.yaml`; the pipeline shape is inferred |
| **`remark-heading-id`** (MIT) | The `{#id}` syntax itself. Nothing else in the pipeline reads it: GFM does not define it, and `rehype-slug` would slug the literal text, so `## Skip approvals {#skip}` would print `{#skip}` on screen and take the id `skip-approvals-skip`. This plugin runs on the mdast, before `remark-rehype`, strips the marker from the heading text and sets the node's id; `rehype-slug` then only fills in the headings that have none | The need is verified from the pipeline; confirm the package's licence and current API when the dependency is added |
| **`js-yaml` 4.3.0** | Front matter parsing. `remark-frontmatter` only adds a YAML node to the tree and exposes no values, and `js-yaml` is **already resolved in `pnpm-lock.yaml`**, so the rule "reach for the dependencies already in the project" picks it. `markdown.ts` splits the leading `---` fence itself and parses it with `js-yaml`, and `remark-frontmatter` is not used at all | Lockfile presence verified |
| **`rehype-slug` / `github-slugger`** | GitHub's heading-slug algorithm, so `## Colour scheme` gives `id="colour-scheme"` for every heading that is not a contract anchor | Permissive licence family; the digest's direct npm check returned HTTP 403, so confirm the licence when the dependency is added |
| **Obsidian help** (`github.com/obsidianmd/obsidian-help`) | The permalink rule, copied as a principle: "This permalink functions as a unique ID and path" — the stable id is the permalink, never the filename or the title. Also the shape: plain markdown, rendered by the product's own site, no docs framework. Their developer docs are a separate property (`docs.obsidian.md`) | Verified |
| **Raycast** (`manual.raycast.com`) | Short per-feature slugs, so a surface in the app can open its own page without guessing a fragment. Their API docs are a separate property | Verified |
| **Linear** | The idea that a Help control is eventually a small searchable surface rather than a raw link. We take the idea and defer the surface | Verified |
| **T3 Code** (`C:\Users\Bebob\AppData\Local\t3code-src\apps\marketing`) | Only the separation its slugs record: `legal`, `privacy-policy`, `security-policy`, `terms-of-service` are top-level pages, outside any docs tree. Its six-page Astro site has **no user documentation at all**, so it is a comparison point, not a model: Astro on Vercel against a Vite SPA in an Express container | Verified |

Rejected, with the reason:

- **Astro Starlight** (MIT): search, sidebar, ToC and versioning out of the box,
  but it is a second framework, a second app, a second Tailwind theme and a
  second implementation of the brand. Rule 13 says every UI element comes from
  `packages/ui`; a Starlight theme is a second design system by construction.
- **Docusaurus** (MIT): its headline is versioning, which its own docs warn
  against ("Most of the time, you don't need versioning as it will just
  increase your build time, and introduce complexity to your codebase"). Its
  default search is Algolia DocSearch, a hosted index that sees every query —
  the exact third-party surface a product that promises "no telemetry, ever"
  must not have.
- **Fumadocs**: right philosophy (docs inside a larger app), wrong base
  (Next.js in a Vite repository).
- **VitePress**: Vite-native, but the theme and component model are Vue. Shared
  Vite is not shared components.
- **Mintlify**: hosted SaaS with per-seat pricing and its own analytics.
  Pointing the Help button of a local-first product at a SaaS docs host is an
  own goal, and it adds a recurring cost in the area canon marks as open.
- **Pagefind** (MIT, 1.5.2): the right search engine, at the wrong time. It is a
  new binary dependency, a second rollup input, a hydrated island and a set of
  `data-pagefind-*` attributes, in exchange for finding one of seventeen pages
  that the sidebar already lists in full. The ask does not contain search, rule
  5 forbids the machinery, and this plan's own SOMEDAY trigger for a search
  surface is "about thirty pages". It is deferred with that trigger, and the
  prerendered static tree it needs is built now anyway.

**The framework that fits the landing app is no framework.** The landing is a
Vite + React SPA; the pipeline that renders its markdown is already in the
lockfile; the prerender is Vite's own SSR build of React components we already
own. That is the answer the digest reaches and the answer rule 5 forces.

## Design

### D-1. Documentation is markdown in the landing app, prerendered to static HTML

Sources live at `apps/landing/docs/<path>.md`. The landing's build renders each
one to `dist/docs/<path>/index.html`. `express.static(distDir)` already serves
that tree ahead of the SPA fallback, so nothing in Caddy, Cloudflare or DNS
changes, and the docs share the apex origin.

Reasoning, in the order the reasons carry weight. A prerendered page is
crawlable and readable with no JavaScript, which is what `/docs/privacy/` — the
page a sceptical reader opens first — and every link preview need. The emitted
tree is a plain folder of HTML, which is the one shape that can later be copied
into an installer for the offline help D-8 defers and the one shape a search
index (Pagefind) reads. And it adds no framework and no second design system.
That last reason alone does not decide anything: a client-side docs route in the
existing SPA adds no framework either, and is markedly cheaper. **Which of the
two ships is open question 1**, because neither the ask nor canon decides it.
The rest of D-1 describes the prerendered design, which is this plan's
recommendation; open question 1 states the alternative and its cost side by
side.

**A documentation page ships zero JavaScript.** That is the constraint every
other decision here obeys, and it has two consequences that must be written
down:

1. A component the docs template renders must touch no `window`, no `document`
   and no session during render, or the Node prerender throws.
2. A control the docs template draws must work with no handler attached, or it
   is dead on the page. So the chrome carries plain `<a href>` links and
   nothing else — no `<button>`, no burger, no menu.

`SiteHeader` fails both (see "Where we stand"), so the docs template does **not**
mount it. `src/docs/DocsHeader.tsx` is the docs chrome: the `Lockup` from
`packages/ui` linking home, then the same marketing links `SiteHeader`'s `LINKS`
array carries at the time it is written, minus Roadmap, which slice 1 deletes.
There is no Log in and no Download: both are session-dependent controls that
belong to the marketing page, which the lockup reaches in one click. Rule 13
still holds — every element in `DocsHeader` comes from `packages/ui`; what
differs is that this header has no state, because a page with no JavaScript
cannot have any.

**`DocsHeader` cannot reuse `site.css`'s header rules**, and the plan does not
claim it can. `.site a.site-link` is `display: none` below 880 px because the
marketing header has a burger to move its links into, and `.site-nav-inner` is a
fixed `height: 68px` row that nothing can wrap inside. So the docs chrome has its
own class:

- `.docs-nav` is a **static** band at the top of the document. It is not fixed
  and not sticky, so it scrolls away with the page.
- Its links live in a wrapping flex row with no fixed height and no
  `display: none` at any width. On a phone they wrap onto a second line.
- Because the band is static, **no scroll offset is needed anywhere**: a deep
  link lands on its heading at the top of the viewport. There is no header
  height for a `scroll-margin-top` rule to have to agree with, which is the
  failure a wrapping header inside a fixed 68 px row would guarantee.

Its link set is the marketing page's, so the plan that owns the site's copy
changes `SiteHeader` and `DocsHeader` in the same change. In particular
`/#pricing` is only a link while that section exists; if the copy pass deletes
it, the docs chrome drops it in the same change.

`ThemeRoot theme="dark" className="site"` and `SiteFooter` are both prerender-
safe and are shared unchanged.

The mechanism is one extra Vite SSR build:

```
apps/landing/
  docs/                       markdown sources; the file path is the URL path
    index.md  install.md  conversations.md  panels.md  models.md  apps.md
    connectors.md  permissions.md  schedules.md  appearance.md  keyboard.md
    settings.md  privacy.md  troubleshooting.md  marketplace.md  skills.md
    account.md
  src/docs/
    markdown.ts               splits the front matter (js-yaml), runs the unified
                              pipeline, returns { html, headings, frontmatter }
    DocsHeader.tsx            the JavaScript-free chrome
    DocPage.tsx               ThemeRoot + DocsHeader + sidebar + article + ToC
                              + prev/next + SiteFooter
    prerender.tsx             SSR entry: exports pages() and render(slug)
  scripts/build-docs.mjs      runs the SSR bundle, writes the files, emits the
                              sitemap and robots.txt, checks the links
  vite.docs.config.ts         the SSR build config
```

Build order in `apps/landing/package.json`:

```jsonc
"build": "tsc --noEmit && vite build && pnpm docs",
"docs":  "vite build --config vite.docs.config.ts && node scripts/build-docs.mjs"
```

**The authoring loop is that second script, on its own.** A copy edit to one of
the seventeen pages must not cost a `tsc --noEmit` and a full Tailwind and React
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
  on the existing `.chat-markdown` block at `theme.css:885-980` but is a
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
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png" />
    <link rel="apple-touch-icon" href="/icon-180.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta name="theme-color" content="#050a13" />
    <!-- the font links index.html carries, verbatim -->
    <!-- one <link rel="stylesheet"> per entry in the manifest's css array -->
  </head>
  <body>{renderToStaticMarkup(<DocPage …/>)}</body>
</html>
```

`{title}` and `{description}` are the front matter's, and `{path}` is the page's
URL path. The canonical link carries the trailing slash D-2 rule 1 fixes. The
font links are `index.html`'s Google Fonts links copied verbatim, because the
documentation and the marketing page are one site with one typeface; the
self-hosted-fonts entry already in `SOMEDAY.md` covers both at once.

**There is exactly one source for the page's `<h1>`: the front matter's
`title`.** A markdown file carries **no** `#` heading — its headings start at
`##`. Two sources that can disagree is the defect §15 rule 20 names, and the
template writes the `<h1>` itself. This is also why `description` is not dead
data: it is the `<meta name="description">` above.

There is no script tag of any kind.

The anchor mark that `rehype-autolink-headings` appends is the character `#`,
styled by `.hs-doc`. It is not an icon: `shell-icons.tsx` has no link or anchor
role, and adding one would widen the canon role list of `DESKTOP.md` Slice 2 for
a mark that a text character draws perfectly.

### D-2. The URL scheme, frozen before the first client ships

```
https://hearthscale.com/docs/                     the index
https://hearthscale.com/docs/<path>/              a page
https://hearthscale.com/docs/<path>/#<anchor>     a row or a heading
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
6. **Anchors are written explicitly** in the markdown as `## Skip approvals {#skip}`,
   read by `remark-heading-id`, and the id equals the settings row's `data-row`.
   A copy edit to a heading must never break a shipped link.
7. A page slug is frozen at publication. There is no redirect layer, so a
   rename is a break, not a migration.
8. **`/docs/` is product behaviour, never legal copy.** A privacy policy, terms
   and a security policy are a separate top-level namespace — `/legal/<name>/`
   — and `/docs/privacy/` explains what the software does with the user's data,
   not what the company undertakes. Legal is an open area (open question 7), so
   the namespace is reserved here and nothing under it is written by this plan.
   The two must not collide, because `/docs/privacy/` is a shipped link and a
   shipped link cannot move.

### D-3. The launch page set

Sixteen pages and the index, seventeen files. Settings pages map onto concept
pages instead of duplicating them, which is the Raycast lesson: one short slug
per feature.

The set is the client **the launch ships**, not the client on this branch today,
so it carries the surfaces the sibling launch plans add. The "Owner" column names
the plan whose wording the page waits on; a page with no owner is written from
the shipped UI.

| URL | What it holds | Anchors that are contract | Owner |
| --- | --- | --- | --- |
| `/docs/` | What Hearthscale is, what it does on the user's machine, and where to start. It does **not** describe the three programs: `PLATFORM.md` §1 says "99% of people never learn that three programs exist" | — | Simon (copy) |
| `/docs/install/` | Download, install, first run, what goes where, uninstall | — | plan 10 + Simon |
| `/docs/conversations/` | Starting and renaming a session, generated titles (D7), projects, pins and archive (D2–D4), the composer and its `+` menu (D17), attachments, Regenerate and Edit (D10), branches and fork | — | — |
| `/docs/panels/` | The browser panel and its tabs, the files panel, the diff panel, the terminal panel, and the sidebar | — | plan 06 (diff and terminal tabs) |
| `/docs/models/` | What runs on the hardware, the bundle, loading, how a cloud model an app declares is marked, and how a model is chosen | `device` | plan 02 |
| `/docs/apps/` | What an app is, enabling one, the enable card, workspaces and projects | — | — |
| `/docs/connectors/` | What a connector is, installing one, attaching it to an app, what a connector may do, and what a **plugin** is — an app that publishes a connector with no agent and no main view | `plugins` | plan 07 |
| `/docs/marketplace/` | The Marketplace page: what the registry lists, installing from it, and what an install does not grant | — | plan 07 |
| `/docs/skills/` | What a skill is and where it comes from | — | plan 08 (the page), plan 04 (the concept) |
| `/docs/permissions/` | Silent reads and consented mutations, the cards, the skip, the sandbox, the terminal grant, the authority log | `sandbox`, `skip` | plan 05 (+ plan 06 for the terminal grant) |
| `/docs/schedules/` | What a schedule is, who creates one, how to revoke it | — | — |
| `/docs/appearance/` | Scheme, colourways, the maker, icon sets, themes, fonts, glass, sizes | — | plan 09 (themes) |
| `/docs/keyboard/` | The five commands in `shell/keybindings.ts`, their combinations, and how to change one | — | — |
| `/docs/settings/` | The settings mode, its nav groups and its search, and the Updates section: the version, Check now, Download, Restart and the channel. Launch at startup and Start minimized are the two rows that stay **designed and not built** — rule 22 forbids marketing a compromise as the design | — | plan 10 (Updates), plan 08 (groups) |
| `/docs/account/` | Signing in, linking a computer, the account menu on the title bar, and what an account is not needed for | — | plan 03 |
| `/docs/privacy/` | What leaves the machine, and when. Product behaviour only; the legal policy lives at `/legal/privacy/` (D-2 rule 8) | — | Simon |
| `/docs/troubleshooting/` | The client cannot reach the daemon; where the log file is | — | Simon (open question 5) |

`/docs/privacy/` is the highest-leverage page. It is what a sceptical reader
opens first.

Every page also writes a heading anchor for each named row of its surface, using
the same ids as `settings/search.ts` so there is one vocabulary. Only the four
anchors in the table above are a **contract** — the ones a shipped client names
and the build therefore checks (D-5, D-6).

**What a page may not say.** Fourteen of these pages are written by an agent
against a running client, and two of the areas canon marks as not decided are one
careless sentence away. So, as a rule of this plan: **no page states a price, a
tier, a device limit, a store or marketplace fee, an SDK, or a roadmap promise.**
`PLATFORM.md` §1 marks all of them "Internal — do not communicate publicly", and
§14 leaves every number open. A free-for-local-use claim is allowed only as a
quotation of a canon sentence — "no online sign-in is required for local use" —
and never as a price. The marketing page's own "Personal use is free", "Up to 3
devices" and "Pricing per seat" are placeholder copy that the site pass owns;
they are not a source the documentation may copy from.

**Platform differences are stated on the page that carries them.** Open
question 6's default is a Windows launch, so `/docs/keyboard/` prints the
Windows rendering of every combination (`Ctrl+B`) with one sentence saying a
client on macOS shows `⌘ ⌥ ⌃ ⇧` for the same combination — `keybindings.ts:82-85`
renders both, and the defaults stay Control-based everywhere. `/docs/troubleshooting/`
prints the real Windows path, `%LOCALAPPDATA%\Hearthscale\platform\logs\<month>\<day>.log`,
rather than "`<data root>`", which no reader can act on
(`packages/platform/src/paths.ts:9-21`). If open question 6 claims more than
Windows, each of those two pages gains a per-platform line rather than a
placeholder.

Front matter is three keys and no more:

```yaml
---
title: Permissions
description: What asks, what runs silently, and how to change it.
order: 60
---
```

`order` drives the sidebar, the index list and prev/next. There is no `updated`
key: a stale date is worse than no date.

### D-4. Finding a page is the sidebar, not a search engine

Every page draws the full page list in its sidebar, ordered by `order`, and its
own headings in a table of contents. With seventeen pages that is the complete
answer, and it costs no JavaScript, no index and no binary.

Search returns when the page count makes a list stop working. The trigger,
recorded in `SOMEDAY.md`, is about thirty pages, and it is the same trigger as
the in-client help popover, because both would read the same static index.

### D-5. The client side: one module owns every URL

New file `apps/desktop/src/renderer/src/shell/docs.ts`, with the table beside it
as `shell/docs-map.json` so the landing's build can read it. It is JSON rather
than TypeScript because `scripts/build-docs.mjs` is a Node script and cannot
import a `.ts` module; `tsconfig.base.json:10` already sets
`resolveJsonModule: true`, so `docs.ts` imports it directly.

```json
{
  "pages": {
    "general":     { "path": "settings",    "rows": [] },
    "appearance":  { "path": "appearance",  "rows": [] },
    "keys":        { "path": "keyboard",    "rows": [] },
    "providers":   { "path": "models",      "rows": ["device"] },
    "connectors":  { "path": "connectors",  "rows": ["plugins"] },
    "permissions": { "path": "permissions", "rows": ["sandbox", "skip"] },
    "schedules":   { "path": "schedules",   "rows": [] }
  },
  "concepts": {
    "app": { "path": "apps", "rows": [] }
  }
}
```

`pages` is keyed by settings page id. `concepts` holds the targets the client
names that are not settings pages — today exactly one, `/docs/apps/`, which an
app's own settings page opens. Both objects are read by D-6's build check, so
**every** target the client can produce comes out of this one file.

`rows` is a **deliberate subset**, not a copy of `settings/search.ts`. It lists
exactly the anchors a shipped control names, so the build check in D-6 has
something exact to verify. `grant`, the generated `k-<command>` ids, and every
`appearance` and `general` row are excluded because nothing in the client links
them: a page-level concept is reached by the Help button, which needs no anchor.

**The map is typed against the page list, so it cannot go stale.**
`settings/corePages.tsx` gains one exported type and uses it:

```ts
export type CorePageId =
  | 'general' | 'appearance' | 'keys' | 'providers'
  | 'connectors' | 'permissions' | 'schedules';

export const CORE_PAGES: { id: CorePageId; name: string; icon: ReactNode }[] = [ … ];
```

Adding a settings page without a documentation page then fails `tsc --noEmit` in
`apps/desktop`, which is the direction D-6's build check cannot cover. Plans 07
and 08 each add an id to `CORE_PAGES` (`marketplace`, `skills`), so each of them
adds its `CorePageId` member, its `docs-map.json` key and its markdown page in
the same slice — D-6 states that rule and names the amendment those plans need.

The shape has to compile under `noUncheckedIndexedAccess` and `noUnusedLocals`,
so the lookup is typed as a string map and the exhaustiveness comes from
`satisfies`:

```ts
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import MAP from './docs-map.json';
import { appOfPage, type CorePageId } from './settings/corePages.tsx';

export const DOCS_ROOT = 'https://hearthscale.com/docs';

type DocsEntry = { path: string; rows: string[] };

// The satisfies clause is the check: a settings page with no entry here fails
// the typecheck. The Record<string, …> annotations are what the lookups read,
// because an index read yields T | undefined under noUncheckedIndexedAccess.
const PAGES: Record<string, DocsEntry> = MAP.pages satisfies Record<CorePageId, DocsEntry>;
const CONCEPTS: Record<string, DocsEntry> = MAP.concepts;

function urlOf(entry: DocsEntry, row: string | undefined, where: string): string {
  if (row && !entry.rows.includes(row)) throw new Error(`no docs anchor ${where}/${row}`);
  return `${DOCS_ROOT}/${entry.path}/${row ? `#${row}` : ''}`;
}

/** The page for a settings page id, and optionally one of its named rows. */
export function docsUrl(page: string, row?: string): string {
  const root = page.split('/')[0] ?? page;
  const entry = PAGES[root];
  if (!entry) throw new Error(`no docs page for settings page ${page}`);
  return urlOf(entry, row, page);
}

/** What the title bar's Help button opens. */
export function helpUrl(page: string | null, apps: AppCatalogEntry[]): string {
  if (page === null) return `${DOCS_ROOT}/`;
  const app = appOfPage(page, apps);
  if (!app) return docsUrl(page);
  // A plugin has no agent and no main view: it is a connector with a manifest,
  // so it is documented as one. An app documents itself, so its page carries
  // the concept only.
  if (isPlugin(app.manifest)) return docsUrl('connectors', 'plugins');
  const concept = CONCEPTS.app;
  if (!concept) throw new Error('no docs page for an app');
  return urlOf(concept, undefined, 'app');
}
```

The `split('/')` is load-bearing: `SettingsView.tsx:152` produces
`connectors/<id>` whenever a connector's own page is open, and without it the
Help button would throw inside its own click handler and do nothing.

It throws for a page it does not know rather than returning the index. Rule 3
forbids "an invented default hiding a missing input", and a silent index link
would hide a settings page somebody forgot to document.

**The Help button.** `TitleBar` gains `onHelp: () => void` (required, not
optional — an inert control is dead code). `Shell.tsx:776` passes it, and the
catalogue is already in scope there (`Shell.tsx:117`):

```tsx
<TitleBar
  settingsOpen={settings !== null}
  onSettings={…}
  onHelp={() => void window.hearthscale.openExternal(
    helpUrl(settings?.page ?? null, apps),
  )}
/>
```

Four cases: no settings, the index; a core settings page, its page; an app's own
page, `/docs/apps/`; a plugin's own page, `/docs/connectors/#plugins`. That is
predictable and is one prop. `hs:open-external` already accepts an `https://`
URL and opens the system browser.

**Contextual tips.** `HelpTip` gains one optional prop:

```tsx
export function HelpTip({ text, onOpen }: { text: string; onOpen?: () => void })
```

`text` stays mandatory: the tip must answer the question on its own, and the
link is depth. This extends D1 rather than inventing a second explanation
surface. When `onOpen` is set the glyph is a `<button>` and the cursor is
`pointer` instead of `help`. `packages/ui` never imports Electron
(`PLATFORM.md` §12), so the opener is injected: `ToggleRow` and `InfoRow` gain
`helpOpen?: () => void`, forwarded to `HelpTip`.

**Three rows get a link, and no more.** The budget is the rows a user can get
wrong *and* that canon allows a mark on *and* that have somewhere legal for the
mark to hang. `DESKTOP.md` D1 line 37 says "Section headings carry no marks:
icons belong to the nav alone", so `access`, `readers` and `colourway` — all
`SettingsSection` headings — get no `?`, and this plan does **not** amend that
sentence. Their depth is one click away through the Help button, which opens the
whole page.

| page | row | shape, and where exactly the mark hangs | why |
| --- | --- | --- | --- |
| `permissions` | `sandbox` | bare `<div className="hs-setrow">` (`Permissions.tsx:79-93`), whose first child is the status `<span>`. The status span and a `<HelpTip text=… onOpen=… />` are wrapped in one flex row, `alignItems: center`, gap 6, so the mark sits at the end of the status line. `HelpTip` is imported from `@hearthscale/ui` directly | enforcement differs by platform |
| `permissions` | `skip` | `ToggleRow` (`Permissions.tsx:107`) — `helpOpen` | it silences every ask for an app or for everything |
| `providers` | `device` | `InfoRow` (`Providers.tsx:17`) — `helpOpen` | how a model is chosen, and what runs locally |

`connectors`/`install` is deliberately **not** in the budget, and the reason is
the shape. `Connectors.tsx:305-370` is a bare dashed card whose first child is an
`<input placeholder="id (e.g. gmail)">`; it has **no label**. Its only label is
the `<SettingsSection>Install a connector</SettingsSection>` above it, which D1
line 37 forbids a mark on. The one legal place left is the card's foot, beside
the **Install** button — a `?` after a submit button, explaining the page rather
than the control. The honest answer is the one this plan already gives for
section-level depth: the Help button, which on that page opens
`/docs/connectors/`. So the `connectors` map entry carries `plugins`, the anchor
the Help button needs for a plugin's page, and no row anchor.

`general`/`updates` is deliberately **not** in the budget either. The row is
`comingSoon` — dimmed and taking no input — and a `?` that explains "what the
client updates, and when" on a control that does nothing markets a compromise as
the design. Plan 10 replaces that row with a built Updates section inside this
same launch; **it owns whether any of its new rows carries a `?`**, and it adds
the row to `docs-map.json` and to `/docs/settings/` in the same slice if it
does.

### D-6. A build-time link check, not a test

`scripts/build-docs.mjs` reads
`../../desktop/src/renderer/src/shell/docs-map.json` and fails the build when a
page or an anchor the client names is missing from the emitted HTML. One
repository, one relative read, no dependency edge; if the file moves the build
fails loudly, which is correct.

This is not a programmatic test under rule 4. It is a build step, in the same
class as `hearthscale fsck` and `hearthscale doctor`: a tool a person runs, that
refuses to produce a broken artifact. It exists because a shipped client's
links cannot be patched.

It reads both `pages` and `concepts`, so `/docs/apps/` and
`/docs/connectors/#plugins` are checked exactly like a settings page's URL.

The check runs one way only — it catches a target the client names that the
documentation lacks. The other direction, a settings page with no documentation,
is caught by the `satisfies Record<CorePageId, DocsEntry>` clause in D-5, which
fails `apps/desktop`'s typecheck. Between them the two directions are closed.

**The rule this imposes on every other plan:** a plan that adds, renames or
removes a settings page or a named row adds or amends its documentation page
and its map entry in the same change, or the landing stops building and the
desktop stops typechecking.

That rule lives in this plan only, so it binds nothing until it is carried into
the plans it names. **The exact amendment each one needs** — one markdown file
and one `docs-map.json` key, in the same slice as the surface:

| Plan | Slice that adds the surface | What it must also add |
| --- | --- | --- |
| 07 plugins, connectors, marketplace | slice 7, `corePages.tsx` gains a Marketplace page | `'marketplace'` in `CorePageId`, `"marketplace": { "path": "marketplace", "rows": [] }` in `pages`, and `apps/landing/docs/marketplace.md` |
| 08 settings and UI polish | slice 7, `corePages.tsx` gains `{ id: 'skills', … }` | `'skills'` in `CorePageId`, `"skills": { "path": "skills", "rows": [] }` in `pages`, and `apps/landing/docs/skills.md`. Its `group` field also changes `/docs/settings/`'s description of the nav |
| 06 coding and workspace surfaces | D19 the diff panel, D20 the terminal | the diff and terminal tabs in `apps/landing/docs/panels.md`, and the terminal's grant in `permissions.md` |
| 03 account and pairing | slice 5, the profile mark and the account menu | `apps/landing/docs/account.md`. **If** the account becomes a settings page rather than a menu (its open question 3), also a `CorePageId` member and a `pages` key |
| 10 distribution, updates, performance | D-h, the General page's Updates section | the Updates rows in `apps/landing/docs/settings.md`, and a `rows` entry for any row that gains a `?` |
| 02 cloud subscriptions and the model picker | the read-write Providers page | the `device` anchor stays; any new named row it links gains a `rows` entry |
| 09 design system, themes, appearance | D19 a theme is a folder | themes in `apps/landing/docs/appearance.md` |

Nothing in that column is optional: without it the landing stops building or the
desktop stops typechecking on the day the sibling plan lands.

### D-7. Deleted and replaced

In `apps/landing`, deleted outright:

- `src/RoadmapPage.tsx` and the `/roadmap` route and header link. Its `<main>`
  is empty; under rule 2 that is dead code. If a roadmap ships it comes back as
  a marketing page with content in it, from the plan that owns the site's copy.
  The decision to drop it is recorded in `SOMEDAY.md` with its trigger, so it
  does not vanish from canon. The Roadmap link is the fourth in the burger menu,
  so `site.css:167-169`'s `.site .site-menu.is-open > a:nth-child(4)`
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
`apps/api/src/app.ts:65` changes in the same slice:

```ts
app.get('*', (_req, res) => res.status(404).sendFile(path.join(distDir, 'index.html')));
```

This is exact, not a guess: after slice 1 the landing has **one** client-side
route, `/`, and every other page — every asset and every documentation page — is
a real file that `express.static` answers first. Anything reaching the fallback
is by definition unknown. The rule that keeps it exact: a plan that adds a
second client-side route to `apps/landing` must serve that path by name in
`apps/api/src/app.ts` in the same change. That rule and the 404 status are both
written into `PLATFORM.md` §12 by this plan's canon changes, because a rule that
lives only here binds nobody.

Deleted from the machine, not from the repository (they are untracked residue
with no `package.json`, so pnpm, typecheck, lint and build never see them):
`apps/webapp/`, `apps/broker/`, `packages/fake-device/`, `packages/harness/`,
`packages/protocol/`, plus the stale `apps/api/dist/`, `packages/db/dist/` and
`apps/landing/dist/`. One `rm -rf` on Simon's machine. They are named here
because the digest calls them dead weight, and the honest answer is that they
are not a repository concern at all.

Named but **not owned by this plan**, because they belong to the site's copy
pass: the `app.hearthscale.com` links in `SiteHeader`, `download.ts`, `PlanCard`
and the step-3 copy; the placeholder marketing copy; the footer band's contents;
`web/brand/social-preview.html:143`'s `curl -fsSL hearthscale.com/install | sh`
line, which advertises an install script that does not exist; and
`apps/inference/hearthd/src/link.rs:14`'s dead default host.

**One exception, because the documentation contradicts it.** `App.tsx:910-921`'s
`FAQ_ITEMS` claims "macOS and Windows, with Linux coming soon" while
`/docs/install/` says Windows, and `App.tsx:848-869`'s `STEPS` and `:1190-1197`'s
hero still sell the deleted relay product. Two public pages on one origin that
disagree about which platforms exist is worse than either page alone. So the
slice that adds the Docs link to `SiteHeader`, and the slice that publishes, both
carry the condition that those three passages agree with `/docs/install/` first.
Correcting them is the site pass's work; **shipping the Docs link before it
happens is this plan's defect.**

### D-8. What this plan does not build

- **No search.** See D-4 and the rejection note above: seventeen pages, all in
  the sidebar, against a binary dependency and a hydrated island.
- **No in-app documentation viewer.** Every link opens the system browser
  through `openExternal`. A second markdown renderer inside the shell is a
  second surface to keep correct, and `DESKTOP.md` D1 already says an
  explanation goes behind a `HelpTip` or nowhere.
- **No offline copy at launch.** There is no packaging in the repository today
  — no `electron-builder`, no `extraResources`, no installer — so an offline
  page has nowhere to ride. Plan 10 builds the installer inside this launch, but
  the `SOMEDAY.md` trigger needs its second half too: a support answer that
  needs a page the reader could not reach. When the client is offline the system
  browser shows its own error page. The seam is built properly: the docs are a
  plain static tree, which is the one shape that can later be copied into an
  installer unchanged.
- **No help popover, no `help.open` keybinding.** `Shift+/` is free and legal
  in the keybinding format, and Linear's pattern is a good one. With seventeen
  pages, "open the page for what you are looking at" is a better answer than a
  menu whose first item is a search field.
- **No developer documentation.** `PLATFORM.md` §1 marks the SDK and the
  platform ambition Internal "until the SDK is published on purpose". A
  developer property is a separate, deliberate act, and both Obsidian and
  Raycast keep it on a separate host.
- **No legal copy.** Legal is an open area canon says must not be assumed. D-2
  rule 8 reserves `/legal/` so the decision has somewhere to land.
- **No analytics.** No Google Analytics, no Plausible, no Algolia. There is no
  index and no server to log a query. Cloudflare already sits in front and
  gives request counts with no client beacon if a number is ever wanted.
- **No marketing copy, and no deploy.** This plan deletes dead routes, adds one
  header link and changes one api function; it does not rewrite the hero, the
  FAQ, the steps, the download page or the footer, and it does not build a
  container or a workflow. Open question 3 says who does, because today nobody
  does.

### Process boundaries

Everything is in the shell, `packages/ui`, the landing and one function in
`apps/api`. `hearthp` and `hearthd` are not touched: no new route, no new event,
no new capability. The desktop change is one new module, one new type export in
`corePages.tsx`, one new prop on `TitleBar`, one new optional prop on `HelpTip`,
`ToggleRow` and `InfoRow`, and three call sites — two through the row prop
(`skip`, `device`), one rendering `HelpTip` directly inside the bare `sandbox`
row.

### What this plan assumes from others, and gives back

**Assumes — and the first assumption has no owner.**

- **Somebody must put `apps/landing`'s `dist` on `hearthscale.com` with
  `FRONTEND_DIST` set.** Until that happens, every docs URL a client ships is
  dead. **No launch plan owns it.** There are eleven plans and none is a landing
  or site plan; plan 10 never names `apps/landing`, `FRONTEND_DIST`, Caddy or a
  container, and at its line 724 it hands the work back — "The landing plan owns
  the download page and the copy." This plan's publish slice is therefore
  blocked on nobody's work, which is not a schedule risk but a hole. Open
  question 3 is the ownership decision, and it is the one question that has to
  be answered before anything here reaches a user.
- **Distribution / the installer** owns what `/docs/install/` can describe.
  There is no installer, no uninstaller and no first-run flow in the repository,
  and `PLATFORM.md` §3.5's installer is unbuilt, so the install-and-privacy
  slice is blocked on that plan as much as on Simon. Plan 10 also replaces the
  General page's updates row with a built Updates section, so `/docs/settings/`
  waits on it too.
- **Accounts and pairing** decides download gating, which decides whether Better
  Auth stays in the landing. It does not block the docs, because `DocsHeader`
  carries no session-dependent control. It owns `/docs/account/`, and it owns
  the title bar's Profile button.
- **Permissions**, **plugins and connectors**, and **cloud subscriptions and the
  model picker** decide the final wording of the Permissions, Connectors and
  Providers surfaces, so those pages wait for them.
- **Coding and workspace surfaces** adds the diff and terminal panels and the
  terminal's grant, so `/docs/panels/` and `/docs/permissions/` wait for it.
- **Settings and UI polish** and **the design system** own `corePages.tsx`, the
  settings pages this plan adds props to, the Skills page and the themes half of
  `/docs/appearance/`.

**Gives.** A URL for every user-facing explanation, and one function that
produces it. A `?` that can carry depth, so no plan needs to add a second line
to a settings row. A build that refuses to ship a link to a page that does not
exist, and a typecheck that refuses a settings page with no documentation. A
place for the user-facing half of every other plan. A truthful 404, with a
truthful status.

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

**2. The pipeline, the docs chrome, the template, and the first two pages.**
`[needs Simon: open question 1]`
Why Simon: open question 1 decides whether a documentation page prerenders with
no JavaScript or is a client route inside the SPA. The two answers build
different files, so nothing here can start before it is answered. Everything
below assumes the prerendered answer, which is this plan's recommendation.
Goal: `/docs/` and `/docs/keyboard/` are real static HTML that reads with
JavaScript disabled, at every width.
Changes: add `remark-heading-id`, `rehype-slug`, `rehype-autolink-headings`,
`rehype-stringify`, `js-yaml`, `unified`, `remark-parse`, `remark-rehype`,
`remark-gfm` to `apps/landing/package.json` — the last four and `js-yaml` are
already resolved in the lockfile, the first four are new. New
`src/docs/markdown.ts` (front matter split plus `js-yaml`, then the pipeline
with `remark-heading-id` before `remark-rehype`), `src/docs/DocsHeader.tsx`,
`src/docs/DocPage.tsx`, `src/docs/prerender.tsx`, `vite.docs.config.ts` (SSR,
`outDir: 'dist-ssr'`), `scripts/build-docs.mjs` (the SSR run, the head D-1
writes out, and the manifest read for `src/main.tsx`'s `css` array).
`vite.config.ts` gains `build.manifest: true`. `tsconfig.json`'s `include` gains
`vite.docs.config.ts`. `.gitignore` gains `dist-ssr/`. `package.json` gains the
`docs` script and calls it from `build`. New `docs/index.md` — the page list
only; its opening paragraph, the public statement of what Hearthscale is, is
written with Simon in slice 10 — and `docs/keyboard.md`. New `.hs-doc` block in
`packages/ui/src/theme.css`, with `packages/ui/CLASSES.md` and
`.design-sync/config.json` updated in the same commit and `packages/ui`
rebuilt, per the `DESKTOP.md` build-order coda; new `.docs-nav` block in
`src/app/app.css`, which takes no `CLASSES.md` row because it is not a
`packages/ui` class.
Verify: build, then serve `dist` through `apps/api` with `FRONTEND_DIST`. Open
`/docs/` and `/docs/keyboard/`: the sidebar, the ToC and prev/next work; **view
source shows the whole article as HTML**, **no `<script>` tag**, and a `<title>`,
a description, a canonical link, a viewport meta and at least one stylesheet
link in the head; `/docs/keyboard` without the slash answers 301 to the slashed
form. Open `/docs/keyboard/#<some-heading>` cold and confirm the heading sits at
the top of the viewport with nothing over it. Confirm a heading written
`## X {#y}` shows "X" and carries `id="y"`. Resize to **390 px wide** and confirm
every chrome link is still visible, wrapped onto a second line, with no burger
and nothing hidden. Disable JavaScript and reload: the page is unchanged and
every chrome link still navigates. Delete `dist/.vite/manifest.json` and run
`pnpm --filter @hearthscale/landing docs`: it fails naming the manifest rather
than emitting an unstyled page.

**3. The pages the shipped UI already fixes.** `[agent]`
Goal: everything a user can see in the client today, on the surfaces no other
plan is still deciding, is written down.
Changes: `docs/conversations.md`, `panels.md` (the browser panel, the files
panel and the sidebar; the diff and terminal tabs are plan 06's, slice 9),
`apps.md`, `schedules.md`, `appearance.md` (themes are plan 09's, slice 9), and
the index's page list. Each `{#anchor}` matches the `data-row` id in
`settings/search.ts`. Every page obeys D-3's writing rule: no price, no tier, no
device limit, no store, no SDK, no roadmap promise.
Verify: `pnpm --filter @hearthscale/landing docs`, then serve. Walk every page
beside the running client with the settings mode open and check each statement
against the real UI. Open each page's `#anchor` cold.

**4. The URL map, and the type that closes one direction.** `[agent]`
Goal: a settings page cannot exist without a documentation page, and one module
owns every URL the client can produce.
Changes: new `apps/desktop/src/renderer/src/shell/docs-map.json` (`pages` and
`concepts`, exactly as D-5 writes them) and `shell/docs.ts` (`DOCS_ROOT`,
`docsUrl`, `helpUrl`); `settings/corePages.tsx` exports `CorePageId` and types
`CORE_PAGES` with it.
Verify: `pnpm --filter @hearthscale/desktop typecheck` is green. Add an eighth
id to `CORE_PAGES` and confirm the typecheck fails on the `satisfies` clause in
`docs.ts`; remove it. Delete the `connectors` key from `docs-map.json` and
confirm the same; put it back. The build-time check on the other direction is
slice 11, because until slices 9 and 10 land there are pages the map names that
nothing has written.

**5. Wire the Help button.** `[agent]`
Goal: the Help button opens the documentation for what is on screen.
Changes: `TitleBar.tsx` — `onHelp: () => void` on `TitleBarProps`, passed to the
Help `UtilityButton`; `Shell.tsx:776-779` passes
`helpUrl(settings?.page ?? null, apps)`. **The Profile button, its `PersonGlyph`
import and the three-mark comment are not touched**: plan 03's slice 5 gives
that button its `onClick` and its `active` state inside this same launch, so it
is neither dead nor this plan's to change. Open question 8 covers the case where
plan 03 leaves the launch.
Verify (today, without a live host): click Help with settings closed, then on
each of General, Appearance, Keybindings, Providers, Connectors, Permissions and
Schedules, then on an app's own page, then on the bundled **browser plugin's**
page, then with a **connector's own detail page** open. Read the URL the system
browser opens each time and compare it character for character with the D-3 and
D-5 tables. Eleven clicks, eleven URLs, no throw; the plugin's page must give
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
Three call sites: `Permissions.tsx` `skip` (`helpOpen`) and `sandbox` (the
status `<span>` and a `HelpTip` wrapped in one centred flex row inside the bare
`hs-setrow` div), `Providers.tsx` `device` (`helpOpen`).
Verify: run the client; hover each of the three `?` marks and read the tip;
click each and compare the opened URL with the D-5 table; confirm every other
`?` in settings still shows a tip, keeps `cursor: help`, and does nothing on
click; confirm no `?` appears on a section heading, and none on the Connectors
page's install card.

**7. The site's own way into the documentation.** `[blocked: the marketing copy
must agree with `/docs/install/`]`
Goal: a visitor who is not running the client can find the documentation, and
finds one story when they do.
Changes: a "Docs" entry in `SiteHeader.tsx`'s `LINKS`, pointing at `/docs/`;
`sitemap.xml` and `robots.txt` emitted by `build-docs.mjs` — `robots.txt` allows
everything and names the sitemap, because a sitemap nothing points at is half
the job. `SiteFooter.tsx` is **not** touched: its band stays empty until the
site pass and open question 7 decide what goes in it.
Why blocked: the moment the marketing header links the documentation, the two
sit on one origin and must not contradict each other. `App.tsx:910-921`'s
`FAQ_ITEMS` claims "macOS and Windows, with Linux coming soon" and prices the
product; `App.tsx:848-869`'s `STEPS` and `:1190-1197`'s hero still sell the
deleted relay product. Whoever open question 3 gives the site to corrects those
three passages first. This plan does not write marketing copy.
Verify: build and serve; the header link works from `/`; the docs chrome's links
work from a docs page; `/sitemap.xml` lists every docs URL exactly once, each
with a trailing slash, and does not list the 404 page; `/robots.txt` names the
sitemap. Read the FAQ, the steps and the hero beside `/docs/install/` and
confirm they say the same thing about platforms.

**8. `app.schema.json` at its `$id`.** `[needs Simon: open question 4]`
Goal: the URL every scaffolded manifest points at returns a schema.
Changes: `scripts/build-docs.mjs` copies `packages/app-sdk/app.schema.json` into
`dist/app.schema.json` at build time — copied, never duplicated by hand, because
`app.schema.json:3` sets the `$id` every scaffolded manifest points at and a
second hand-edited copy would be the one nobody updates.
Verify: `GET /app.schema.json` returns JSON with the right `content-type`, not
`index.html`. Open a scaffolded `app.json` in an editor and confirm the schema
resolves.

**9. The pages other plans decide.** `[blocked: plans 02, 03, 05, 06, 07, 08
and 10]`
Goal: the surfaces still being designed get their pages once their wording is
frozen.
Changes, each waiting on the plan beside it — the same table D-6 hands to those
plans, read from this side:

| Page | Waits on |
| --- | --- |
| `docs/permissions.md` (anchors `sandbox`, `skip`) | plan 05 for the cards, the skip and the sandbox; plan 06 for the terminal's grant |
| `docs/connectors.md` (anchor `plugins`) | plan 07 for what a connector may do, how one is installed, and what a plugin is |
| `docs/marketplace.md` | plan 07 |
| `docs/models.md` (anchor `device`) | plan 02 for how a model is chosen |
| `docs/skills.md` | plan 08 for the page, plan 04 for the concept |
| `docs/account.md` | plan 03 |
| `docs/settings.md` | plan 10 for the Updates section, plan 08 for the nav groups. Only **Launch at startup** and **Start minimized** stay "designed and not built" |
| the diff and terminal sections of `docs/panels.md` | plan 06 |
| the themes section of `docs/appearance.md` | plan 09 |

Why blocked: an agent writing any of them first would write copy the next plan
deletes. Each row lands as its plan lands, so this is nine small changes, not
one.
Verify: `pnpm --filter @hearthscale/landing docs`, then serve; walk each page
beside the running client; open every contract anchor cold.

**10. The pages that make claims, and the index's opening.** `[needs Simon: open
questions 5 and 6; blocked: the installer]`
Goal: the pages that describe the product rather than the UI.
Changes: `docs/install.md`, `docs/privacy.md`, `docs/troubleshooting.md`, and
`docs/index.md`'s opening paragraph.
Why Simon: `/docs/install/` must state which platforms ship (question 6) and
must say plainly that sandbox enforcement is Windows-only, because
`PLATFORM.md` §13 records the macOS and Linux providers as unbuilt and rule 22
says "a compromise is never marketed as the design". `/docs/troubleshooting/`
names `hearthscale doctor` and `hearthscale logs` only if question 5 puts the
binary on a user's PATH; either way it prints the real log path for the platform
it claims — on Windows
`%LOCALAPPDATA%\Hearthscale\platform\logs\<month>\<day>.log` — never the
placeholder "`<data root>`". `/docs/privacy/` describes what leaves the machine;
where the legal policy lives is question 7. `docs/index.md`'s opening is the
public statement of what Hearthscale is, on a site whose copy `SOMEDAY.md`
records as placeholder awaiting Simon's pass, and it sits one sentence away from
the store and the platform ambition that `PLATFORM.md` §1 marks Internal.
Why blocked: there is no installer, no uninstaller and no first-run flow to
describe.
Verify: read all four against `PLATFORM.md` §1, §4.4 and §9 line by line, and
against D-3's writing rule; open `/docs/privacy/` from the client and confirm it
answers the question the Permissions page raises.

**11. The build-time link check.** `[agent]`
Goal: a link the client will ship cannot point at a page or an anchor that does
not exist.
Changes: `scripts/build-docs.mjs` reads
`../../desktop/src/renderer/src/shell/docs-map.json`, walks both `pages` and
`concepts`, and fails the build naming any page or anchor that is missing from
the emitted HTML.
Why here and not beside slice 4: the map names `/docs/models/`,
`/docs/connectors/`, `/docs/permissions/` and `/docs/settings/`, and the anchors
`device`, `plugins`, `sandbox` and `skip` — and slices 9 and 10 are what write
them. Turning the check on any earlier stops the landing building until those
plans land.
Verify: build — green. Rename one anchor in `permissions.md`, build again, and
confirm the build fails naming the missing anchor; put it back. Delete
`docs/apps.md` and confirm the build fails naming `concepts.app`; put it back.

**12. Publish, and verify on the real host.** `[blocked: open question 3 — no
plan owns the site]`
Goal: every URL the client ships resolves on `hearthscale.com`.
Changes: none in this plan. It needs `apps/landing`'s `dist` to reach the
public host with `FRONTEND_DIST` set explicitly. Open question 3 decides who
does that: no launch plan owns the site today.
Verify: from the installed client, click Help on every settings page and follow
each of the three `?` links; every one loads a real page over HTTPS and lands on
the right heading with nothing over it. Check that `/docs/nonsense/` shows the
404 page **and answers 404**, not the marketing hero at 200. Check that the docs
HTML is served compressed. Read the marketing FAQ, the steps and the hero one
last time beside `/docs/install/`.
**This slice is the release gate for slices 5 and 6.**

## Open questions for Simon

1. **Does a documentation page prerender to static HTML with no JavaScript, or
   is it a client route inside the existing SPA?**
   Blocks: slice 2, and therefore everything after it. This is the question to
   answer first.
   Why it matters: the ask says "docs/help markdown based on website and then
   linking it up the client", and neither it nor canon decides the rendering.
   Almost the whole cost of D-1 hangs on the zero-JavaScript rule: a second Vite
   config, an SSR build, `dist-ssr`, `build.manifest: true`, the manifest read,
   `scripts/build-docs.mjs`, a second header component and its own CSS block,
   and the hand-written `<head>`.
   The two designs, side by side:

   | | **A — prerendered (recommended)** | **B — a route in the SPA** |
   | --- | --- | --- |
   | Files | `markdown.ts`, `DocsHeader.tsx`, `DocPage.tsx`, `prerender.tsx`, `vite.docs.config.ts`, `build-docs.mjs`, plus the `.docs-nav` block — seven | two lazy routes `/docs` and `/docs/:slug` in the existing `createBrowserRouter`, one `DocPage.tsx`, `import.meta.glob('../docs/*.md', { query: '?raw', eager: true })` — three |
   | New dependencies | `remark-heading-id`, `rehype-slug`, `rehype-autolink-headings`, `rehype-stringify` (four; the rest are in the lockfile) | `rehype-slug` (one; `react-markdown` and `remark-gfm` are already **direct** dependencies of `apps/desktop`) |
   | Chrome | a second header, because `SiteHeader` touches `window` and a session during render | the existing `SiteHeader`, unchanged |
   | Reads with JavaScript off | yes | no |
   | Crawlable, and a link preview shows the page | yes | no — the crawler sees an empty root element |
   | Offline copy later (D-8's `SOMEDAY.md` entry) | the emitted tree copies into an installer unchanged | needs the renderer, which is the in-app viewer that entry defers |
   | Search later (Pagefind) | indexes the emitted HTML | needs a prerender first, so this cost returns |
   | The api's 404 | already correct: a docs URL that misses reaches the fallback | `/docs/<unknown>` is a matched client route, so the fallback never sees it and a missing page answers 200 |
   | Authoring loop | `pnpm --filter @hearthscale/landing docs` after one full build | `pnpm dev`, with hot reload |

   Recommended default: **A, prerendered.** The deciding reasons are the ones
   only A gives: a page that reads with no JavaScript, a crawlable page, and a
   static tree that the deferred offline copy and the deferred search both need.
   Rule 5 argues for B on file count alone, which is why this is a question and
   not an assumption.
   If B: D-1's prerender, `vite.docs.config.ts`, `build-docs.mjs`, `DocsHeader`
   and the `<head>` all go; D-6's link check becomes a script the writer runs by
   hand, because there is no docs build step to fail; and the canon paragraph
   drops "ships no JavaScript" and says instead that the documentation is two
   client routes, which makes it the landing's **third** client-side route and
   fires D-7's rule about serving a route by name in `apps/api`.

2. **Is the installer download public, or does it stay behind a Google
   sign-in?**
   Blocks: nothing in this plan's build order — `DocsHeader` carries no Download
   control, so the prerender does not depend on the answer. It blocks the
   accounts plan and the site pass.
   Why it matters: `useDownloadHref` (`download.ts:31-35`) calls
   `authClient.useSession()` and sends signed-out visitors to the deleted
   `app.hearthscale.com`. If downloads are public, `src/surface.ts`,
   `src/app/auth-client.ts` and the whole `better-auth` dependency leave the
   landing, and the site stops making a network call on every page load.
   Recommended default: **public**. `PLATFORM.md` §1 promises "no online
   sign-in is required for local use", and the pre-greenfield gate existed only
   because the installer was a private demo asset.
   If otherwise: the landing keeps Better Auth, the Log in control needs a live
   target, and that target is unbuilt on this branch.

3. **Who owns the marketing site, and where does `hearthscale.com` deploy from
   at launch?**
   Blocks: slices 7 and 12, and therefore the release of any client built by
   slices 5 and 6.
   Why it matters: **no launch plan owns the site.** There are eleven plans and
   none of them is a landing or site plan. Plan 10 never names `apps/landing`,
   `FRONTEND_DIST`, Caddy or a container, and at its line 724 it hands the work
   back: "The landing plan owns the download page and the copy." Meanwhile
   `SOMEDAY.md` records the site's copy as placeholder, the FAQ contradicts what
   `/docs/install/` will say, the hero still sells the deleted relay product,
   the footer is an empty band, and `feat/greenfield` has no Dockerfile and no
   workflow. Every docs URL in a shipped client is dead until somebody owns
   this, and this plan cannot take the whole of it without becoming the site
   plan.
   Recommended default, in two parts. **The deploy** goes to
   `10-distribution-updates-performance.md`: it already owns the release
   pipeline and the signing, and putting `apps/landing`'s `dist` in the
   container with `FRONTEND_DIST` set explicitly is one more artifact in the
   same pipeline. That plan is amended to say so, in the same words. **The copy
   pass** — the FAQ, the hero, the steps, the download page, the footer, the
   `app.hearthscale.com` links — becomes a **twelfth plan**, and slice 7 waits
   for the three passages D-7 names, not for the whole pass.
   If otherwise (a separate static host): the docs still work, but the SPA
   fallback and its 404 status must be configured on that host and the api
   moves to its own origin. If neither plan takes the deploy, this plan's
   slice 12 never runs and slices 5 and 6 never ship.

4. **Is `https://hearthscale.com/app.schema.json` served?**
   Blocks: slice 8.
   Why it matters: `packages/app-sdk/app.schema.json:3` sets that `$id` and
   `tools/create-hearthscale-app/index.mjs:25` writes it into every scaffolded
   manifest, so an editor fetching it today gets the site's `index.html` and
   reports a parse error.
   Recommended default: **serve it**, copied out of `packages/app-sdk/` by
   `scripts/build-docs.mjs` at build time so there is one source of truth. A
   JSON file nobody links is not public communication, so `PLATFORM.md` §1's
   internal marking is not touched.
   If otherwise: the scaffolder should stop writing a `$schema` that cannot
   resolve.

5. **Is `hearthscale` on a user's PATH after an install?**
   Blocks: slice 10's `troubleshooting.md`.
   Why it matters: `hearthscale doctor` and `hearthscale logs` exist
   (`apps/hearthp/src/cli.ts:499-503`) and are the fastest first answer for a
   support case, but `hearthscale` is a workspace `bin` today. Whether a
   per-user install puts it on PATH is decided nowhere.
   Recommended default: **yes**, and `/docs/troubleshooting/` opens with the two
   commands. It costs the installer one PATH entry and it removes most
   log-hunting.
   If otherwise: the two commands leave the page, and the log file is described
   by its real path for the platform the page claims —
   `%LOCALAPPDATA%\Hearthscale\platform\logs\<month>\<day>.log` on Windows.

6. **Which platforms does `/docs/install/` claim?**
   Blocks: slice 10, and slice 7, which cannot link the documentation from a
   marketing page that contradicts it.
   Why it matters: today's site FAQ (`App.tsx:914`) says "macOS and Windows,
   with Linux coming soon", while the sandbox is Windows-only and the other
   providers report `none`, which means every shell command asks. The answer
   also decides how `/docs/keyboard/` and `/docs/troubleshooting/` are written:
   `keybindings.ts:82-85` renders modifiers as `⌘ ⌥ ⌃ ⇧` on macOS and as
   `Ctrl / Shift / Alt / Win` elsewhere, and the data root differs on all three
   platforms.
   Recommended default: **Windows at launch**, with one plain sentence naming
   the difference for anyone running elsewhere, and the marketing FAQ corrected
   to match in the site pass.
   If otherwise: `/docs/install/`, `/docs/permissions/`, `/docs/keyboard/` and
   `/docs/troubleshooting/` each gain a per-platform line, and the difference
   must be stated on the download page too.

7. **Where does legal copy live, and does the documentation carry a support
   address?**
   Blocks: slice 10's `/docs/privacy/`, and the footer, which the site pass
   owns.
   Why it matters: the site has no privacy policy, no terms and no security
   page, and legal is an area canon says must not be assumed. `/docs/privacy/`
   is a shipped link and cannot move later, so the two namespaces must be
   separated before it publishes. Separately, a help surface with no route to a
   human is a common launch complaint, while a public issue tracker is a support
   commitment and `SOMEDAY.md`'s "Feedback through the agent" is unbuilt.
   Recommended default: **`/legal/privacy/`, `/legal/terms/`,
   `/legal/security/` — outside `/docs/`**, as D-2 rule 8 reserves, written by
   whoever owns legal; and **one contact line in the footer**, the same address
   the landing already carries, with nothing in the client. No "Report a
   problem" item exists because there is no popover.
   If otherwise: a public tracker changes `/docs/troubleshooting/` and fires
   parts of the feedback entry in `SOMEDAY.md`.

8. **Does `03-account-and-pairing.md` stay in the launch?**
   Blocks: nothing in this plan's build order. It decides whether a follow-up
   deletion is owed.
   Why it matters: the title bar's Profile button is inert today, and under rule
   2 an inert control is dead code. Plan 03's slice 5 wires it — "the Profile
   button gets its `onClick` and an `active` state" — inside this same launch,
   so this plan does not touch it: deleting it here and restoring it there is
   churn, and the three-mark comment would be rewritten twice.
   Recommended default: **plan 03 stays**, and nothing here changes. Plan 03
   owns the button, the comment and `/docs/account/`.
   If otherwise (plan 03 is cut): the button is dead code and a named follow-up
   deletes **all** of it, because a half-deletion leaves an unused export, which
   rule 2 also forbids: the `UtilityButton` and its `PersonGlyph` import in
   `TitleBar.tsx:170-173`; the comment at `:162-167`, rewritten to describe two
   marks; the `PersonGlyph` export in `packages/ui/src/shell-icons.tsx:111` and
   its re-export at `src/index.ts:152`; `.design-sync/previews/PersonGlyph.tsx`
   and its `CLASSES.md` row; a `packages/ui` rebuild; and the `person` role in
   `DESKTOP.md` line 287's icon-role list, which is canon that every icon set is
   drawn against and would otherwise name a mark nothing renders. That last item
   is a canon change and is listed as one.

9. **Is the documentation source public?**
   Blocks: nothing at launch; it decides whether the `SOMEDAY.md` contributions
   entry has a trigger that can fire.
   Why it matters: Obsidian publishes `obsidian-help` and takes community fixes
   and translations, which is real leverage for a solo developer. The
   repository is a private greenfield branch.
   Recommended default: **private**, with a `SOMEDAY.md` entry whose trigger is
   the repository becoming public.
   If otherwise: the docs tree needs its own repository and the build needs to
   pull it, which is a second moving part in the site's build.

## Canon changes

Every change below is written for open question 1's recommended answer. If the
answer is B, the prerender sentences leave the §12 paragraph and the §2 rule 13
amendment, and the paragraph says instead that the documentation is two
client-side routes in `apps/landing`.

### `docs/PLATFORM.md`

**Add** to §12 (Repository and naming), beside the tree it already amends, as a
new dated paragraph. It goes in §12 and not §11: §11 is "The directory service"
and user documentation has no part in it, while §12 already owns `landing/` and
the `docs/` tree.

> **User documentation (decided 2026-09-05).** User documentation is markdown
> under `apps/landing/docs/`, prerendered by the landing's own build to
> `dist/docs/<path>/index.html` from React components in `packages/ui` and
> `apps/landing`. A documentation page ships **no JavaScript**: a component the
> template renders must touch no `window`, no `document` and no session during
> render, and its chrome carries plain links and no control that needs a
> handler. `express.static` serves the tree ahead of the SPA fallback, so no
> route, no host, no certificate and no vendor is added. There is no
> documentation search: the sidebar lists every page. The URL is
> `https://hearthscale.com/docs/<path>/` — lowercase, hyphenated, trailing
> slash, no version segment, no query parameters, and `/<lang>/docs/<path>/`
> reserved for a translation. `/legal/<name>/` is reserved for legal copy and is
> never under `/docs/`. A heading anchor, written in the markdown as `{#id}`, is
> a shipped contract: the client's Help button and its `HelpTip` links name it,
> and a shipped client cannot be repointed, so the landing's build fails when a
> target the client names is missing, and `apps/desktop`'s typecheck fails when
> a settings page has no documentation entry. There is no documentation
> framework, no second design system, and no analytics. `apps/api` serves the
> built landing with `express.static` ahead of a fallback, and **that fallback
> answers 404**, not 200: everything the landing publishes is a real file, so
> anything reaching the fallback is unknown and must say so to a reader, a
> crawler and a link checker alike. `apps/landing` has **one** client-side
> route, `/`; a plan that adds a second serves that path by name in
> `apps/api/src/app.ts` in the same change. `FRONTEND_DIST` is the only input
> that names the built site; there is no sibling-folder guess.

**Amend** §2 rule 13, the consumer sentence:

> Four consumers render outside the Electron client: the installer, the
> api-served approval page, the server app's dashboard and `apps/landing` — its
> marketing pages and its documentation pages, which prerender the same
> `packages/ui` components with no JavaScript of their own.

**Amend** §12's repository tree, two lines:

> `landing/` hearthscale.com — the marketing site and the documentation.
> `docs/` PLATFORM.md, DESKTOP.md and SOMEDAY.md.

(The second line also repairs the drift the canon digest records: §12 lists two
files where three exist.)

Nothing in §15 is amended. §15 has **no** record of the SPA fallback,
`express.static`, the landing's serving or `apps/api`'s static path — verified
across all 2,346 lines — so there was nothing there to correct. The 404 status
and the one-client-side-route rule are therefore stated in the §12 paragraph
above, in the words the api must obey, because a decision in neither canon plan
is not decided.

### `AGENTS.md`

**Amend** line 112, which is stale the moment the documentation lands there
(§15 rule 20: "A stale note is worse than the path it describes"):

> `landing/`     hearthscale.com — the marketing site and the user documentation.

### `docs/DESKTOP.md`

**Add** to §1 as a new numbered decision, taking **the next free number in §1**.
§1 ends at D18 today, and plans 02, 04, 05, 06 and 09 each also write a "D19",
so whichever lands second would duplicate a canon number. The decision is
referred to everywhere — in this plan, in the plans D-6 binds, and in any later
cross-reference — by its **name**, "Help opens the documentation", so a renumber
breaks nothing.

> **Help opens the documentation (decided 2026-09-05).** The title bar's
> Help button opens the documentation in the system browser through
> `openExternal`. With settings open it opens the page for the settings page on
> screen — a detail page such as `connectors/<id>` opens its list's page;
> otherwise it opens the documentation index. An app's own settings page opens
> `/docs/apps/`, because a third-party app documents itself; a **plugin's** page
> opens `/docs/connectors/#plugins`, because a plugin has no agent and no main
> view and is a connector with a manifest. One module, `shell/docs.ts`, owns
> every URL and throws for a page or an anchor it does not know — there is no
> index link standing in for a missing page. **No client build ships to a user
> before the documentation tree is live on `hearthscale.com`**, because an
> unresolvable Help link is worse than an inert one. There is no help popover,
> no help keybinding, no in-app documentation viewer and no offline copy.

**Amend** D1's explanation sentence:

> …a row shows a second line only when that line is data (a schedule's last
> run), never an explanation — an explanation goes behind a `HelpTip` or
> nowhere. A `HelpTip` may also open the documentation page for its row; its
> own text stays mandatory and must answer the question without the link, and
> the link is on three rows in the whole product, never on every row.

D1's next sentence — "Section headings carry no marks: icons belong to the nav
alone" — is **not** amended and is not weakened. A section-level explanation is
reached by the Help button, which opens the whole page.

**Conditional, and only if open question 8 says plan 03 leaves the launch:**
strike `person` from the icon-role list at line 287. That list is what an icon
set is drawn against, so a role behind which nothing renders is a stale note
under §15 rule 20. While plan 03 stays, the role stays and nothing here changes.

### `docs/SOMEDAY.md`

**Amend** "The landing site's outstanding work" — strike "and the removal of
the link to the deleted web app" when slice 1 lands. The rest of the entry
(real marketing copy, self-hosted fonts, the `www` redirect) stands.

**Add**, under Product:

> **Offline documentation.** The docs are a plain static tree on purpose, so
> the same `dist/docs` can be copied into the installer and served from a
> custom protocol, with Help preferring the local copy and offering the live
> one. _Trigger:_ the installer of `PLATFORM.md` §3.5 exists and a support
> answer needs a page the reader could not reach.

> **An in-app documentation viewer.** `react-markdown` is already a direct
> dependency of `apps/desktop` and can render the same markdown with its
> `components` prop mapped to `@hearthscale/ui`, so it is nearly free once the
> files are local. _Trigger:_ the offline copy lands.

> **Search across the documentation.** Pagefind (MIT), run as one build step
> over the emitted HTML, with our own field from `packages/ui` rather than
> `@pagefind/default-ui`: the index is static files, so a query never leaves the
> browser. The same index would back a help popover under the Help button — a
> field, Documentation, Keyboard shortcuts — with a `help.open` command on the
> free `Shift+/`, scoped so it never fires while focus is in the composer.
> _Trigger:_ the documentation passes about thirty pages, so a full page list in
> the sidebar and "open the page for what you are looking at" both stop being
> complete answers.

> **Screenshots and short recordings in the pages.** _Trigger:_ the UI stops
> moving. Every image is a maintenance cost that §15 rule 20 punishes, and a
> screenshot of a surface still being designed is stale before it publishes.

> **A roadmap page on the marketing site.** `RoadmapPage.tsx` was deleted with
> its route and header link because its `<main>` was empty. _Trigger:_ the plan
> that owns the site's copy has a roadmap worth reading; it returns as a
> marketing page with content in it, not as chrome.

> **Documentation versioning.** _Trigger:_ two client majors are supported at
> once. Until then the client updates itself, and Docusaurus's own guidance
> applies: versioning mostly adds build time and complexity.

> **Documentation in a second language.** The URL shape is already reserved as
> `/<lang>/docs/<path>/` with the same path in every language, which is
> Obsidian's permalink rule. _Trigger:_ a market decision.

> **Developer documentation for `@hearthscale/app`.** A separate property, as
> Obsidian and Raycast both do. _Trigger:_ the SDK is published on purpose
> (§1).

> **Community documentation contributions.** _Trigger:_ the repository becomes
> public.

**Needs no entry.** Analytics of any kind: the answer is never, unless a
decision reverses "no telemetry, ever", and a "never" is not a deferral. A
"Report a problem" route inside the client: it is already inside the existing
**Feedback through the agent** entry.

**Fires nothing else.** In particular: the **Deep links (`hearthscale://`)**
entry does **not** fire. Its trigger is "a second emitter outside the client —
the website's feedback button, or an app that registers a route". This plan
links the client to the web, which is the opposite direction, and it ships no
website button. The **Feedback through the agent** entry does not fire either:
nothing here builds the MCP server, the public list or the moderation answer.

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Search across the documentation, and the Pagefind index behind it | About thirty pages, so a full page list in the sidebar stops being a complete answer |
| A help popover and a `help.open` keybinding inside the client | The same thirty pages; it reads the same static index |
| An offline copy of the documentation | The installer exists and a support answer needs a page the reader could not reach |
| An in-app markdown viewer | The offline copy lands; `react-markdown` is already a direct dependency of the desktop, so it is nearly free at that point |
| A `?` on any of the General page's update rows | Not deferred: plan 10 replaces the `comingSoon` updates row with a built Updates section inside this launch, so **it** decides, in the slice that builds them, whether any of its rows carries a `?` — and adds the anchor to `docs-map.json` and `/docs/settings/` in the same change |
| A `?` on `connectors`/`install` | Never in its present shape: the row is a bare dashed card with no label, and its only label is a `SettingsSection` heading, which `DESKTOP.md` D1 line 37 forbids a mark on. If the card ever grows a labelled row, the budget re-opens |
| A `?` on a section heading (`access`, `readers`, `colourway`) | Never while `DESKTOP.md` D1 line 37 stands; the Help button opens the page instead |
| Documentation versioning | Two supported client majors at once |
| A second language | A market decision; the URL shape is reserved now so nothing has to be retrofitted |
| Developer documentation and a `docs.hearthscale.com` property | The SDK is published on purpose (`PLATFORM.md` §1) |
| A public documentation repository and community contributions | The repository becomes public |
| Screenshots and short recordings in the pages | The UI stops moving; every image is a maintenance cost that the stale-note rule punishes |
| A "Report a problem" route inside the client | `SOMEDAY.md`'s feedback entry gets its server, its public list and its moderation answer |
| Legal copy under `/legal/` | The legal area opens; the namespace is reserved now so `/docs/privacy/` never has to move |
| A roadmap page | The plan that owns the site's copy writes one with content in it |
| Analytics of any kind | Never, unless a decision reverses "no telemetry, ever"; Cloudflare already gives request counts with no client beacon |

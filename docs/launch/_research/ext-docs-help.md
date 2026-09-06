# Docs & in-app help — research digest

Research for the Hearthscale launch plan. Date: 2026-09-05.
**[V]** = verified against the repo or a quoted source. **[I]** = my inference.

---

## 1. What Hearthscale already has

### 1.1 The landing app is Vite + React — **not** Astro

`apps/landing/package.json` **[V]**:

```json
{
  "name": "@hearthscale/landing",
  "type": "module",
  "scripts": { "dev": "vite", "build": "tsc --noEmit && vite build", "preview": "vite preview" },
  "dependencies": {
    "@hearthscale/ui": "workspace:*", "better-auth": "^1.6.25",
    "react": "^18.3.1", "react-dom": "^18.3.1", "react-router-dom": "^7.18.1"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.3", "@vitejs/plugin-react": "^4.3.3",
    "tailwindcss": "^4.3.3", "typescript": "^5.6.3", "vite": "^5.4.10"
  }
}
```

**Vite 5.4, React 18.3, react-router-dom 7.18, Tailwind 4.3.** A client-rendered
SPA: no SSR, no SSG, no MDX, no content collections. Two real routes
(`apps/landing/src/main.tsx`) **[V]**:

```ts
const routes: RouteObject[] = [
  { path: '/',        lazy: async () => ({ Component: (await import('./App.tsx')).App }) },
  { path: '/roadmap', lazy: async () => ({ Component: (await import('./RoadmapPage.tsx')).RoadmapPage }) },
  { path: '*',        element: <Navigate to="/" replace /> },
];
```

**Watch the catch-all.** `*` redirects to `/`. A mistyped or retired docs URL
would bounce the reader to the marketing hero instead of 404-ing. That must
change the moment a deep-link contract exists — shipped clients carry URLs that
can never be patched. **[V]/[I]**

### 1.2 How the site is served — the decisive fact

`apps/api/src/app.ts` (lines 59-66) **[V]**:

```ts
// Unknown /api routes → JSON 404 (must come before the SPA fallback).
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

// Serve the built SPA + client-side routing fallback (container only).
const distDir = resolveFrontendDist();
if (distDir) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}
```

`infra/caddy/Caddyfile` **[V]**:

```
# Cloudflare terminates TLS at its edge and carries traffic through a
# Cloudflare Tunnel to this Caddy over localhost:80, preserving the real Host header.
{ auto_https off
  admin off }
:80 { encode zstd gzip
      reverse_proxy {$SITE_UPSTREAM:localhost:3001} }
```

`express.static(distDir)` runs **before** the SPA fallback, and Express's static
middleware serves `index.html` for a directory request. So files emitted at
`dist/docs/settings/appearance/index.html` are served as real static HTML with
**zero changes to Express, Caddy or Cloudflare**, already gzip/zstd encoded at
the edge. The SPA fallback never sees them. **[V]**

**[I]** This makes "prerender markdown to static HTML into `dist/docs/`" the
cheapest possible docs implementation — cheaper than any framework.

### 1.3 The Help button exists and is inert

`apps/desktop/src/renderer/src/shell/TitleBar.tsx:168` **[V]**:

```tsx
<UtilityButton label="Help">
  <HelpGlyph size={20} />
</UtilityButton>
<UtilityButton label="Profile"> … </UtilityButton>
<UtilityButton label="Settings" active={settingsOpen} onClick={onSettings}> … </UtilityButton>
```

`Help` has **no `onClick`**; `Settings` has one. `UtilityButton` already accepts
`onClick?: () => void` and `active?: boolean`, and wraps a `Tip` for the hover
label. The affordance is built, positioned and unwired. **[V]**

`packages/ui/src/shell-icons.tsx:109` **[V]**:
`export const HelpGlyph = remix('help', 'question-fill');` — Remix Icon, per the
project rule.

### 1.4 Contextual "?" tips exist — as tooltips only

`packages/ui/src/settings.tsx` **[V]**:

```tsx
/** A question mark whose tip carries an explanation a label cannot. Used
 *  where the row's name genuinely does not say enough. @category Settings */
export function HelpTip({ text }: { text: string }) {
  return (
    <span className="hs-tipwrap" style={{ …, cursor: 'help', color: 'var(--dim)' }}>
      <HelpGlyph size={13} />
      <Tip style={{ top: 20, left: -8, whiteSpace: 'normal', width: 'max-content', maxWidth: 340 }}
           title={text} />
    </span>
  );
}
```

`HelpTip` takes **only `text`** — no href, no click handler. It is consumed by
`ToggleRow` and `InfoRow` through `help?: string`, documented as *"An explanation
behind a question mark, for the same case."*, rendered as `{help && <HelpTip
text={help} />}`. Live usage, `settings/pages/App.tsx:372` **[V]**:
`help="Stored on this machine, in the platform's session log."`

`docs/archive/DESKTOP.md` makes this canon **[V]**:
> l.35 `…never an explanation — an explanation goes behind a `HelpTip` or nowhere,`
> l.257 `or nothing; anything else that needs saying goes behind `HelpTip`.`

**[I]** So the contextual-help channel is already decided. Adding depth to
`HelpTip` extends a decision; inventing an inline help panel would contradict one.

### 1.5 A stable anchor namespace already exists: `page` + `data-row`

`settings/search.ts` **[V]**:

```ts
export interface SettingsHit {
  /** The `data-row` of the row the hit lands on; `page` for the page itself. */
  id: string; page: string; title: string; sub?: string; keywords?: string;
}
const FIXED: SettingsHit[] = [
  { id: 'launch',    page: 'general',    title: 'Launch at startup', sub: 'Start Hearthscale when you log in' },
  { id: 'minimized', page: 'general',    title: 'Start minimized',   sub: 'Open in the tray without a window' },
  { id: 'updates',   page: 'general',    title: 'Automatic updates', sub: 'Install updates in the background' },
  { id: 'scheme',    page: 'appearance', title: 'Colour scheme', keywords: 'mode theme color' },
  { id: 'colourway', page: 'appearance', title: 'Colourway',     keywords: 'theme color palette accent' },
  { id: 'icons',     page: 'appearance', title: 'Icon set',      keywords: 'icons glyphs marks' },
  …
];
```

`settings/corePages.tsx` **[V]**:

```ts
export const CORE_PAGES = [
  { id: 'general', name: 'General' }, { id: 'appearance', name: 'Appearance' },
  { id: 'keys', name: 'Keybindings' }, { id: 'providers', name: 'Providers' },
  { id: 'connectors', name: 'Connectors' }, { id: 'permissions', name: 'Permissions' },
  { id: 'schedules', name: 'Schedules' },
];
// "an app's page is `p-<app id>` and takes the app's name"
```

`ToggleRow`/`InfoRow` render `data-row={id}` on the DOM node. **[V]**
**The deep-link identifier already exists**: the pair `(page, row)`, e.g.
`('appearance', 'colourway')`. Mapping it to a URL is naming, not design. **[I]**

### 1.6 The plumbing is in place

- `apps/desktop/src/preload/index.ts:92` **[V]**:
  `openExternal: (url) => ipcRenderer.invoke('hs:open-external', url)`
  handled at `main/index.ts:312` → `shell.openExternal(url)`; typed in
  `renderer/src/env.d.ts:41`; already used in `RightPanel.tsx:913` and `:1007`.
- `Shell.tsx:776` mounts `<TitleBar settingsOpen={settings !== null}
  onSettings={…} />`, and `settings.page` is in scope at that call site (it is
  passed to `SettingsNav` two lines below). **Context-aware Help is one extra
  prop.** **[V]**
- `shell/keybindings.ts` **[V]** defines five commands — `sidebar.toggle
  Control+B`, `panel.toggle Control+.`, `tab.new Control+T`, `files.open
  Control+P`, `settings.open Control+,`. **No help command; `Shift+/` is free**,
  and `Slash: '/'` is already in the `PUNCTUATION` map, so `Shift+/` is a legal
  canonical combination. **[V]**
- Electron **43.4.0**, `electron-vite` 5 **[V]** (`apps/desktop/package.json`).

### 1.7 Markdown tooling is *already in the tree*

`apps/desktop/package.json` direct dependencies **[V]**:
`"react-markdown": "^10.1.0"`, `"remark-gfm": "^4.0.1"`.

`pnpm-lock.yaml` already resolves the whole unified pipeline **[V]**:
`unified@11.0.5`, `remark-parse@11.0.0`, `remark-rehype@11.1.2`,
`remark-stringify@11.0.0`, `mdast-util-to-hast@13.2.1`,
`mdast-util-from-markdown@2.0.3`, `hast-util-to-jsx-runtime@2.3.6`,
`mdast-util-gfm@3.1.0`, plus the whole `mdast-util-mdx-*` family.

**[I]** This matters twice. (a) A markdown→HTML build step needs only
`rehype-stringify` and `rehype-slug` added — everything upstream is already
resolved, which satisfies the project rule *"Reach for the dependencies already
in the project before adding or writing your own."* (b) An **offline in-app help
viewer is nearly free**: `react-markdown` v10 (MIT, "secure by default — no
`dangerouslySetInnerHTML` or XSS attacks" **[V]**) can render the same markdown
files inside the renderer with the `components` prop mapped to `@hearthscale/ui`.

### 1.8 Where docs would live

`docs/` holds exactly `DESKTOP.md`, `PLATFORM.md`, `SOMEDAY.md` **[V]**, and
`CLAUDE.md` states *"Nothing else in `docs/` exists."* Those are internal plans.
User docs need a separate home — `apps/landing/docs/**/*.md` keeps them out of
the canon directory and inside the app that ships them. **[I]**

---

## 2. T3 Code's marketing site: **it has no docs at all**

`C:\Users\Bebob\AppData\Local\t3code-src\apps\marketing` **[V]**:

```json
{ "name": "@t3tools/marketing", "type": "module",
  "scripts": { "dev": "astro dev", "build": "astro build", "typecheck": "astro check" },
  "dependencies": { "@t3tools/shared": "workspace:*", "astro": "^7.0.3" },
  "devDependencies": { "@astrojs/check": "^0.9.7", "@vercel/config": "^0.3.0",
                       "typescript": "catalog:" } }
```

`astro.config.mjs` is bare — **no Starlight, no `@astrojs/mdx`, no content
collections, no integrations**:

```js
import { defineConfig } from "astro/config";
export default defineConfig({ server: { port: Number(process.env.PORT ?? 4173) } });
```

The complete page list **[V]**:

```
src/pages/index.astro   download.astro   legal.astro
privacy-policy.astro    security-policy.astro   terms-of-service.astro
src/pages/schema/t3.json.ts
```

Support files: `src/components/LegalPage.astro`, `src/layouts/Layout.astro`,
`src/lib/{releases,site,tweets}.ts`. Grepping `src` for "docs" hits one file
(`privacy-policy.astro`). **[V]**

**Read [I]:** a comparable indie desktop tool launched with *legal pages, a
download page and no user documentation*. The competitive bar is low. But
Hearthscale is harder to explain than a code editor — models, permissions,
connectors, a local daemon, a browser surface — so docs are a differentiator
rather than table stakes. Note also that T3's site is Astro-on-Vercel while
Hearthscale's is a Vite SPA in its own Express container behind Caddy behind a
Cloudflare Tunnel; they are **not** interchangeable hosting references.

---

## 3. The markdown docs frameworks

The fit test for Hearthscale: *does it add a second framework and a second
design system to a monorepo whose UI canon is `packages/ui`?*

| | Base | Adds here | Search | Versioning | Licence |
|---|---|---|---|---|---|
| **Astro Starlight** | Astro | a whole second framework, new app, new theme | **Pagefind, built in** | plugin `starlight-versions` | MIT |
| **Docusaurus** | React + own bundler | React under a different bundler & theme system | Algolia (hosted) by default | **first-class** | MIT |
| **Fumadocs** | **Next.js** | a third React meta-framework | built in | folder conventions | MIT |
| **VitePress** | Vite + **Vue** | Vue on top of React | built in (MiniSearch) | none | MIT |
| **Mintlify** | hosted SaaS | a vendor + subscription | hosted, AI | hosted | proprietary |

### 3.1 Astro Starlight
Astro's official docs theme: file-tree sidebar, ToC, prev/next, dark mode, i18n,
edit links, last-updated. **Search is Pagefind, on by default [V]**:
> "By default, Starlight sites include full-text search powered by Pagefind,
> which is a fast and low-bandwidth search tool for static sites."

Per-page opt-out is frontmatter `pagefind: false`; the Algolia alternative is the
`@astrojs/starlight-docsearch` plugin; a self-hostable Typesense option exists. **[V]**
Content is `.md`/`.mdx` under `src/content/docs/`, and **the file path is the URL
path** — `src/content/docs/settings/appearance.md` → `/settings/appearance/`,
overridable with a `slug` frontmatter key. **[V]**
Versioning is **not** built in; `starlight-versions` (github.com/HiDeoo/starlight-versions,
**MIT © HiDeoo**) adds it, and its own docs say it *"is an opinionated plugin that
is still in early development, and you should expect frequent updates and
changes"*. **[V]**
Cost here: a new `apps/docs`, a second Tailwind/Starlight theme implementation of
the brand, a second build, a second thing a designer must keep in sync with
`.design-sync/`. **[I]**

### 3.2 Docusaurus — the versioning answer, the heaviest package
Versioning is the headline **[V]**: `npm run docusaurus docs:version 1.1.0` copies
`docs/` into `versioned_docs/version-1.1.0/`, writes
`versioned_sidebars/version-1.1.0-sidebars.json`, appends to `versions.json`, and
produces `/docs/1.0.0/hello` (old), `/docs/hello` (latest), `/docs/next/hello`
(unreleased). Its own docs warn **[V]**:
> "Think about it before starting to version your documentation — it can become
> difficult for contributors to help improve it!"
> "Most of the time, you don't need versioning as it will just increase your
> build time, and introduce complexity to your codebase."
> "Versioning is best suited for websites with high-traffic and rapid changes…
> If your documentation rarely changes, don't add versioning."

Search defaults to **Algolia DocSearch**, a hosted index that sees every query —
exactly the third-party surface a privacy-positioned product should avoid; the
local alternative is the community `@easyops-cn/docusaurus-search-local`. **[V]**

### 3.3 Fumadocs — right philosophy, wrong base
Built for docs living *inside* a larger app rather than as a standalone site,
which is philosophically what "docs in the landing app" means — but it is
**Next.js-first**, so adopting it means adding Next.js to a Vite repo. **[V]/[I]**

### 3.4 VitePress — closest tooling, wrong UI runtime
Vite-native, so config idioms match `apps/landing`; fastest dev loop; powers the
Vue/Vite/Vitest docs. Local search is built in **[V]**: `search: { provider:
'local' }`, "built-in fuzzy full-text search powered by MiniSearch"; the Algolia
option needs `appId`, `apiKey`, `indexName`.
**But the theme and component model are Vue.** No `@hearthscale/ui` reuse; the
brand would be reimplemented in Vue. Shared Vite ≠ shared components. **[I]**

### 3.5 Mintlify — rejected on principle **[I]**
Hosted SaaS, per-seat pricing, its own analytics, cannot be vendored. Pointing
the Help button of a "your data stays on your machine" product at a SaaS docs
host is an own goal, and it adds a recurring cost in the area `CLAUDE.md` marks
as open ("Pricing and legal are the open areas").

---

## 4. Search: Pagefind

**What [V]** (pagefind.app): *"Pagefind is a fully static search library that aims
to perform well on large sites, while using as little of your users' bandwidth as
possible, and without hosting any infrastructure."*

**How [V]:** it runs *after* the site build over the **output directory of static
HTML**. *"After indexing, Pagefind adds a static search bundle to your built
files, which exposes a JavaScript search API that can be used anywhere on your
site."*

**Size [V]:** *"Pagefind's search index is split into chunks, so that searching in
the browser only ever needs to load a small subset… Pagefind can run a full-text
search on a 10,000 page site with a total network payload under 300kB, including
the Pagefind library itself. For most sites, this will be closer to 100kB."*

**Licence/versions [V]:** `pagefind` on npm is **MIT**, current **1.5.2**. The
package *"houses a wrapper for running the precompiled Pagefind binary, and also
serves as a NodeJS indexing library that can be integrated into existing tools."*
`@pagefind/default-ui` is the prebuilt UI. **1.5.0** introduced the **Component
UI**, *"which replaces the Default UI (`pagefind-ui.js` / `PagefindUI`). It
includes a search modal, better accessibility and customization."*

**Indexing attributes [V]:**

```html
<main data-pagefind-body>          <!-- narrows indexing from <body> to this subtree -->
  <h1>Colour scheme</h1>
  <img src="/x.png" alt="…" data-pagefind-index-attrs="alt" />
  <p data-pagefind-meta="category">Settings</p>
</main>
<aside data-pagefind-ignore>…</aside>   <!-- excluded; ="all" skips metadata too -->
```
If no page has `data-pagefind-body`, *"Pagefind starts indexing from your `<body>`
element"* and everything is indexed. **[V]**

**The JS API [V]:**

```js
const pagefind = await import("/pagefind/pagefind.js");
pagefind.init();
const search = await pagefind.search("static");
const one    = await search.results[0].data();
```

`one` is exactly:

```js
{
  "url": "/url-of-the-page/",
  "excerpt": "A small snippet of the <mark>static</mark> content, from the &lt;body&gt;",
  "plain_excerpt": "A small snippet of the static content, from the &lt;body&gt;",
  "meta": { "title": "The title from the first h1 element on the page", "image": "/weka.png" },
  "sub_results": [
    { "title": "Inner text of some heading",
      "url": "/url-of-the-page/#id-of-the-h2",
      "excerpt": "A snippet of the <mark>static</mark> content",
      "plain_excerpt": "A snippet of the static content" }
  ]
}
```

**`sub_results` returns per-anchor hits with the fragment already attached.** **[V]**
That is precisely the granularity the settings deep-link scheme needs, and it
means an in-app Help search could return `/docs/settings/appearance/#colourway`
directly.

**Build wiring [I]:**

```jsonc
"build": "tsc --noEmit && vite build && node scripts/build-docs.mjs && pagefind --site dist --glob \"docs/**/*.html\""
```

**The hard constraint [V]:** Pagefind indexes *built HTML files*. A pure CSR SPA
emits one `index.html` with an empty `<div id="root">`, so Pagefind would index
nothing. **Prerendering is a prerequisite.** This single fact forces the
"static HTML per docs page" decision.

**Privacy [I]:** the index is static files; queries never leave the browser;
there is no server to log. It is the only search option consistent with the
product's pitch.

---

## 5. Getting markdown into `apps/landing` — three routes

### Route A — build-time markdown → static HTML (recommended) **[I]**

A ~120-line `apps/landing/scripts/build-docs.mjs` run after `vite build`:

1. Glob `docs/**/*.md` under the app root.
2. Parse frontmatter and render through the **unified pipeline already in the
   lockfile**: `unified` → `remark-parse` → `remark-gfm` → `remark-frontmatter`
   → `remark-rehype` → `rehype-slug` → `rehype-autolink-headings` →
   `rehype-stringify`. Everything left of `rehype-slug` is already resolved
   (§1.7); only `rehype-stringify`, `rehype-slug`, `rehype-autolink-headings`
   and `remark-frontmatter` are new, all MIT, all from the same maintainer set
   as `react-markdown`, which is already a direct dependency. **[V] on lockfile
   presence, [I] on the pipeline shape.**
   `rehype-slug` wraps `github-slugger`, i.e. the same slug algorithm GitHub
   uses for headings, so `## Colour scheme` → `id="colour-scheme"` matches what
   a writer expects. **[I]** — direct licence verification of `github-slugger`
   failed (npm returned HTTP 403); it is an ISC/MIT-family permissive package
   and should be confirmed at implementation time.
3. Wrap each in one HTML template that reuses the built site CSS and the same
   header markup, with `<main data-pagefind-body>` and
   `<nav data-pagefind-ignore>`.
4. Write `dist/docs/<section>/<page>/index.html`, plus `dist/docs/index.html`
   and `dist/sitemap.xml`.
5. Run Pagefind over `dist`.

**Why it wins here [I]:** `express.static` already serves it (§1.2); no route
table change; **no React on docs pages at all**, so they render with no JS beyond
the Pagefind bundle and survive an SPA JS failure; and the same static tree can
later be copied into the Electron installer for offline help unchanged (§8).
Cost: hand-rolled sidebar, prev/next and ToC — perhaps 150 lines of the template.

### Route B — MDX inside the SPA, then prerender **[V]**

`@mdx-js/rollup` compiles MDX with Rollup **and Vite**; it is **ESM-only**, so it
must be imported asynchronously in `vite.config.ts`:

```ts
export default defineConfig(async () => ({
  plugins: [
    (await import('@mdx-js/rollup')).default({
      remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter],
    }),
    react(), tailwindcss(),
  ],
}));
```

Frontmatter needs **both** `remark-frontmatter` and `remark-mdx-frontmatter`;
the export name is `frontmatter`. Page discovery via Vite glob:

```ts
const pages = import.meta.glob('./docs/**/*.mdx', { eager: true });
// './docs/settings/appearance.mdx' → { default: Component, frontmatter: {…} }
```

Prerendering is then still required, via either:
- **`vite-react-ssg`** (MIT) — `getStaticPaths()` for dynamic routes, build-time
  `loader` execution. Its README now says **[V]**: *"React Router v7 now has
  built-in SSG support, and if you are using React Router v7, the official
  recommendation is to use its official SSG capabilities… vite-react-ssg will
  continue to maintain SSG functionality for React Router v6 users."*
- **React Router v7 framework-mode `prerender`** — the blessed path on
  `react-router-dom@7.18`, but framework mode is a different app shape from the
  current `createBrowserRouter` in `main.tsx`, so it converts the whole landing
  app, not just docs. **[V]/[I]**

**[I]** Route B buys live `@hearthscale/ui` demos inside docs pages (real
colourway swatches, a real ToggleRow) at the cost of restructuring the app. Only
worth it if the docs must show live product UI.

### Route C — a separate `apps/docs` on Starlight
Everything free out of the box, but a second framework, a second brand
implementation, a second deploy. The "simplest wins" rule argues against it. **[I]**
The mitigation: **Route A's markdown files port to Starlight unchanged** —
which is the real reason to keep them as plain markdown with frontmatter.

---

## 6. Versioning

**[I] Skip it.** The client auto-updates — `search.ts` carries
`{ id: 'updates', page: 'general', title: 'Automatic updates', sub: 'Install
updates in the background' }` **[V]** — so essentially every reader is current.
Docusaurus's own guidance ("Most of the time, you don't need versioning as it
will just increase your build time, and introduce complexity" **[V]**) applies
directly. Versioning would also fragment the deep-link contract
(`/docs/1.2/settings/appearance#colourway` vs `/docs/settings/appearance#colourway`)
and shipped clients cannot be told which prefix to use.

The version problem that *is* real: **an old client linking into docs that
describe a newer UI.** Cheap fix in §7.4.

---

## 7. Deep linking: how other apps do it, and the contract for Hearthscale

### 7.1 Obsidian — the closest analogue **[V]**
Help lives at `https://obsidian.md/help/`; source is the public repo
`github.com/obsidianmd/obsidian-help`: *"This repository contains the source for
the Obsidian Help docs, along with the translations for each supported language."*
It is **plain markdown published with Obsidian Publish** — no Docusaurus, no
Starlight; the product renders its own docs.
The URL contract is worth copying verbatim: *"Every page uses the same
`permalink` value across locales. This permalink functions as a unique ID and
path for cross-locale access to the same content."* and *"All pages from the
English locale should exist 1:1 on all other locales to ensure all permalinks
work across locales."* So `obsidian.md/help/resources` ↔ `obsidian.md/fr/help/resources`:
**the stable id is the permalink, not the filename or the title.**
Developer docs are a **separate property**, `docs.obsidian.md`.
Obsidian separately defines an `obsidian://` URI scheme for deep-linking *into*
the app (`help.obsidian.md/Extending+Obsidian/Obsidian+URI`) — the inverse
direction, and the pattern Hearthscale will eventually want as `hearthscale://`.

### 7.2 Raycast — split manual and API docs **[V]**
`manual.raycast.com` is the user manual, *"comprehensive documentation from first
launch to pro-level workflows for Mac, Windows, and iOS"*, with one short slug
per feature (`manual.raycast.com/ai`). `developers.raycast.com` is the separate
extension/API site. **[I]** The lesson is the shape: short per-feature slugs mean
a command in the app can open its own section without guessing a fragment.

### 7.3 Linear — a `?` help surface, not a hyperlink **[V]**
Pressing **`?`** brings up the help window; **`Shift+?`** opens the help centre;
there is a **"Help & Feedback" section at the bottom of the sidebar** leading to
keyboard shortcuts. Linear redesigned the shortcuts screen to be **searchable**.
**[I]** The generalisable rule: the Help button is a small menu whose first item
is search — not a raw link to an index page.

### 7.4 The contract for Hearthscale **[I]**

```
https://hearthscale.com/docs/                            index
https://hearthscale.com/docs/<section>/                  section index
https://hearthscale.com/docs/<section>/<page>/           page
https://hearthscale.com/docs/<section>/<page>/#<anchor>  a row or heading
```

Rules: lowercase, hyphenated, **trailing slash** (so `express.static` resolves
`index.html` with no rewrite), **no version segment**, slug frozen at publish
(renames get a redirect, never a break). Two reserved query params, neither
identifying: `?from=<surface>` for provenance and `?v=<client-version>`.

**Anchors must come from the row id, not the heading text.** Write them
explicitly in markdown so a copy edit to a label cannot break a shipped link:

```md
## Colour scheme {#scheme}
## Colourway {#colourway}
```

Mapping (ids **[V]**, mapping **[I]**):

| client `(page, data-row)` | docs URL |
|---|---|
| `general` / — | `/docs/settings/general/` |
| `general` / `launch` | `/docs/settings/general/#launch` |
| `general` / `updates` | `/docs/settings/general/#updates` |
| `appearance` / `scheme` | `/docs/settings/appearance/#scheme` |
| `appearance` / `colourway` | `/docs/settings/appearance/#colourway` |
| `appearance` / `icons` | `/docs/settings/appearance/#icons` |
| `keys` / — | `/docs/settings/keybindings/` |
| `providers` / — | `/docs/settings/providers/` |
| `connectors` / — | `/docs/settings/connectors/` |
| `permissions` / — | `/docs/settings/permissions/` |
| `schedules` / — | `/docs/settings/schedules/` |
| `p-<appId>` / — | `/docs/apps/<appId>/` |

**One module owns it.** No fallback — the project forbids "an invented default
hiding a missing input", so an unmapped page is a build-time error, not a silent
redirect to the index:

```ts
export const DOCS_BASE = 'https://hearthscale.com/docs';

const SETTINGS_DOCS: Record<string, { path: string; rows?: Record<string, string> }> = {
  general:     { path: 'settings/general',     rows: { launch: 'launch', minimized: 'minimized', updates: 'updates' } },
  appearance:  { path: 'settings/appearance',  rows: { scheme: 'scheme', colourway: 'colourway', icons: 'icons' } },
  keys:        { path: 'settings/keybindings' },
  providers:   { path: 'settings/providers' },
  connectors:  { path: 'settings/connectors' },
  permissions: { path: 'settings/permissions' },
  schedules:   { path: 'settings/schedules' },
};

export function docsUrl(page: string, row?: string): string {
  const entry = SETTINGS_DOCS[page];
  if (!entry) throw new Error(`no docs page for settings page ${page}`);
  const anchor = row && entry.rows?.[row] ? `#${entry.rows[row]}` : '';
  return `${DOCS_BASE}/${entry.path}/${anchor}`;
}
```

Because both sides are one repo, a build script can assert every `docsUrl`
target exists in `dist/docs` — that is the whole guarantee, no runtime 404
handling required. **[I]**

**The stale-client banner [I]:** append `?v=${appVersion}` to every link the
client opens. The docs page compares it with a `latest-version.json` the build
emits and shows one line if the client lags by more than a minor: *"You are on
1.2. These docs describe 1.4."* One banner instead of a versioning system.

### 7.5 Wiring the Help button **[I]**

Simplest, ships today — one line at `TitleBar.tsx:168`:

```tsx
<UtilityButton label="Help" onClick={() => void window.hearthscale.openExternal(helpUrl)}>
```

with `helpUrl` computed in `Shell.tsx:776` from `settings?.page` (already in
scope, §1.6): settings open → that page's docs; otherwise `/docs/`.

Better, once there are enough pages that "open the index" is a poor answer:
a popover under the button with (1) a Pagefind-backed search field, (2)
Documentation, (3) Keyboard shortcuts — which just opens the existing
Keybindings settings page — (4) Report a problem. Add a `help.open` command to
`COMMANDS` with default `Shift+/`; the combination is free and legal in the
existing canonical format (§1.6). **Edge case:** `?` must not fire while focus
is in the composer or any text input — Linear scopes it the same way.

### 7.6 Contextual "?" tips: extend `HelpTip` **[I]**

```tsx
export function HelpTip({ text, docs }: { text: string; docs?: string }) { … }
```

Rules that stop it becoming clutter:

1. **`text` stays mandatory.** The tooltip must answer the question on its own;
   the link is depth, not the answer. This preserves the `DESKTOP.md` rule that
   an explanation goes *behind a `HelpTip` or nowhere*.
2. Clicking the glyph calls `openExternal(docs)`. Cursor becomes `pointer` only
   when `docs` is set — it is `cursor: 'help'` today.
3. **`docs` is usually absent.** A `?` on every row is noise. Budget roughly
   eight rows, the ones covering a concept a user can get *wrong*: permission
   grants, connector trust, provider keys, model choice, schedules, sandbox home
   root.
4. **No new icon.** `HelpGlyph size={13}` is already the vocabulary.
5. Better still: since `ToggleRow` already has `data-row={id}` and the settings
   page id is available, `HelpTip` can compute `docsUrl(page, id)` itself from
   context and the caller passes only an opt-in flag. That removes a whole class
   of copy-paste mistakes.

---

## 8. Offline help versus web

**The tension [I]:** a Help button that needs the internet contradicts a
local-first pitch — and a likely reason to press Help is *that something will
not connect*.

Options, cheapest first **[I]**:

1. **Web only.** `openExternal(DOCS_BASE)`. Zero cost; offline it shows a browser
   error page the app does not control.
2. **Web with a bundled offline fallback page.** One HTML file in the installer —
   "You are offline. The full documentation is at hearthscale.com/docs. Here are
   the ten things people ask most." — opened in a `BrowserWindow` when the
   reachability check fails. Covers the case that matters, for one file.
3. **Full offline mirror.** Copy the same `dist/docs` tree into
   `process.resourcesPath` and serve it from a custom protocol, Help preferring
   the local copy with a "read the latest online" link. Cost: ~1-3 MB per
   installer for ~30 pages (more with generous screenshots), a client rebuild
   whenever docs change, and version skew returns. **Route A's plain static tree
   is the only option that can be reused here unchanged** — an SPA cannot be.
4. **Downloaded mirror**, fetched and cached after first run. Adds a fetcher, a
   cache dir and an update policy. Not worth it at launch.

**Electron mechanics [V]/[I]** (Electron 43.4.0 in this repo):

```ts
ipcMain.handle('hs:open-docs', async (_e, url: string) => {
  if (await reachable(DOCS_ORIGIN)) return shell.openExternal(url);
  const win = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true } });
  await win.loadFile(path.join(process.resourcesPath, 'docs-offline', 'index.html'));
});
```

`net.isOnline()` / `net.online` are **not deprecated** and are the documented
main-process check, but Electron's own docs are explicit that they have *"the
same reliability characteristics as `navigator.onLine`"* — the recommendation is
to *"treat with care situations of getting false positives, since we cannot
always assume that a true value means Electron can access the Internet"*. **[V]**
So `reachable()` should be a short `fetch` HEAD with a ~3 s timeout against the
docs origin, not a bare `net.isOnline()`. **[I]**

**[I]** Ship (2) at launch. Revisit (3) only if feedback says people read docs
offline — and note that (3) is nearly free if the offline viewer renders the raw
markdown with `react-markdown@10`, already a direct dependency (§1.7).

---

## 9. Hosting, analytics-free

**[V]** The site is already served by an Express container behind Caddy behind a
Cloudflare Tunnel, with `encode zstd gzip` configured. Emitting `dist/docs/**`
into the existing build means the docs are hosted by infrastructure that already
exists, on the same origin: **no new host, no DNS record, no certificate, no
vendor.**

| | `hearthscale.com/docs/…` | `docs.hearthscale.com/…` |
|---|---|---|
| Infrastructure | none new | new tunnel route / host / DNS |
| SEO | inherits apex authority | starts cold |
| Origin | shares the origin with `better-auth` | isolated |
| Framework freedom | must fit the landing build | free to be Astro/Starlight |

**[I]** Same-origin `/docs/` wins unless the framework choice forces a separate app.

**Analytics [I]:** the honest position is **none** — no Google Analytics, no
Plausible, no Algolia (which sees every query). Pagefind needs no server, so
there is nothing to log. If aggregate signal is wanted later, Cloudflare already
sits in front and gives request counts with no client beacon, and Caddy's access
log with IPs stripped is the next least invasive step.
If docs ever become a separate app: **Cloudflare Pages** is the natural pick
(free tier, no analytics unless enabled, same vendor already in the path);
GitHub Pages is free but a second origin; Netlify's analytics is paid and opt-in.

---

## 10. Minimum content set for launch **[I]**

Derived from the settings pages and shell surfaces that exist **[V]** — about
17 pages:

```
/docs/                              What Hearthscale is; how the pieces fit
/docs/install/                      Windows / macOS / Linux, first run
/docs/install/requirements/         RAM, disk, GPU; what runs on what
/docs/getting-started/first-chat/   Pick a model, ask a question
/docs/concepts/local-vs-remote/     hearthd, hearthp, the browser surface
/docs/models/                       Downloading, storage, switching
/docs/apps/                         What an app is; the catalogue
/docs/connectors/                   What a connector is; trust and scopes
/docs/settings/{general,appearance,keybindings,providers,connectors,permissions,schedules}/
/docs/troubleshooting/              The client cannot reach the daemon, etc.
/docs/privacy/                      What leaves the machine, and when
```

`/docs/privacy/` is the highest-leverage page and should be written **first**: it
is what converts sceptics, and it is what the Help button should surface from the
Permissions settings page.

---

## Recommendation for Hearthscale

- **Keep docs as markdown inside `apps/landing` and render them to static HTML in
  a post-build script.** Sources at `apps/landing/docs/**/*.md`, output at
  `dist/docs/<section>/<page>/index.html`. `express.static(distDir)` in
  `apps/api/src/app.ts` already serves that tree ahead of the SPA fallback, so
  nothing in Express, Caddy or Cloudflare changes. Use the unified pipeline whose
  core (`unified@11`, `remark-parse@11`, `remark-rehype@11.1`, `remark-gfm@4`) is
  **already in `pnpm-lock.yaml`** via `react-markdown`; only `rehype-stringify`,
  `rehype-slug`, `rehype-autolink-headings` and `remark-frontmatter` are new, all
  MIT. No new framework, no second design system — the option "simplest wins"
  points at.
- **Add Pagefind (MIT, 1.5.2) as one more build step**: `pagefind --site dist
  --glob "docs/**/*.html"`, with `data-pagefind-body` on the article and
  `data-pagefind-ignore` on the sidebar. ~100 kB on the wire, no server, no query
  logging, and its `sub_results` already return `…/#anchor` URLs. It needs the
  static HTML the step above produces — that dependency is why prerendering is
  not optional.
- **Freeze the URL scheme before the client ships**:
  `https://hearthscale.com/docs/<section>/<page>/#<anchor>` — lowercase,
  hyphenated, trailing slash, **no version segment**, anchors written explicitly
  in the markdown (`## Colour scheme {#scheme}`) so the anchor is the settings
  **row id**, never the heading text. Own it in one `docsUrl(page, row)` that
  **throws** on an unknown page, and add a build check that every target exists
  in `dist/docs`. Also change `main.tsx`'s `path: '*'` catch-all: a bad docs URL
  must 404, not redirect to the hero.
- **Wire the Help button that already exists.** `TitleBar.tsx:168` has
  `<UtilityButton label="Help">` with no handler and `UtilityButton` already
  accepts `onClick`; `Shell.tsx:776` has `settings.page` in scope. One prop plus
  one line through the existing `openExternal` pipe
  (`apps/desktop/src/preload/index.ts:92`) gives a **context-aware** Help button
  on day one. Plan the Linear-style popover (search / docs / shortcuts / report)
  as the second step, with a `help.open` command bound to the free `Shift+/`.
- **Extend `HelpTip` with an optional `docs` target instead of inventing a new
  affordance.** Keep `text` mandatory so the tooltip still answers on hover; put
  the link on about eight rows only — permissions, connector trust, provider
  keys, model choice, schedules — and let it derive the anchor from the existing
  `data-row` id rather than hand-writing URLs.
- **Skip docs versioning; ship an offline fallback page instead.** The client
  auto-updates, and Docusaurus's own docs warn versioning mostly adds build time
  and complexity. Spend that effort on one bundled "you are offline" page opened
  when a 3-second reachability probe fails (`net.isOnline()` alone gives false
  positives), plus a `?v=<client-version>` banner for the rare stale client.
  Revisit Starlight only if the docs outgrow a hand-rolled sidebar — the same
  markdown files port to it unchanged, which is the real reason to keep them
  plain.

## Open questions

- **Domain shape:** `hearthscale.com/docs/` (no new infrastructure, shares the
  origin with `better-auth`) or `docs.hearthscale.com` (isolated, free to become
  a separate Astro app later)? The URL is baked into shipped clients and cannot
  be changed cheaply afterwards, so this must be decided before the first release.
- **One docs site or two?** Obsidian and Raycast both split user help from
  developer docs (`obsidian.md/help` vs `docs.obsidian.md`; `manual.raycast.com`
  vs `developers.raycast.com`). Hearthscale has `packages/app-sdk` with a
  published schema id `https://hearthscale.com/app.schema.json`, which implies a
  developer audience eventually — does that get its own property?
- **Is the docs source public?** Obsidian publishes `obsidian-help` on GitHub and
  takes community fixes and translations, which is a real support lever for a
  solo developer — but it exposes the writing process, invites issues, and the
  repo is currently a private greenfield branch.
- **Any language other than English at launch?** This changes the URL scheme
  (Obsidian's `/help/x` vs `/fr/help/x` permalink rule) and is far cheaper to
  build in now than to retrofit into deep links already shipped in clients.
- **How much product behaviour may be documented publicly before launch?**
  `/docs/privacy/` describes permissions, sandboxing and what leaves the machine
  — it overlaps the legal area `CLAUDE.md` marks as open and not to be assumed.
- **Does the Help surface offer "Report a problem" at launch, and where does it
  point** — email (`simon@hearthscale.com` appears on the landing page), a public
  issue tracker, or nothing? A help menu with no support route is a common launch
  complaint, but a public tracker is a support commitment.

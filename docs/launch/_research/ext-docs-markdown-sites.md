# Markdown documentation sites — research digest

Research for the Hearthscale launch plan. Date: 2026-09-05.
**[V]** = verified against the repo or a quoted source. **[I]** = my inference.

This digest continues [`ext-docs-help.md`](ext-docs-help.md) and does not repeat
it. Routes A/B/C, the framework comparison (Starlight, Docusaurus, Fumadocs,
VitePress, Mintlify), Pagefind, versioning, the offline question and the
deep-link contract are settled there. What follows is only the layer that digest
does not cover: **a page that is also fetchable as raw markdown**, and the
`/llms.txt` pair that goes with it.

---

## 0. The decision this digest serves

Decided **2026-09-05**: documentation pages **prerender to static HTML**, and
**every page must also be downloadable as raw markdown so agents can parse it** —
*"LM Studio docs pages are like this, i want the same"*.

Two consequences, before any research.

1. The first half answers `OPEN-QUESTIONS.md` **Q91** in the direction
   `11-documentation.md` D-1 recommends: prerendered, not a client route inside
   the SPA. Slice 11-2 is no longer `[needs Simon]` on that ground. **[V]** on
   the question text (`OPEN-QUESTIONS.md:1507-1522`), **[I]** on the
   consequence.
2. The second half is **new**. No plan in `docs/launch/` mentions a markdown
   twin, `llms.txt`, or an agent reading the documentation. D-1 emits
   `dist/docs/<path>/index.html` and nothing else; its `<head>` block ends
   *"There is no script tag of any kind."* (`11-documentation.md:354-537`)
   **[V]**. So this is an addition to D-1, not a correction of it.

---

## 1. How `lmstudio.ai/docs` actually does it

Everything in this section is `curl` against the live site on 2026-09-05.

### 1.1 The stack: Fumadocs on Next.js, prerendered **[V]**

```
GET https://lmstudio.ai/docs/app
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
x-nextjs-cache: HIT
x-nextjs-prerender: 1
x-nextjs-stale-time: 300
Server: cloudflare
```

`x-nextjs-prerender: 1` is the header Next.js sets on a statically generated
page. Grepping the served HTML for framework markers returns `fumadocs` twice,
`__next` 25 times and `_next/static` 44 times, and the sidebar payload embeds
the source file paths verbatim — `0_app/1_basics/download-model.md`,
`0_bionic/0_root/index.mdx`, `0_app/6_user-interface/themes.md`.

### 1.2 Every page has a `.md` twin at the same path **[V]**

```
GET /docs/app.md                        200  text/markdown; charset=utf-8
GET /docs/app/basics/download-model.md  200  text/markdown; charset=utf-8
GET /docs/app                           200  text/html; charset=utf-8
```

The URL rule is *"the page URL plus `.md`"*. LM Studio's page URLs carry **no
trailing slash**, so the extension appends cleanly. That detail decides
Hearthscale's spelling — §4.4.

### 1.3 A missing `.md` is a real 404, in plain text **[V]**

```
GET /docs/definitely-not-a-page.md  404  text/plain;charset=UTF-8   body: "Not Found"
GET /docs/definitely-not-a-page     404  text/html; charset=utf-8   (the site's 404 page)
```

No redirect to the index in either shape.

### 1.4 `/llms.txt` and `/llms-full.txt` both exist **[V]**

```
GET /llms.txt       200  text/plain                  Content-Length: 240,265
GET /llms-full.txt  200  text/plain; charset=utf-8   567,774 bytes measured
```

Neither is an index of links. `/llms.txt` opens `# app` / `# About LM Studio`
and continues into the body of the app documentation; `/llms-full.txt` opens
with the release notes for 0.4.1 and concatenates everything, sections separated
by `***`. So LM Studio ships **two concatenations of different scope**, not the
index-plus-corpus pair the specification describes (§2.1). **[V]** on the bytes,
**[I]** on the reading.

### 1.5 The page draws a "Copy Markdown" button **[V]**

The served HTML for `/docs/app/basics/download-model` contains
`…>Copy Markdown</button>` beside a second `<button aria-haspopup="dialog">Open`
with a chevron — Fumadocs' `LLMCopyButton` and `ViewOptions` pair. Both are
React controls: **they need JavaScript**, and the page ships plenty of it.

### 1.6 What LM Studio gets wrong, and must not be copied **[V]**

`/docs/app/basics/download-model.md` is 37 lines. Its headings look like this:

```
Searching for models [#searching-for-models]

Which download option to choose? [#which-download-option-to-choose]

Changing the models directory [#changing-the-models-directory]
```

**The `#` markers are gone.** An agent parsing that file cannot tell a heading
from a paragraph except by the trailing anchor, and the trailing anchor is
applied to things that are not headings — the same file turns a "Pro tip"
sentence into
`Pro tip: you can jump to the Discover tab … [#pro-tip-you-can-jump-to-the-discover-tab-from-anywhere-by-pressing---2-on-mac-or-ctrl--2-on-windows--linux]`.
`/docs/app.md` additionally serves unrendered MDX:
`<Cards><Card title="Bionic" … icon="getDocsSectionIcon(&#x22;bionic&#x22;)" />`,
including an unevaluated function call inside an attribute.

**[I]** The artefact is a re-serialisation of an MDX syntax tree that has lost
information the source had. What is worth copying from LM Studio is the **URL
contract** — page, page + `.md`, `/llms.txt`, `/llms-full.txt`, a plain-text 404.
What is not worth copying is the renderer. Hearthscale's sources are plain
markdown with front matter (`11-documentation.md` D-1), so its twin can be the
source itself and cannot suffer this class of defect at all.

### 1.7 The repository **[V]**

`github.com/lmstudio-ai/docs` — *"LM Studio App and Developer Docs"*, content
served at `lmstudio.ai/docs`. Its conventions: folders under `docs/` are
sections, files inside them are articles, folders nest into sub-sections,
`0_root` holds the root-level articles, a numeric prefix orders sections
(`1_api`, `2_guides`), an `index` field in the front matter orders articles
within one (`index: -1` means last), an optional `sidebar_title` overrides the
displayed name, `index.md` is the section landing page served at
`/docs/<section>/`, and anything starting with `_` is ignored. The README
documents custom components (multi-language snippets, `HStack`, `lms_params`)
and says nothing about `.md` URLs, `llms.txt` or the copy button — **the
markdown twin is a property of their site build, not of their content
repository.**

**[I]** That matters: Hearthscale needs no authoring convention for this. The
twin is emitted, not written.

### 1.8 The page's regions, as served **[V]**

Measured **2026-09-06**, `curl` against
`/docs/app/basics/download-model` — 144,855 bytes of HTML. Fumadocs draws the
page in four regions, each one element carrying a stable id:

| Element | Region | What it holds |
| --- | --- | --- |
| `aside#nd-sidebar` | the left column | the lockup, a Search control (`⌘K`), then the **current top-level section's** tree — 25 links, every one under `/docs/app`, grouped under headings the content repository's folders give (§1.7): *Getting Started*, *MCP*, *model.yaml*, *Presets* |
| `article#nd-page` | the middle column | the article, `max-w-[900px]`, with §1.5's Copy Markdown pair at its head |
| `div#nd-toc` | the right column | **On this page** — a flat list of the article's headings as `#` anchors, 268 px wide and `max-xl:hidden`, so it disappears below the three-column width rather than moving |
| `header#nd-subnav` | the band | `md:hidden`: it exists only below the width at which the sidebar shows |

Three absences, each **[V]** in the served markup. There is **no `<footer>`
element and no site-footer link** anywhere on the page. There is **no
previous/next pair** at the foot of the article. And the sidebar carries **no
link to any other top-level section**: `/docs/bionic`, the CLI and the SDK trees
are reachable only through a control that opens a dialog
(`aria-haspopup="dialog"`), which is JavaScript. Those section names appear in
the Next.js payload and never in rendered markup.

**[V]** The right column inherits §1.6's defect. Its five entries include
`Pro tip: you can jump to the Discover tab…`, a paragraph the MDX pipeline gave
a heading anchor. A site copying these regions must take the regions and not the
heading detection.

---

## 2. The convention outside LM Studio

### 2.1 `llms.txt`, as specified **[V]**

`llmstxt.org` is *"a proposal to standardise on using an `/llms.txt` file to
provide information to help agents use a website"*. Required structure, in
order:

- *"An H1 with the name of the project or site. This is the only required
  section"*
- *"A blockquote with a short summary of the project, containing key information
  necessary for understanding the rest of the file"*
- optional detail sections
- *"Zero or more markdown sections delimited by H2 headers, containing 'file
  lists' of URLs where further detail is available"*, each entry *"a required
  markdown hyperlink `[name](url)`, then optionally a `:` and notes about the
  file"*
- *"The 'Optional' section is used, by convention, for secondary information:
  links an agent can skip when a shorter context is needed."*

And, decisively for the second half of the ask, the same document recommends
providing *"a clean markdown version of those pages at the same URL as the
original page, either with `.md` appended (`page.html.md`) or with the extension
replaced by `.md` (`page.md`)"*.

**[I]** So the two halves of the 2026-09-05 decision are one convention, not
two: `llms.txt` presumes the per-page markdown, and the per-page markdown is
what makes `llms.txt` more than a sitemap.

### 2.2 `llms-full.txt` is convention, not specification **[V]**

`llmstxt.org` does not mention it. Its meaning comes from the implementations:
Mintlify describes it as *"compiles all of your site's text into a single
markdown file, to make it easier to paste a single URL to load context into an
AI tool"*.

### 2.3 What the wild actually serves **[V]**

| Site | Page HTML | Markdown twin | Twin content type | `llms.txt` |
| --- | --- | --- | --- | --- |
| `lmstudio.ai` (Fumadocs/Next.js) | `/docs/app` | `/docs/app.md` | `text/markdown; charset=utf-8` | yes, a concatenation |
| `docs.anthropic.com` (Mintlify) | `/en/docs/intro` | `/en/docs/intro.md` | `text/markdown; charset=utf-8` | yes |
| `developers.cloudflare.com` (Starlight) | `/workers/` | `/workers/index.md` | `text/markdown; charset=utf-8` | yes, an index |
| `raw.githubusercontent.com` | — | `README.md` | `text/plain; charset=utf-8` + `nosniff` | — |
| `ai-sdk.dev` | — | — | — | `text/plain; charset=utf-8` |

Two spellings of the twin's URL are in use — `<page>.md` for extensionless page
URLs, `<page>/index.md` for trailing-slash page URLs — and `text/markdown` is
the settled content type for a documentation site, with `text/plain` reserved
for hosts that must guarantee the bytes are never interpreted (GitHub raw).

### 2.4 Cloudflare's index, and its warning **[V]**

`developers.cloudflare.com/llms.txt` is 15,906 bytes and **is** the specified
shape:

```
# Cloudflare Developer Documentation

Explore guides and tutorials to start building on Cloudflare's platform.

> Each product below links to its own llms.txt, which contains a full index of
> that product's documentation pages and is the recommended way to explore a
> specific product's content.

## Application performance

- [Argo Smart Routing](https://developers.cloudflare.com/argo-smart-routing/llms.txt): Route web traffic across the fastest, most reliable network paths
- [Cache / CDN](https://developers.cloudflare.com/cache/llms.txt): Make websites faster by caching content across our global server network
```

Its `llms-full.txt` answers 200 with **`Content-Length: 57,057,501`** — 57 MB.
Their own index tells the reader not to use it. Their documentation pages carry
*"Copy Page as Markdown"* and *"View as Markdown"* controls.

**[I]** The lesson for a seventeen-page site is the opposite of Cloudflare's
problem: at this size one `llms-full.txt` is the right artefact and a
per-section index would be ceremony. The number to watch is the file's size, not
the page count.

---

## 3. Which tools give HTML + markdown + `llms.txt` out of the box

| Tool | Static HTML per page | Raw markdown per page | `llms.txt` / `llms-full.txt` | What it costs here |
| --- | --- | --- | --- | --- |
| **Fumadocs** (Next.js) | built in | a route handler **you write**: `app/llms.mdx/docs/[[...slug]]/route.ts` returning `Content-Type: text/markdown` | a route handler you write: `return new Response(llms(source).index())` from `fumadocs-core/source` | Next.js in a Vite repo |
| **Astro Starlight** + `starlight-llms-txt` | built in | **no** — the plugin emits no per-page twin | `llms.txt`, `llms-full.txt`, `llms-small.txt` | a second framework and a second theme; the twin needs the separate community `starlight-llm-tools` |
| **VitePress** + `vitepress-plugin-llms` | built in | yes — a per-page markdown file into `.vitepress/dist` beside the HTML | both | Vue on top of React |
| **Mintlify** | hosted | yes, automatic, `.md` on any page URL | both, automatic, with `.md` in the index links | a vendor, a subscription and a third-party origin |
| **Docusaurus** + `docusaurus-plugin-llms` | built in | optional per-page `.md` | both | React under a second bundler and theme system |
| **Nextra** | built in | **no built-in** — needs `next-geo`, `next-llms` or `next-plugin-llms` | none built in | Next.js, and a third-party plugin for the part that matters |

Licences: `starlight-llms-txt` MIT (`delucis`), `vitepress-plugin-llms`
*"MIT License © 2025-present Yurii Bogdan"*, `docusaurus-plugin-llms` MIT.
**[V]**

**Three findings. [I]**

1. **Nobody gives all three for free.** Fumadocs — the tool LM Studio uses —
   requires the site author to write the markdown route handler, the `llms.txt`
   route handler and the copy button by hand; its own guidance says
   `LLMCopyButton` and `ViewOptions` are not built in and that the page-actions
   feature *"requires implementation of the `*.md` extension first"*. The part
   Simon wants is the part every framework leaves to the site.
2. **The generated artefacts are three strings.** A per-page twin is the source
   file. `llms.txt` is a heading, a blockquote and one line per page.
   `llms-full.txt` is the twins joined. Every one of them is derived from data a
   documentation build already holds — which is why the plugins that supply them
   are a few hundred lines, not frameworks.
3. Therefore adopting a framework **to get this** inverts the cost.
   `ext-docs-help.md` §3 already rejected all five on the "second framework,
   second design system" ground; the markdown layer does not reopen that, it
   strengthens it, because the layer is cheaper to write than to adopt.

---

## 4. What the branch already gives for free

### 4.1 `express.static` already serves `.md` as `text/markdown` **[V]**

`apps/api` depends on `express@^4.21.1`, resolved to `express@4.22.2`, which
pulls `send@0.19.2`, which pulls `mime@1.6.0`. In `mime@1.6.0`'s `types.json`,
`"text/markdown": ["markdown","md"]`, and `mime.lookup('a.md')` returns
`text/markdown`. `send`'s `SendStream.prototype.type` then appends the charset:

```js
var charset = mime.charsets.lookup(type)
res.setHeader('Content-Type', type + (charset ? '; charset=' + charset : ''))
```

`mime.charsets.lookup` returns `UTF-8` for every `text/*` type, so a file at
`dist/docs/permissions/index.md` is served as
**`Content-Type: text/markdown; charset=UTF-8`** with no configuration, no
middleware and no change to `apps/api`. That is byte for byte the header LM
Studio, Mintlify and Cloudflare send.

### 4.2 `.txt` is already correct too **[V]**

`mime.lookup('a.txt')` is `text/plain`, so `dist/llms.txt` and
`dist/llms-full.txt` are served as `text/plain; charset=UTF-8` — again matching
the reference sites (§2.3).

### 4.3 Both are compressed already, and neither can be sniffed **[V]**

`infra/caddy/Caddyfile` sets `encode zstd gzip`, and Caddy's `encode` default
content-type matcher includes `text/*`, so the twins and the two `.txt` files
compress at the edge with no configuration. `apps/api/src/app.ts:35` sets
`X-Content-Type-Options: nosniff` on every response, so a `.md` file served from
the site's own origin can never be re-interpreted as HTML.

### 4.4 The trailing slash decides the twin's URL **[V]**

`11-documentation.md` D-2 rule 1 freezes page URLs as `/docs/<path>/` **with** a
trailing slash, because `express.static` resolves the slashed form to
`index.html` with no rewrite. So `llmstxt.org`'s "append `.md`" spelling would
produce `/docs/permissions/.md`, and `serve-static`'s `dotfiles` option — *"The
default value is similar to `'ignore'`"*, and *"this check is done on the path
itself without checking if the path actually exists on the disk"* — would skip
that request entirely and hand it to the SPA fallback. The dot form is not
merely ugly; it cannot be served.

The two remaining spellings are `/docs/<path>.md` (LM Studio, Mintlify) and
`/docs/<path>/index.md` (Cloudflare). **`index.md` wins on this branch [I]**: it
is the page URL with a fixed suffix appended, so an agent derives it with one
concatenation and no slash surgery; it sits in the folder the page already owns,
so one emit writes two files in one place and one `rm -rf dist/docs` removes
both; and it cannot collide with the HTML, because `serve-static`'s `index`
option defaults to `['index.html']` and never considers `index.md` for a
directory request **[V]**.

### 4.5 The documentation build already walks every page **[V]**

`11-documentation.md` D-1 defines `apps/landing/scripts/build-docs.mjs`, which
already reads every file under `apps/landing/docs/`, splits its front matter
with `js-yaml`, renders each through unified, writes
`dist/docs/<path>/index.html`, and emits `sitemap.xml` and `robots.txt`. Its
sibling `vite.docs.config.ts` builds the SSR bundle into `dist-ssr`, and
`apps/landing/package.json` runs the pair as
`"build": "tsc --noEmit && vite build && pnpm docs"`.

**[I]** Everything §5 adds happens inside that one loop, over data it already
has in memory. It adds no dependency, no second walk of the tree and no second
build.

---

## 5. The design

### 5.1 The twin's URL

```
https://hearthscale.com/docs/<path>/            the page          text/html
https://hearthscale.com/docs/<path>/index.md    the same page     text/markdown
```

Frozen with the rest of D-2 before the first client ships, and added to D-2 as
rule 9: **a page URL plus `index.md` is that page's markdown, always, with no
exception and no second spelling.** One resource, one URL — emitting
`/docs/<path>.md` as well would be a second name for one thing.

### 5.2 The twin's bytes

The twin is the **source file, verbatim, with the front matter replaced by the
title and description it carried**:

```
# {title}

> {description}

{the source body, byte for byte}
```

Three properties follow, and each is the reason for a rule elsewhere. **[I]**

- D-1 states there is exactly one source for a page's `<h1>` — the front
  matter's `title` — and that a markdown file therefore carries no `#` heading
  of its own, its headings starting at `##`. The twin restores that one heading
  and nothing else, so the HTML and the markdown have the same outline and the
  `description` is not dead data in either.
- D-2 rule 6 writes anchors explicitly as `## Skip approvals {#skip}`, read by
  `remark-heading-id`. Copying the body verbatim carries that syntax into the
  twin, so an agent reading the markdown can construct `/docs/permissions/#skip`
  — the same deep link the client uses — without guessing a slug. This is the
  exact information LM Studio's re-serialisation loses (§1.6).
- No re-serialisation means no `remark-stringify`, no round trip, and no way for
  the twin to disagree with the page. The body below the injected heading is the
  file on disk.

**One authoring rule this imposes:** every link and image path in a markdown
source is absolute from the site root (`/docs/permissions/`, `/mark.svg`), never
relative. A twin is fetched from a different depth than it is stored at and may
be read far from the site, so a relative path in the source is a broken link in
the twin. D-6's link check enforces it (§5.7).

### 5.3 `/llms.txt`

Written to `dist/llms.txt` — the site root, as `llmstxt.org` requires, not under
`/docs/`. The specified shape, generated from front matter already parsed:

```
# Hearthscale

> {the description front matter of apps/landing/docs/index.md}

## Documentation

- [Install](https://hearthscale.com/docs/install/index.md): Download, install, first run, what goes where, uninstall.
- [Conversations](https://hearthscale.com/docs/conversations/index.md): …
…
```

Ordered by the `order` key that already drives the sidebar, the index list and
prev/next (D-3). Entries link the **twin**, not the page, which is Mintlify's
rule — *"Page links in the llms.txt file include a .md extension so AI tools can
fetch the Markdown version of each page directly"* **[V]** — and saves the agent
a hop through HTML it cannot use.

The blockquote is **not written by the build and not invented**: it is the
`description` of the documentation index page, which D-3 already requires
somebody to write. D-3 forbids the documentation from copying the marketing
page's placeholder copy, and that prohibition extends here — the site's current
`<meta name="description">` names a price and the deleted web app
(`apps/landing/index.html`) and must not become the blockquote. **[V]/[I]**

There is no `## Optional` section. Seventeen pages are all primary.

### 5.4 `/llms-full.txt`

Written to `dist/llms-full.txt`. Every twin, in `order`, joined by a blank line,
`---`, and a blank line. Each section is its twin with **one substitution on the
first line**: `# {title}` becomes
`# [{title}](https://hearthscale.com/docs/<path>/)`.

That single change is what makes the corpus citable — every section carries the
canonical URL of the page it came from, an agent that quotes it can link to the
page a human can read, and the file stays a pure function of the twins with no
inserted provenance lines to drift. **[I]**

At seventeen pages this is one file of well under 200 kB, which is the size an
`llms-full.txt` is useful at; Cloudflare's 57 MB (§2.4) is the shape to watch
for, not to imitate. **[I]**

### 5.5 Discoverability, without a script

The prerendered `<head>` D-1 specifies gains exactly one line:

```html
<link rel="alternate" type="text/markdown" href="/docs/<path>/index.md" />
```

and the article header gains one plain anchor, `Markdown`, pointing at
`index.md` — relative, so it also resolves inside a copied offline tree. Both
work with JavaScript off, which is D-1's constraint. `rel="alternate"` with a
`type` is the standard HTML mechanism for "the same resource in another
representation"; naming `text/markdown` in it is a convention rather than a
registered profile, and it costs one line whether or not a consumer reads it.
**[I]**

### 5.6 The copy button is not built, and the reason is the constraint

LM Studio's *"Copy Markdown"* (§1.5) is a React button. Hearthscale's
documentation pages ship **no JavaScript at all** — that is D-1's governing
constraint, and it is what makes the pages crawlable, previewable, offline-
copyable and immune to an SPA failure. A clipboard button would be the only
script on the page and would cost every one of those properties for a
convenience.

The stated reason for the decision is *"so agents can parse it"*, and an agent
fetches a URL; it does not press a button. A human who wants the markdown
follows the `Markdown` link or appends `index.md`. So the launch build ships the
URL and the two links, and no button. **[I]** — the affordance itself is
question 1 in *Open questions for Simon*.

### 5.7 What the build check gains

D-6 already asserts at build time that every target `shell/docs-map.json` can
produce exists in `dist/docs`. Three assertions join it, each one line, each
failing the build rather than warning:

1. Every emitted `index.html` has an `index.md` beside it.
2. Every link in `dist/llms.txt` resolves to a file that was emitted.
3. No markdown source contains a relative link or image path (§5.2).

**[I]** These are build assertions in a script a person runs, not tests — the
same standing as D-6 and as `hearthscale fsck`, which `AGENTS.md:66-73` already
distinguishes from the tests rule 4 forbids. **[V]** on the rule.

### 5.8 What does not change

- **The client contract.** `ext-docs-help.md` §7.4 and D-5's
  `shell/docs-map.json` produce `/docs/<path>/#<anchor>` for the Help button and
  for a `HelpTip` with a documentation target. Those are pages a person reads,
  opened through `shell.openExternal`, and they stay HTML URLs. The twin adds a
  second representation, not a second contract, and `docsUrl(page, row)` is
  untouched.
- **`apps/api`, Caddy, Cloudflare, DNS.** Nothing. §4.1 to §4.3.
- **Dependencies.** None. The twin is a file copy with a header, `llms.txt` is a
  template string, `llms-full.txt` is a join.

### 5.9 It stays inside `apps/landing`

**The answer to "one build or two" is one.** `build-docs.mjs` writes
`dist/docs/<path>/index.md`, `dist/llms.txt` and `dist/llms-full.txt` into the
same `dist` that `vite build` produced, in the same run, from data it already
parsed. A separate static build copied into the same `dist` would need a second
source of the front matter, a second `order`, a second copy of the page list and
a synchronisation rule between them — four things that can disagree, to avoid
writing three strings. `vite.config.ts:17` already fixes
`build.outDir: 'dist'`, and D-1 already keeps the SSR build out of it in
`dist-ssr` so `vite build`'s `emptyOutDir` cannot delete the client build.
**[V]/[I]**

### 5.10 The api's SPA fallback, and what a `/docs/*` miss must do

`apps/api/src/app.ts:65-66` today:

```ts
app.use(express.static(distDir));
app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
```

`11-documentation.md` slice 1 already changes the second line to
`res.status(404).sendFile(…)`, on the grounds that after that slice the landing
has exactly one client-side route and everything else is a real file, so
anything reaching the fallback is by definition unknown. **[V]**

The markdown layer does not change that rule; it extends what it covers, and the
extension must be written down:

- `/docs/<unknown>/` — misses `express.static`, reaches the fallback, answers
  **404** with the SPA's 404 page. Correct as it stands.
- `/docs/<unknown>/index.md` — the same path, and the same answer: **404**, with
  an HTML body. LM Studio answers a plain-text `Not Found` here (§1.3); the
  difference is the body, not the status, and the status is the whole
  requirement. Adding a `/docs/*` route to return plain text would be a second
  fallback for a cosmetic difference, and it would take the friendly 404 page
  away from the human who mistyped a documentation URL. It is not added.
- `/llms.txt`, `/llms-full.txt` — real files after the build; if a build ever
  omits them the fallback answers 404, which is honest.

**The invariant, stated for the plan:** every URL under `/docs/`, in either
representation, is either a file on disk or a 404. There is no redirect, no
index fallback and no rewrite. **[I]**

---

## 6. What the twin unlocks, and where that stops

Two consumers exist beyond the public web, and neither is built by this work.
Naming them is what keeps the twin from becoming speculative. **[I]**

- **The deferred offline help.** D-8 defers an in-client viewer to
  `SOMEDAY.md`. `apps/desktop/package.json:32-33` already depends directly on
  `react-markdown@^10.1.0` and `remark-gfm@^4.0.1` **[V]**, so a viewer that
  renders the twins needs no new dependency — the markdown files are the shape
  that viewer wants, and the HTML tree is the shape a `BrowserWindow` wants. The
  emit produces both from one source.
- **The client's own agent.** A twin fetched by URL is documentation an
  assistant can quote without an API, a scrape or an index. `/llms.txt` names
  every page and `/llms-full.txt` is one fetch. Nothing in the launch plan builds
  that, and this digest does not propose it; it records that the artefacts make
  it a later decision rather than a later migration.

---

## Recommendation for Hearthscale

**One route: extend `11-documentation.md` D-1's emit. No second build, no
framework, no new dependency.**

The markdown twin, `llms.txt` and `llms-full.txt` are three strings derived from
data `apps/landing/scripts/build-docs.mjs` already holds. Every framework that
advertises this feature (§3) either leaves the same three strings to the site
author (Fumadocs, and it is the tool LM Studio uses) or arrives with a second
framework and a second design system attached. `express.static` in `apps/api`
already serves `.md` as `text/markdown; charset=UTF-8` and `.txt` as
`text/plain; charset=UTF-8`, Caddy already compresses both, and `nosniff` is
already set — so the whole feature is a change to one script and one `<head>`.

**Files touched** — all inside `apps/landing`, all defined by D-1:

| File | Change |
| --- | --- |
| `apps/landing/scripts/build-docs.mjs` | write `dist/docs/<path>/index.md` beside each `index.html`; write `dist/llms.txt` and `dist/llms-full.txt`; add the three assertions in §5.7 |
| `apps/landing/src/docs/prerender.tsx` (the `<head>` template) | one `<link rel="alternate" type="text/markdown" href="/docs/<path>/index.md" />` |
| `apps/landing/src/docs/DocPage.tsx` | one plain `<a href="index.md">Markdown</a>` in the article header |
| `packages/ui/src/theme.css` (`.hs-doc`) | the style for that one link |
| `docs/launch/11-documentation.md` | D-2 gains rule 9 (the twin's URL); D-1 gains the emit; D-6 gains the three assertions; slice 11-2 loses its `[needs Simon]` tag on Q91 |

**Files emitted** — per page: `dist/docs/<path>/index.html` and
`dist/docs/<path>/index.md`. At the root: `dist/llms.txt`, `dist/llms-full.txt`,
plus the `sitemap.xml` and `robots.txt` D-1 already emits. The sitemap lists
pages only; a twin is the same resource in another representation, and
`rel="alternate"` is where that is declared.

**Dependencies added: none.** The four D-1 already adds (`remark-heading-id`,
`rehype-slug`, `rehype-autolink-headings`, `rehype-stringify`) are unchanged,
and this layer adds nothing to them — notably not `remark-stringify`, because
the twin is copied rather than re-serialised.

**URL contract, frozen with D-2 before the first client ships:**

```
/docs/<path>/             text/html        the page
/docs/<path>/index.md     text/markdown    the same page, verbatim source
/llms.txt                 text/plain       the index, entries linking the twins
/llms-full.txt            text/plain       every twin, in order, joined by ---
```

**The three rules that keep it honest:** anchors stay explicit in the markdown
(`{#skip}`) so both representations carry the same deep links; every path in a
source is absolute from the site root, because a twin is read away from its
folder; and every `/docs/*` miss, in either representation, answers a real 404
from the SPA fallback — never a redirect and never a 200.

**No copy button at launch.** It is the only part of LM Studio's page that needs
JavaScript, and D-1's zero-JavaScript rule is what buys the crawlable,
previewable, offline-copyable page. The `Markdown` link and the
`rel="alternate"` deliver the stated purpose — an agent parsing the page — with
no script.

## Open questions for Simon

1. **Is the "Copy Markdown" button part of "the same"?** LM Studio draws one;
   Hearthscale's pages are specified to ship no JavaScript at all, which is what
   makes them crawlable and reusable offline. The plain `Markdown` link gives an
   agent everything and a human one extra click. If the button is wanted, the
   cost is about twelve lines of inline script on every documentation page and
   the loss of "no script tag of any kind" as a checkable property.
   Recommended: no button; revisit it with the deferred search, which would be
   the page's first script anyway.
2. **What is the `llms.txt` blockquote?** It is the one sentence that tells a
   model what Hearthscale is, and it is the `description` of
   `apps/landing/docs/index.md` (§5.3). D-3 already names Simon as the owner of
   that page's copy, and forbids the documentation from reusing the marketing
   page's placeholder description, which prices the product. This digest does
   not write it.
3. **Do the twins go in `robots.txt`, and does `llms.txt` belong in it?**
   `robots.txt` allows everything today and names the sitemap. A markdown twin
   is content a crawler may index as a duplicate of the page. Recommended: leave
   `robots.txt` as it is and let `rel="canonical"` on the HTML carry the
   duplicate signal, which it already does; there is no standard for advertising
   `llms.txt` from `robots.txt` and inventing one is noise.
4. **Does anything outside `/docs/` get a twin?** The reserved `/legal/<name>/`
   namespace (D-2 rule 8) is exactly the content an agent is most often asked to
   read, and it is the one namespace where the exact wording is legally
   load-bearing. Recommended: no — legal copy is published in one representation
   only, so there is never a question of which one is the text. This needs
   confirming rather than assuming, because legal is an open area.

## Sources

- LM Studio: `https://lmstudio.ai/docs/app`, `/docs/app.md`,
  `/docs/app/basics/download-model.md`, `/llms.txt`, `/llms-full.txt` — measured
  2026-09-05. Repository: `https://github.com/lmstudio-ai/docs`.
- `https://llmstxt.org/` — the specification.
- Fumadocs: `https://www.fumadocs.dev/docs/integrations/llms`.
- Starlight: `https://github.com/delucis/starlight-llms-txt`,
  `https://delucis.github.io/starlight-llms-txt/`,
  `https://github.com/Wave-RF/starlight-llm-tools`.
- VitePress: `https://github.com/okineadev/vitepress-plugin-llms`.
- Docusaurus: `https://github.com/rachfop/docusaurus-plugin-llms`.
- Mintlify: `https://www.mintlify.com/docs/ai/llmstxt`.
- Nextra plugins: `https://github.com/vllnt/next-llms`,
  `https://github.com/continuedev/next-geo`,
  `https://github.com/TurboDocx/next-plugin-llms`.
- Cloudflare: `https://developers.cloudflare.com/llms.txt`, `/llms-full.txt`,
  `/workers/`, `/workers/index.md`.
- Caddy: `https://caddyserver.com/docs/caddyfile/directives/encode`.
- In-repo: `apps/api/src/app.ts`, `apps/landing/vite.config.ts`,
  `apps/landing/index.html`, `apps/desktop/package.json`,
  `infra/caddy/Caddyfile`, `docs/launch/11-documentation.md`,
  `docs/launch/OPEN-QUESTIONS.md`, and the resolved `express@4.22.2`,
  `send@0.19.2`, `serve-static@1.16.3` and `mime@1.6.0` in `pnpm-lock.yaml`.

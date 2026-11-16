# Hearthscale website and documentation

Vite and React build the site and prerender each public page. Documentation
sources live in docs/: meta.json orders the roots and sidebar groups; each
Markdown page requires a title and description in front matter. The site and
desktop help view share @hearthscale/ui’s DocsMarkdown renderer. The
Marketplace's two pages are frames: the build writes `marketplace.html` and
`marketplace-entry.html` with no rows, and `apps/api` fills them from the live
catalogue on every request. The changelog lives in changelog/: one Markdown file
per release, named by its version, with a date in front matter, and `release.yml`
takes the release's notes from it. Blog posts live in blog/: one Markdown file
each, with a title, a description and a date in front matter.

Run pnpm --filter @hearthscale/landing dev for the local site on port 5175.
Run pnpm --filter @hearthscale/landing build for HTML, Markdown twins, the help
manifest, search content, sitemap, the llms files and the agent skills index
of `public/.well-known/agent-skills`. The build dates pages from git history
before rendering; a checkout needs its history. It also writes every picture
of `public/shots` and `public/docs/images` at the smaller widths of
`src/pictures.ts` under `dist/pictures`, which the pages name in `srcset`.

A built page shows its HTML and plays its reveal before its script loads:
`src/main.tsx` is the small entry, and `src/mount.tsx`, which hydrates the
page, loads once the reveal has played and the browser has painted it. The
documentation, the changelog, the blog, the account, the Marketplace, the device link and
`/what-can-i-run` are modules of their own, which only their pages load.
`/what-can-i-run` prerenders its words and fills in its models in the browser from
`/api/models/recommend` and `/api/models/measured`, asking for the runtimes that
`apps/inference/engine-set.json` lists for Windows and Linux x64. Until `mount.tsx` has hydrated
the page, no React handler answers a press, so the narrow screen's menus,
the nav's sheet and the documentation's drawer, open and close in
`src/menus.ts`, which the entry starts at once.

The setup page of a Server with no screen is a page of its own in the
site's look, which `hearthd run --setup` serves on the Server's network
(`setup.html`, `src/setup/`). `pnpm --filter @hearthscale/landing
build:setup` builds it into `dist-setup/` with paths relative to the page,
and the Server's release puts that folder beside `hearthd` as `setup/`.

## Languages

The pages with an entry under `pages` in `src/messages/en.ts` are written in
every locale of `src/locales.ts`: English at the root, and each other locale
under a folder of its own, such as `/de/pricing`. Every other page is in
English alone: the documentation, the blog, the changelog, the legal pages,
the account and the Marketplace. `src/pages.ts` lists the pages.

`src/messages/en.ts` holds the English words, and every other file there has
the same keys and list lengths, which `tsc` checks. A page reads its words
with `useLocale()`, fills a string's `{0}` with `fill`, and links to a page
of the site through `to`. A change to an English string changes the same key
in every locale in the same commit. Hearthscale, the names of the apps and
what the app's interface shows stay in English in every locale, because the
app is in English.

The build writes each locale's pages, their Markdown twins and a 404 page
under the locale's folder, names every language of a page in its head with
`hreflang`, lists them all in the sitemap, and writes `pages.json`, from which
`apps/api` serves each page at its address. The locale of a page is the folder
its address starts with; nothing redirects by the browser's language. The
inline script of `index.html` is the same in every locale, because the api's
Content Security Policy allows it by its hash: the words it writes come from
data attributes of the page.

## The brush

The lockup's name on every page of the site and the home page's headline
are set in Hearthscale Rebellion, a brush face cut to its Latin letters in
`src/fonts/`. A brush paints each word of the headline stroke by stroke
along the strokes in `src/brush-strokes.ts`, which
`scripts/brush-strokes.py` writes from the face and the headlines: run it
after a change to either, or the page throws on a word it has no strokes
for. A locale whose headline has letters the face lacks keeps the interface
face.

## The specimen

`font.html` is the specimen of Hearthscale Rebellion, which the api serves
at font.hearthscale.com: one page in English, rendered by the build like
the site's pages (`src/font/`), with the typeface's four weights whole in
`src/font/fonts/` and the two shirt photos in `src/font/pictures/`, made
with OpenAI's image generation from renders of the lockup. Every other
surface is drawn on a canvas: the racks of the first screen (`wall.ts`),
the poster, rack door, shutter and sticker (`places.ts`), from the shared
materials of `paint.ts`. The build renders `FontSite` to HTML, so the
canvases and every other measurement start in effects, and nothing reads
`window` or `document` while it renders. The api's Content Security Policy
allows no `blob:` picture, so the tester's saved image passes through a
`data:` address. `glyphs.ts` holds what the page reads from the font files:
the character set, the private-use codes of the alternates, the metrics and
two lines as HarfBuzz shapes them. The download,
`public/downloads/hearthscale-rebellion.zip`, holds the four weights under
CC BY-NC 4.0, as Simon Ole Wagenfuehrer publishes them. `pnpm dev` shows it
at `/font.html`.

## Analytics

The site's analytics are PostHog's own script, `posthog-js` pinned and
bundled, in `src/analytics.ts`: the `no-external` core with the exception,
dead-click and web-vitals parts PostHog ships in `dist/`, and no session
recorder. It runs on every page in PostHog's cookieless mode with its
state in memory: no cookie, no key left in `localStorage` or
`sessionStorage`, and no banner. At each start posthog-js still writes two
test keys to `localStorage` and removes them at once, to see that the
storage works. A browser that sends Do Not Track or Global Privacy Control
does not load it; PostHog's own `respect_dnt` does nothing in cookieless
mode. PostHog makes each visitor's identifier on its servers from a hash
of the IP address, the user agent and the site's domain, salted per day,
so the PostHog project needs **Cookieless tracking** on (Settings → Web
analytics); without it PostHog drops every event of the site. Session
replay needs storage and does not run in this mode. The build writes the
PostHog host and project token from its environment, `POSTHOG_HOST` and
`POSTHOG_PROJECT_TOKEN`; in a build without them, analytics fail to start
on each page and send nothing. For a local check, build with
`POSTHOG_HOST=http://127.0.0.1:8767 POSTHOG_PROJECT_TOKEN=phc_local` and run
`node tools/mock-posthog.mjs`, which hashes the identifiers as such a
project does, then serve the build from the api with the same
`POSTHOG_HOST`, which its Content Security Policy allows.

The pages that show the visitor's email address, name or devices
(`/account`, `/account/publishing`, `/enterprise` and the device-link
approval `/link/<id>`) count their page views and carry `ph-no-capture` on
their content. A link's id never leaves the browser: the analytics replace
it in every address they send. Text a reader typed that a page shows again
carries `ph-no-capture` too.

## Authoring

Group sidebar pages in folders with `meta.json`. Do not use separator headings
such as `---Apps---`. Icons belong to documentation roots and linked-page
indicators; ordinary pages and folders have no decorative icons. Keep prose
task-focused: short introductions, descriptive headings and one action or idea
per paragraph. Use the same numbered-step layout as the desktop guides.

Use the supported directives listed in packages/ui/src/docs/DocsMarkdown.tsx.
Nested containers need more colons than their children. A generated
reference is never copied into a page: a line
`::include{file="packages/ui/TOKENS.md" section="Every token"}` takes that
`##` section of a repository file when the docs are read, and the page's
date follows the file's commits too. A figure wraps an
ordinary Markdown image and requires a caption; images open at full size.
Use absolute site paths for links and images so Markdown twins also work in
the desktop help view. Keep desktop help paths and anchors in sync with
apps/desktop/src/renderer/src/shell/docs/map.json.

Product screenshots live in public/docs/images and are captured from the real
Windows desktop and Server. A picture named `name-light.jpg` has a twin
`name-dark.jpg` of the same scene in dark mode: a page shows the one that
matches the reader's colour scheme, and the build's link check requires the
twin. Capture settled views, keep tokens and account details hidden, and pair
images with descriptive alternative text. Do not manufacture product states or
substitute design mockups. `scripts/capture.ps1` captures the desktop window
through PrintWindow, `scripts/cut-capture.py` clears what lies outside its
rounded corners, and `scripts/seed-demo.ts` fills the running client with the
conversations the captures show.

## Verification

Build the site, run workspace typechecking and lint, then inspect the pages in
a browser. Check desktop and narrow layouts, both colour schemes, navigation,
search, code tabs, figures and full-size images. Follow Help links from the
desktop as well. Developer examples should be reviewed against the source SDK
and tried through the real product; there is no documentation test runner.

The `docs/server/models` folder holds documentation only; never place model
weights there. The CLI root documents `hearthd`, the Server's command line;
the `hearthscale` commands are documented with their workflows under
Developers and listed in `developers/reference/cli.md`.

## Accounts

`/account` uses email codes for both signup and login. The optional email link
lands in a URL fragment, clears it and asks for confirmation before signing
in. `returnTo` accepts a device link's `/api/link/<id>`, which leads to its
approval at `/link/<id>`, a Marketplace entry's page, where a reader who
signed in to rate it goes back, or a page of the usage dashboard. The api
keeps the same targets through an email code. The approval page
is the sign-in's column with the link's device and key fingerprint; it sends
a visitor with no session, or with no name yet, back to the sign-in. The api
serves one built `link.html` for every `/link/<id>`.
Six code slots share one native input for typing, paste and autofill. After
verification, accounts without a name must add one before continuing. The
device return path stays in the URL until that step completes.
Account deletion and adding a passkey ask for a fresh email code when the
session is too old. A passkey only signs in to an account that has one; the
account page adds and removes them through `@simplewebauthn/browser`, and a
prompt the person closes leaves no error. A sign-in by code or provider into
an account with no passkey offers one before it returns, while the session
can still add it; "Not now" is kept in the browser's local storage, and the
offer's reason is the tooltip of "Add a passkey". The email field is
`email webauthn`, so a password manager offers a saved passkey there,
through a request that starts when the field first gets the focus, so
opening the page sets no cookie, and waits until the person picks one.
Serve the built site from the API origin for a full authentication check; the
Origin must match `PUBLIC_URL`.
Shared JSON requests live in `src/api.ts`; page components do not import the
page router for networking. Invalid JSON fails the request visibly.

# 13 — The marketplace: one store on the site and in the client, publishing without a person, and themes

## State against the code — 2026-09-21

Built: slices 1 to 13, slice 8 against the verify repository and the App. Open:
slice 14, Simon's design pass; the sections "App inference dependencies" and
"Recoverable app adoption" as they state. Ten screenshots per release, not
five; the release watch is in `registry.ts`; three market migrations
(`0014` to `0016`) beside `0017_email_codes`; the flow has no Ash step since
2026-09-17, so the sentences below that say the onboarding installs Ash from
the store read as the 2026-09-19 text. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Planned 2026-09-19. Branch `main`, HEAD `6721c4d`. Repository
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`. Every path below is
relative to that root. This is a plan. It contains no implementation code.

This plan **replaces** the registry, hosting and publishing design of
[`07-plugins-connectors-marketplace.md`](07-plugins-connectors-marketplace.md)
— its D1, D2 and D4, its theme section of 2026-09-10, and its slices 3 (the
address), 7, 8, 12 and 13. Plan 07's D3 (the installer), D5 to D8 and the
schedules section stand. Where the two disagree, this plan wins.

---

## App inference dependencies — planned 2026-09-20

Plan 01, **Runtime extensions and app inference dependencies**, owns the proposed
runtime protocol and immutable dependency plan/receipt. The following install
behavior is decided: hearthp coordinates the app and its inference dependencies;
hearthd installs them on the selected inference host. A separate inference host
requires approval in that host's Server UI, in addition to the app install.

The Marketplace entry and verified app manifest disclose required/optional
inference slots and exact artifact graphs or allowed variants as consented facts.
`consentedFacts`, manifest validation, the SDK schema, pack/publish, registry scan
and rendered installation review all use the same declarations. Merely listing
a model under `agent.model.models` remains a preference and installs nothing.

Install preparation resolves actual target-specific runtime/model downloads
before the final Install action, showing provider/device, new bytes, reused
assets and executable runtime code. The plan is bound to the verified app
artifact, not an editable caller-supplied app name. The local authenticated
platform can commit its disclosed local plan as part of Install. The remote
case submits a proposal and shows “Waiting for approval on <device>”; it never
relays `/local/*` through iroh or treats platform pairing as host install consent.

Extend `market/install` phases and persisted app setup state to include resolving,
awaiting host approval, provisioning and readiness. Required dependencies are
fulfilled before enabling dependent execution. An installed app stays visible
with a precise setup action while pending/denied/offline/failed; optional slots
do not block unrelated features. Developer-linked, direct and bundled apps use
the same dependency resolver and consent boundary, not a Marketplace-only path.

Auto-update cannot add runtime code, model bytes or widened permissions under
an old remote approval. Verify and stage an updated app separately, prepare its
dependency delta and retain the working app/binding until required new receipts
exist. Swapping into the watched app directory remains the final adoption step.
Removing an app's folder keeps its plan records with the consent it leaves
behind; clearing that leftover deletes them on the named host. Neither can
delete shared models, stop another app's jobs or authorize remote storage
cleanup.

**Current installer integration — reviewed 2026-09-21.** `Market.stageAndSwap`
currently downloads, verifies the manifest/facts, swaps into the watched app
directory and cleans staging in one transaction; `installArtifact` then adopts
the app, and automatic updates use that same path. Separate verified staging
from final adoption so pending remote approval does not stop or replace the
working version. Retain the existing archive, manifest and consent-fact checks;
invoke the update stop/swap only once required receipts are fulfilled. Resume
pending setup from persisted state rather than leaving a long install request
open. Dependency manifests remain package/app data, not per-model Server code.

**Recoverable app adoption — decided 2026-09-21.** The platform's persisted setup
record pins the verified app artifact, target Server, plan digest and fulfilled
slot bindings. Server installation and app adoption are separate transactions:
after a restart or lost reply, read the existing Server job/binding and reconcile
the verified staging directory before proceeding. A Server receipt cannot mark
the app adopted. Only successful final swap/adoption exposes the new app as ready;
on failure preserve or restore the working version using the existing swap path.
Delete unused plan records idempotently, without deleting host files.
The shared install UI derives its state from these records rather than keeping
an independent workflow in component state.

Runtime packages are a separate artifact kind with their own versioned manifest
and host compatibility data. They may reuse the existing release scanning and
publisher provenance machinery, but are installed by hearthd and run in the
execution shape their manifest declares, a server or a job (plan 01,
2026-09-21). The catalogue admits Hearthscale-published packages only until an
enforceable execution policy exists. They are not platform apps, connectors or app plugins, and
gain none of those authorities. The Server runtime catalogue can expose packages
without placing every package in the ordinary app store browse list.

This extends D8's install-and-enable transaction: enablement waits for required
inference readiness instead of launching an app with an unusable dependency.
Implementation remains unbuilt and is tracked in `NOT-BUILT.md`.

## The ask

> the marketplace, similar to the docs, has a web version as well as is in the
> desktop app. And similar to the docs, I think they should be basically
> identical. But unlike the docs, it shouldn't be markdown based … a unique UI
> … the desktop app should render in the inner window in the marketplace what
> the website also shows

> we have apps, we have plugins, we have connectors, we have themes … it should
> be like any kind of store, app store … apps have their own pages, obviously,
> with developer info, screenshots … They have a logo, which is very important

> something like the Raycast store … you can sort by themes, you can filter by
> the different kinds of things … having a look at the Apple App Store … the
> big cards where you can highlight apps … I don't want a sidebar … filters
> horizontal on top … categories … for apps to assign to themselves

> no, definitely API rendered marketplace live. Everything should be live. …
> full color logos for sure … multiple tags should be possible … install from
> the desktop app instantly opens the enable card. Generally, any installed
> app should just be enabled by default

> I want it to work easily for developers. It should be easy. And then for the
> end user, they click install and it just pulls it and installs it from the
> app or the web app. It should just work. … It should have auto updates. …
> the ability to check for viruses or check the code before we allow it …
> apps should be able to bring their own screenshots … this [applies] for
> themes as well

> I want option 3, blind but also source readable.

> the developer public released repository … should be the same as Obsidian.
> So we don't actually host it … screenshots … from the repository. So we can
> just always live pull it.

> majorly disregard whatever plan seven is … what I'm saying right now is
> important

## Where we stand

Read in the working tree on 2026-09-19.

**The daemon's half of the store exists.** `packages/platform/src/market.ts`
reads one catalogue file with a conditional GET, keeps it at
`<data>/market.json` with its `ETag`, its `fetchedAt` and the ids this machine
took from it, re-reads it every six hours while something installed came from
it, and installs an artifact entry through `stageAndSwap`: an `https:` URL, the
api-major gate, a streamed download into `<data>/market-staging/`, the byte
count and the sha256 against the entry, `unzipSync` under the 64 MB and 2000
entry caps with the zip-slip filter, `app.json` at the archive root, the
manifest re-read through `parseAppManifest` and compared with the entry's
`id`, `version`, `api`, `kind` and `facts`, the running host stopped, the old
folder renamed aside, the new one renamed in. A `connector` entry is the
connector registry's `upsert`. The three routes are `GET /market`,
`POST /market/refresh` and `POST /market/install/:id`, and the four phases ride
the `market/install` event. The seed is `bundled/registry.json`: the GitHub
connector with a placeholder client id, Ash 0.3.0 and Artifacts 0.1.0, each
with a `data:` icon. `REGISTRY_URL` names a scratch GitHub Pages host.

**The entry carries no store data.** `MarketEntry`
(`packages/contract/src/platform.ts:699-746`) holds `kind`, `id`, `name`,
`version`, `api`, `description`, `author`, `homepage`, `license`, `url`,
`sha256`, `bytes`, `icon`, `source { repo?, publisher, firstPublished }` and
`facts`. No screenshots, no categories, no README, no payment kind, no theme
kind, no dates beyond the first.

**Install is not enable.** `POST /market/install/:id` stops at the folder. The
supervisor finds it, the app is `found`, and the enable card on the app's
settings page is the consent (`packages/platform/src/apps.ts:572`,
`AppSupervisor.enable`). An app without `contributes.main` never reaches the
sidebar, and an update is offered as a button on the app's page and never
applied by itself.

**The desktop's store is a settings page.** The sidebar's foot button and its
rail twin call `openSettings('market')` (`Shell.tsx:1427`), so the settings
nav takes the sidebar over. `settings/pages/Marketplace.tsx` lists Apps,
Plugins and Connectors as rows with a search field, and `market/<id>` is the
detail: a 52 px mark, the description, the provenance line, "What it asks for"
from `facts`, the recommended companions with Keep and Clear, and Install.
`EntryMark` draws the entry's icon as a **CSS mask in the text colour**, as
`appIcons.tsx` does for the sidebar; the seed's marks are single-colour SVGs
made for masking.

**Themes are folders, not packages.** `apps/desktop/src/shared/theme.ts`
reads a folder holding `manifest.json` (`{ name, author? }`) and whichever of
`theme.css`, `light.css`, `dark.css`, `icons/` and `fonts/` exist, lints each
sheet (no `@import`, no remote `url()`, no `!important`), and lists the user's
own `<shared>/themes/` before the bundled `ember`, `moss` and `ocean`. A theme
has no id, no version and no install path but a folder drop; the Appearance
page opens the folder and removes a user theme from its tile.

**The api has what publishing needs, and no publishing.** `apps/api` runs
Better Auth over Postgres with email and password and the `google`, `github`
and `huggingface` social providers wired where credentials exist
(`apps/api/src/config.ts:33-37`, `auth.ts`); the `account` table stores a
provider's access token (`packages/db/src/schema.ts:68`). `admin.ts` gates
`/admin` on a stored role. `link.tsx` renders a page with `react-dom/server`
from `@hearthscale/ui` components, and `/ui` serves the design system's
stylesheet. There is no registry table, no publish route, no GitHub API call
anywhere in the api or the daemon, and no scanner.

**The site is prerendered and the store on it is a placeholder.** Every page
is written by `apps/landing/scripts/prerender.mjs` at build time and shipped
by a deploy Simon dispatches. The nav's Marketplace link and the pricing
page's "Browse the Marketplace" both point at `#`. The docs root
`apps/landing/docs/marketplace/index.md` describes plan 07's surface.

**The pattern for one surface in two hosts exists.** The documentation mode
(`apps/desktop/src/renderer/src/shell/docs/`) is a fourth shell state that
fetches JSON and Markdown from the site's origin and draws them with
`DocsMarkdown`, `DocsPager`, `DocsUpdated` and `DocsIcon` from `packages/ui`;
the site draws the same pages with the same components and the same
`ui.css`. The api sends `Access-Control-Allow-Origin: *` under `/docs/`. The
realm system draws an installed app's own page in a hardened `<webview>` with
a per-app partition and a narrow bridge, and admits no other source; a remote
page from the site would attach with no hardening, no offline copy and none
of the shell's look. The docs pattern is the one to copy.

## What we copy, and from whom

**Obsidian's community directory, as rebuilt on 2026-05-13.** The developer
signs in, connects GitHub, and submits a repository once; every GitHub release
whose tag equals the manifest's version is a new version, with nothing else
to do. A scanner runs after every release in four sections — the manifest,
the release assets, the source, and build verification — and rates each
finding error, warning, recommendation or pass; errors block, warnings do
not. A dashboard per entry shows the version, the dates, the scan, "Check for
new releases", "Request review", a preview scan of a branch, contributors,
transfer and archive. The README, the icon and the theme's screenshot are
files in the repository; the app downloads the release assets from the
developer's own release; Obsidian hosts no plugin bytes. A developer may keep
the source in a private repository and install Obsidian's GitHub App on it,
and the directory checks that the public build matches. Humans read only
popular, featured and flagged entries, and every other listing says so.
Payment is a listing field — Free, Optional payment, Paid — and never a price.
The developer policies: a LICENSE file, no obfuscation, no client-side
telemetry, no dynamic ads, no self-updating code, disclosed network use,
removal on violation. This plan copies the shape whole and changes four
things, each named in Design: blind artifacts are the default and the source
check is the optional mark; the api answers live instead of a two-hour
mirror; updates apply themselves; the sandbox and the facts carry safety, so
the scan is narrower and stricter.

**The Raycast store and the Mac App Store, for the look.** Raycast: a search
field, a filter row of All, Recently Added and Most Popular, cards with the
icon, the name, the description and the author, and a detail page with a
screenshot strip, the README, the categories and the source link. The App
Store's Discover page: large editorial cards at the top, horizontal rows under
headings, and a categories list; the product page's header block, screenshot
strip, description, "What's New" and Information block. The store here takes
Raycast's density and the App Store's featured cards and categories, with the
filters in one horizontal row and no sidebar.

**The Visual Studio Marketplace, Open VSX and Apple's notary service, for the
gate.** None of the three has a person before a listing goes live: a virus
scan, a secret and blocklist check, an automated scan in minutes. The stores
that read every version by hand — Apple's, Microsoft's, JetBrains' and
Chrome's — are the slow ones, and each has a team. Figma states the reason
this plan follows: "We do not rely on human reviews to audit newly-published
plugins for security as audits can produce false negatives"; safety is the
sandbox.

**Homebrew casks, for hosting nothing.** A cask is a version, a URL on the
vendor's host and a sha256. The store keeps text and a hash; the vendor keeps
the bytes.

**Chrome's code-readability rule, for closed source.** Minified is allowed —
whitespace removed, names shortened, files joined — and obfuscation that
conceals functionality is not. That is the whole line between a blind
artifact this store lists and one it refuses.

## Design

### D1. One catalogue, four kinds, and a category is not a kind

**Decision.** One catalogue lists `app`, `plugin`, `connector` and `theme`.
`kind` is computed, never authored: `isPlugin()` decides between app and
plugin from the manifest, a connector is Hearthscale's own editorial row, and
a theme is a folder whose manifest is a theme manifest. An app that also
publishes a connector is one entry of kind `app`, and the store shows "also a
plugin" from the `publishes:` fact it already carries.

**Categories are tags a developer writes**, one to three per app or plugin,
from one fixed list in `@hearthscale/contract`:

```
chat, writing, coding, research, notes, productivity, communication, data,
finance, design, audio, video, games, education, health, lifestyle,
automation, utilities
```

with the labels "Chat and assistants", "Writing", "Coding and developer
tools", "Research and knowledge", "Notes and documents", "Productivity and
tasks", "Communication", "Data and spreadsheets", "Finance", "Design and
images", "Audio and music", "Video", "Games", "Education", "Health",
"Lifestyle", "Automation", "Utilities". `AppManifest` gains
`categories?: string[]`; `parseAppManifest` refuses a name outside the list or
more than three; the scanner (D6) refuses a store entry with none. A
dev-linked app needs none. Connectors and themes carry no categories: the
kind filter is their category.

**Payment is a disclosure, never a price.** `AppManifest` and the theme
manifest gain `payment?: 'free' | 'optional' | 'paid'`, Obsidian's three words;
the scanner refuses a store entry without one; the listing prints "Free",
"Optional payment" or "Paid" and nothing else. What a `paid` entry gates, and
how, is the developer's own key or account inside the app, as at Obsidian;
what Hearthscale could gate is written in
[`../SOMEDAY.md`](../SOMEDAY.md) under **Paid apps on a store that hosts
nothing** and waits on pricing.

### D2. The registry is a service inside the api, served live

**Decision.** The catalogue lives in Postgres and the api answers it live:
`GET /api/market` is the whole catalogue with an `ETag` derived from the
newest change, `GET /api/market/:id` is one entry, and the site's
`/marketplace` pages are rendered by the api from the same rows on every
request (D10). Plan 07's registry repository, its crawler, its compiled file
on GitHub Pages, its `status.json`, its `removed` list and the
`apps.hearthscale.com` host are **not built**. The daemon's `REGISTRY_URL`
becomes `https://hearthscale.com/api/market`; its conditional GET, its cache
and its six-hour rhythm are unchanged, and the seed stays
`bundled/registry.json`, regenerated from the live catalogue by a script and
carrying the three first-run rows with `data:` icons. The route sends
`Access-Control-Allow-Origin: *` like `/docs/`, so the desktop's renderer may
read it too.

**What the entry carries.** `MarketEntry` becomes:

```ts
interface MarketArtifactEntry {
  // kind 'app' | 'plugin' | 'theme'
  kind;
  id;
  name;
  version;
  api; // api: apps and plugins only
  description; // the manifest's one line
  categories: Category[]; // apps and plugins; [] for a theme
  payment: 'free' | 'optional' | 'paid';
  author;
  homepage;
  license; // license: GitHub's SPDX id, or "Other"
  url;
  sha256;
  bytes; // the asset on the developer's release
  icon: string | { light: string; dark: string }; // https: (raw.githubusercontent.com at the tag) or data:; a pair is one picture per colour scheme (2026-09-19)
  screenshots: string[]; // https: at the tag, at most five
  readme: string; // https: at the tag
  source: {
    repo: string;
    publisher: string;
    firstPublished: string;
    verified?: { repo?: string; at: string };
  }; // D7
  facts: string[]; // apps and plugins; a theme's are []
  publishedAt: string;
  updatedAt: string; // the first listing, this version's release
  featured?: true; // D10, written by an admin
  theme?: { shape: boolean; light: boolean; dark: boolean; icons: boolean; font: boolean }; // themes only
}
```

The connector entry is unchanged. Every picture is an address on GitHub's
raw host at the release tag — `https://raw.githubusercontent.com/<o>/<r>/<tag>/…`
— so it is immutable per version and the catalogue stores no bytes. The
README is read live by whichever host draws the detail page: the api on the
site, `fetch` in the desktop's renderer (GitHub's raw host answers with
`Access-Control-Allow-Origin: *`), rendered with `DocsMarkdown` in both.

**Removal.** An entry a publisher archives or an admin removes leaves the
catalogue. The daemon's refresh sees an installed id gone and the app's
settings page carries one line, "No longer listed in the Marketplace"; the
installed copy keeps working. There is no remote kill switch.

### D3. Publishing is a sign-in, a repository and a release

**Decision.** A developer signs in on hearthscale.com with GitHub — the
`github` provider Better Auth already mounts — opens **Publishing** under the
account, and submits one thing: a public GitHub repository, as their own or
as one of an organization they are a public member of. The api checks that
ownership through GitHub's API with the OAuth token Better Auth stored,
reads the repository's latest release, runs the scan (D6), and lists the
entry when the scan passes. From then on **a release is a version**: the tag
equals the manifest's `version`, one zip named `<id>-<version>.zip` from
`hearthscale pack` is attached, and nothing else is done. The id is claimed
by the first repository that lists it; a later repository with the same id
is refused with that reason on its dashboard.

**A repository may hold several packages** (2026-09-19): an app and the
plugins it ships, each in a folder of its own. `hearthscale pack` at the
root packs every folder holding a manifest, one zip each, and refuses
folders whose versions disagree, because one release has one tag. The
release carries every zip; the scan reads each, finds the folder each
package stands in from the manifests in the tree, reads the icon, the
screenshots and the README there, and writes one row per package under the
same repository and publisher. A zip whose id has no row yet, on a later
release, becomes a new row. The app names the plugins it wants beside it in
`recommends`, and each installs and updates on its own.

**An icon per colour scheme** (2026-09-19): a manifest's `icon` is one
picture for both schemes, or `{ "light", "dark" }` naming the picture each
scheme wears — `icon.svg`, `icon.png` or a path under `assets/`. A single
picture stands for both. The scan checks each named file in the archive and
at the tag and lists the pair; the store, the dashboard and the client draw
both pictures and the root's `data-theme` shows the one the scheme wears,
so a scheme change swaps them with no script. Connectors carry no icon of
their own — the ui's brand marks stand for them. The bundled Schedules app
wears a dark glyph on light and a white one on dark.

The dashboard per entry, after Obsidian's: the listed version, the dates,
the release count, the scan of the latest release with every finding, "Check
for new releases", "Request review" (a re-scan of the current release),
"Add a source repository" (D7), and "Archive". No listing field is edited
on the site: the icon, the screenshots, the README, the categories and the
payment kind all live in the repository, so a developer changes them with a
release and the dashboard has nothing to write. A failed scan is mailed to
the publisher where the api can send mail, and shown on the dashboard
always.

Connector rows are written by an admin through `/api/admin/market`, which
takes the same shape the seed holds today; they are the only hand-written
entries and the only ones with no repository.

### D4. The developer's own release is the host

**Decision.** The entry's `url` is the asset's own address on the developer's
release, `https://github.com/<o>/<r>/releases/download/<tag>/<id>-<version>.zip`.
Hearthscale mirrors nothing and stores no bytes; the api computes `sha256`
and `bytes` from the asset it scanned and the installer refuses anything
else, so a release edited after the scan installs nowhere and the next poll
flags it. GitHub documents no bandwidth limit on release assets. A private
repository cannot be the release repository, because its assets are not
addresses; a developer with private source publishes the built zip from a
public repository holding only releases, and adds the source under D7.

### D5. New releases are found by asking, and by a button

**Decision.** The api polls every listed repository's `releases/latest` with
an `If-None-Match` every five minutes, in one loop, authenticated with a
token in the api's environment (`GITHUB_TOKEN`); GitHub documents that a
`304` costs nothing against the limit, so the cadence does not bind. A tag
that differs from the listed `version` starts the scan of that release. The
dashboard's "Check for new releases" runs the same read at once. No webhook
receiver is built: a poll of one request per repository fails safe, and the
button covers the impatient case. GitHub's own `download_count` on the
asset is the only count this store could ever show, and it is not read at
launch (Deferred).

### D6. The scan reads the built code, and the facts are the measure

**Decision.** The scan runs inside the api, on the asset alone, and executes
nothing a developer wrote. Its sections and findings, each an error, a
warning or a pass:

- **The archive.** Plan 07 D3's rules — the caps, no `..`, no absolute path,
  no duplicate name, `app.json` (or the theme manifest) at the root — errors.
- **The manifest.** Through `parseAppManifest`, the one validator; `version`
  equal to the tag; `api` an integer; `categories` and `payment` present for
  a store entry; `license` present in the manifest and a LICENSE file in the
  repository (GitHub's licence API names it) — errors. `facts` derived by
  `consentedFacts` and written to the entry.
- **The imports.** `backend.js` may require `@hearthscale/app` and Node's
  own modules and nothing else; `ui.js` may import nothing outside the
  archive — errors. This is the rule that keeps a bundled dependency from
  reaching the machine unread.
- **Dynamic code.** No `eval`, no `Function(`, no `vm` module, no `import()`
  or `require()` of a computed name, no loading of code fetched at run time —
  errors, the rule Apple 2.5.2 and Microsoft 10.2.2 both state.
- **The network.** Every host named as a string in the code is compared with
  `disclosures.network`; an undisclosed host is an error. A disclosed host
  the code never names is a warning. Obsidian cannot do this; it has no
  disclosure list.
- **Concealment.** Minified is allowed. Encoded payloads decoded at run time,
  string tables that hide identifiers, and code whose strings are assembled
  from character codes are errors, judged the way Chrome judges readability.
- **The pictures and the text.** `icon.svg` or `icon.png` at the root under
  256 KB; up to five files in `screenshots/` as PNG, JPEG or WebP under 2 MB
  each, in name order; a README — errors when absent, warnings when a
  screenshot exceeds the size.
- **A theme** (D9): the theme lint, the known file set, no file outside it —
  errors.

An error withholds the version and leaves the previous one listed; a first
submission with an error is not listed. Every finding names the file and the
line where one exists. The listing's safety line is derived, never claimed:
"Scanned <date>. Nobody has read the source." — or, under D7, "Build
verified from <repo> on <date>."

### D7. Verified source is an optional mark, built on GitHub's runners

**Decision.** A developer may add a source repository, public or private,
by installing the **Hearthscale GitHub App** on it and naming it under
**Verified source** on the entry's dashboard. For the listed version, and
for every release from then on, the api starts a run in the Hearthscale
repository `hearthscale-verify` with a repository dispatch carrying the
id, the tag, the source and the asset's address; the run mints a read
token from the App, checks the tag out, installs the package's
dependencies from its lockfile with no lifecycle script, builds the
package the way `hearthscale pack` does with the same esbuild release, and
compares every file with the release's asset. It writes the outcome as a
file in the verify repository, `results/<id>-<tag>.json`, which the api
reads on its poll and on the dashboard's press. A match writes
`source.verified` and the listing's mark, naming the source where it is
public; a mismatch, or an App not installed, writes a warning on the
version's scan and withholds nothing. The developer's code runs on
GitHub's runner and never on the Lightsail box; the api holds no App key,
only a token with contents read and write on the verify repository, which
is how it starts a run and reads what it left. Losing the App's access
reads as an outcome, since the run cannot mint its token.

### D8. Install means enabled, and an update applies itself

**Decision.** `POST /market/install/:id` enables the app it installed: after
the swap it waits for the supervisor's `found` record and calls
`AppSupervisor.enable`, which mints the grants from the same `facts` the
store page showed and the installer re-derived. The app appears in the
sidebar at once. This reverses plan 07's "install is not enable" and its
"nothing is ever installed automatically", and it holds because the store
page draws every consent fact before the press, the installer refuses an
entry whose facts disagree with the manifest, and the sandbox stands under
both.

Three things stay. An app that arrives by a folder drop or `hearthscale dev`
still shows the enable card, because no page showed its facts. An update
whose `consentedFacts` widen still parks the app in `needs-review` with the
difference shown, and the desktop's existing notification names it. Where an
app's model requirement matches nothing on the machine, the rows the matcher
offers move onto the store page above Install (plan 07 D3's card content, on
the page that now has the press).

**Updates apply themselves.** The daemon's six-hour refresh, and every
Marketplace open, compares each installed id's version with the catalogue's
and installs a differing one through the same path; a widened one parks as
above. The api-major gate is unchanged in both directions. Themes update the
same way from the client (D9).

### D9. A theme is a fourth kind, packed the same way, installed by the client

**Decision.** The theme manifest becomes `{ id, name, version, description,
author, payment }`, `id` under `APP_ID_PATTERN`. The theme manifest type and
the sheet lint move from `apps/desktop/src/shared/theme.ts` into
`@hearthscale/contract`, so the CLI, the scanner and the client run one
validator. `hearthscale pack` packs a theme folder into `<id>-<version>.zip`
with the same archive rules, and prints the release tag. The bundled
`ember`, `moss` and `ocean` gain the three fields.

A theme installs **client-locally**, never through the daemon: the desktop's
main process downloads the asset, checks `bytes` and `sha256`, unpacks under
the same caps into `<shared>/themes/.staging/<id>-<version>`, lints every
sheet, and renames into `<shared>/themes/<id>`; the existing watcher lists
it. Install leaves the worn appearance alone; **Apply** on the tile writes
only the axes the theme supplies, as the Appearance page does today. The
Shell checks installed user themes against the catalogue at start and every
six hours and updates a differing one silently, since a theme has no facts.
Removal is the tile's existing trash. A paired remote surface browses themes
and installs none, since the folder is this machine's.

### D10. One store surface in `packages/ui`, two hosts, no sidebar

**Decision.** The store is a set of components under `packages/ui/src/market/`
that take entries and draw them, with the install control as a slot the host
fills. **Browse:** one horizontal row holding the kind switch (All, Apps,
Plugins, Connectors, Themes), the categories as chips, a search field and a
sort (Name, Newest, Recently updated); above the grid, the featured cards —
large, with the entry's screenshot behind the name, at most three, chosen by
the `featured` flag an admin writes; then the grid of cards, each with the
full-colour logo, the name, the one-line description, the publisher and the
kind or category chips. **Detail:** the header block (logo at 96 px, name,
publisher, version, categories, payment kind, the install control), the
screenshot strip, the README, "What it asks for" from `facts` with the model
rows of D8 where they apply, the provenance line, the safety line of D6, and
"Also from <publisher>". Every logo is drawn as an `<img>` in full colour, an
SVG in an image element runs no script, and the sidebar's `AppIcon` draws
the installed app's own file the same way, so an app looks the same in the
store and in the sidebar. The monochrome mask stays only for the kind's role
mark where an entry names no icon.

**The site** mounts the components at `/marketplace`, `/marketplace/<kind>`
and `/marketplace/<id>`. The landing builds the frame — the nav, the footer,
the head — into `dist/marketplace.html` with one slot, and the api fills the
slot on every request with the components rendered by `react-dom/server`
from the live rows, plus the rows as JSON for hydration by the landing's
bundle. The nav's Marketplace link and the pricing page's button point at
`/marketplace`. Each detail page carries a `SoftwareApplication` entry, its
own title, description, canonical address and pictures, and the api's
`/sitemap.xml` appends every entry to the prerendered file. The site's
install control is **Open in Hearthscale**, `hearthscale://install?id=<id>`,
which opens the client's store page for that entry; where the client is not
installed, the download page.

**The desktop** gains a `market` shell mode beside `docs`: the sidebar stays
the ordinary one with the foot button lit, and the inner window draws the
components with the toolbar's home, crumbs and search. The install control
calls the daemon and shows the phases. The settings page `market`, its
`CorePageId`, the settings nav row and `settings/pages/Marketplace.tsx` are
deleted; `docs/map.json` loses the `market` page and gains the mode's own
target.

The look of both hosts is Simon's design pass (slice 14), after the
technical build stands.

### D11. Policies, and what the store asserts

**Decision.** The developer policies are published on
`/docs/developers/publish/policies` and accepted on the submission form: a LICENSE file, any licence; no
obfuscation that conceals purpose; no client-side telemetry; no dynamic ads;
no self-updating code; network use disclosed in the manifest, which the scan
enforces; closed source allowed, and said so on the listing; removal on
violation, with an installed copy left working. The store asserts two facts
and no promise: the hash matches what was scanned, and the asset came from a
release in the repository the entry names by a publisher who owns it. No
reviewed badge, no ratings, no turnaround.

### D12. What leaves the machine

The desktop reads the catalogue from `hearthscale.com` with a conditional
GET that carries an `ETag` and nothing else, on the same rhythm and under
the same condition as today. Pictures and READMEs load from GitHub's raw
host, which keeps an access log Hearthscale does not control; the privacy
page's existing line about the catalogue's host now names GitHub. The api
logs no reader.

### What this plan assumes from other plans, and gives them

- **From 03:** the account and the GitHub provider; the dashboard sits under
  `/account`.
- **From 07:** the installer (D3), `hearthscale pack`, the connector install,
  the facts vocabulary, `recommends`.
- **From 09:** the theme folder and its lint, which move to the contract.
- **From 11:** the docs root `marketplace`, rewritten by slice 13; the
  `hearthscale://` scheme built with the documentation.
- **From 12:** the onboarding's Ash step installs and enables in one press
  (D8) and reads the same store page.
- **To 08:** the app's settings page loses the update button and gains the
  "No longer listed" line.

## Build order

Fourteen slices in three phases. A slice in phase B does not wait on phase C,
and 11 and 12 wait on 9.

### Phase A — The shape, in the contract and the daemon

**1. The entry shape, the category list, and the theme manifest. [agent]**
_Goal:_ every reader of the catalogue speaks the shape of D2.
_Changes:_ `packages/contract`: `MarketEntry` as D2 writes it, `theme` in
the kind union, `CATEGORIES` with labels, `AppManifest.categories` and
`.payment` parsed by `parseAppManifest`, the theme manifest type and the
sheet lint moved from `apps/desktop/src/shared/theme.ts` with the desktop
importing them; `packages/app-sdk/app.schema.json` gains both fields;
`apps/hearthp/src/cli.ts` `pack` accepts a theme folder and prints the tag;
the bundled themes gain `id`, `version`, `description`; `bundled/registry.json`
gains the new fields for its three rows, with `screenshots: []` and a
`readme` address; `Marketplace.tsx` and `market.ts` compile against the
shape without behaviour change.
_Verified:_ `pack` on `examples/coding-app` prints the tag and the facts and
refuses a fourth category; `pack` on `apps/desktop/resources/themes/ember`
writes `ember-<version>.zip`; the dev client lists the seed unchanged; the
Appearance page wears all three bundled themes.

**2. Install means enabled, and updates apply themselves. [agent]**
_Goal:_ D8.
_Changes:_ `market.ts` `installArtifact` awaits the `found` record and calls
`enable`; the refresh loop installs a differing installed version; a widened
update lands in `needs-review` and the existing notification names it;
`settings/pages/App.tsx` loses the update button and gains "No longer listed
in the Marketplace" from the refresh; the onboarding's Ash step reads the
new state.
_Verified:_ on the dev client, Install on Ash from the seed puts Ash in the
sidebar with no card; a scratch registry with Ash at a bumped version and
identical facts updates it at refresh with no card; the same with a widened
fact parks it with the difference shown; removing the row from the scratch
registry shows the line on Ash's page and Ash still runs.

**3. The catalogue address. [agent]**
_Goal:_ the daemon reads `https://hearthscale.com/api/market`.
_Changes:_ `REGISTRY_URL`; the `[blocked]` note in `NOT-BUILT.md` about the
scratch host closes; the seed script `scripts/seed-registry.mjs` writes
`bundled/registry.json` from `GET /api/market` filtered to the three ids.
_Verified:_ against the local api of slice 4, the daemon's refresh answers
200 then 304, and the seed script reproduces the checked-in file.

### Phase B — The registry service

**4. The tables and the public catalogue. [agent]**
_Goal:_ D2's routes answer from Postgres.
_Changes:_ `packages/db`: `market_entry` (id, kind, owner user id, repo,
source repo, state `listed | withheld | archived | removed`, the entry as
JSON, `featured`, timestamps) and `market_scan` (entry id, version, findings
as JSON, result, at); migration `0014_market`; `apps/api/src/routes/market.ts`
with `GET /api/market` (`ETag`, `Vary`, CORS `*`), `GET /api/market/:id`,
and the admin routes for connector rows and `featured`; the seed's three
rows inserted by the admin route.
_Verified:_ `curl` shows the catalogue with the seed rows, a `304` on the
`ETag`, one entry by id, a 404 for a stranger; the daemon of slice 3 reads
it.

**5. Sign in with GitHub, the submission and the ownership check. [agent]**
_Goal:_ D3's first half: a repository becomes an entry.
_Changes:_ `POST /api/market/submit { repo }` under the session: the
publisher's GitHub login from the `account` row, the repository's owner
compared with it or with the organizations the login is a public member of,
the id claim, the first scan (slice 6), the row; `GET /api/market/mine`;
`POST /api/market/:id/archive`; `apps/landing` gains **Publishing** under
`/account` with the list, the form and the policies to accept.
_Verified:_ with a seeded session whose `account` row names a real GitHub
login, submitting a repository that login owns lists it; one it does not
own is refused by name; a second repository claiming a listed id is refused;
Archive removes the entry from the catalogue and the daemon's refresh shows
the line of slice 2. The GitHub sign-in itself waits on the OAuth client
(**What is blocked**).

**6. The release watch and the scan. [agent]**
_Goal:_ D5 and D6: a release becomes a version, or a finding.
_Changes:_ `apps/api/src/market/watch.ts`, the five-minute loop with
`If-None-Match` and the `GITHUB_TOKEN`; `apps/api/src/market/scan.ts` with
the sections of D6 over `fflate`'s `unzipSync` and the contract's parsers,
the hash and the byte count, the raw addresses of the icon, the screenshots
and the README at the tag, GitHub's licence API; findings stored, errors
withholding, mail where configured; "Check for new releases" and "Request
review" as `POST /api/market/:id/check` and `/rescan`.
_Verified:_ a scratch repository under the agent's reach with `pack`'s zip on
a release lists within one poll; a release whose code names an undisclosed
host is withheld with the file and line in the findings and the previous
version stays listed; a re-tag of the same version with changed bytes is
flagged; `eval` is an error; a minified bundle passes; a missing LICENSE is
an error; the unauthenticated 60-per-hour limit suffices for the
verification run and the token is named in the environment.

**7. The publisher dashboard. [agent]**
_Goal:_ D3's second half, on the site.
_Changes:_ `/account/publishing/<id>`: the version, the dates, the release
count, the findings grouped by section with their ratings, the two buttons,
"Add a source repository" (its action lands in slice 8), Archive; the
account page's menu links it.
_Verified:_ every state slice 6 produces reads correctly on the page; the
buttons call the routes and the page reflects the answer; archived entries
show as such.

**8. Verified source through GitHub's runners. [blocked]**
_Goal:_ D7.
_Changes:_ the `hearthscale/verify` repository with one workflow on
`repository_dispatch`; the api dispatches it with the installation id, the
repository and the tag, and takes `POST /api/market/:id/verify` under a
secret; the dashboard's "Add a source repository" opens the App's
installation page and links the repository; the listing's mark and the
safety line.
_Blocked on:_ the Hearthscale GitHub App (`Contents: read`, installable by
anyone, its private key in the api's environment and the verify
repository's secrets) and the `hearthscale/verify` repository.

### Phase C — The surface

**9. The store components. [agent]**
_Goal:_ D10's browse and detail, host-free, in `packages/ui/src/market/`.
_Changes:_ `MarketBrowse` (the filter row, the featured cards, the grid),
`MarketDetail` (the header, the strip, the README through `DocsMarkdown`,
the facts, the provenance and safety lines, the "also from" row), the
`install` slot, the `hs-market-*` rules in `shell.css`, `.design-sync`'s
source map and conventions; `EntryMark` and `AppIcon` draw an `<img>`.
_Verified:_ a preview in `.design-sync/previews` renders the seed and a
hand-written entry with five screenshots in both schemes; the sidebar draws
Ash's icon in colour.

**10. The site's marketplace, rendered live by the api. [agent]**
_Goal:_ D10's site half, indexed.
_Changes:_ `apps/landing` builds `dist/marketplace.html` as the frame with
the slot and hydrates the components from the injected rows; the nav link
and the pricing button; `apps/api/src/routes/market-site.tsx` renders the
three page shapes into the frame with `react-dom/server`, the head per page,
`SoftwareApplication` JSON-LD, and `/sitemap.xml` appending the entries;
the `hearthscale://install?id=` handoff and the download-page fallback; the
`Access-Control` and cache headers.
_Verified:_ the audit script's checks on `/marketplace` and one detail page
— title, description, canonical, Open Graph, one h1, JSON-LD, sitemap
entry, robots; the page paints with JavaScript off; a new listing appears
on the next request with no deploy; the handoff opens the client's page.

**11. The desktop's store mode. [agent]**
_Goal:_ D10's desktop half, and the settings page gone.
_Changes:_ `shell/market/MarketView.tsx` and the `market` state in
`Shell.tsx`, the foot button and its rail twin opening it and lit while it
is open, the toolbar with search, the install control over the daemon's
route and phases, `hearthscale://install` landing on the entry; delete
`settings/pages/Marketplace.tsx`, the `market` `CorePageId`, its nav row and
its docs target; the onboarding's Ash step opens the same view.
_Verified:_ on the dev client, browse, filter by kind and category, sort,
search, open an entry, Install, and see the app in the sidebar; the
handoff from the site lands on the entry; Escape leaves the mode; the
settings search no longer offers the page.

**12. Themes in the store. [agent]**
_Goal:_ D9 end to end.
_Changes:_ preload and main gain `installTheme` and `checkThemes`; the
staging, the hash, the lint and the rename; the Shell's six-hour theme
check; the Appearance tile's "From the Marketplace" line and its existing
trash; the store's theme card and detail with the axes the entry names and
Apply after Install.
_Verified:_ a scratch theme repository with `pack`'s zip lists; Install
puts the folder under `<shared>/themes/`, the tile appears, Apply wears it;
a bumped release updates the folder silently at the check; the trash
removes it; a zip with a sheet that fails the lint is refused by name.

**13. The documentation and the policies. [agent]**
_Goal:_ the docs root `marketplace` says what the store does; the
developer docs say how to publish to it.
_Changes:_ `apps/landing/docs/marketplace/index.md`: browsing and
installing (D8's one press, updates, themes), what the store asserts.
`apps/landing/docs/developers/publish/`, a folder under the Developers root:
publishing in three steps, the scan's sections and what an error is, the
dashboard, packaging (`pack` for an app, for several packages in one
repository and for a theme, the pictures folder, the manifest's fields),
verified source, the developer policies of D11; the privacy page's line names
GitHub's host; plan 07's wording leaves; `?` targets updated.
_Verified:_ the link check passes; every route and control named exists;
no page states a price or a fee.

**14. The design pass, both hosts. [needs Simon]**
_Goal:_ the store looks like Hearthscale.
_Changes:_ Simon's own pass over slices 9 to 11 on the running site and
client, as with onboarding; what he changes is recorded here as dated
decisions.

## What waits on Simon — 2026-09-19

The build of 2026-09-19 left these, and nothing else, for Simon; the
register in [`NOT-BUILT.md`](NOT-BUILT.md) carries the same list with its
reasons.

1. **Register a GitHub OAuth client** for `https://hearthscale.com` (callback
   `/api/auth/callback/github`) and set `GITHUB_CLIENT_ID` and
   `GITHUB_CLIENT_SECRET` in the api's environment, so a publisher can connect
   GitHub under **Publishing**.
2. **Set `GITHUB_TOKEN`** in the api's environment — a fine-grained token with
   public read access — so the release watch runs under the five-thousand-an-hour
   limit.
3. **Dispatch the deploy.** It carries migration `0014_market`, the two
   marketplace frames, the live pages and the documentation. Until it runs the
   client's catalogue at `hearthscale.com/api/market` is empty and the seed
   stands.
4. **Release Ash and Artifacts from their own repositories** with
   `categories`, `payment` and `license` in `app.json`, and an icon, a README
   and a LICENSE at the tag; then submit each once under **Publishing**, and
   run `node scripts/seed-registry.mjs github ash artifacts` to write the seed
   from the live rows.
5. **For slice 8**, done 2026-09-19: the Hearthscale GitHub App exists as
   `github.com/apps/hearthscale`, the `T-R3x3r/hearthscale-verify` repository
   holds the workflow and the App's key, and `GH_VERIFY_TOKEN` joins the
   production secrets with the deploy.
6. **The design pass** over the store on the site and in the client, slice 14.

## Open questions for Simon

**None.** The eight this plan carried are decided (2026-09-18 and
2026-09-19): api-rendered and live; full-colour logos; kind and category
separate, several categories per entry; install means enabled and updates
apply themselves; publishing in Obsidian's shape with no human step; blind
artifacts by default and verified source as the optional mark; the
developer's release as the host; pictures and README from the repository at
the tag.

## What plan 07 says that this plan supersedes

| Plan 07                                                                                                                               | Here                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| D1: `registry/<id>.json` files compiled by an Action into `registry.json` on GitHub Pages at `apps.hearthscale.com`                   | D2: rows in Postgres, served live by the api at `hearthscale.com/api/market`                                                 |
| D1: three kinds                                                                                                                       | D1: four kinds, a category list, a payment kind                                                                              |
| D2: "the third thing we host … two static files on GitHub's own infrastructure"                                                       | D2: the api hosts the catalogue; nobody hosts the bytes                                                                      |
| D3: "Nothing is ever installed automatically"; install is not enable                                                                  | D8                                                                                                                           |
| D4: the registry GitHub App as the publish signal; a scheduled crawl; the mirror of every artifact; `status.json`; the `removed` list | D3, D4, D5: a sign-in, a submission, a poll of the developer's own release; the dashboard; archive and removal as row states |
| D4: "The registry never executes an author's code"                                                                                    | Kept for the api; D7 runs the developer's build on GitHub's runner, optionally                                               |
| Theme catalogue and installation, mapped 2026-09-10                                                                                   | D9, built                                                                                                                    |
| Slice 7: the Marketplace as a settings page                                                                                           | Slice 11: a shell mode, the settings page deleted                                                                            |
| Slices 8, 12, 13                                                                                                                      | Slices 4 to 8 and 13                                                                                                         |
| Deferred: "A code scan and an OSV check on submissions"                                                                               | D6 builds the scan; the OSV check stays deferred                                                                             |
| Deferred: "Download counts … GitHub's own `download_count` may be summed"                                                             | Deferred here too; the asset carries it                                                                                      |

## Deferred

| Left out                                                                  | Trigger that brings it back                                                             |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Hearthscale gating a paid app's run; any price on a listing               | Pricing decided (`../SOMEDAY.md`, **Paid apps on a store that hosts nothing**)          |
| A webhook from the GitHub App in place of the five-minute poll            | The poll's cadence binding, which at one `304` per repository it does not               |
| An upload endpoint, for a publisher with no GitHub repository             | A publisher who asks; the entry's `url` may already be any `https:` address with a hash |
| Sorting by GitHub's download count, "popular"                             | The catalogue outgrowing name order; GitHub's asset carries the count                   |
| Ratings and reviews                                                       | Never at this scale                                                                     |
| A reviewed badge, a review queue, a turnaround                            | A person to staff it                                                                    |
| An OSV check of a verified-source entry's lockfile                        | The first verified-source entry                                                         |
| A per-entry version history                                               | A supported major older than the current one                                            |
| Transfer of an entry between accounts; contributors credited on a listing | The first request                                                                       |
| A remote kill switch                                                      | A policy incident the "No longer listed" line cannot answer                             |
| Namespacing an id by its publisher                                        | A squatted id that matters                                                              |
| Editorial rows and collections beyond the `featured` flag                 | The catalogue holding more than one screen                                              |
| The store on a paired remote surface installing themes                    | The folder is the local machine's                                                       |

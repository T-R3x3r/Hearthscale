# 07 — Plugins, connectors and marketplace

## State against the code — 2026-09-21

Built: slices 1, 2, 3 (the address is plan 13's), 4, 6, 9, 10 and 11. Not
built: slice 5 (no connector GitHub App) and the client id of slice 12's row,
which plan 13's admin row carries as a placeholder. Superseded by plan 13:
slices 7, 8 and 13, D1, D2 and D4. The theme kind and the theme install this
plan's 2026-09-10 section says do not exist are plan 13's slice 12;
`hearthscale publish` and the version history are built and leave the
Deferred table. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

_2026-09-19:_ **the registry, the hosting and the publishing of this plan are
superseded by [`13-marketplace.md`](13-marketplace.md)** — D1, D2 and D4, the
theme section of 2026-09-10, and slices 3 (the address), 7, 8, 12 and 13. D3's
installer, D5 to D8 and the schedules section stand. Where the two disagree,
plan 13 wins.

Date: 2026-09-05, revised 2026-09-06. Branch `feat/greenfield`, HEAD `0002c8d`.
Repository `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`. Every path
below is relative to that root unless it is absolute.

## The ask

> the plugin/app marketplace

> add some default mcp connectors such as GitHub, slack

> maybe make schedules a default plugin but a plugin so that any other agent
> can call it to schedule anything in their agent, so the plugin becomes the
> central point for all schedules across agents (if this is possible with the
> current plugin architecture, so the only difference would be that it moves
> from a core element to a plugin and any other agent can use it) but it ships
> with the app always, just like the browser

## Where we stand

Drawn from `_research/codebase-apps-connectors-scheduler.md`,
`_research/codebase-canon-digest.md`, `_research/ext-marketplace.md`,
`_research/ext-mcp-connectors.md` and `_research/codebase-permissions.md`, all
read in full, with the cited files re-read in the working tree.

### The app substrate exists; distribution does not

An app is a folder under `<data>/apps/<id>/` with `app.json`, and
`AppSupervisor` (`packages/platform/src/apps.ts`) watches that folder,
parses each manifest once its size and mtime hold still across two 300 ms
windows, computes the `ui.js` hash, and answers `GET /app` with
`AppCatalogEntry { manifest, state: 'found' | 'enabled' | 'needs-review' |
'quarantined', review?, ui, error? }`. Enable mints one `fs.read` grant per
disclosed path, writes `apps.json` with the consented facts **verbatim** (not a
hash), appends `app.enabled` to `authority.jsonl` and creates
`~/Hearthscale/<App name>/` when `projects: true`. A changed manifest that
widens the facts parks the app in `needs-review`.

Everything after "a folder appears" is built. Nothing before it is. There is
no install route, no download, no verification, no update check and no
uninstall. The two writers of the apps tree are `installBundledApps`
(`packages/platform/src/boot.ts:453-484`, a version compare then `rm -rf` and
`cp -r` per folder in `bundled/`) and `POST /app/dev` behind the daemon's
`dev: true` flag. `hearthscale pack` (`apps/hearthp/src/cli.ts:212-239`)
writes a `<name>-dist/` folder plus a per-file `sha256.json` that **nothing
reads**, and prints the `require()` import list. Under code principle 2 that
file is dead today.

Related gaps the same digest records: `manifest.api` is never compared with
the host's major, so the `api.mismatch` error of §7.7 has no producer;
`hearthscale doctor` does not fail non-SDK imports although §7.5 says it does;
`packages/app-sdk/app.schema.json` still lists the deleted `connectors` field
and lacks `publishes`, `recommends`, `sessions` and `projects`; and the
scaffold points `$schema` at `https://hearthscale.com/app.schema.json`, which
`apps/landing` does not serve — 11-8 copies the file into the landing's `dist/` at
build time, so it resolves at the `$id` it already carries.

The shell already draws the destination-less surface. `Sidebar.tsx:493-508`
renders a `<span className="hs-glassbtn">` holding `MarketGlyph` with
`title="Plugin Marketplace (coming soon)"` and **no click handler at all**;
`:992-1004` is the expanded row, text "Plugin Marketplace". `UiIconName`
already has a `marketplace` role mapped to `MarketGlyph`
(`packages/ui/src/ui-icons.tsx`), which is `remix('market', 'apps-fill')`.
There is no "Remove app" item anywhere in the renderer.

### Connectors: transports, auth, attachment, budget

`ConnectorConfig` (`packages/contract/src/platform.ts:476-495`) is `id`,
`transport` (`{ kind: 'stdio'; command; args? } | { kind: 'http'; url } |
{ kind: 'app'; app }`), `enabled`, `timeouts?`, `envSecrets?` (env var →
`connector:<id>/…` keychain reference), `endpoints?`, `clientId?`. States are
`disabled | connecting | connected | needs_auth | needs_client_registration |
failed`. There is **no `headers` field on the http transport**, and the only
credential path for http is an OAuth bearer token
(`packages/platform/src/connectors.ts:443-446`).

`packages/platform/src/oauth.ts` implements RFC 9728 → RFC 8414 → OIDC
discovery, loopback-only redirects, PKCE S256, `state`, `resource` taken from
the configured URL, dynamic registration, and keychain storage under
`connector:<id>/oauth`. Measured against the MCP authorization spec it is
missing: `WWW-Authenticate` parsing, the `scope` parameter entirely, `resource`
from the protected-resource document, the `code_challenge_methods_supported`
refusal, `403 insufficient_scope` step-up, any confidential-client path, and
the device authorization grant.

Attachment follows `docs/archive/DESKTOP.md` D11: `PUT/DELETE/PATCH
/connector/attach/:app/:connector`, stored in `connector-grants.json` as
`{ bindings: { app, connector, disabled? }[], pins: Record<connector,
Record<tool, sha256(description)>> }`. `toolsFor(app)`
(`connectors.ts:692-705`) emits one `Tool` per **pinned** tool named
`<connector>_<tool>`, `origin: 'connector'`, `outbound: true`. An unpinned
tool reaches no agent — the pin map is already a per-tool switch, it simply has
no UI and no durable "off" state.

Two things bite a real connector. First, `consent.ts:170` —
`if (tool.origin === 'connector') return { run: true, by: 'grant' };` — so no
connector tool ever raises a card, whatever its `mutating` flag; on Windows
`canFenceConnectors()` is false, so a third-party MCP tool has neither a fence
nor a card. Second, the tool budget: `TOOL_BUDGET_FRACTION = 0.25` of a 16,384
token context is 4,096 tokens for every definition, and the refusal text names
`a.tools.connector(slot, { include, max })`, **a method that exists in neither
`app-host.cjs` nor the SDK**.

The browser is the working proof that a plugin can publish a connector:
`bundled/browser/app.json` declares `"publishes": { "connector": "browser" }`,
no agent, no `contributes.main`, 19 tools; `boot.ts:332-362` `syncPublished`
upserts `{ kind: 'app', app }` when the app is enabled; `apps.executePublished`
(`apps.ts:1566-1599`) runs the tool over the host RPC and holds the caller's
`origin.read` grant against any gate the result carries.

### The scheduler

`packages/platform/src/scheduler.ts` owns two populations: `declared` (rebuilt
from each enabled manifest, never saved) and `created` (persisted to
`<data>/schedules.json`). `fire()` stamps `lastFiredAt`, calls
`options.fire(spec)` → `server.runScheduled(spec)`, and saves **only when
`!spec.declared`**. `runScheduled` (`server.ts:1890-1932`) calls
`apps.agent(spec.app)` and returns silently on null — so a trigger owned by a
plugin (no agent) never fires a turn.

Runtime creation goes through `apps.ts:1250-1285`: it needs `uses:
['scheduler']`, raises one `schedule` ask **with no session id** (so it renders
as a global card and falls to the file-open branch of `GlobalAskBody`), records
a `schedule` grant subject to the calling app, then forwards with
`catchUp: 'skip'` forced and `timezone` possibly undefined. The only route is
`GET /schedule`; the Schedules page and the per-app section are read-only, so
canon's "the user lists and revokes" has no revoke. `catchUp: 'once'` is inert
for declared triggers across a restart, because their `lastFiredAt` is never
saved. §8's "the scheduler checks connector health before it fires" is
unimplemented. No shipped app declares a schedule or uses `scheduler`.

### What the older documents said, and what this plan keeps

`docs/archive/PLATFORM.md` and `docs/archive/DESKTOP.md` bind nothing since
2026-09-06. The statements below are the reasoning this plan keeps and builds on;
the last section lists the ones it makes false.

- §7.9 service table: **"Scheduler and heartbeat | core, opt-in | … the core
  owns the timer"**; §7.3: **"The core owns the timer and the durable record
  with `lastFiredAt`, so a lazily started app's trigger fires without the host
  running first"**; §7.8: **"An app never rigs a runtime capability up out of
  its Node access — no private timer instead of a schedule"**. Three separate
  statements. The timer does not move.
- §7.11: **"A publisher with no agent and no main view is a plugin, not an app
  … The browser is a plugin."**
- §8: **"Install once, authorize per app"**; **"A connector presented as a
  built-in is a lie the connector list cannot correct"**; §15 rule 4:
  **"Nothing that discloses to a third party ships enabled."**
- §1, the test anything we host must pass: what we host **"carries no
  conversation, no file and no key"**.
- §7.1: **"A folder that appears is found, not installed."** Arriving is not
  consent; the enable card is.

The last section lists the sentences in those documents that this plan makes
false, including the rest of both of those.

### What is decided, and what it changes here

The marketplace is **open to everyone from day one**, publishing works the way
Raycast's and Obsidian's do — the author releases on GitHub and the listing
follows — **private repositories are supported**, and there is no legal gate of
any kind: no trademark check before `@hearthscale/app` publishes, no accepted-
licence allow-list, no review queue. The default chat app is **Ash**, which is
not bundled: it is the open-source example app, released on GitHub, listed in
the registry, and installed from the Marketplace during onboarding. That makes
this plan's install path the way the product's own main app arrives, not only
the way a third party's does.

Six more decisions, taken 2026-09-06, land inside this plan:

- **Ash publishes from the account that owns `hearthscale/registry`**, so one
  identity carries the whole public GitHub surface (D4).
- **The seed is three rows**: the GitHub connector, Ash, and the one plugin Ash
  publishes at launch — its artifacts plugin. What stays inside the client is
  platform-level only: the browser and `schedules` (D1, D7).
- **GitHub is one connector, and it asks for everything the server serves.**
  There is no pull-request plugin and no second GitHub row, so the entry
  carries no toolset header and no read-only header; a user narrows it per tool
  on the connector page (D5, D6).
- **A first run with no network lists the seed and installs nothing**, and says
  so in one line; no copy of any app hides inside the installer (D1, D3).
- **An entry carries its own icon and the browse card draws it** (D1, D4).
- **Where an app's model requirement matches nothing on this machine, the
  enable card draws the rows the matcher offers** (D3).

## What we copy, and from whom

| Source                                                         | Verified how                                                                                                                                                                                        | What we copy                                                                                                                                                                                                                                                                                                                                                                                         | What we do not                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Obsidian** `obsidianmd/obsidian-releases`                    | registry JSON read live; the repository's pull requests are **off** (`GET /pulls` → 404) and the five newest commits on `community-plugins.json` are "Obsidian Bot" mirror commits, two hours apart | the whole shape: one public repo holding a catalogue and no source; browse → **Install** then a separate **Enable**; no ratings and no reviews, deliberately; the catalogue as a **machine-written mirror of a directory**, not a submission surface; and the licence policy verbatim — a `LICENSE` file must exist and the licence must be stated, and no licence is mandated                       | the _name → repo_ indirection (one API call per installed plugin per update check) — GitHub's 60-per-hour anonymous limit now covers `raw.githubusercontent.com` too, which breaks it behind CGNAT; `versions.json`, the per-plugin version history — the registry carries exactly one version per entry, and an entry the host cannot run says so in browse (D3) instead of offering an older build; and the requirement that the source be public, which is what answers 2026-09-05's private-repository decision with a flat no |
| **Sublime Package Control** `repository.json` / `channel.json` | schema docs read live                                                                                                                                                                               | the version, the direct artifact `url` and the compatibility constraint **in the registry entry**, so one conditional GET answers both "what exists" and "what is out of date"; the one-file-per-entry source with a compiled single file                                                                                                                                                            | `includes`, `libraries`, platform/python matrices; the crawler, which is deferred with a named trigger rather than dropped                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Zed** `zed-industries/extensions`                            | `extensions.toml`, the publishing guide, and **394 open pull requests** counted live                                                                                                                | nothing                                                                                                                                                                                                                                                                                                                                                                                              | the whole submission shape: a pull request per entry and per version bump, a maintainer-response window, an accepted-licence allow-list, submodules, vendor-hosted CI builds, a review team. A queue 394 deep at a company with staff is the measurement that decides against a queue here                                                                                                                                                                                                                                         |
| **Raycast** `ray publish`, and Raycast Teams                   | developer docs read live; **289 open pull requests and 450 merged in 30 days** counted live; the bot's own comment promises "up to 15 business days"                                                | the _ergonomics_ of the public path — the author publishes and the listing follows with no file of ours to edit — and, decisively, **Teams' answer to closed source: host the artifact ourselves and skip the repository entirely**                                                                                                                                                                  | the monorepo, the build farm, the review team, the queue and its 15-business-day wait; and the MIT requirement, which every public-source store has and no closed-source store has                                                                                                                                                                                                                                                                                                                                                 |
| **HACS** (Home Assistant Community Store)                      | publishing and FAQ docs read live                                                                                                                                                                   | that "publish a GitHub release and be picked up" is a shipped, working flow, and that release **tags** are the version signal                                                                                                                                                                                                                                                                        | its two limits, both fatal here: _"Only public repositories on GitHub will work with HACS"_, and a GitHub account per **user** — HACS makes every user sign in because _"unauthenticated requests on this API are rate limited to 60 requests every hour"_. Nothing in this plan puts a GitHub credential on a user's machine                                                                                                                                                                                                      |
| **VS Marketplace** and **Open VSX**                            | publishing docs read live                                                                                                                                                                           | one lesson only: every product that lets an author keep the source closed proves identity with **an act**, not with source — an Azure DevOps organisation, a DNS TXT record, a claimed namespace                                                                                                                                                                                                     | the publisher agreements, the namespace ceremony, the six-month verified-publisher bar, and a Java + Postgres + Elasticsearch stack                                                                                                                                                                                                                                                                                                                                                                                                |
| **GitHub Apps**                                                | the REST rate-limit, permissions and installation-token docs read live                                                                                                                              | the publish signal itself: an App installed on the author's repository. Installing one needs repository **admin**, so it is a stronger ownership proof than a linked account; `Contents: read` covers every release endpoint; and the limit is _"the installation's minimum rate limit of 5,000 requests per hour"_ — **per installation**, so a crawl over a thousand repositories shares no budget | webhooks, which would be a hosted receiver whose downtime loses a publication; and any narrower permission than `Contents: read`, because none exists                                                                                                                                                                                                                                                                                                                                                                              |
| **Homebrew taps**                                              | `docs.brew.sh/Taps`                                                                                                                                                                                 | the idea that a user-addable extra registry URL costs nothing on the server and keeps a catalogue from being a gate                                                                                                                                                                                                                                                                                  | shipping it at launch — a catalogue anyone can publish to is not a gate, so a second one buys nothing yet (deferred, see below)                                                                                                                                                                                                                                                                                                                                                                                                    |
| **BRAT** `TfTHacker/obsidian42-brat` (MIT)                     | endpoints listed in the digest                                                                                                                                                                      | the GitHub release-asset API shapes the registry's crawler calls                                                                                                                                                                                                                                                                                                                                     | vendoring the plugin itself, and calling any of it from the client                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **GitHub MCP server** `github/github-mcp-server` (MIT)         | live probes of `api.githubcopilot.com`, its protected-resource document and `github.com/.well-known/oauth-authorization-server/login/oauth`                                                         | the all-toolsets endpoint `/mcp/x/all`, the documented `X-MCP-Lockdown` header, the device authorization grant                                                                                                                                                                                                                                                                                       | the shipped client secret its own binaries carry; the local Go binary; and the `X-MCP-Toolsets` and `X-MCP-Readonly` headers, which decide once, for every user and every model, which half of GitHub the product can reach                                                                                                                                                                                                                                                                                                        |
| **MCP authorization spec**, revision 2025-11-25                | spec read live                                                                                                                                                                                      | the client state machine: parse `WWW-Authenticate`, PRM → AS metadata, `resource` from the PRM, PKCE required                                                                                                                                                                                                                                                                                        | Client ID Metadata Documents at launch — neither GitHub nor Slack advertises support, so it buys nothing yet; **and the spec's scope ladder**, whose last rung is "use every `scopes_supported` from the PRM" — that rung asks GitHub for `delete_repo`, `admin:org` and `admin:enterprise`, which is the all-scopes consent screen D5 refuses Slack for (D5)                                                                                                                                                                      |
| **`fflate`** (MIT, ~8 KB)                                      | npm                                                                                                                                                                                                 | `unzipSync` for the artifact, with every archive check riding its `filter` callback — the callback is handed `{ name, size, originalSize, compression }` per entry during one pass                                                                                                                                                                                                                   | writing a central-directory reader by hand, and therefore any check that needs what only a hand-written reader sees (external file attributes, version-made-by)                                                                                                                                                                                                                                                                                                                                                                    |
| **Remix Icon** (Apache-2.0)                                    | `packages/ui/node_modules/remixicon/icons/System` listed                                                                                                                                            | one new mark, `download-fill`, named in `packages/ui/src/shell-icons.tsx` and written into `remix-paths.ts` by `packages/ui/scripts/remix-icons.mjs`                                                                                                                                                                                                                                                 | drawing anything; and `shield-check-fill`, which the deleted reviewed badge would have needed                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **T3 Code**                                                    | workspace read                                                                                                                                                                                      | nothing — it has no plugin story; MCP appears only as a client concern                                                                                                                                                                                                                                                                                                                               | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Verified: every GitHub and Slack probe quoted in `ext-mcp-connectors.md`
(status codes, `www-authenticate` headers, both metadata documents); the
Obsidian registry JSON and its bot-mirror commits; the Zed and Package Control
schemas; the Raycast, Zed and Obsidian queue and policy facts; the GitHub rate
limits, the GitHub App permission table, and the two hosting ceilings — GitHub
Pages at _"no larger than 1 GB"_ with _"10 builds per hour"_, and releases with
_"no limit on the total size of a release, nor bandwidth usage"_.

Inferred and **not** verified, each with the slice that settles it:

| Not verified                                                                                                                  | Settled by                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| that `api.githubcopilot.com` accepts GitHub App user-to-server tokens                                                         | slice 5, before the entry ships                                                                                                                                                                                   |
| that `/mcp/x/all` serves every toolset and publishes its own protected-resource document, as GitHub's toolset table says      | slice 5 at the first sign-in, and slice 12, which measures the token cost of what is served                                                                                                                       |
| that GitHub annotates its read tools with `readOnlyHint`, so a write tool arrives `mutating` without a header asking for it   | slice 12                                                                                                                                                                                                          |
| that a GitHub App user token refreshes with `client_id` alone, or that user-token expiry can be turned off on the App         | slice 5 (D5, "The eight-hour token")                                                                                                                                                                              |
| that a comma-joined toolset path (`/mcp/x/repos,issues`) is accepted                                                          | never; no subset of the toolsets is asked for, so the single-name path `/mcp/x/all` is the only one used                                                                                                          |
| the rate limit on requests authenticated with an App's own JWT — GitHub publishes the per-installation limit and not this one | never; the crawler caches each installation token for its full hour and lists installations hourly, which keeps the JWT spend near 500 an hour at a thousand repositories, so the number does not decide anything |

**No narrowing header is used at all.** `X-MCP-Toolsets`, `X-MCP-Readonly` and
the per-tool `X-MCP-Tools` are all documented and none is on the shipped entry:
each is one vendor's way of deciding for a user what a connector offers, and
narrowing is D6's switches, which work against every connector and belong to
the user.

## Design

### D1. One registry, three kinds of entry

**Decision.** There is one catalogue, `registry.json`, and it lists apps,
plugins **and** connectors. A connector entry carries a `ConnectorConfig`
template instead of an artifact. Two browse surfaces for two kinds of
extension would be two designs where one does the job, and it makes "add some
default MCP connectors" an editorial act rather than a client release.

Source of truth is the public repository **`hearthscale/registry`**, one file
per entry under `registry/<id>.json`, compiled by a GitHub Action in **that**
repository — not in the product repository, which has no CI and needs none —
into `registry.json` and published to GitHub Pages at
**`https://apps.hearthscale.com/registry.json`**. Both names are decided
(2026-09-05) and are the same pass as the domain hardening
`docs/archive/PLATFORM.md` §14 holds open. Pages, not `raw.githubusercontent.com`, because Pages is outside the
anonymous throttle and honours `ETag`.

**No author writes an entry.** Every `app` and `plugin` entry is written by the
crawler of D4 from what a GitHub release actually contains, so each field is a
fact about bytes rather than a claim on a form; an author never edits a file in
this repository and never opens a pull request. The `connector` entries are the
one exception and are the reason the repository has hand-written files at all:
they carry no artifact and stand behind no repository, so they are Hearthscale's
own editorial rows, committed by hand and auditable in git history.

**There is one manifest validator, and it lives in the product.**
`parseAppManifest` is in `@hearthscale/contract`, which is `"private": true`
with `main: src/index.ts`; a workflow in a second public repository cannot
import it, and a copy of it in the registry repository would be a second set of
rules that drifts from the one the installer runs. So the Action checks only
what it can check without the parser:

- `app.json` exists at the archive root, its `id` matches
  `APP_ID_PATTERN` (`packages/contract/src/app.ts:18`), its `version` equals
  the release tag and its `api` is an integer — a field comparison, not a parse;
- `license` is present and a non-empty string. It is never matched against a
  list, ranked or interpreted; it is printed verbatim on the browse card, and
  "Proprietary" prints as readily as "MIT";
- `facts` is derived from `consentedFacts(app.json)` and written into the entry,
  so the browse card cannot promise less than the enable card will ask for;
- the id is not reserved — the bundled ids `browser` and `schedules`, which
  `installBundledApps` overwrites on every boot — and is not already claimed by
  another repository;
- `kind` is computed from the manifest, never authored;
- `sha256` and `bytes` are computed from the downloaded bytes, never from
  anything an author asserts.

Two of those steps duplicate product code, and the plan names them rather than
pretending otherwise. `consentedFacts` (`packages/contract/src/app.ts:306`) is
thirty lines the Action re-implements against the same manifest fields, and
`isPlugin()` is one boolean — `publishes && !agent && !contributes.main`. Both
are re-derived by the installer from the parsed manifest at install time, **and
the installer is the authority**: an entry whose `facts` or `kind` disagree with
the manifest that arrives is refused with `market.mismatch`, so a drifted Action
costs a refused install, never a quiet under-disclosure. The manifest itself is
checked twice by the real parser: at pack time by `hearthscale pack`
(`apps/hearthp/src/cli.ts:76-78`, "Parsed for its errors only"), and again at
install time by the installer of D3.

**Ids are global across all three kinds, and the first claim wins.** One
catalogue means one id space: `POST /market/install/:id` resolves one entry, and
`market.json`'s `installed` list holds one name, so a `connector` row and a
`plugin` row may not both be called `github`. The same holds one layer down:
`syncPublished` (`boot.ts:332-362`) refuses a publication whose connector id is
already taken and writes one line to the app log
(`boot.ts:345-352`), so a plugin publishing under the name an installed
`connector` entry holds would reach no agent at all and say so nowhere a user
looks. A plugin that talks to a service the catalogue also lists as a connector
therefore takes a name of its own, for its id and for what it publishes. The
claim on an id is the repository named in `registry/<id>.json`, auditable in the
Action's commit history; the editorial `connector` rows are written first and
hold theirs; and a repository publishing a taken id is skipped with that reason
in `status.json`.
The compiled catalogue omits the repository when it is private, so the claim is
recorded where the registry can see it and published only where the author
made it public. Namespacing an id by its
publisher would change `APP_ID_PATTERN`, which forbids both `/` and `.`, and the
id is the folder name under `<data>/apps/`, so it is a contract change and a
filesystem change rather than a registry field. The defence against a squatter
taking a good name is the publisher line on every card (D4), not a review.

The compiled file carries the entries and nothing else: the client replaces its
cache wholesale, so a format version would be a compatibility field with no
reader, and the date a person sees is the client's own `fetchedAt`. The crawler's
own audit trail stays in `status.json` and in the Action's commit history.

```jsonc
{
  "entries": [
    {
      "kind": "app", // "app" | "plugin" | "connector"
      "id": "notes",
      "name": "Notes",
      "version": "1.2.0", // app and plugin only
      "api": 1, // app and plugin only
      "description": "Keeps a daily note and answers questions about it.",
      "author": "Jane Developer",
      "homepage": "https://github.com/jane/hearthscale-notes",
      "license": "MIT",
      // The registry's own mirror of the release asset (D4), never the
      // author's release: a private repository's asset is not a URL.
      "url": "https://github.com/hearthscale/registry/releases/download/notes-1.2.0/notes-1.2.0.zip",
      "sha256": "8f3c…",
      "bytes": 184320,
      // The picture the browse card draws, lifted out of the artifact by the
      // crawler and mirrored beside it. Absent when the manifest names none.
      "icon": "https://github.com/hearthscale/registry/releases/download/notes-1.2.0/icon.svg",
      // Written by the crawler from the installation it read the release
      // through. `repo` is written only for a public repository, and its
      // absence is what the provenance line prints as "source not public";
      // there is no second field naming the visibility.
      "source": {
        "repo": "jane/hearthscale-notes",
        "publisher": "jane",
        "firstPublished": "2026-08-20T10:00:00Z",
      },
      // consentedFacts(app.json), verbatim and sorted: the exact array the
      // enable card renders, so browse and enable cannot disagree.
      "facts": [
        "network:api.example.com",
        "tool:add_note:mutating::",
        "tool:search_notes:::",
        "uses:notifications",
        "uses:sessions",
      ],
    },
    {
      "kind": "connector",
      "id": "github",
      "name": "GitHub",
      "description": "Repositories, issues, pull requests and the rest of what the GitHub MCP server serves.",
      "homepage": "https://github.com/github/github-mcp-server",
      "config": {
        "transport": {
          "kind": "http",
          // The all-toolsets endpoint: the entry asks for every tool the
          // server has, and D6's per-tool switches are where a user chooses.
          "url": "https://api.githubcopilot.com/mcp/x/all",
          // The one header, and it removes no tool: it hides issue and
          // comment text written by accounts without push access, which a
          // model would otherwise read as instructions.
          "headers": { "X-MCP-Lockdown": "true" },
        },
        "clientId": "<the Hearthscale GitHub App client id>",
        // The only scope ever requested for this connector (D5).
        "scope": "read:user read:org repo",
      },
      // A connector entry has no artifact and no crawl behind it: it is
      // Hearthscale's own editorial row, written by hand in this repository.
      "source": { "publisher": "hearthscale" },
    },
  ],
}
```

`kind` for an app or plugin is computed by the Action from the manifest, never
authored. `facts` is `consentedFacts(app.json)` copied verbatim from the
artifact the registry serves, so **the browse card shows every consent fact
before a byte is downloaded** —
the `uses:*` and `recommends:*` lines, the `network:*` and `path:*`
disclosures, `sandbox:own`, `publishes:<id>`, each declared `schedule:*` and
`heartbeat:*`, and one line per tool with its `mutating`, `outbound` and
`grantable` flags. That is the whole array `settings/Facts.tsx` already
renders, so browse and enable draw the same list from the same strings and no
other store can do that. `disclosures` and `uses` are **not** separate entry
fields: they are inside `facts`, and a second copy would be two sources for one
answer.

**`icon` is the entry's own picture, and the browse card draws it.** An app or
plugin ships `icon.svg` or `icon.png` and names it in the manifest; the crawler
lifts that one file out of the artifact, refuses any other name and anything
over 256 KB — a card draws it at the size of a settings plate, so a larger file
is a mistake rather than a picture — mirrors it beside the zip on the same
release, and writes its URL into `icon`. The **seed** rows carry a `data:` URL
instead, because a first run with no network draws them and a fetch would show
nothing; the client accepts an `https:` URL or a `data:image/svg+xml` or
`data:image/png` one and nothing else, and draws it in an `<img>` and never
inline, so a stranger's SVG runs no script. Where an entry names no icon, the
kind's role mark stands, which is what a `connector` row always wears. The icon is
never a consent fact: the installer does not compare it with the artifact's,
because a picture discloses nothing, and once the app is installed the client
draws the app's own file rather than the entry's.

Three things a `connector` entry does **not** carry:

- **`endpoints`.** It is a stdio-only field — "the remote endpoints a stdio
  server talks to; under sandbox enforcement its process can reach nothing
  else" (`packages/contract/src/platform.ts:490-492`), read only by
  `wrapConnector` for a child process (`connectors.ts:422`). An `http`
  transport spawns no process, so the field would fence nothing while reading
  like a network restriction. A `connector` entry of `kind: 'http'` never
  carries it.
- **`enabled`.** `ConnectorConfig.enabled` is required, and the install path
  writes `enabled: true`, because **the Install click is the consent**. §15
  rule 4 ("nothing that discloses to a third party ships enabled") holds
  because no catalogue entry is written into `connectors.json` until that
  click: a shipped build carries the catalogue, not a configured connector.
  The connector is enabled and unauthorised — `needs_auth` — until the user
  signs in.
- **a grant name.** Nothing says `"grant": "device"`. The grant is chosen from
  the authorization server's own published metadata (D5), so a field naming it
  would be a second answer nothing reads.

And one thing it must carry: **`config.scope`**, a space-separated scope
string. The Action refuses an http `connector` entry without one, because the
entry's scope is the only scope Hearthscale ever asks for (D5). For GitHub it
is `read:user read:org repo`. `repo` is GitHub's coarsest repository grant and
it covers writing as well as reading; against a **GitHub App** it is bounded by
the App's own permissions and by the repositories the user picks on the consent
screen, which is the consent story an OAuth App cannot give — and it is the
only bound, because the entry asks the server for every tool it has (D5).

A copy of the compiled file ships inside the packaged bundle as
`bundled/registry.json`, and it holds the rows a first run needs (2026-09-06):
the **GitHub** connector of D5, **Ash**, the default chat app, and **one row per
plugin Ash publishes** — at launch that is its artifacts plugin alone
(`04-ash-agent-harness.md`), because GitHub is served by the connector and by
nothing else. Ash's own plugins are ordinary registry entries
published by Ash's account, so each installs on its own and attaches to any app,
and Ash's `recommends` is what offers them alongside it (D7). Nothing
first-party is bundled that could be an entry instead: `installBundledApps`
carries the browser and the `schedules` plugin, which are platform-level and
must exist before any catalogue does.

**A first run with no network lists the seed and installs nothing** (2026-09-06).
A listing is not an install, and every artifact is a download, so a machine that
has never been online browses these rows and cannot take any of them. Install
refuses with one line — "Hearthscale needs a connection to install this" — the
onboarding step says the same, and the shell opens with no app installed. That
limit is stated rather than worked around: every way round it puts a copy of Ash
inside the installer, which is a bundled app under another name.

The fetched copy **replaces** the seed wholesale in memory; there is no merge,
because a merge would be a compatibility shim between two catalogues.

**A refreshed catalogue never rewrites anything already installed.** The
catalogue is what is on offer, never what is configured. If the GitHub entry's
`headers`, `url`, `scope` or `clientId` change, `connectors.json` is untouched
and the connector's settings page shows one line — "the registry entry for
GitHub changed; re-install to take it" — with an explicit Re-install that runs
`upsert` and, when `scope` differs from the scope the stored token was issued
for, drops the token and returns the connector to `needs_auth`. A silent
rewrite could point an authorised connector at another server, or widen the
scope its token is next issued for, with no click anywhere.

**Two versions are compared for equality and never ordered.** §7.2 says
"`version` is semver and never interpreted", and nothing here interprets it: an
entry whose `version` differs from the installed `app.json`'s offers an update
and the card shows both strings, and the crawler decides "this release is new"
by comparing the release tag with the stored `version` for equality. No semver
dependency is added anywhere and no rule decides which of two strings is later —
the registry holds one version per entry, so "different" and "newer" are the
same question.

### D2. The registry is the third thing we host, and it is contacted rarely

**Decision.** `hearthp` fetches `registry.json` with a conditional GET when the
Marketplace page is opened, and — **only while an installed app or connector
came from the registry** — at start-up and every six hours after it. The
response is cached at `<data>/market.json` with its `ETag` and `fetchedAt`. A
fresh install that never opens the Marketplace and installs nothing from it
never contacts us. §1's "the two things we host" becomes false;
the registry is a third, and it is two static files on GitHub's own
infrastructure — the catalogue on Pages, and the artifacts it mirrors on the
registry repository's releases (D4). Both carry no conversation, no file and no
key, exactly like the other two.

The six hours are not decoration: an update, and the removal notice of D4, reach
a machine only through a refresh, and a daemon that runs for weeks between
visits to the Marketplace page would learn neither. `stale` is one comparison and
no second setting: `fetchedAt` older than the same six hours.

**Where "came from the registry" is written down.** Nothing on disk records
that today: `apps.json` holds `{ enabled, facts }` per app, `connectors.json`
holds a `ConnectorConfig` with no origin field, and an app folder carries only
`app.json`. So `<data>/market.json` is `{ entries, etag, fetchedAt, installed }`
where `installed: string[]` is the ids this machine took from the catalogue.
The install path appends to it; `DELETE /app/:id` and the connector's Remove
control drop from it. Empty means no periodic fetch.

**What the request carries, and what the other end keeps.** The GET carries an
`If-None-Match` with the last `ETag` and nothing else — no id, no install list,
no machine identifier, and no query string. What it cannot avoid carrying is
itself: an IP address and a timestamp in GitHub Pages' access log, which is a
log Hearthscale does not control and cannot turn off. Browsing draws the entries'
icons from the mirror release on the same infrastructure, which is the same
signal once per picture. That is a per-machine signal beside §1's "No telemetry,
ever". **It is accepted and disclosed**
(2026-09-05): the privacy page carries one line saying the catalogue and the
pictures beside it are fetched from a host that keeps an access log we do not
control, and the periodic fetch
stays conditioned on having installed something, so a machine that installs
nothing is never seen at all. That condition exists for this reason and for no
other.

Routes, all on `hearthp` because it owns the data root and is the only writer
of the apps tree, and because a paired remote surface must be able to install
just like the local one:

| Route                      | Effect                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /market`              | `{ entries, fetchedAt, stale }` from the cache                                                   |
| `POST /market/refresh`     | one conditional GET; 304 leaves the cache alone                                                  |
| `POST /market/install/:id` | download → verify → stage → swap; for a `connector` entry it calls the existing `upsert` instead |
| `DELETE /app/:id`          | stop the host, delete `<data>/apps/<id>`, drop the id from `market.json`'s `installed`           |

An install is a multi-megabyte download inside one request, so it also needs a
transient event, or a page that reconnects mid-install and the **second** paired
surface both see nothing at all. `PlatformEvent`
(`packages/contract/src/platform.ts:400-437`) gains one member:

```ts
| { type: 'market/install'; id: string;
    phase: 'downloading' | 'verifying' | 'unpacking' | 'installed' | 'failed';
    error?: string }
```

There is no byte counter and no progress bar. `packages/ui` has no progress
component, every UI element comes from `packages/ui`, and adding one for a
single page would be a component invented for one caller. The four phases are
four words in the entry's row — "Downloading…", "Checking…", "Unpacking…",
"Installed" — drawn by the existing `SettingRow`, and a failure replaces them
with the refusal text. Any field the row cannot draw would be dead weight on
the contract, so `received` and `bytes` are not on the event.

It is transient like `connector/status`: a surface that misses it refetches
`GET /app` and `GET /market`. A second `POST /market/install/:id` for an id
already in flight is refused with `market.busy` rather than racing the first.
This is what gives D3's "offline", "preparing" and "empty" a transport.

### D3. Install is a fetch, a hash check and a rename; everything after it exists

**Decision.** The installer writes into `<data>/apps/<id>` through a staging
directory and stops there. `fs.watch` then produces a `found` catalogue entry
and the existing enable card is the consent. No new consent surface and no new
state.

**The enable card draws whatever rows the matcher offers** (2026-09-06). Where
the app's declared model requirement matches no row on this machine, the card
names the missing capability and offers the model rows the matcher returned, as
a download the user accepts or declines; enabling without one is allowed, and
the first turn that needs the capability fails by name. This plan authors none
of that list, and browse does not pre-empt it, because what a machine can run
is a fact about the machine and not about the artifact. What the card draws is
**rows**, never a hard-coded local download, so a row that is not a local file
can stand in the same place without a redesign.

**Staging lives outside the watched tree.** `AppSupervisor.scanAll`
(`apps.ts:243-259`) takes every directory under `<data>/apps` with no
hidden-name filter, and the `fs.watch` is recursive (`apps.ts:344-364`), so a
`.staging` folder there would become a catalogue record with
`error: ENOENT app.json` — an errored app row named `.staging` in settings for
the length of every install, and a settle-and-scan wake-up per written chunk.
Staging is therefore `<data>/market-staging/<id>-<version>/`, on the same
volume so the last step is still a rename. That path is this plan's decision;
§5.1's data-root layout, which does not list it, becomes incomplete.

```
POST /market/install/:id
  entry = cache.entries[id]                       // never a caller-supplied URL
  id is a bundled app id, or a dev-linked record holds it -> refuse
      "<id> is already installed by Hearthscale"  // installBundledApps and
                                                  // devLink own those names
  another install of :id is in flight             -> refuse  market.busy
  entry.url is not https:                         -> refuse  market.artifact
  entry.api != HOST_API                           -> refuse  api.mismatch
      // both directions, with §7.7's two cards: "built for an older
      // Hearthscale" and "needs a newer Hearthscale"
  safeFetch(entry.url) with assertPublicHost      // oauth.ts:339,374 — the
                                                  // same guard the OAuth path
                                                  // uses for a merged-in URL
  stream into <data>/market-staging/<id>.part, hashing as it streams
    received > entry.bytes at any chunk -> abort the stream, market.artifact
    ENOSPC on any write                 -> storage.full
  received != entry.bytes  -> fail  market.artifact
  sha256   != entry.sha256 -> fail  market.artifact
  unzipSync(bytes, { filter }) — the filter runs per entry during the one
  pass and throws to abandon it:
    a running total of originalSize > 64 MB, or entries > 2000 -> throw
    a duplicate entry name                                     -> throw
    a name containing ".." or an absolute path                 -> throw
    no app.json at the archive root after the pass             -> fail
  write the returned bytes into <data>/market-staging/<id>-<version>/
  m = parseAppManifest(app.json)
  m.id      != entry.id      -> fail  market.mismatch  "the package is not <id>"
  m.version != entry.version -> fail  market.mismatch
  m.api     != entry.api     -> fail  market.mismatch
  consentedFacts(m) != entry.facts, or isPlugin(m) disagrees with entry.kind
                             -> fail  market.mismatch
  if <data>/apps/<id> exists:
    abort the app's running turns with stopAs: 'app-update', then stop the
      host                                        // Windows holds backend.js open
    rename <data>/apps/<id> -> <data>/market-staging/<id>.old
  rename staging -> <data>/apps/<id>
    EBUSY or EPERM -> wait 500 ms and retry once; still failing ->
      rename <id>.old back to <data>/apps/<id> and fail
  rm -rf <data>/market-staging/<id>.old            // only now
  rm -rf <data>/market-staging leftovers
  append :id to <data>/market.json installed
```

`unzipSync` decompresses wholly in memory and nobody has read the artifact, so
a matching hash is no protection against a decompression bomb. The caps
therefore ride the `filter` callback, which
`fflate` hands `{ name, size, originalSize, compression }` per entry: the
running total is accumulated across calls and the pass is abandoned by throwing
before the allocation grows. There is deliberately **no** "must be a regular
file" check: the filter is never told an entry's external file attributes, that
check needs the hand-written central-directory reader this plan refuses to
write, and it buys nothing — `unzipSync` returns bytes, the installer writes
only regular files, so a symlink entry lands as an ordinary file holding a
path.

The old folder is renamed aside and is **deleted only after the new one is in
place**, so a rename that fails after the removal cannot leave a machine with
no app where a working one stood a second earlier. Stopping the host is not
enough on its own — `POST /app/:id/disable` (`server.ts:1038-1055`) aborts the
app's running turns first with `stopAs: 'app-disabled'`, and an update that
skipped that step would kill a turn mid-call instead of ending it with a
reason.

A failure never leaves a half-written `<data>/apps/<id>`: a first install
leaves nothing, and an update leaves the copy that was working. Rule §15.17
applies literally: fetch first, surface a non-200 as a card, only then write
bytes; "offline", "preparing" and "empty" are three states the page tells
apart, carried by the `market/install` event of D2.

**`api` is checked three times, in both directions.** In browse, from
`entry.api`, so a row the host cannot run is marked "needs a newer
Hearthscale" or "built for an older Hearthscale" and its Install button is
absent — free, because the entry already carries the number. At install, as
above. And at load, by `AppSupervisor`, which today never compares
`manifest.api` at all, so §7.7's `api.mismatch` gains the producer it has never
had. The registry carries one version per entry, so a host on an older major is
told to update Hearthscale; it is never offered an older build.

Update is the same call with the old folder present. The existing manifest-diff
logic then parks a widened app in `needs-review`. **Nothing is ever installed
automatically**, because a new version can widen disclosures and consent is
asked, never assumed.

`fflate` is a new dependency of `packages/platform` (today
`@anthropic-ai/sandbox-runtime`, `@hono/node-server`,
`@modelcontextprotocol/sdk`, `@napi-rs/keyring`, `@number0/iroh`, `croner`,
`hono`). It is MIT, ~8 KB, and `unzipSync` is the whole use.

**Deleted and replaced:** `hearthscale pack`'s per-file `sha256.json`
(`cli.ts:229`) goes. `pack` writes one `<id>-<version>.zip` with the folder
contents at the archive root, and prints the release tag the crawler will
require — the manifest's `version` — with the `facts` array the listing will
publish, so an author reads every disclosure, tool name and network host that
becomes public before they attach the file to a release. `pack` is the producer
this installer consumes, so it changes in the **same slice as the installer**
(slice 6), not with the registry repository: today `pack` writes a
`<name>-dist/` folder, which the installer cannot read, so the installer could
not otherwise be verified against anything.

The section is drawn by 08-8 on the app's page, above Information and therefore
above the Enable button, from the reason and the candidate rows plan 02 puts on
`GET /inference/models`. This plan builds no part of it and authors none of the
list.

### D4. Publishing is a GitHub release in a repository where the Hearthscale App is installed

**Decision.** The marketplace is **open to everyone from day one**, and the
publish signal is a **GitHub release in a repository where the Hearthscale
registry App is installed**. Installing the App is the registration; the release
is the version. There is no pull request, no issue form, no repository topic, no
account with Hearthscale, no queue, and no promised turnaround — with nothing
reviewed there is nothing to promise a turnaround for. The author does three
things, and only the last two ever again: install the App on the repository,
public or private; run `hearthscale pack`; publish a release whose tag is the
manifest's `version` with that one zip attached.

**Why not the three alternatives.** A pull-request queue is refused by
measurement: `zed-industries/extensions` holds 394
open pull requests and `raycast/extensions` 289, with Raycast's own bot saying
"the initial review may take up to 15 business days" — that is a company with a
review team, and a solo launch cannot open that queue at all. A crawl over a
GitHub **topic** dies twice: Search returns at most 1,000 results per query while
`topic:obsidian-plugin` already returns 3,708, so the ceiling sits inside the
design, and Search cannot see a private repository at all. A **token the user
pastes** is the HACS design, where every user needs a GitHub account before
installing anything; it puts a third-party credential on every machine and undoes
the one-conditional-GET update check. Installing an App also needs repository
**admin**, so it is a stronger ownership proof than the linked account Obsidian
settles for.

**The registry mirrors every artifact, private and public alike.** A private
repository's release asset is not a URL — it is
`GET /repos/{owner}/{repo}/releases/assets/{asset_id}` with
`Accept: application/octet-stream` — so the bytes must move somewhere anonymous
before a client asks for them. The Action uploads the zip to a release of the
registry repository tagged `<id>-<version>`, and the entry's `url` points there;
the icon the manifest names rides on that same release, and `icon` points beside
it, because a browse card draws a picture before any download and a private
repository's icon is no more fetchable than its zip.
Public repositories take the same path, because one hosting path is one client
behaviour and one failure mode, and it buys three things beyond that: `sha256`
becomes a fact the registry establishes from the bytes it serves rather than a
number an author typed; an author who deletes a release, renames a repository or
goes private breaks no existing install; and de-listing works, because deleting a
mirrored asset stops new installs at once. GitHub's documented answer on the cost
is _"no limit on the total size of a release, nor bandwidth usage"_.

**Two costs are told to authors in the first paragraph of the publishing page,
not the last.** `Contents: read` is the narrowest permission that reads a release
asset, and it reads the repository's source as well — no releases-only grant
exists, and an author who cannot accept that publishes from a repository holding
only the built artifact. And a private repository does not make a private app:
every disclosure, tool name, tool description and network host in `app.json`
becomes public on the browse card the moment the release is crawled, which is
the point of the card.

**The Action is a scheduled crawl, never a webhook.** A webhook receiver would be
a fourth hosted thing and the only one whose downtime loses a publication; a
missed scheduled run delays a listing instead. Every 30 minutes — inside Pages'
ten builds an hour — it mints the App JWT from the repository secret, lists
installations hourly rather than per cycle, takes each installation token from
cache or mints one for its full hour, and calls
`GET /repos/{o}/{r}/releases/latest` once per repository. A tag equal to the
stored `version` ends that repository's cycle: that is the whole of update
detection, one request, charged to that repository's own 5,000-per-hour
installation limit, so the crawl has no shared ceiling and no ecosystem size at
which it stops working. Otherwise it downloads the single `.zip` asset, refuses a
wrapper directory, any entry containing `..` and any absolute path — D3's three
archive rules, applied here so a hostile archive never reaches a machine — runs
D1's field checks, mirrors the artifact and the icon the manifest names, and
writes `registry/<id>.json`.

**How an author learns something failed.** There is no pull request to comment
on, so the Action writes one line per repository per cycle into a public
`status.json` beside `registry.json`: `{ repo, checkedAt, version, state,
reason }`. A release with no zip or with more than one, a tag that does not match
the manifest, a missing `license`, an id already claimed — each is a state with a
reason. The common failures never reach it, because `hearthscale pack` parses the
manifest with the real parser before an artifact exists at all.

**Refused: an Action that builds the app from source**, the way Zed's CI does.
Building means running an author's scripts and installing an author's
dependencies inside a workflow holding the registry's write token and the App's
private key. `hearthscale pack` runs on the author's machine, where that code
already runs. The registry never executes an author's code.

**What the store asserts, and what it does not.** Two facts, both checkable,
neither a promise of safety: the artifact's sha256 matches the entry and was
computed by the registry from the bytes it serves; and the artifact came from a
GitHub release in a repository whose **administrator** installed the Hearthscale
App, with the Action's commit history recording when and from where. A third
fact a store of this shape usually claims — that a human read the source — is
not asserted, because it is impossible in principle for a private repository and
untrue in practice for a public one. **There is therefore no reviewed badge and
no `reviewed` field**, and no code signing of third-party artifacts either:
none of Obsidian, Zed, Raycast or Homebrew signs plugin code. The card prints a
provenance line instead, derived entirely from the entry:

```
Published by jane · github.com/jane/hearthscale-notes · MIT · 1.2.0 · since 2026-08-20
Published by jane · source not public · Proprietary · 1.2.0 · since 2026-08-20
Published by hearthscale · github.com/hearthscale/ash · MIT · 0.7.0 · since 2026-09-05
```

**Ash and its plugins publish from the account that owns the registry**
(2026-09-06) — the same account or organisation that holds
`hearthscale/registry` and the releases repository — so `Published by
hearthscale` on the product's own app is a fact the crawler read from an
installation, and one identity carries the whole public GitHub surface: the
registry App's private key, the connector App's client id, the releases the
updater reads, and Ash. Ash's repository takes the registry App exactly as a
stranger's does, so the product's main app arrives down the path every author
uses and no other path exists to keep working.

`Published by hearthscale` is the only distinction the store draws. **Safety is
carried by three things that already exist**, and the developer policies say so
in those words: the `facts` array shown before download and **re-derived by the
installer** from the parsed manifest, so a lying entry is refused with
`market.mismatch` rather than obeyed; the enable card with its review-on-change
diff; and the sandbox. With nothing reviewed, the installer's re-derivation stops
being a belt-and-braces check and becomes the guard — and it is already built.

**The licence rule is one line.** `license` in `app.json` must be present and a
non-empty string; it is printed verbatim beside the source line and is never
matched against a list, ranked or interpreted. Every registry with a licence
allow-list is one that reads the source, and this one does not read it.
`AppManifest.license` already exists and is optional
(`packages/contract/src/app.ts:140`); the manifest schema does not change,
because a dev-linked app never passes through the registry and only the registry
demands the field.

**The developer policies are published, not agreed to** — no telemetry, no
obfuscation, disclosed network use, removal on violation, after Obsidian's
wording. **Removal is the only enforcement**: the registry keeps a `removed`
list, the entry leaves browse, the mirrored asset is deleted so no machine can
install it again, and an installed copy keeps working while its settings row
carries one line naming the removal. There is no remote kill switch — software
that can be disabled on a private machine contradicts the product's promise —
and that is stated where an author reads it.

### D5. Connectors: GitHub ships, Slack does not, add-by-URL carries the rest

**Decision.** The one default connector at launch is **GitHub**, as a remote
`http` connector at the all-toolsets endpoint
`https://api.githubcopilot.com/mcp/x/all` with one documented header,
`X-MCP-Lockdown: true`, authorised by the **device authorization grant**
against a Hearthscale-registered **GitHub App**. Remote HTTP spawns no process,
so the Windows "the sandbox account cannot execute a command binary outside its
working tree" limit never applies; there is no binary to ship or update; and
nothing works offline either way, so local-first is not an argument for a
bundled server here.

**The entry narrows nothing** (2026-09-06). GitHub is served by this one
connector and by nothing else — no pull-request plugin, no second GitHub row —
so `X-MCP-Toolsets` and `X-MCP-Readonly` are off the entry: each would be
Hearthscale choosing once, for every user and every model, which half of GitHub
the product can reach, and the choice belongs to the user, on the connector page
where each tool's cost is printed beside it (D6). `X-MCP-Lockdown: true` stays,
because it removes no tool: it hides issue and comment text written by accounts
without push access, which is text a 7–14B model reads as instructions. Three
consequences follow, and each is stated rather than softened:

- **Write tools are served.** `refreshTools` reads the server's `readOnlyHint`
  annotation (`packages/platform/src/connectors.ts:557`) and `wrapTool` sets
  `mutating: !t.readOnly` (`:713`), so a write tool arrives as a mutating tool
  and meets the level's card like any other. What bounds a token is the App's
  own permissions and the repositories the user picked on the consent screen,
  not a header of ours.
- **Whether the tool definitions fit is a property of the model.** The budget
  is a quarter of the context window, so it is 4,096 tokens on the 16,384-token
  local chat model and 50,000 on a 200k cloud one. Where the served set does
  not fit, `toolBudgetRefusal` refuses the turn and names the per-connector
  counts (`packages/platform/src/server.ts:1651-1663`, `:1962-1989`); D6's
  switches are how the user makes it fit, and the refusal text names that page.
- **The install pins what is served.** `adoptPins` pins every tool the first
  time a connector lists them, because the install was the card
  (`connectors.ts:577-581`), and that stands for a large connector too. The
  connector page already prints the accepted count and the prompt cost
  (`apps/desktop/src/renderer/src/shell/settings/pages/Connectors.tsx:162`), so
  the size of what was accepted is visible in the place that changes it.

Three facts force the authorisation shape and are verified:

- GitHub's authorization server advertises **no `registration_endpoint`** and
  no `client_id_metadata_document_supported`, so both of Hearthscale's
  automatic identity paths are dead ends; a pre-registered `clientId` is
  required, and `ConnectorConfig.clientId` already exists.
- GitHub **still requires `client_secret` on the authorization-code flow**
  ("our implementation always requires the client secret as we don't yet
  distinguish between public clients and confidential clients", GitHub staff,
  15 July 2025). `finishLogin()` sends no secret and never will — a shipped
  secret is a phishing lever and a rotation liability.
- GitHub advertises `device_authorization_endpoint` and the `device_code`
  grant, and **the device flow needs no secret**. This is what `gh` does.

So `oauth.ts` gains one branch chosen from the server's own metadata, with
three arms and no default:

```
after discovery:
  confidentialOnly = !(md.token_endpoint_auth_methods_supported ?? []).includes('none')
  if md.device_authorization_endpoint          -> device grant
  else if !confidentialOnly                    -> loopback + PKCE   (today's path)
  else -> refuse before any browser opens, before any card:
          state 'failed', error
          "<issuer> only accepts a client secret, and Hearthscale ships none"
```

The third arm is the one Slack lands on, and it is why the arms are ordered
this way: today `startLogin` reaches `oauth.ts:162` and throws
`needs_client_registration`, which is the wrong answer — Slack does not want a
registration, it wants a secret — and the user is left with a state whose only
remedy does not exist. §15.18 says a missing capability fails loudly and the
class is fixed, so the class is named in the connector's card. No new
`ConnectorState`: `failed` with a fixed message is what the page already draws,
and `needs_client_registration` keeps its own meaning, a server that offers
registration to a client that has not registered.

This also narrows the escape-hatch claim below. "Add a custom HTTP connector by
URL" carries a server that needs no auth, one that offers dynamic registration,
and one that offers the device grant. It does **not** carry a confidential-only
server, and no install form field would change that, because the missing part
is a secret Hearthscale will not ship, not a field the user can fill.

That is protocol negotiation against a third party from its own published
metadata, not a fallback branch keeping an old design alive. The device flow is
strictly less machinery than the loopback one: no listener in the desktop main
process, no port, no redirect validation. `POST /connector/:id/login/device`
returns `{ loginId, userCode, verificationUri, interval, expiresIn }`; the
`connector.login` ask names connector, issuer and **user code** instead of a
port; the desktop card shows the code, copies it and opens the verification URI
with `shell.openExternal`; the daemon polls the token endpoint honouring
`authorization_pending` and `slow_down`, and terminates on `expired_token`,
`access_denied` or `incorrect_device_code`. The device-code request carries the
entry's `config.scope` and nothing else:
`client_id=<id>&scope=read:user%20read:org%20repo`.

**The eight-hour token.** A GitHub App's user-to-server token expires in eight
hours and comes with a refresh token. `accessToken()` (`oauth.ts:69-88`)
already refreshes past half-life, and it sends no client secret — whether
GitHub honours that refresh with `client_id` alone is the unverified fact slice
5 settles, and it is the normal case, not an edge, because an unattended
scheduled turn runs long after the last use. If the refresh fails for any
reason, the daemon does exactly one thing: it drops the stored token, moves the
connector to `needs_auth`, and emits `connector/status`. Nothing retries, and
nothing opens a browser unattended. A scheduled turn whose app has that
connector attached then defers under D7's connector-health rule with one `app`
entry ("GitHub needs signing in again; this reminder is waiting") and one
notification, and does not retry until the state changes. The user signs in
again with a device code, which takes one card and one paste. If slice 5 finds
the refresh needs a secret, the same path is what runs every eight hours, and
the entry's card says so in one line before Install. **The App is registered
under the same identity as the code-signing certificate** (2026-09-05) — one
identity for both, because moving it later re-issues the client id and every
signed-in user must sign in again — and the user-token expiry is set at
registration, which is what makes the eight-hour path routine or rare.

**Slack does not ship as a default at launch.** Its authorization server offers
only `client_secret_post`, offers no dynamic registration, and Slack refuses
MCP to apps that are not directory-published or internal; its 401 carries no
`scope`, so the spec's fallback would request all thirty scopes including
`chat:write` and `files:write`. Shipping it means a Slack Marketplace
submission, a confidential client, a Hearthscale-hosted token-exchange endpoint
holding the secret, and a hard-coded scope subset — four moving parts, one of
which puts a server of ours between the user and their workspace. A user who
adds `https://mcp.slack.com/mcp` by URL today gets the third arm's refusal
naming the reason, and the documentation says the same in one line: Slack needs
a Hearthscale-hosted token exchange that does not exist yet. The registry can
list Slack the moment those four parts exist; until then Slack is deferred with
that trigger (2026-09-05).

**Deleted and replaced.** `http` transports gain
`headers?: Record<string, string>`, and the daemon **refuses an `Authorization`
key** in it, so OAuth stays the only credential path and a static bearer token
cannot creep into a registry entry. `ConnectorConfig` also gains
`scope?: string`. The manual install form is not extended: `headers` and
`scope` come from a registry entry only, and a hand-added URL connector asks
for no scope at all.

The OAuth relay is repaired to the spec in the same pass, because without these
lines no real remote connector works. **The scope rule is one line: the entry's
`scope` when it has one, else the `scope` in the `WWW-Authenticate` challenge,
else omitted.** The protected-resource document's `scopes_supported` is never
read, because for GitHub it is fifteen broad scopes including `delete_repo`,
`admin:org` and `admin:enterprise` — the same all-scopes consent screen this
plan refuses Slack for — and GitHub's 401 carries no `scope` at all, so the
spec's own ladder would fall straight to it. A `403 insufficient_scope` is
surfaced on the connector's card naming the scope the server asked for; it
never widens the request by itself. `resource` is taken from the
protected-resource document rather than from `config.transport.url` — Slack's
document says `https://mcp.slack.com` while the configured URL is
`https://mcp.slack.com/mcp`, and GitHub only happens to make them equal.
`WWW-Authenticate` is parsed for `resource_metadata` and `scope`, and discovery
refuses a server that advertises no `code_challenge_methods_supported`.

### D6. Narrowing is per-tool switches, and the pin map already is the mechanism

**Decision.** The connector detail page gains one switch per tool, with the
measured token cost of that tool's definition beside it. The pin map is the
mechanism, because `toolsFor()` emits a tool only when
`pins[name] === descHash(description)` (`connectors.ts:700`), so an unpinned
tool already reaches no agent. What is missing is only the durable "off" state
and the UI.

Switching a tool **off** does two things: it deletes `pins[connector][name]`,
and it adds the name to a new `off: Record<connector, string[]>` beside `pins`
in `connector-grants.json`. Deleting the pin is what removes the definition
from the agent and drops the token cost; the `off` entry is what stops
`adoptPins`/`raisePendingCard` (`connectors.ts:564-610`) offering the tool
again as "new" on the next reconnect. Switching it **on** deletes the name from
`off` and re-pins it at the connector's current description hash, so the user
re-consents to the description that is live now.

`off` never outlives its tool. `adoptPins` already drops a pin for a name the
server no longer lists; in the same pass it drops that name from `off`, so a
connector that renames a tool leaves no stale entry, and a name that returns
later returns as a pending card the user answers once.

`ConnectorTool` (`packages/contract/src/platform.ts:500-504`) gains
`tokens: number`, the measured cost of that tool's definition, so the page can
show it without every surface re-measuring.

The tool-budget refusal text is rewritten to name the connector page, and the
sentence naming `a.tools.connector(slot, { include, max })` is **deleted** from
`server.ts` and from canon — §8, and **both** places §7.3 names it: the prose
at `docs/archive/PLATFORM.md:1088-1089` and the working agent-builder example at
`:1098`. Deleting the prose and leaving the example would leave canon showing a
call that compiles nowhere.

The method that does exist goes with it. `a.tools.connectors()`
(`packages/app-sdk/src/index.ts:115`) is implemented by `makeBuilder` in
`packages/platform/host/app-host.cjs`, sets `agentSpec.connectors = true`, and
is called by the chat app's backend (`bundled/chat/backend.js:50` in the tree
today, and the same call travels with the app when it becomes Ash) — and
**nothing in
`packages/platform/src` ever reads it**; the core's own default even types the
field as an array while the host writes a boolean. It is dead by code principle
2, and `packages/app-sdk` is the one package with a stability promise, so it
must not carry a method that does nothing. The SDK type, the builder, the
`AgentSpec` field and the chat app's call are all deleted in the same slice that
settles how narrowing works.

GitHub read-only with three toolsets is roughly 30 definitions, and every
toolset with its write tools is several times that, against a 4,096 token
budget on the 16,384 token chat model. The switches are what make it fit, and
the measured cost is what tells the user which tools to spend the budget on.
Nothing about the switches is GitHub-specific: they narrow every connector,
which is why the shipped entry asks GitHub for everything it serves (D5) and
every choice inside it is made here.

**A connector's first use raises a card** (2026-09-05). The permissions plan
owns the mechanism; what it settles here is that `consent.ts:170`'s silent pass
for `tool.origin === 'connector'` is replaced by one card per app and connector,
minting the `connector` grant that exists today with no minting path — and that
at the "skip all" level no card is raised at all. An attached connector is
therefore not a silent capability, on Windows or anywhere else, and the write
tools the GitHub entry serves need no second consent design: the card is the
connector's consent, `mutating` carries the server's own `readOnlyHint` into
every level's decision (`connectors.ts:557`, `:713`), and the switches on this
page are where a user removes a tool they never want called.

### D7. Schedules: the timer stays in the core, the authoring surface becomes a plugin

**Decision.** Build Simon's Shape — a bundled `schedules` plugin publishing a
`schedules` connector — **without moving the timer**. Canon states three times
that the core owns the timer, the durable record and the fire path, and §7.8
quarantines an app that rigs a private one; a plugin host is forked lazily, so
a timer inside it would not fire for a lazily started app at all. What moves is
the authoring surface: the tools an agent calls, their descriptions, and the
one place every schedule is listed.

The plugin:

```
bundled/schedules/app.json
  id "schedules", name "Schedules", api 1
  disclosures { network: [], pathsOutsideDataRoot: [] }
  publishes { connector: "schedules" }
  uses ["scheduler"]
  tools  create  (mutating, not outbound)
         list    (neither)
         update  (mutating)
         remove  (mutating)
bundled/schedules/backend.js
  each body is one ctx.schedule.* call plus the text the model reads back
```

`isPlugin()` is true, so it never appears in the sidebar and lives in the
Plugins section of settings, exactly like the browser. It ships in `bundled/`
and `installBundledApps` keeps it current. Consumers attach it from their app
page and see `schedules_create`, `schedules_list`, `schedules_update`,
`schedules_remove`.

**The one genuinely new core mechanism: a published tool's core capability is
granted to, recorded against and revoked from the _caller_, resolved from the
running call and never from a parameter.**

```
app-host.cjs
  const calls = new AsyncLocalStorage();            // node:async_hooks, core
  tool.execute:  calls.run(callId, () => body(args, run))
  ctx.schedule.*: rpc('schedule.create', { ...o, callId: calls.getStore() })
    // callId rides in params, as tool.output and run.file already do
    // (app-host.cjs), so WireRequest in host-rpc.ts is untouched

apps.ts
  runningAppCalls: Map<callId, { run, caller }>      // executePublished already knows `caller`
  serviceHandlers 'schedule.create' | 'schedule.set' | 'schedule.remove' | 'schedule.list':
     if params.callId is present:
        call = runningAppCalls.get(params.callId)
        if !call            -> throw 'schedule.noCall'   // never a default
        subject = call.caller ; run = call.run
     else:
        subject = this host's own app id ; run = undefined
        if that app has no agent -> throw 'schedule.noAgent'
     create | set | remove: the grant check and its card are against `subject`,
       the card renders in run?.sessionId, then scheduler.<op>(subject, …)
     list: no card and no grant — reading your own triggers asks for nothing;
       it returns scheduler.list() filtered to spec.app === subject
```

**A missing `callId` is never guessed.** A `schedule.*` call carrying a
`callId` the map does not hold fails by name; it does not quietly become the
plugin's own id. The failure it prevents is silent: a plugin has no agent, so
`runScheduled` (`server.ts:1898`) returns on `apps.agent(spec.app) === null`
and the trigger never fires again with nothing written anywhere. A call with no
`callId` at all is an ordinary app scheduling for itself, which is what the
handler does today; it is refused when that app has no agent, for the same
reason.

**`schedule.list` is new and is part of this seam.** `ctx.schedule` is
`{ create, set, remove }` today (`app-host.cjs:318-323`, SDK type
`packages/app-sdk/src/index.ts:214-224`), there is no `schedule.list` handler
and the only route is `GET /schedule` — so the plugin's `list` tool, the one
that makes it "the central point for all schedules across agents", cannot be
written without it. It is added with the same subject resolution and returns
**only the triggers whose `app` equals the resolved subject**, never
`scheduler.list()` whole: the plugin sees every caller's triggers one caller at
a time, and no app learns another app's schedule.

`ScheduleSpec.app` is then the consuming app, so `runScheduled` finds a real
agent and the turn runs under the caller's principal, its skip and its
sandbox — which is exactly Simon's "schedule anything in their agent".

**Which manifest the capability check reads, decided.** `schedule.create`
checks `uses.has('scheduler')` against the host's own manifest
(`apps.ts:1259`). It **stays there**: the plugin declares `uses: ['scheduler']`
and is the principal reaching the core, so the plugin's declaration is the
capability gate. The caller declares nothing of its own. The consequence is
stated rather than hidden: an app that attaches
the `schedules` connector can cause a trigger to be created without
`uses:scheduler` on its own enable card. What the caller's user does see is the
`schedule` card, raised in the calling session, naming the calling app — and
the `schedule` grant recorded against the caller, listed and revocable in
Permissions. That card plus that grant is the whole consent for the caller, and
the enable card deliberately does not repeat it, because at enable time the app
has no attachment and there is nothing true to say.

The plugin cannot widen anything: it can only ask the core to schedule a turn
for whoever called it, under a card that names that caller.

This same seam is what §7.3's account-wide memory app needs ("a first-party app
that owns the store and publishes it as a connector"), so it is a general
capability-as-a-plugin mechanism, not a one-off.

Alongside it, the scheduler is finished, because a user-facing authoring
surface makes each of these a visible defect rather than a latent one:

| Fix                                                                                                                                                             | Why                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DELETE /schedule/:id`, `PATCH /schedule/:id { enabled }`; the Schedules page and the per-app section gain Remove and an on/off switch                          | §7.3 says the user "lists and revokes"; revoke does not exist today                                                                                                    |
| `catchUp` passes through instead of being forced to `'skip'` (`apps.ts:1281`)                                                                                   | an invented default hiding a missing input                                                                                                                             |
| the resolved timezone is written onto the record at creation                                                                                                    | §7.2 says every schedule carries one; today it is often undefined                                                                                                      |
| `fire()` persists `lastFiredAt` for declared triggers too, so `schedules.json` becomes `{ created: ScheduleSpec[], declaredLastFired: Record<triggerId, iso> }` | `catchUp: 'once'` is inert across the only sleep that matters, a restart; `save()` writes `this.created` alone today, so a declared trigger has nowhere to put a stamp |
| `scheduler.set` on an unknown id throws instead of returning silently                                                                                           | a silent no-op is not error handling                                                                                                                                   |
| at most 20 created triggers per app; over it the tool returns an error the model is told in words                                                               | a scheduled prompt is model-authored text that becomes a future `user` entry; the cap plus the visible list plus revoke is the brake                                   |
| before firing, an app whose attached connector is `needs_auth` defers with one `app` entry and one notification, and does not retry until the state changes     | §8 line 1585, unimplemented                                                                                                                                            |
| `session: 'new' \| 'named' \| 'here'` — `'here'` writes `namedSession = run.sessionId` at creation, and is **refused in a manifest**                            | "remind me in this conversation" is the first thing anyone asks for; `'named'` binds a session only on first fire, so it cannot answer it                              |

**Deleted and replaced: `recommends` stops being a hint and becomes the
attachment.** `AppManifest.recommends` is a list of connector ids that today is
printed as prose on the app's settings page
(`apps/desktop/src/renderer/src/shell/settings/pages/App.tsx:254-256`) and does
nothing else, while `recommends:<id>` is already a consented fact on the enable
card (`packages/contract/src/app.ts:309`). It is made the attachment: `enable`
(`apps.ts:480`) attaches every recommended id that names an installed, enabled
publisher through `connectors.setAttached` (`connectors.ts:635`), and appends
that id to a new `recommended: string[]` beside `{ enabled, facts }` in the
app's `apps.json` record, so a detachment is never undone by the next enable. A
recommended id that is not installed stays what it is today — one line on the
app page, now naming the Marketplace row that installs it — and a plugin
installed after the app was enabled is attached by the user from that same line.

**Installing an entry offers what it recommends, in the same step**
(2026-09-06). The browse card already reads the `recommends:<id>` lines out of
`facts`, so the Marketplace resolves each against the catalogue and lists them
under Install as rows the user may keep or clear; the kept ones install first,
so their enable cards are answered before the app's and the attachment happens
at the app's enable rather than a click later. A cleared one is the line on the
app page. Ash recommends `schedules` and every plugin its own account publishes
— at launch, the artifacts plugin — so that one step is how it arrives with Ash.

That rule is what lets the `schedules` plugin reach the app that needs it
**without the platform naming any app**. The plugin is enabled once on any data
root whose `apps.json` holds no `schedules` entry — the shape `boot.ts:281-288`
uses for the chat app today, keyed on its own id and inheriting nothing else,
since the bundled chat app and that block both go. It is defensible for a plugin
that discloses nothing, opens no network and starts no process until a tool is
called, and that stands in for a capability the core gives away today. Ash then
recommends `schedules` from its first release, so the attachment happens when
the user enables Ash and sits on the card they accept.

**One id is named in `boot.ts`, and it is a plugin's.** The platform knows
`schedules`, because that plugin replaces a capability the core gives away
today and its default state must match what the core did. **No other id may
join it**, and no _app_ id is named anywhere: the shell selects no app by name,
`POST /session` requires `body.app`, and the platform enables no app by itself.
That is the line 04-1 draws, and this is its one stated exception — a plugin
the product ships, never an app a person installs. Nothing is parked in
`needs-review` either: `scanOne` (`apps.ts:285-296`) compares an app's facts
against what that same app was consented at, and an app that carries the
recommendation from its first version never adds a fact.

The click that enables is therefore the consent for the attachment, which is a
narrowing of the older rule that only an explicit attach click could be. It is
defensible on three counts: the enable card names the recommendation in the same
list as every other fact, the attachment is recorded in `authority.jsonl` and is
detachable on the app page, and the connector's first use raises its own card
(D6). The platform can never attach a plugin the user has not installed.

### D8. Uninstall exists, and the daemon is the deleter

**Decision.** `DELETE /app/:id` stops the host and deletes `<data>/apps/<id>`;
the existing `GET /app/leftover` and `DELETE /app/leftover/:id` then offer the
consent record, grants, attachments, level entry, `app-data/<id>` and sessions.
The control sits on the app's settings page beside Disable, not in the sidebar.
§7.1 names installation and `hearthscale dev` as the only writers of the apps
tree; the installer and the uninstaller are writers too, and the last section
records it. A bundled app has no Remove control, because `installBundledApps`
would put it straight back.

**Revoke and Remove are different acts, and revoke leaves attachments alone.**
`POST /app/:id/revoke` drops every file and site grant of the app and says so;
it does not touch the app's connector attachments, because revoke is about what
the app may reach on its own, while an attachment is a choice the user made and
can unmake on the same page. The code already behaves this way
(`apps.ts:531-542`), and this plan does not soften it: Remove is not a
consequence of revoke, and it is not wired to it.

Remove is wired to deletion, and nothing about it is silent:

- `DELETE /app/:id` removes the folder and the id from `market.json`'s
  `installed`. Grants, attachments, `app-data/<id>`, the app's level entry and
  the sessions all survive it, exactly as they survive an app folder that moved.
- The app then appears under `GET /app/leftover`, and
  `DELETE /app/leftover/:id` is the one call that clears the rest.
  `removeLeftover` (`apps.ts:426-445`) already revokes every grant, calls
  `connectors.detachApp(id)` — so the attachments go there, on an explicit
  request — clears the level entry, deletes the consent record and
  `app-data/<id>`, and appends `app.removed` to the authority log.
- Pins and the `off` set are untouched by either call, and correctly so: both
  are keyed by connector, not by app. Removing an app that used a connector
  changes nothing about which of that connector's tools the user pinned.

Remove offers both steps in one flow — delete, then "also forget what it
learned and what you allowed it" — so an accidental removal does not throw away
a year of sessions, and a deliberate one leaves nothing behind.

### What this plan assumes from other plans, and gives them

**Assumes.** From packaging and distribution: a packaged install where
`bundledAppsDir` is not a source-tree path (`apps/desktop/src/main/index.ts:67`
today), and the code-signing identity, which is also the identity that registers
both GitHub Apps. From permissions: the first-use connector card and the "skip
all" level that silences it. From the app plan: **Ash as a released,
open-source app** with a `license`, an icon, a repository under the registry's
own account with the registry App installed on it, and a `recommends` list that
names `schedules` and each plugin Ash's account publishes — this plan's
installer is how the product's own main app arrives. From the app plan:
**Ash's artifacts plugin as its own released artifact** with the same three
things, so the seed can carry a row for it. From the inference and model plans:
the matcher's answer when an app's model requirement meets no row on this
machine — the missing capability, and the rows that would meet it — which the
enable card draws, and from the settings plan: 08-8's Model section, which is
where the enable card's offered rows are drawn. From onboarding: the step that
installs Ash from the Marketplace.

**Provides.** To the app and chat plans: four `schedules_*` tools once attached,
the per-tool narrowing that makes any large connector fit the budget, and the
`recommends`-as-attachment rule that gets a plugin to an app without naming the
app. To the coding and workspace plan: **GitHub whole** — repositories, issues
and pull requests, read and write — through one connector any app attaches,
which is the product's only path to GitHub. To onboarding:
`POST /market/install/:id`, which is the whole of the
install-Ash step, and the one line an install shows with no connection. To the
client's icon work: the `icon` field every entry carries, so a browse card draws
the same picture the installed app will wear. To a future account-wide memory
app: the caller-scoped
published-call mechanism, including the strict subject resolution and the
subject-scoped `list`. To documentation: the registry repository README, the
developer policies, the publishing half of `apps/landing/docs/marketplace.md`,
the `docs/privacy.md` sentence about the catalogue and its pictures, the
`docs/connectors.md` sentence that says why a server we cannot authorise cannot
be added yet, and the regenerated `app.schema.json`, which plan 11 slice 8 serves
at its `$id`. To distribution: the
`hearthscale pack` output every release consumes, and the `api.mismatch`
producer that §7.7 has never had.

## Build order

Every verification names the thing it runs against, and nothing is verified
against an artefact a later slice produces. Two consequences shape the order:
`headers` and `scope` are authored **only** by a registry entry (D5), so the
registry client and its seed come before them; and the seed
`bundled/registry.json` plus a release on an ordinary personal GitHub
repository are what slices 3 to 7 and 12 verify against — the registry
repository of slice 8 replaces the hand-written seed with a compiled one and
opens publishing to everyone, and nothing before it waits on it.

Where a slice's own UI does not exist yet, the _result_ is read through the
real UI that does — the Connectors and Apps settings pages — and the trigger is
the route, from `hearthscale` in a terminal. The whole path is driven from the
Marketplace page again at slices 7 and 12.

**1. Per-tool narrowing on the connector page. [agent]**
_Goal:_ a 30-tool connector fits a 16k model.
_Changes:_ `connectors.ts` (`off` set in `connector-grants.json`; off deletes
the pin and adds the name, on re-pins at the current hash; `adoptPins` drops an
`off` name whose tool the server stopped listing; the measured per-tool cost),
`packages/contract/src/platform.ts` (`ConnectorTool.tokens`), `server.ts` (the
switch route; the budget refusal text loses the `a.tools.connector(...)`
sentence), `settings/pages/Connectors.tsx` (one switch per tool with its cost).
Deleted: the refusal text naming a method that does not exist;
`a.tools.connectors()` from `packages/app-sdk/src/index.ts`, `makeBuilder` in
`packages/platform/host/app-host.cjs`, the `AgentSpec.connectors` field and its
defaults in `apps.ts`, and the chat app's `a.tools.connectors()` call.
_Verify:_ against the **bundled browser connector**, which is on the machine,
needs no network and publishes 19 tools: attach it to the chat app on the
machine, watch the token cost fall as tools are switched off, confirm a
switched-off tool is absent from the model's tool list, and confirm it does not
return as "new" after a Reconnect. Then confirm that app still composes its
agent with `connectors()` deleted.

_2026-09-07:_ The whole _Deleted_ list was already gone when this slice ran:
04-6 deleted `a.tools.connectors()`, `makeBuilder`'s `agentSpec.connectors`,
the `AgentSpec.connectors` field and its `apps.ts` defaults, and the refusal
sentence naming `a.tools.connector(slot, …)`. The budget moved with it into
`packages/platform/src/harness.ts`, where `definitionCost` is the one token
measure and `ConnectorInfo.tokenCost` already read it.

_2026-09-07:_ The refusal in `harness.ts` keeps naming a larger window, not the
connector page. It fires only where the mandatory block — the core tools plus
the app's own — is over budget by itself, and no connector switch narrows that
block; a connector group that does not fit is dropped, not refused, and the
composer's connector submenu already prints "no room on this model" beside the
group and opens the connector page from the same menu.

_2026-09-07:_ `ConnectorTool` gains `off: boolean` beside `tokens`, because the
page has to tell a tool the user switched off from one that is new and waiting
on a card: both are unpinned, and only the second belongs under "Waiting on
you". The switch is `PATCH /connector/:id/tool/:name { on }`. Switching off
needs no live listing — deleting the pin is what drops the cost — so a
connector that is signed out or down can still be narrowed; switching on needs
the connector to be listing the tool, because the pin is taken over the
description the server serves now.

_2026-09-07:_ The page's measure priced every definition under the literal name
`connector_<tool>` instead of `<id>_<tool>`, so it disagreed with the harness by
the difference in the two prefixes. Both now price `<id>_<tool>`.

**2. The OAuth relay to spec. [agent]**
_Goal:_ a real remote connector discovers correctly, and a server we cannot
authorise says so.
_Changes:_ `oauth.ts` — parse `WWW-Authenticate` for `resource_metadata` and
`scope`; take `resource` from the protected-resource document; send the scope
of the one-line rule in D5; refuse a server advertising no
`code_challenge_methods_supported`; the three-arm grant choice, whose third arm
refuses a confidential-only server with a named message before any browser
opens.
_Verify:_ by hand against **`https://mcp.slack.com/mcp`**, added by URL, which
is the one public server this plan has probed and which exercises both halves:
the daemon log shows `resource` resolved to `https://mcp.slack.com` from the
protected-resource document and not `.../mcp` from the configured URL, and the
connector lands in `failed` with "only accepts a client secret" instead of
today's `needs_client_registration`. Dynamic registration is **not** verified
here — no public MCP server has been identified that offers it, so nothing
claims it works. The `scope` on a real authorize or device request is verified
at slice 5, against GitHub.

_2026-09-07:_ The scope rule ships with its second rung only: `ConnectorConfig`
has no `scope` field until slice 4, so `discover()` carries the challenge's
`scope` and `startLogin` sends it. Slice 4 adds the field and one `??` in front
of it; the protected-resource document's `scopes_supported` is read nowhere.
Verified on a loopback stub whose challenge names `scope="stub:read
stub:write"`: the authorize URL carries `scope=stub%3Aread+stub%3Awrite`.

_2026-09-07:_ Taking `resource` from the protected-resource document makes the
document mandatory: a server that publishes none has no resource identifier and
the configured URL is not one, so discovery refuses with `<url> publishes no
protected-resource document at <well-known url>`, and the old "keep the server's
own origin as the issuer" branch is deleted. The one constructed well-known URL
is the path-inserted RFC 9728 form, used only when the challenge names no
`resource_metadata`.

_2026-09-07:_ `needs_client_registration` is narrowed to the meaning D5 gives
it. A server that advertises no `registration_endpoint` and has no configured
`clientId` refuses with `<issuer> issues no client identity and none is
configured`; only a registration that is offered and fails leaves the connector
in `needs_client_registration`.

_2026-09-07:_ The third arm reaches the card through a new
`OAuthRelayOptions.onRefused`, wired in `connectors.ts` to
`setState(id, 'failed', reason)`. The login route is unchanged: it answers 400
with the same message. Verified against `https://mcp.slack.com/mcp` added by
URL — the log reads `discovery for https://mcp.slack.com/mcp: resource
https://mcp.slack.com from
https://mcp.slack.com/.well-known/oauth-protected-resource, authorization server
https://mcp.slack.com` and `grant: none - https://mcp.slack.com only accepts a
client secret, and Hearthscale ships none`, and `GET /connector` shows
`"state": "failed"` with that message.

_2026-09-07:_ Slice 5 finds in place: the challenge parse, the
protected-resource `resource`, the `code_challenge_methods_supported` refusal,
and `chooseGrant()`, which returns `device` for a server advertising a
`device_authorization_endpoint` and logs the endpoint it chose. `startLogin`
then stops with `the device authorization grant is not built`; slice 5 replaces
that one line with the call into `startDeviceLogin`. Probed against
`https://api.githubcopilot.com/mcp/x/all` added by URL: the log reads `grant:
the device authorization grant at https://github.com/login/device/code`, and no
device request is sent.

_2026-09-07:_ `StreamableHTTPClientTransport` keeps no response its caller can
read, so the `403 insufficient_scope` line is taken where it arrives: the
transport is built with a `fetch` wrapper that passes each response through
`insufficientScope()` and moves the connector to `needs_auth` with the scope the
server named. It is unverified — no server this slice can reach issues a token,
so no call can be refused for scope.

**3. The registry client and the seed catalogue. [agent]**
_Goal:_ the catalogue is in the daemon, offline and online.
_Changes:_ new `packages/platform/src/market.ts` (conditional GET, `ETag`,
`<data>/market.json` holding `{ entries, etag, fetchedAt, installed }`),
new `bundled/registry.json` — **all three seed rows, written by hand**: the
GitHub `connector` entry of D5, **Ash**, and Ash's artifacts plugin, each
written from its released artefact with a `data:` icon, because the Marketplace
surface of slice 7 is how they reach a machine and slice 8 is blocked; slice 8
then regenerates this same file from the compiled catalogue rather than creating
those rows for the first time — `boot.ts` (the start-up
fetch condition, read from `installed`), `server.ts` (`GET /market`, `POST
/market/refresh`). The `market/install` event is not added here: its only
emitter is the download path of slice 6, and a contract member with no emitter
is a stub.
Until slice 8 mirrors them, the Ash and artifacts rows point at the author's own
public release asset on each repository, packed by hand into the one-zip shape D3
defines and re-packed by `pack` from slice 6, so the same bytes answer both;
slice 8's regeneration replaces both URLs with the mirrored ones. The six-hourly
repeat runs only while `installed` is not empty and `boot.ts`'s `close()` clears
it with the other timers.
_Verify:_ with the network off the seeded catalogue lists through `GET
/market`, every row carrying its own icon; each artifact row's `sha256` and
`bytes` match the released asset, and nothing is installed here, which is slice 6.
With the network on, `POST /market/refresh` returns 304 on the second call — the
conditional GET is exercised against a `registry.json` published by hand on the
Pages site of the same ordinary personal GitHub repository these slices release
against, which is what proves the `ETag` path, and the shipped URL becomes
`https://apps.hearthscale.com/registry.json` in slice 8, when that host exists.
With one id in `installed`, confirm the repeat is scheduled and that a shutdown
clears it; with `installed` empty, no fetch happens at start-up.

_2026-09-07:_ The seed ships **two** rows, not three. Ash's artifacts plugin is
`04-ash-agent-harness.md`'s slice 9, which is a later phase, so no release
exists to write a row from; the third row lands in the slice that releases it.
Ash's row is written from `https://github.com/T-R3x3r/ash`, release tag `0.1.0`
per D4, asset `ash-0.1.0.zip` in D3's one-zip shape.

_2026-09-07:_ The registry URL is **one constant in `market.ts`**. Until slice
8's `apps.hearthscale.com` exists it names
`https://t-r3x3r.github.io/hearthscale-scratch-registry/registry.json`, a
hand-published copy of the seed on a scratch repository's Pages site; slice 8
replaces that one string.

_2026-09-07:_ The `connector` row carries **no `icon`**, because D1 says a
connector row always wears the kind's role mark. This item's "every row carrying
its own icon" therefore reads on the artifact rows, which carry the `data:` URL
D1 gives the seed.

_2026-09-07:_ A **304 records `fetchedAt` and nothing else**: the entries and
the `ETag` stand, so "304 leaves the cache alone" holds, and a catalogue the
registry confirmed a minute ago does not read as `stale`, which is the date a
person sees. `POST /market/refresh` answers `{ status, fetchedAt }`, where
`status` is the conditional GET's 200 or 304, and 502 with the reason when the
registry cannot be reached.

_2026-09-07:_ The connector entry's `config` is `ConnectorConfig` without `id`
and `enabled` — the entry's own id is the connector's, and D1 keeps `enabled`
off because the Install click is the consent. It carries the `headers` and
`scope` D1 prints, which `ConnectorConfig` gains in slice 4; nothing in this
slice reads a config, so the two fields ride the seed as data until then.

_2026-09-07:_ `PlatformOptions.bundledAppsDir` becomes the **required**
`bundledDir`: the folder holds `registry.json` beside the app folders, and a
platform with no seed has no catalogue to list, which is not a state this plan
gives a listing. `hearthscale dev`'s scratch daemon passes it too, so that
daemon also installs the bundled apps.

_2026-09-07:_ The start sequence does not wait on the registry: `init()` loads
the cache, schedules the repeat and starts the first fetch without awaiting it,
so an unreachable host delays no boot.

**4. `headers` and `scope` on the http transport, and connector install.
[agent]**
_Goal:_ the GitHub entry can be expressed and installed.
_Changes:_ `packages/contract/src/platform.ts` (`headers?`, `scope?`),
`connectors.ts:443-446` (pass headers to `StreamableHTTPClientTransport`;
refuse an `Authorization` key at `upsert`), `oauth.ts` (the entry's `scope`
wins over the challenge's), `market.ts` (a `connector` entry installs as
`upsert` plus the `installed` append; a refreshed catalogue never rewrites an
installed connector, and the changed-entry line), `server.ts` (`POST
/market/install/:id`, which handles `connector` entries only until slice 6),
`settings/pages/Connectors.tsx` (the changed-entry line and Re-install);
`server.ts:789`'s `DELETE /connector/:id` drops the id from `market.json`'s
`installed`, so removing the last registry-installed connector ends the periodic
fetch.
_Verify:_ install the seeded GitHub entry; the Connectors settings page shows
GitHub `needs_auth`; the daemon log shows the request going to `/mcp/x/all`
carrying `X-MCP-Lockdown` and no narrowing header; edit the seed's headers,
refresh, and confirm `connectors.json` is unchanged and the page shows the one
changed-entry line; then remove the GitHub connector, confirm `installed` is
empty and that no fetch happens at the next start-up.

_2026-09-07:_ **Re-install is the install route.** `POST /market/install/:id`
serves the first install and the Re-install a changed entry offers, because a
connector install is one `upsert` of the entry's template either way; a second
route would be the same handler under another name. The route resolves the
entry, 404s on an id the catalogue does not hold, and dispatches on
`entry.kind`.

_2026-09-07:_ **The changed-entry fact rides `GET /connector`** as
`registryChanged: true` on the row whose entry differs, computed by
`Market.connectorChanged`. The connector's page names the connector by its id,
as every other line on that page does: "the registry entry for github changed;
re-install to take it".

_2026-09-07:_ **The scope drop lives in `upsert`, and a token records the scope
it was issued for.** `StoredTokens` gains `scope`, written from the
authorization request; `upsert` drops a stored token whose scope differs from
`config.scope` before it writes the configuration, so the install, the
re-install and the manual form all obey the rule once, and the reconnect that
follows finds no token and lands in `needs_auth`. A connector carrying no
`scope` of its own drops nothing.

_2026-09-07:_ **The `installed` append starts the periodic fetch**, and the
last removal stops it. `init()` schedules the repeat only when `installed` is
already filled, so a machine's first install would otherwise wait for a restart
before D2's six hours began.

_2026-09-07:_ **Connecting an http connector logs the url and the headers it
carries**, minus the bearer, which is how a person reads what the server was
asked with.

**5. The device authorization grant. [blocked: the connector GitHub App,
registered with the device flow enabled and with the repository, issue and
pull-request permissions the server's tools need]**
_Goal:_ GitHub authorises without a client secret.
_Changes:_ `oauth.ts` (`startDeviceLogin`, the poller, the entry scope on the
device request, the refresh-failure path to `needs_auth`), `server.ts` (`POST
/connector/:id/login/device`), the `connector.login` ask facts (user code
instead of port), `apps/desktop/src/main/index.ts` (open the verification URI;
the loopback listener is untouched), `settings/pages/Connectors.tsx` (the code
card), `apps/hearthp/src/cli.ts` (the same for the terminal).
_Verify:_ Sign in on the GitHub connector, type the code on
`github.com/login/device`, watch the state go `needs_auth → connecting →
connected` and the tool list populate. Then confirm the three unverified facts:
that `/mcp/x/all` answers discovery with its own protected-resource document,
that `api.githubcopilot.com` accepts the GitHub App user token, and, eight
hours later or with the token cleared, whether the refresh succeeds with
`client_id` alone.

**6. `pack`, install, update and uninstall. [agent]**
_Goal:_ an app arrives and leaves through the product.
_Changes:_ `apps/hearthp/src/cli.ts` (`pack` writes one `<id>-<version>.zip`
with the folder contents at the archive root and prints the release tag and the
`facts` the listing will publish; it carries `icon.png` beside the `icon.svg` it
copies today at `cli.ts:85-87`; the per-file `sha256.json` is deleted) — the
producer first, because nothing else can make an artifact this installer reads;
`market.ts` (the state machine of D3, `fflate`, `safeFetch`, the rename-aside
update, the `installed` list), `packages/contract/src/platform.ts` (the
`market/install` event member, whose emitter this slice is), `apps.ts` (compare
`manifest.api` with the host major at load in both directions, producing the
`api.mismatch` error §7.7 already names), `server.ts` (`POST
/market/install/:id` for artifact entries, `DELETE /app/:id`),
`packages/platform/package.json` (`fflate`).
_Verify:_ `hearthscale pack` the scaffold app, attach the zip to a release on
an ordinary personal GitHub repository, add its entry to the seed
`bundled/registry.json`, install it, watch it appear as `found`, accept the
enable card and use it; publish a version with one extra disclosure, update,
and confirm it parks in `needs-review` with the diff **and** that the old
folder was still present until the new one landed; bump the entry's `api` past
the host and confirm the row refuses before it downloads; remove it and clear
the leftovers.

_2026-09-07:_ `fflate` is a dependency of **`apps/hearthp`** as well as
`packages/platform`. `pack` writes the archive with `zipSync`, and pnpm links a
package only the dependencies it declares, so naming it in one manifest leaves
it unresolvable in the other. `pack` builds into the OS temp folder — keyed by
the project path, as `dev` already does — and writes only the zip beside the
app folder, so nothing lands inside the project.

_2026-09-07:_ The refusals **before** the first byte — a bundled or dev-linked
id, `market.busy`, a non-`https` url and `api.mismatch` — answer the caller and
emit no `market/install` event. No install started, so there is no phase for
another surface to draw; the event carries the run from `downloading` onward,
and `failed` carries every refusal after it.

_2026-09-07:_ The staging leftovers an install clears are its own three paths —
`<id>.part`, `<id>-<version>/` and `<id>.old` — cleared whether it succeeded or
failed. Two installs of different ids may be in flight, so a sweep of the whole
`market-staging` folder would take the other one's bytes.

_2026-09-07:_ `DELETE /app/:id` refuses a **dev-linked** record, because
`<data>/apps/<id>` holds nothing for one and the folder that does hold it is the
developer's own: answering `removed` would be untrue. `hearthscale dev` ends the
link by ending.

_2026-09-07:_ `AppSupervisor.stopHost` becomes public. The install route is what
holds the app's running turns, so it aborts them with `stopAs: 'app-update'` and
then stops the host itself, in that order, as the callback the installer runs
before it renames the old folder aside.

**7. The Marketplace surface. [agent]**
_Goal:_ the sidebar row has a destination.
_Changes:_ `packages/ui/src/shell-icons.tsx` (`DownloadGlyph` =
`download-fill`), rerun `packages/ui/scripts/remix-icons.mjs`, update
`packages/ui/CLASSES.md` and `.design-sync/config.json` and rebuild
`packages/ui` in the same commit; `settings/corePages.tsx` (a Marketplace page
after Schedules), a new `settings/pages/Marketplace.tsx` (search, rows drawing
each entry's `icon` in an `<img>` only when it is `https:`, `data:image/svg+xml`
or `data:image/png` and falling to the kind's role mark — `app`, `plugin` or
`connectors` in `packages/ui/src/ui-icons.tsx` — for anything else and for an
entry with no icon, a row whose `api` is not the host's major drawing "needs a
newer Hearthscale" or "built for an older Hearthscale" from `entry.api` and
offering no Install button,
detail rendering the entry's `facts` through the existing `settings/Facts.tsx`
before any download, the provenance line of D4, Install with the recommended
rows the user may keep or clear, the four install phases as text in a
`SettingRow`, and the one line an install with no connection shows —
"Hearthscale needs a connection to install this"), `Sidebar.tsx` (the row opens
it; the "(coming soon)" title is deleted), `settings/pages/App.tsx` (an update
row when the registry version differs, Remove beside Disable, and the
Marketplace row for a recommended plugin that is not installed). No new
`packages/ui` component: the one addition is a glyph, and everything else is
drawn with `SettingRow`, `Button`, `Notice` and `Card`.
_Verify:_ click the sidebar row, search, open an entry, read the same fact
lines the enable card will show and the provenance line beside them, install,
and see the app row offer an update after the seed advances; confirm the phases
read as words and no progress bar was drawn. Put a `javascript:` icon and an
inline `<script>` inside a seed row's SVG; the row draws the role mark, and
nothing runs. Raise and lower a seed row's `api` by one and read both lines, with
no Install button in either state and no download attempted. Then install Ash from the seed and
confirm the artifacts plugin is offered as a row under Install, that a kept row
installs before Ash does and appears under Plugins, and that a cleared one is a
line on Ash's page instead — the attachment those rows exist for is slice 11's,
and is verified there. Finally pull the network cable on a scratch data root: the seed
rows list with their icons, Install shows the one line, and the shell stays
usable with no app installed.

_2026-09-07:_ `packages/ui/CLASSES.md` names no glyph, so a new mark has nothing
to add there. What records `DownloadGlyph` is its `remix('download',
'download-fill')` call, the regenerated `remix-paths.ts` and the
`.design-sync/config.json` entry.

_2026-09-07:_ **An entry's `facts` are drawn as they are written.** D1's "the
whole array `settings/Facts.tsx` already renders" is not what the code does: the
app page draws words it derives from the parsed manifest, and the review list
draws the raw strings. A browse card holds no manifest, and a second table of
words would be a second source for the list the enable card shows, so the detail
draws one `FactRow` per fact — the prefix as the label, the rest verbatim with a
tool fact's empty trailing fields dropped, so `tool:add_note:mutating::` reads
"Tool · add_note:mutating".

_2026-09-07:_ **Opening the Marketplace page is what runs the conditional GET.**
D2 states when the fetch happens and names no caller; the page is it. A registry
that cannot be reached leaves the copy in hand standing and the page draws it,
which is the offline listing.

_2026-09-07:_ **The one offline line is the page's, over the daemon's reason.**
A host the installer cannot reach answers through `safeFetch` with `<host> did
not resolve`, or with a bare `fetch failed`. The page draws D1's line in place of
that reason only while `fetchedAt` is null; where the registry has confirmed a
catalogue, the machine has a connection and the daemon's own reason is the truer
line.

_2026-09-07:_ **`AppCatalogEntry` gains `removable`.** D8's "a bundled app has no
Remove control" needs the client to know which folders Hearthscale itself holds,
and `GET /app` said nothing about it. `AppSupervisor` takes `bundledDir`, reads
the shipped ids once at `init()`, and `removable` is that set plus the dev link.
`DELETE /app/:id` refuses the same two, so the rule holds where the folder is and
not only where the button is.

_2026-09-07:_ **Remove's second step is the leftover row the permissions page
already draws.** An app's page cannot outlive the app it draws — the catalogue
drops the record and the page unmounts — so a second dialog raised there would go
with it. The confirm deletes the folder, and the flow lands on the "Left behind"
row, scrolled to and flashed, whose own confirm clears the rest. That section
refetches on `app/changed`, because the record is dropped by the supervisor's
watch a moment after the call that deleted the folder has answered.

_2026-09-07:_ **A recommendation is resolved against the catalogue.** The rows
under Install are the `recommends:<id>` facts the catalogue also lists and this
machine has not taken, so Ash offers none: both of its recommendations name
bundled ids. On the app page the same set is one "Open in the Marketplace" row
per entry, beside the line that names it.

**8. The registry repository, the crawler and the compiled catalogue. [blocked:
the `hearthscale/registry` repository, the registry GitHub App with its private
key in that repository's secrets, and the `apps.hearthscale.com` DNS record
pointing at that repository's Pages site]**
_Goal:_ anyone can publish, from a public or a private repository.
_Changes:_ the public `hearthscale/registry` repository holding
`registry/<id>.json`, `status.json` and the mirrored artifacts on its own
releases; the scheduled crawler of D4 (App JWT, installations listed hourly,
installation tokens cached for their hour, `releases/latest` per repository, the
archive rules, the field checks including `license` and the id claim, the
mirror upload of the artifact and of the icon the manifest names, the entry
write) and the compile step that publishes
`registry.json` to GitHub Pages, including the crawler's one duplicated
`consentedFacts` and its one duplicated `isPlugin` line; in this repository,
`apps/hearthp/src/cli.ts` (`doctor` fails a bundle importing anything but
`@hearthscale/app` and Node core), `packages/app-sdk/app.schema.json`
regenerated from the contract — the schema is served at the `$id` it already
carries (`app.schema.json:3`), by plan 11 slice 8, which copies it into the
landing's `dist/` at build time; this plan regenerates the file and hosts nothing
— and `bundled/registry.json` **regenerated** from the compiled file — the same rows
slice 3 wrote by hand, now produced by the crawler from Ash's and its plugins'
own repositories rather than created for the first time, with the seed's icons
inlined as `data:` URLs by that regeneration, because the seed is exactly the
catalogue a machine with no network draws. `@hearthscale/app`
publishes to npm in this slice, because an author outside this repository cannot
build against it otherwise.
_Verify:_ install the App on a **private** repository, `hearthscale pack` the
scaffold app, publish a release with the zip attached, wait one cycle, and
confirm the entry appears with no `repo` and the card reads "source not public",
the artifact and the icon mirrored on the registry's own release, and the sha256
computed by the crawler; install it from the Marketplace on this machine over the
mirrored URL and read its icon on the card before the download.
Then repeat on a public repository; publish a release whose tag does not
match the manifest and read the reason in `status.json`; publish an id another
repository already claimed and read that reason; break one fact by hand in the
entry and confirm the installer refuses with `market.mismatch`.

**9. Caller-scoped published calls. [agent]**
_Goal:_ a plugin can reach a core capability on the caller's behalf.
_Changes:_ `packages/platform/host/app-host.cjs` (`AsyncLocalStorage` around
the tool body; `callId` in the params of the four `schedule.*` calls, as
`tool.output` and `run.file` already do, so `host-rpc.ts` is untouched;
`ctx.schedule.list`), `packages/app-sdk/src/index.ts` (`schedule.list` on the
`AppContext` type), `apps.ts` (`runningAppCalls` carries the caller;
`schedule.create | set | remove | list` resolve the subject strictly from the
running call and throw `schedule.noCall` or `schedule.noAgent` rather than
defaulting; `schedule.list` returns only the subject's triggers; the `schedule`
card gains `run.sessionId` and names the subject app).
_Verify:_ a scratch plugin's tool creates a trigger; the card appears **inside
the calling session** naming the calling app; `GET /schedule` shows the trigger
owned by the caller; the plugin's `list` returns that trigger and not another
app's; Permissions lists the `schedule` grant under the caller; a hand-made
call with an unknown `callId` fails by name in the log instead of creating
anything.

_2026-09-07:_ `runningAppCalls` is not new: `apps.ts` already holds it for
`tool.output`, `run.file` and `run.resolve`, keyed by the same `callId`, and
both writers — `wrapAppTool` for an app's own agent and `executePublished` for
a consumer's — already know the caller. It gains the caller beside the run, so
its value is `{ run, caller }` and its three readers take `.run`.

_2026-09-07:_ "that app has no agent" is read exactly as `agent()` reads it,
`!host.spec && !record.manifest.agent`, so the refusal predicts what
`runScheduled` would find rather than a second opinion about it.

_2026-09-07:_ `set` and `remove` carried no grant check at all — only the
`uses` one — so the subject's card and grant are what they now gain along with
`create`'s. The ask takes the caller's abort signal beside its session id, as
`gateOrigin` does, so the card closes with the turn that raised it instead of
outliving it by the ask deadline.

_2026-09-07:_ `schedule.list` answers `ScheduleEntry[]`, a type
`packages/app-sdk` exports of its own: the SDK is the app's half of the seam and
cannot import the platform's `ScheduleSpec`. It carries the fields the settings
list reads, and not `namedSession`.

**10. The scheduler finished. [agent]**
_Goal:_ every schedule can be seen, stopped and trusted.
_Changes:_ `packages/platform/src/scheduler.ts` (`schedules.json` becomes
`{ created, declaredLastFired }` and the old array file is deleted and
rewritten, never migrated; timezone on the record; `set` throws on an unknown
id; the per-app cap of twenty; `ScheduleSpec.session` becomes
`'new' | 'named' | 'here'`, and heartbeats and declared triggers keep
`'named'`), `packages/contract/src/app.ts` (a manifest
`contributes.schedules[].session` of `'here'` is refused),
`packages/app-sdk/src/index.ts` and `packages/platform/host/app-host.cjs`
(`session: 'new' | 'named' | 'here'` and `catchUp` on the `schedule.create`
signature), `server.ts` (`DELETE /schedule/:id`, `PATCH /schedule/:id
{ enabled }`; `runScheduled` checks the app's attached connectors and defers on
`needs_auth` with one `app` entry and one notification), `apps.ts` (`catchUp`
passthrough instead of the forced `'skip'`, `'here'` writing `namedSession`
from the resolved run), `settings/pages/Schedules.tsx` and `pages/App.tsx`
(Remove and an on/off switch; no authoring).
_Verify:_ create a trigger through the plugin, see it fire into the named
session, switch it off, switch it on, remove it; restart the daemon across a
declared trigger's window with `catchUp: 'once'` and confirm it runs once;
dev-link a scratch app declaring `contributes.heartbeat` and confirm it still
fires into one reused session after the union change, and that the same app
declaring `session: 'here'` in its manifest is refused with `manifest.invalid`;
sign out of GitHub and confirm the next due fire defers with a notification
instead of failing mid-turn.

_2026-09-07:_ The switch and Remove reach a **created** trigger only. A
declared one is re-derived from its manifest by `applyManifest` at every load,
so an `enabled: false` written onto it would not survive the next one; it is
consented at enable and goes when its app is disabled. `DELETE /schedule/:id`
and `PATCH /schedule/:id` therefore refuse a declared id by name, and the row
draws neither control.

_2026-09-13:_ Pause, Resume, Stop and Delete reach **every** trigger. The
record keeps a declared trigger's state by id — `declared:
Record<id, { lastFiredAt?, enabled?, removed? }>` in place of
`declaredLastFired` — and `applyManifest` reads it: a paused declared trigger
stays paused across loads, a removed one is not re-derived until its app is
forgotten. `set` on a declared id takes `enabled` alone. One fire of a trigger
runs at a time; the scheduler holds its `AbortController`, `schedules.stop`
aborts it and the run records `stopped`, `schedules.runNow` answers as the
run starts, `ScheduleView.running` says one is going, and
`ctx.schedules.onChange` hears a fire start or end. The row's menu offers
Stop while a run is going and Run now otherwise, then Pause or Resume and
Delete, whatever the trigger's origin.

_2026-09-07:_ `declaredLastFired` holds the **stamp alone**. A declared
trigger's reused session is not durable: `named` binds it on the first fire
after each start, as it does today, and the catch-up fire after a restart
therefore opens a new session. `'here'` is the answer to "in this
conversation", and a manifest cannot ask for it.

_2026-09-07:_ The platform names no `manifest.invalid` code. A manifest
declaring `session: 'here'` is refused by `parseAppManifest`, whose message is
what `POST /app/dev` answers and what `scanOne` records as the app's `error`,
leaving the app `found` and unenabled.

_2026-09-07:_ The deferral writes its `app` entry into the session the fire
would have used, which for a `new` trigger is a session made for it: an entry
needs a session, and the trigger's next real fire then lands beside the line
that explains the wait. The retry gate is the set of `needs_auth` connectors
the trigger last deferred on, held in memory, so a restart may say it once
more.

_2026-09-07:_ `host/app-host.cjs` needs no change: `ctx.schedule.create`
spreads the caller's object into the RPC params, so `session` and `catchUp`
ride through it and the signature is `packages/app-sdk`'s alone. Neither field
has a default — the handler refuses a call that names neither in the words the
model reads.

_2026-09-07:_ "The resolved timezone" is the machine's IANA zone, written by
`Scheduler.create` and by `applyManifest`, so `ScheduleSpec.timezone` is
required and every listed row carries one. The old array file's records have
none, which is one more reason it is rewritten rather than read.

_2026-09-07:_ The `needs_auth` deferral is verified against a GitHub connector
that has **never been signed in**, not one signed out: the device grant is
slice 5 and blocked, and a freshly installed GitHub entry lands in `needs_auth`
already, which is the state the deferral reads.

**11. The `schedules` plugin and `recommends` as the attachment. [agent]**
_Goal:_ Simon's central point for schedules across agents, reached without the
platform naming an app.
_Changes:_ in Ash's repository, `recommends` gains `schedules`, released as a new
version; `bundled/registry.json`'s Ash row is rewritten from that release, so its
`facts` carry the `recommends:schedules` line the enable card draws; new
`bundled/schedules/{app.json,backend.js}`, so **the one sentence
about what `installBundledApps` installs is written here and quoted nowhere
else: the browser and the `schedules` plugin, and nothing else may join them**
(2026-09-06 — every first-party plugin that is not platform-level is a registry
entry, published by the account that publishes Ash); `boot.ts` (enable the
plugin once on any data
root whose `apps.json` holds no `schedules` entry — the one plugin id the
platform names, and no other may join it; the chat-app enable block goes with
the bundled chat app), `apps.ts` (`enable`
attaches every recommended id that names an installed enabled publisher and
records it in the app's `recommended` list; the record gains that field),
`settings/pages/App.tsx` (the recommendation line names the Marketplace row when
the plugin is not installed).
_Verify:_ on a scratch data root, install Ash from the Marketplace with the
artifacts plugin row kept, accept its enable card and read
`recommends:schedules` and the artifacts plugin's own `recommends:` line on it;
both are then attached without a second click and appear under Plugins. Ask Ash
"remind me every weekday at nine to check the
build" and watch the `schedule` card name Ash, the
trigger appear on the Schedules page owned by Ash, fire, and post into the same
conversation. Detach Schedules, disable and re-enable Ash, and confirm the
attachment is **not** remade.

_2026-09-07:_ Ash's release is **`0.2.0`**, packed by `hearthscale pack` and
published on `T-R3x3r/ash`; the seed's Ash row and the scratch registry's Pages
copy are rewritten from it. The **artifacts plugin row still does not exist**
(item 3's note), so installing Ash offers no recommended row to keep or clear:
both of Ash's recommendations name bundled ids the catalogue does not carry, and
the attachment is the enable's alone. The row that is kept or cleared is
verified when the artifacts plugin is released.

_2026-09-07:_ **The enable card gains a line per recommendation.** D7 says the
card names the recommendation "in the same list as every other fact", and that
list is `disclosureLines` in `settings/pages/App.tsx`, which drew every other
fact and not this one — so the attachment would have been consented by a card
that never mentioned it. It reads `Attaches the <id> connector when it is
installed`, which is true in both states.

_2026-09-07:_ "An installed, enabled publisher" is read as
`connectors.configOf(id)?.enabled`. `setAttached` alone is not enough: a
publishing app that is disabled keeps its connector runtime (`syncPublished`
calls `disconnect`, which switches the config off and leaves the runtime), so
the attachment would be made against a publisher that cannot serve it.

_2026-09-07:_ `recommended` is written by `enable` alone, so a **dev-linked** app
never has its recommendations attached: `devLink` writes no `apps.json` record
and does not enable. On a developer's machine the attachment is made from the
app page, exactly as a plugin installed after the app is.

_2026-09-07:_ The browser plugin is **not** enabled at boot — `schedules` is the
one id the platform names — so on a first run a user who enables Ash before the
browser gets `schedules` attached and `browser` as the line on Ash's page. The
next enable attaches it, because only the ids already attached are recorded.

_2026-09-07:_ The plugin ships an `icon.svg` beside its two files — the
Remix `time-fill` mark the `schedules` role already wears — because an app whose
manifest names no icon draws the role mark and the Plugins section is where that
mark reads. It declares **no `license`**: the product's own licence is not
decided, `AppManifest.license` is read only for a marketplace listing, and this
plugin is never listed. Its `update` tool is `ctx.schedule.set` — D7 names the
tool, the SDK names the method.

_2026-09-07:_ The boot enable is `if (!apps.consented('schedules')) await
apps.enable('schedules')` immediately after `apps.init()`: `consented` is
exactly "`apps.json` holds an entry for the id", and the enable lands before the
catalogue loop that publishes each enabled app's connector.

**12. GitHub as the first registry connector. [blocked: the connector GitHub
App of slice 5]**
_Goal:_ one click adds GitHub.
_Changes:_ the registry entry of D1 with the real GitHub App client id and its
`scope`; `settings/pages/Marketplace.tsx` (a connector entry installs
through the existing `POST /connector` and then offers to attach it to an
installed app).
_Verify:_ Install → Sign in → device code → connected; read the consent screen
and confirm it names the App's permissions and the repositories the user picks;
attach it to Ash; ask it to summarise the open issues on a repository, answer
the first-use card, and watch the tool calls. Then confirm what the entry now
serves: the write tools are present, one of them raises the level's card before
it runs, and the read tools arrived `mutating: false` from GitHub's own
annotation. Measure the served list against the 4,096-token budget on the local
chat model — it does not fit, so switch tools off on the connector page until a
turn runs, and confirm the same list needs nothing switched off on a
large-context model.

**13. The publishing page and the developer policies. [blocked: the
`hearthscale/registry` repository of slice 8]**
_Goal:_ the store says exactly what it does and does not claim.
_Changes:_ the `hearthscale/registry` repository README — the three author steps,
the `Contents: read` disclosure and the "a private repository is not a private
app" paragraph, both in the first screen — and the same text handed to plan 11 as
the publishing half of `apps/landing/docs/marketplace.md`, which 11-9 places. No
page in `apps/landing` is written here. Two strings this plan writes and plan 11
places go with it: the `docs/privacy.md` sentence saying the catalogue and the
pictures beside it are fetched from a host that keeps an access log Hearthscale
does not control, and that the periodic fetch runs only while something from the
catalogue is installed (11-10); and the `docs/connectors.md` sentence saying a
server that accepts only a client secret cannot be added, with Slack named (11-9).
Then the developer policies
(no telemetry, no obfuscation, disclosed network use, removal on violation),
published and not agreed to; the provenance-line copy; the `removed` list, the
deletion of a removed entry's mirrored asset, and the one line an installed
removed app shows on its settings row.
_Verify:_ read every string in the Marketplace page and the enable card against
the policy text and confirm nothing claims a review; de-list an entry and
confirm it leaves browse, its asset is gone, and the installed copy keeps
working and says so.

## Open questions for Simon

**None.** The three this plan carried are decided (2026-09-06): a first run with
no network lists the seed and installs nothing (D1); the GitHub entry asks the
server for everything it serves and a user narrows it per tool (D5, D6); and
where an app's model requirement meets no row on the machine, the enable card
draws the rows the matcher offers (D3). Everything else this plan needs from
outside is a repository, an App registration or a signing identity, and each is
named in the build-order tag of the slice that waits on it.

## What the older documents say that this plan supersedes

Each statement below is false once this plan is built. What replaces it is in
the Design decision named beside it; nothing here proposes wording for the older
document. The launch plan is approved: `PLATFORM.md` and `DESKTOP.md` are
archived under `docs/archive/` and `docs/launch/` is the plan of record
(2026-09-06), so this list is the record of what those documents said while they
were canon.

**`docs/archive/PLATFORM.md`**

- §5.1 (`docs/archive/PLATFORM.md:505-521`), the data-root layout: it lists
  neither `<data>/market.json`, the catalogue cache and the installed list, nor
  `<data>/market-staging/`, which is outside the watched apps tree on purpose
  (D2, D3).

- §1: "We host nothing on the hot path; the two things we host — the device
  directory and the hash-pinned OAuth client document (§8) — carry no
  conversation, no file and no key." There is a third: the catalogue on GitHub
  Pages and the artifacts mirrored beside it (D2, D4).
- §1: "**Internal — do not communicate publicly**, like the store and the
  platform ambition, until the SDK is published on purpose." The store is public
  at launch, publishing is open to everyone from day one, and `@hearthscale/app`
  publishes in the same slice (D4).
- §7.1 (`docs/archive/PLATFORM.md:910-911`): "installation and `hearthscale dev` are the
  only writers." The marketplace installer writes the apps tree and
  `DELETE /app/:id` deletes from it (D3, D8).
- §7.2, the manifest table: `contributes.schedules[].session` is
  `'new' | 'named'`. A third value, `'here'`, exists at runtime and is refused
  in a manifest (D7).
- §7.3 (`docs/archive/PLATFORM.md:1088-1089`), its agent-builder example (`:1098`) and
  §8's narrowing order (`:1590`): `a.tools.connector(slot, { include, max })`.
  No such method exists in the SDK or the host, and narrowing is per-tool
  switches on the connector page (D6).
- §7.6: `hearthscale pack` writing a per-file `sha256.json`. It writes one zip,
  and one hash covers it (D3).
- §7.9, the service table: "Scheduler and heartbeat | core, opt-in | … the core
  owns the timer". The timer, the durable record and the fire path stay in the
  core, but the authoring surface is a bundled plugin publishing a connector,
  and a trigger it creates runs under the calling app's principal (D7).
- §8 (`docs/archive/PLATFORM.md:1616`): "defaults live in an editable file, never in a
  constant." There is no defaults file and no built-in connector: a shipped
  default is a catalogue entry, and nothing enters `connectors.json` until the
  user installs it (D1, D5).
- §8 (`docs/archive/PLATFORM.md:1600`): the identity ladder "pre-registered `clientId` →
  dynamic registration → `needs_client_registration`". The device authorization
  grant is chosen first when the server advertises it, and a confidential-only
  server is refused by name before any browser opens (D5).
- §12 (`docs/archive/PLATFORM.md:1909`): "The trademark check (Blizzard's
  _Hearthstone_) is due before `@hearthscale/app` is published." No check gates
  the publication (2026-09-05).
- §14 (`docs/archive/PLATFORM.md:2171`), the open list "Pricing numbers, legal, the
  trademark check, the enterprise per-seat rate": the trademark check is not an
  open item, because there is no check (2026-09-05). Pricing and the rest of
  legal stay open, and nothing here touches them.

**`docs/archive/DESKTOP.md`**

- D11 (`docs/archive/DESKTOP.md:114-124`): "A manifest may name `recommends` — a hint
  the page offers, carrying no behaviour." A recommendation **is** the
  attachment, made at enable, disclosed on the enable card and recorded (D7).
- D11, the same paragraph: "that click is the consent, so there is no bind
  card". A connector's first use raises one card per app and connector (D6),
  and an attachment can come from an enable rather than from an attach click
  (D7).
- D18 (`docs/archive/DESKTOP.md:169-171`): "`POST /app/:id/revoke` drops connector
  bindings as well as grants and roots" and "Remove app is wired to it only
  then". Revoke leaves attachments alone, and Remove is a separate control
  wired to deletion (D8).

**`docs/SOMEDAY.md`**

- "The store." (`docs/SOMEDAY.md:157-163`): "A public catalog, submission by
  pull request, automated checks (a code scan, an OSV check on `npx` packages)
  plus human review … _Trigger:_ the platform ambition leaving the internal
  list." The trigger has fired and the store is built here, but submission by
  pull request, human review, the code scan and the OSV check are all gone: an
  app bundle is one CommonJS file that may import only `@hearthscale/app` and
  Node core, so there is no dependency tree to scan and no `npx` package to
  check (D4).
- "Apps callable over MCP — the inbound server" (`docs/SOMEDAY.md:85-93`): its
  trigger reads "the store, and a stability decision". The store half has fired;
  the entry stays deferred on the stability decision alone.

## Deferred

| Left out                                                                                         | Trigger that brings it back                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slack as a shipped default                                                                       | a Slack Marketplace listing, a confidential client, a Hearthscale-hosted token exchange and a fixed scope subset                                                                                                |
| A Hearthscale-hosted model row on the enable card, for a machine that meets no local requirement | pricing decided; the card already draws whatever rows the matcher offers (D3), so a hosted row needs no new surface                                                                                             |
| The hosted Client ID Metadata Document (§8, decided but unbuilt)                                 | the first connector whose authorization server advertises `client_id_metadata_document_supported`                                                                                                               |
| A bundled stdio MCP server, and shipping the platform's Node on the connector PATH               | a connector worth having that has no remote endpoint                                                                                                                                                            |
| Extra registry URLs                                                                              | someone outside Hearthscale wanting to run a catalogue of their own; open publishing removes the reason a tap existed                                                                                           |
| Signing the registry file or any artifact                                                        | the catalogue moving off an origin we control                                                                                                                                                                   |
| Download counts, "popular" and "trending"                                                        | never, while "No telemetry, ever" stands; GitHub's own `download_count` may be summed by the Action if a sort order is ever wanted                                                                              |
| Ratings and reviews                                                                              | never at this scale — they need identity, moderation and abuse handling, that is a server and a person                                                                                                          |
| Paid apps, a `price` field and the install-time licence gate                                     | pricing decided (§14, §17)                                                                                                                                                                                      |
| A remote kill switch for a de-listed app                                                         | a policy incident that a warning line cannot answer                                                                                                                                                             |
| `hearthscale publish`                                                                            | the first author who reports that attaching the zip to the release by hand was the step they got wrong; with no pull request to open, the command would only attach a file, and it would make `gh` a dependency |
| `find_tools` deferred loading                                                                    | a curated local model that searches tools well; a 7–14B model does not                                                                                                                                          |
| A connector directory fed from `registry.modelcontextprotocol.io`                                | more connector entries than one person can curate by hand                                                                                                                                                       |
| Non-time triggers (file watchers, webhooks) in the schedules plugin                              | an app that needs one                                                                                                                                                                                           |
| Authoring a schedule in settings                                                                 | reversed 2026-09-11 — the Schedules app authors, see **Schedules as the default app** below                                                                                                                     |
| A per-entry version history in the registry, so an older host can find a build it runs           | a supported major older than the current one, which is the first time two builds of one app are both current                                                                                                    |
| A progress bar in `packages/ui`, and byte counts on the install event                            | a second surface that needs one; one page's four phases are four words                                                                                                                                          |
| Dynamic client registration verified against a real server                                       | a public MCP server that advertises `registration_endpoint`; none has been identified, so the code path ships unexercised and is not claimed to work                                                            |
| A code scan and an OSV check on submissions                                                      | a bundle rule that allows an import beyond `@hearthscale/app` and Node core                                                                                                                                     |
| A review queue, a reviewed badge and any turnaround promise                                      | a person to staff it; Zed's 394 and Raycast's 289 open pull requests are what a queue costs a team with staff                                                                                                   |
| Namespacing an app id by its publisher                                                           | a squatted id that matters — it changes `APP_ID_PATTERN` and the folder name under `<data>/apps/`, so it is a contract and a filesystem change, not a registry field                                            |
| A crawler over a GitHub topic, and any GitHub API call from a user's machine                     | never; Search caps at 1,000 results and sees no private repository, and a per-user GitHub credential is the HACS design this plan refuses                                                                       |

## Theme catalogue and installation - mapped 2026-09-10

The implemented catalogue and installer cover apps/plugins and connectors; there is
no theme kind or theme install endpoint. Plan 09's separate Cupertino repository is
the reference artifact for extending this system. This is the implementation map,
not a claim that marketplace theme installation is built.

- Add a distinct theme entry to the catalogue union, with publisher, version,
  compatible theme API major, source repository, preview, immutable artifact URL and
  SHA-256. Keep theme files out of app manifests and app hosts; they execute no code.
- A theme release contains the ordinary manifest, CSS, optional local icons/fonts
  and licence notices. The registry validates the same format as the client, rejects
  remote CSS assets and unsafe archive paths, and mirrors verified release artifacts.
- Theme installation is machine-local client work: stage the archive, verify its
  hash and compatibility, validate all sheets/assets, then atomically publish under
  `<shared>/themes/<id>`. Do not route it through the platform's app installer or
  grant broker. The client can browse the same catalogue even when paired remotely.
- Marketplace gains Themes browse/detail/install/update/remove. Install leaves the
  current appearance alone; **Apply** writes only the axes supplied by the theme,
  exactly as Appearance does. Removal clears selected axes belonging to the removed
  installation; updates preserve the user's independent axis choices.
- Keep the last verified catalogue for offline browsing and all installed theme
  files for offline use. Surface failed downloads, incompatible theme versions and
  validation errors. A theme update must never leave a partial folder installed.
- Verify a community release through browse, install, Apply, mixed colourway/font/
  icon choices, update, removal, disconnected use and failed download/validation on
  each supported desktop platform before declaring this integration built.

Trigger: the theme marketplace slice is scheduled after the installable Cupertino
example and styling API are reviewed. No additional registry URL or parallel theme
marketplace is introduced.

## Schedules as the default app - decided 2026-09-11

**Decision.** The bundled `schedules` plugin becomes the one default _app_: it
keeps its four published tools for agents and gains a main view and a panel
of its own, drawn by its own `ui.js`, where every schedule of every app is
listed, created, edited, paused and removed, and where each schedule's runs
are read. The Schedules page under General, its search entries and the
Schedules section on an app's settings page are deleted. D7's placement of
the timer, the durable record and the fire path in the core stands; what
moves is the authoring surface, from the model alone to the model and the
person. The Deferred row "Authoring a schedule in settings — never" is
reversed by this section.

**The principle.** Every seam the app needs is built as a capability any
third-party app can use, never as an exception for `schedules`. The app uses
only what a marketplace app could use: a manifest, a backend on the host
protocol, a realm-drawn UI on the bridge, and consented capabilities. The
one privilege it keeps is being the id `boot.ts` enables on a fresh data
root, which exists. A music studio with no chat and a unique UI is the test
of every seam below.

**Enabled by the first app that recommends it — 2026-09-17.** A fresh data
root no longer starts with `schedules` enabled: a first run whose rail shows
only Schedules and the Marketplace sends the reader to the wrong place, and the
first run's last page points at the Marketplace. The bundled plugin is
enabled, with no card of its own, the first time an app that recommends it is
enabled, and it is attached to that app in the same enable; a consent record
for it, once written, stands. `boot.ts` names no id any more; the one named
id moved to `AppSupervisor.attachRecommended`, and the publication of an
app's connector moved into `AppSupervisor.publish`, run inside `enable` so
the attachment finds the connector it needs. Verified 2026-09-17 on the
Windows dev client: with the `schedules` record removed, the rail showed Ash
alone; disabling and enabling Ash through the API enabled Schedules, attached
it, and drew it in the rail.

### The seams

**S1. A panel for every app.** `Shell.tsx` renders the right panel, its
strip and its toggle for any app whose manifest declares `corePanels` or
`panels`, or that has a panel placed in it, whether its main view is
`core-session`, `markdown` or `own`. The toggle sits in the app header row
where the chat header carries it today. The launcher shows only where there
is a choice: an app that declares exactly one panel and no core panels opens
that panel on toggle, as a fresh instance where the panel is many-instance.

**S2. Panel instances.** `contributes.panels[]` gains `instances?: 'one' |
'many'`, default `one`. `PanelTab` gains `key?: string`; a tab of a
many-instance panel is `{ kind: 'app:<app>/<panel>', key, title }` and the
durable record stores the key. The slot message to the realm is `{ kind:
'panel', id, key? }`, and the boot script hands the key to the renderer:
`panel(id, (element, slot) => disposer)`. One realm still draws one slot at
a time, which is the active tab. `openTab` de-duplicates on kind and key.

**S3. The page opens tabs.** The bridge gains `panels.open({ id, key?, title?
})` and `panels.close({ id, key? })`. The preload forwards them to the main
process, which forwards them to the shell with the realm's app id; the shell
honours a call only when that app is the selected app or holds a placement
in the selected app's window, and opens the tab in the panel state of the
current session key. The realm cannot name another app's window.

**S4. The page opens a session.** `open({ url })` gains `open({ session })`.
The main process validates the id and the shell selects the session's app
and the session. A schedule's run history uses it to reach the session a run
produced; any app may use it for the same purpose.

**S5. The consented capability over every schedule.** `AppCapability` gains
`scheduler.all`, stated on the enable card as "Sees and changes every app's
schedules". The host protocol gains, under `ctx.schedules` (plural, present
only with the capability): `all()`, `createFor(app, spec)`, `setFor(app, id,
patch)`, `removeFor(app, id)`, `runs(app, id)`. No call raises a card: the
capability was consented at enable, and a schedule a person creates in the
app is consented by the act, as placing a panel is. D7's rule that an app
sees only its own schedules through `ctx.schedule` (singular) stands for
every app without the capability. Disabling an app that holds
`scheduler.all` suspends every timer, and enabling one resumes them with the
usual catch-up; `Scheduler` gains `suspend()` and `resume()`, and the disable
route calls them when the last enabled holder of the capability goes.

**S6. Extends.** `AppManifest` gains `extends?: Record<string, unknown>`,
keyed by the id of the app extended; the platform stores the block as given
and validates nothing inside it. The host protocol gains `ctx.extensions()`,
answering `{ app, data }[]` for every enabled app whose block is addressed to
the caller. The enable card states one line per block, "Offers something to
<name>", with the target's id where it is not installed. What a block means
is the extended app's to define and document; a block it cannot read is
ignored with a line in its log. Schedules defines `extends.schedules =
{ suggestions: [{ title, prompt, repeat, on?, at? }] }`.

**S7. What a page needs to know.** Read-only host calls: `apps.list()` (id,
name, kind, whether it runs sessions, whether it has projects), `models.for(
app)` (the cards the app may run on and the one it runs on by default),
`projects.list(app)`. An app's icon is `/app/<id>/ui/<icon>` on the realm's
own origin.

**S8. The client contract and the UI stack.** `packages/app-sdk` gains
`client.ts` exporting the `AppClient` type the realm's boot script hands to
`ui.js`, with `view`, `panel` (and its slot), `panels`, `call`, `events`,
`session`, `storage`, `open`, and no stub. The stubs `settings`,
`statusItem`, `toolView`, `part` and `command` are deleted from the boot
script. An app's UI is written in React with the components of
`packages/ui` and built by vite into the one `ui.js` and `ui.css` the realm
loads, the way the Server dashboard is built; the scaffolder writes that
template. Plan 06's rule that a realm gets no JavaScript from `/ui/*` and
that an app bundles its own stands.

**S9. An app has a switch.** The app page's red Disable button is replaced
by a switch in the page header, on for `enabled`, off for `found` and
`needs-review`; turning it on where consent is owed opens the enable card
rather than flipping. Remove stays a separate action. The switch reads the
same routes the button read.

### The record

`ScheduleSpec` gains: `title`; `once?: iso` for a one-shot in place of a
cron `spec`; `project?`; `model?` (a card id, absent means the app's default
at fire time); `notify: 'all' | 'failures' | 'none'`; `nextRunAt` on the wire
(computed by the cron, or `once`, or absent when disabled or spent). The
scheduler records each fire as `{ at, sessionId?, outcome: 'ok' | 'failed' |
'deferred' | 'skipped', error? }` in `schedules.json`, the newest fifty per
schedule. `runScheduled` creates the run's session under `project` and with
`model` where set, and notifies by `notify`. A spent `once` schedule stays in
the record, disabled, so its run reads under Completed until removed. The
`create` tool gains `title` and `once`; `session` and `catchUp` stay the
caller's to state. The UI expresses `repeat` as daily, weekdays, weekly on a
day, monthly on a date, or once, converts to cron and back for those shapes,
and shows any other cron as "Custom" with the expression.

### The app

`bundled/schedules/app.json` gains `contributes.main: { title: 'Schedules',
kind: 'own' }`, `contributes.panels: [{ id: 'schedule', title: 'Schedule',
kind: 'own', instances: 'many' }]`, `uses: ['scheduler', 'scheduler.all']`,
no `sessions`, no `agent`, no `corePanels`. Its UI source lives in
`bundled/schedules/ui/` as a pnpm workspace package building to
`bundled/schedules/ui.js` and `ui.css`, which the desktop's dev and package
scripts build before the bundled folder is copied. The main view is the list
of the first picture: a search field, the filter All / Active / Paused /
Completed, one row per schedule with its title, its rhythm in words and its
next run, a Create button, and Suggestions from `extensions()`. Completed
lists runs, newest first, each opening its session. A row opens the panel
instance keyed by the schedule id; Create opens an instance with no key,
titled New schedule, which asks for the app first. The panel is the second
picture: the prompt, Details (Runs in, Project, Model), Frequency (Repeat,
On, At, Notifications), the pause switch and Remove in the header, Save
where a field changed. A declared schedule (manifest) is read-only.

### What is deleted

`settings/pages/Schedules.tsx`, its nav row in `corePages.tsx`, its search
entries in `search.ts`, the Schedules section of `pages/App.tsx`, the desktop
`api.ts` schedule helpers and the three `/schedule` routes they call (the app
reads through the host protocol), the boot script's five stubs, and the
Disable button. The `schedule` consent card and grant stay for agent-authored
schedules at Supervised.

### Build order

Each slice is verified by hand on the dev desktop before the next begins.

**Slice 13 — The contract and the record. [agent]** `extends`,
`scheduler.all`, `instances`, the record's new fields and the run history,
`suspend`/`resume`, `nextRunAt`, the one-shot, `runScheduled` honouring
project, model and notify. _Verified:_ an agent-created schedule with a
title fires into a new session under the named project on the named model,
its run is recorded, and a one-shot fires once and reads as spent.

**Slice 14 — The panel for every app, instances, and the page's calls.
[agent]** S1, S2, S3, S4 and the `AppClient` type. _Verified:_ the
reference app with `kind: 'own'` gains a toggle and opens two instances of
one panel from its page, they survive a restart, and `open({ session })`
lands on a session.

**Slice 15 — The host protocol. [agent]** S5, S6, S7, the enable card lines,
the timers suspended with the last holder. _Verified:_ a probe app with
`scheduler.all` lists every app's schedules; without it, `ctx.schedules` is
absent; disabling the holder stops a schedule that was due.

**Slice 16 — The app. [agent]** The manifest, the UI package, the build
step, the scaffolder template, the app switch (S9). _Verified:_ Schedules
appears under Apps in the sidebar and in settings; every picture's surface
works: list, filter, search, create for Ash, edit, pause, remove, a
suggestion accepted, a run opened; the panel opens on Create and on toggle;
two schedules stay open in two tabs.

**Slice 17 — The deletions and the docs. [agent]** The settings page, its
entries and the routes go; `docs/schedules.md` is rewritten, the app-author
docs gain extends, instances, the panel calls and the UI template;
`OPEN-QUESTIONS.md` records the decisions; `NOT-BUILT.md` records what was
not verified. _Verified:_ the settings search finds no schedule; the docs
link check passes.

_2026-09-12:_ Slices 13 to 17 are built and verified on the dev desktop;
`NOT-BUILT.md` (**Schedules as the default app**) lists what the machine did
not exercise. Three details differ from the text above. The fresh panel
instance is titled by the manifest's panel title, so that title reads "New
schedule" and Create passes none; once a schedule is made in it, the page
opens the schedule's own keyed tab and closes the fresh one. `panels.close`
without a key closes the fresh instance alone, never every instance. A
one-shot whose instant has passed is refused at create and when the instant
is changed, rather than spent on arrival.

# 07 — Plugins, connectors and marketplace

Date: 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`. Repository
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`. Every path below is
relative to that root unless it is absolute.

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
`apps/landing` does not serve.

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

Attachment follows `DESKTOP.md` D11: `PUT/DELETE/PATCH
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

### Canon that binds this plan

- §7.9 service table: **"Scheduler and heartbeat | core, opt-in | … the core
  owns the timer"**; §7.3: **"The core owns the timer and the durable record
  with `lastFiredAt`, so a lazily started app's trigger fires without the host
  running first"**; §7.8: **"An app never rigs a runtime capability up out of
  its Node access — no private timer instead of a schedule"**. Three separate
  statements. The timer does not move.
- §7.11: **"A publisher with no agent and no main view is a plugin, not an app
  … The browser is a plugin."**
- §8: **"Install once, authorize per app"**; **"A connector presented as a
  built-in is a lie the connector list cannot correct; defaults live in an
  editable file, never in a constant"**; §15 rule 4: **"Nothing that discloses
  to a third party ships enabled."**
- §1: **"We host nothing on the hot path; the two things we host — the device
  directory and the hash-pinned OAuth client document — carry no conversation,
  no file and no key."**
- §1: **"Internal — do not communicate publicly, like the store and the
  platform ambition, until the SDK is published on purpose."**
- §7.1: **"A folder that appears is found, not installed … installation and
  `hearthscale dev` are the only writers."**
- §12: **"The trademark check (Blizzard's _Hearthstone_) is due before
  `@hearthscale/app` is published."**
- `SOMEDAY.md` **The store**, trigger **"the platform ambition leaving the
  internal list"**.

## What we copy, and from whom

| Source | Verified how | What we copy | What we do not |
| --- | --- | --- | --- |
| **Obsidian** `obsidianmd/obsidian-releases` | registry JSON read live from `raw.githubusercontent.com` | the whole shape: one public repo holding a catalogue and no source; artifacts as the author's GitHub release assets; browse → **Install** then a separate **Enable**; no ratings and no reviews, deliberately | the *name → repo* indirection (one API call per installed plugin per update check) — GitHub's 60-per-hour anonymous limit now covers `raw.githubusercontent.com` too, which breaks it behind CGNAT; and `versions.json`, the per-plugin version history that answers "which build runs on my host" — the registry carries exactly one version per entry, and an entry the host cannot run says so in browse (D3) instead of offering an older build |
| **Sublime Package Control** `repository.json` / `channel.json` | schema docs read live | the version, the direct artifact `url` and the compatibility constraint **in the registry entry**, so one conditional GET answers both "what exists" and "what is out of date"; the one-file-per-entry source with a compiled single file | `includes`, `libraries`, platform/python matrices; the crawler, which is deferred with a named trigger rather than dropped |
| **Zed** `zed-industries/extensions` | `extensions.toml` and the publishing guide read live | the submission rules verbatim: one extension per PR, at most three open PRs, a three-week maintainer-response window, an accepted-licence allow-list; and, like Zed, **a pull request per version bump** — the bump changes `version`, `url`, `sha256` and `bytes` in one file, the Action checks them, and a maintainer merges without re-reading the source | submodules, vendor-hosted CI builds, a review team; a **re-review** per version bump — `reviewedVersion` stays where the last read left it and the badge greys by itself (D4) |
| **Raycast** `ray publish` | developer docs | later, an ergonomic `hearthscale publish` that opens the PR for the author | the monorepo, the build farm, the review team |
| **Homebrew taps** | `docs.brew.sh/Taps` | the idea that a user-addable extra registry URL turns a curated store into an open ecosystem at zero server cost | shipping it at launch (deferred, see below) |
| **Open VSX** (EPL-2.0) | repository read | nothing | a Java + Postgres + Elasticsearch stack |
| **BRAT** `TfTHacker/obsidian42-brat` (MIT) | endpoints listed in the digest | the GitHub release-asset URL shapes, if we ever need the API path | vendoring the plugin itself |
| **GitHub MCP server** `github/github-mcp-server` (MIT) | live probes of `api.githubcopilot.com`, its protected-resource document and `github.com/.well-known/oauth-authorization-server/login/oauth` | the remote endpoint, the documented `X-MCP-Toolsets` / `X-MCP-Readonly` / `X-MCP-Lockdown` headers, the device authorization grant | the shipped client secret its own binaries carry; the local Go binary |
| **MCP authorization spec**, revision 2025-11-25 | spec read live | the client state machine: parse `WWW-Authenticate`, PRM → AS metadata, `resource` from the PRM, PKCE required | Client ID Metadata Documents at launch — neither GitHub nor Slack advertises support, so it buys nothing yet; **and the spec's scope ladder**, whose last rung is "use every `scopes_supported` from the PRM" — that rung asks GitHub for `delete_repo`, `admin:org` and `admin:enterprise`, which is the all-scopes consent screen D5 refuses Slack for (D5) |
| **`fflate`** (MIT, ~8 KB) | npm | `unzipSync` for the artifact, with every archive check riding its `filter` callback — the callback is handed `{ name, size, originalSize, compression }` per entry during one pass | writing a central-directory reader by hand, and therefore any check that needs what only a hand-written reader sees (external file attributes, version-made-by) |
| **Remix Icon** (Apache-2.0) | `packages/ui/node_modules/remixicon/icons/System` listed | two new marks, `download-fill` and `shield-check-fill`, named in `packages/ui/src/shell-icons.tsx` and written into `remix-paths.ts` by `packages/ui/scripts/remix-icons.mjs` | drawing anything |
| **T3 Code** | workspace read | nothing — it has no plugin story; MCP appears only as a client concern | — |

Verified: every GitHub and Slack probe quoted in `ext-mcp-connectors.md`
(status codes, `www-authenticate` headers, both metadata documents); the
Obsidian registry JSON; the Zed and Package Control schemas; the GitHub rate
limits.

Inferred and **not** verified, each with the slice that settles it:

| Not verified | Settled by |
| --- | --- |
| that `api.githubcopilot.com` accepts GitHub App user-to-server tokens | slice 5, before the entry ships |
| that `X-MCP-Toolsets: repos,issues,pull_requests` plus `X-MCP-Readonly: true` narrows the served list as GitHub's documentation says | slice 12, which also measures the token cost of what is served |
| that a GitHub App user token refreshes with `client_id` alone, or that user-token expiry can be turned off on the App | slice 5 (D5, "The eight-hour token") |
| that a comma-joined toolset path (`/mcp/x/repos,issues`) is accepted — which is why this plan uses the documented headers instead | never; the path form is not used |
| VS Code Marketplace behaviour | never; nothing is copied from it |

`X-MCP-Tools`, the per-tool header, is documented but is **not** used: the
shipped entry carries the toolset headers, and per-tool narrowing is D6's
switches, which work against every connector rather than one vendor's header.

## Design

### D1. One registry, three kinds of entry

**Decision.** There is one catalogue, `registry.json`, and it lists apps,
plugins **and** connectors. A connector entry carries a `ConnectorConfig`
template instead of an artifact. Two browse surfaces for two kinds of
extension would be two designs where one does the job, and it makes "add some
default MCP connectors" an editorial act rather than a client release.

Source of truth is a public repository (working name `hearthscale/registry`),
one file per entry under `registry/<id>.json` so pull requests never conflict.
A GitHub Action in **that** repository — not in the product repository, which
has no CI and needs none — compiles `registry.json` and publishes it to GitHub
Pages at `https://apps.hearthscale.com/registry.json`. Pages, not
`raw.githubusercontent.com`, because Pages is outside the anonymous throttle
and honours `ETag`.

**There is one manifest validator, and it lives in the product.**
`parseAppManifest` is in `@hearthscale/contract`, which is `"private": true`
with `main: src/index.ts`; a workflow in a second public repository cannot
import it, and a copy of it in the registry repository would be a second set of
rules that drifts from the one the installer runs. So the Action checks only
what it can check without the parser:

- the entry file against the entry schema (fields, types, licence allow-list);
- the artifact downloads, its byte count equals `bytes` and its sha256 equals
  `sha256`;
- `app.json` exists at the archive root, and its `id`, `version` and `api`
  equal the entry's — a three-field JSON comparison, not a parse;
- `facts` in the entry equals `consentedFacts(app.json)` **verbatim**, and the
  entry is refused when it differs, so the browse card cannot promise less than
  the enable card will ask for;
- the id is not on the reserved list — the bundled app ids (`chat`, `browser`,
  `schedules`), which `installBundledApps` overwrites on every boot;
- `kind` for an artifact entry is computed from the manifest, never authored;
- `reviewed` and `reviewedVersion` are **refused** in an author's pull request.
  Only a maintainer commit sets them, and git history is the audit trail.

Two of those checks duplicate product code, and the plan names them rather than
pretending otherwise. `consentedFacts` is thirty lines the Action re-implements
against the same manifest fields, and `isPlugin()` is one boolean —
`publishes && !agent && !contributes.main`. Both are re-derived by the installer
from the parsed manifest at install time, **and the installer is the
authority**: an entry whose `facts` or `kind` disagree with the manifest that
arrives is refused with `market.mismatch`, so a drifted Action costs a refused
install, never a quiet under-disclosure. The manifest itself is checked twice by
the real parser: at pack time by `hearthscale pack`, and again at install time
by the installer of D3.

```jsonc
{
  "schema": 1,
  "generated": "2026-09-05T09:00:00Z",
  "entries": [
    {
      "kind": "app",                    // "app" | "plugin" | "connector"
      "id": "notes",
      "name": "Notes",
      "version": "1.2.0",               // app and plugin only
      "api": 1,                         // app and plugin only
      "description": "Keeps a daily note and answers questions about it.",
      "author": "Jane Developer",
      "homepage": "https://github.com/jane/hearthscale-notes",
      "license": "MIT",
      "url": "https://github.com/jane/hearthscale-notes/releases/download/1.2.0/notes-1.2.0.zip",
      "sha256": "8f3c…",
      "bytes": 184320,
      // consentedFacts(app.json), verbatim and sorted: the exact array the
      // enable card renders, so browse and enable cannot disagree.
      "facts": [
        "network:api.example.com",
        "tool:add_note:mutating::",
        "tool:search_notes:::",
        "uses:notifications",
        "uses:sessions"
      ],
      "reviewed": "2026-08-20",
      "reviewedVersion": "1.2.0"
    },
    {
      "kind": "connector",
      "id": "github",
      "name": "GitHub",
      "description": "Repositories, issues and pull requests, read only.",
      "homepage": "https://github.com/github/github-mcp-server",
      "config": {
        "transport": {
          "kind": "http",
          "url": "https://api.githubcopilot.com/mcp",
          // GitHub's three documented headers. The toolsets bound what the
          // server serves at all; D6's per-tool switches narrow inside that.
          "headers": {
            "X-MCP-Toolsets": "repos,issues,pull_requests",
            "X-MCP-Readonly": "true",
            "X-MCP-Lockdown": "true"
          }
        },
        "clientId": "<the Hearthscale GitHub App client id>",
        // The only scope ever requested for this connector (D5).
        "scope": "read:user read:org repo"
      },
      "reviewed": "2026-09-05"
    }
  ]
}
```

`kind` for an app or plugin is computed by the Action from the manifest, never
authored. `facts` is `consentedFacts(app.json)` copied verbatim at review time,
so **the browse card shows every consent fact before a byte is downloaded** —
the `uses:*` and `recommends:*` lines, the `network:*` and `path:*`
disclosures, `sandbox:own`, `publishes:<id>`, each declared `schedule:*` and
`heartbeat:*`, and one line per tool with its `mutating`, `outbound` and
`grantable` flags. That is the whole array `settings/Facts.tsx` already
renders, so browse and enable draw the same list from the same strings and no
other store can do that. `disclosures` and `uses` are **not** separate entry
fields: they are inside `facts`, and a second copy would be two sources for one
answer.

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
entry's scope is the only scope Hearthscale ever asks for (D5). For GitHub the
read-only set is `read:user read:org repo` — `repo` is GitHub's coarsest
read grant and, against a **GitHub App**, is bounded again by the
per-repository permissions the user picks on the consent screen, which is the
consent story an OAuth App cannot give. `X-MCP-Readonly: true` is the second
bound: the server serves no write tool whatever the token allows.

A copy of the compiled file ships in the program folder as
`bundled/registry.json`, so the Marketplace works on first run with no network.
The fetched copy **replaces** it wholesale in memory; there is no merge, because
a merge would be a compatibility shim between two catalogues.

**A refreshed catalogue never rewrites anything already installed.** The
catalogue is what is on offer, never what is configured. If the GitHub entry's
`headers`, `url`, `scope` or `clientId` change, `connectors.json` is untouched
and the connector's settings page shows one line — "the registry entry for
GitHub changed; re-install to take it" — with an explicit Re-install that runs
`upsert` and, when `scope` differs from the scope the stored token was issued
for, drops the token and returns the connector to `needs_auth`. A silent
rewrite could turn a read-only connector into a write-capable one with no
click, which is the exact failure the read-only default exists to prevent.

**Two versions are compared for equality and never ordered.** §7.2 says
"`version` is semver and never interpreted", and nothing here interprets it: an
entry whose `version` differs from the installed `app.json`'s offers an update
and the card shows both strings; the reviewed badge greys when `version !==
reviewedVersion`. No semver dependency is added and no rule decides which of two
strings is later — the registry holds one version per entry, so "different" and
"newer" are the same question. §7.2 needs no amendment.

### D2. The registry is the third thing we host, and it is contacted rarely

**Decision.** `hearthp` fetches `registry.json` with a conditional GET when the
Marketplace page is opened, and — **only while an installed app or connector
came from the registry** — at start-up and every six hours after it. The
response is cached at `<data>/market.json` with its `ETag` and `fetchedAt`. A
fresh install that never opens the Marketplace and installs nothing from it
never contacts us. This is a stated amendment to §1's "the two things we host";
the catalogue carries no conversation, no file and no key, exactly like the
other two.

The six hours are not decoration: an update, and the removal notice of Open
question 8, reach a machine only through a refresh, and a daemon that runs for
weeks between visits to the Marketplace page would learn neither.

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
log Hearthscale does not control and cannot turn off. That is a per-machine
signal against §1's "No telemetry, ever", and what a privacy page must then say
is legal, which this plan does not assume. It is **Open question 10**; the
recommended answer is to accept it, disclose it and keep the fetch conditioned
on having installed something, which is why the condition above exists at all.

Routes, all on `hearthp` because it owns the data root and is the only writer
of the apps tree, and because a paired remote surface must be able to install
just like the local one:

| Route | Effect |
| --- | --- |
| `GET /market` | `{ entries, fetchedAt, stale }` from the cache |
| `POST /market/refresh` | one conditional GET; 304 leaves the cache alone |
| `POST /market/install/:id` | download → verify → stage → swap; for a `connector` entry it calls the existing `upsert` instead |
| `DELETE /app/:id` | stop the host, delete `<data>/apps/<id>`, drop the id from `market.json`'s `installed` |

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
and the existing enable card is the consent, unchanged. No new consent surface
and no new state.

**Staging lives outside the watched tree.** `AppSupervisor.scanAll`
(`apps.ts:243-259`) takes every directory under `<data>/apps` with no
hidden-name filter, and the `fs.watch` is recursive (`apps.ts:344-364`), so a
`.staging` folder there would become a catalogue record with
`error: ENOENT app.json` — an errored app row named `.staging` in settings for
the length of every install, and a settle-and-scan wake-up per written chunk.
Staging is therefore `<data>/market-staging/<id>-<version>/`, on the same
volume so the last step is still a rename, and it is named in the §5.1 layout
amendment.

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

`unzipSync` decompresses wholly in memory and D4 allows installing a version
past `reviewedVersion`, so a matching hash is no protection against a
decompression bomb. The caps therefore ride the `filter` callback, which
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
contents at the archive root and prints the ready-to-paste registry entry —
id, kind, version, api, sha256, bytes and `facts` from `consentedFacts`. That
removes a dead file and gives an author the exact submission payload. `pack` is
the producer this installer consumes, so it changes in the **same slice as the
installer** (slice 6), not with the registry repository: today `pack` writes a
`<name>-dist/` folder, which the installer cannot read, so the installer could
not otherwise be verified against anything.

### D4. "Verified" means three checkable facts and nothing else

**Decision.** The badge reads **"Reviewed at 1.2.0"** for an app or plugin and
**"Reviewed 2026-09-05"** for a connector. It asserts exactly:

1. the artifact's sha256 matches the registry entry (integrity);
2. the entry was merged into the public registry repository by a Hearthscale
   maintainer (provenance, auditable in git history);
3. a human read the source at `reviewedVersion` (review).

When `version !== reviewedVersion` the badge greys and the card says "this
update has not been reviewed". Safety is carried by the enable card, the
declared disclosures and the sandbox — never by the badge. There is **no code
signing of third-party artifacts**: none of Obsidian, Zed, Raycast or Homebrew
signs plugin code, and a reviewed registry plus a hash is the industry bar. The
registry file itself is served from an origin we control, so it needs no
signature either; that changes only if the catalogue ever moves.

Submission, copied from Zed verbatim: one entry per pull request, at most three
open pull requests per author, a three-week response window before the pull
request closes, and an accepted-licence allow-list. Ownership proof is that the
artifact URL is a release on the repository named in `homepage` and the pull
request author owns that repository — checked by the maintainer, not by a
script. The Action posts the entry's `facts` as a pull-request comment so the
human reads exactly what the enable card will show.

Those are the **author's** obligations. Two things the same policy needs are
not decided here: whether submissions are open or invite-only, and what
answer-time Hearthscale commits to in return (Open question 11); and which
licences the allow-list holds, which is legal and therefore open (Open
question 12).

### D5. Connectors: GitHub ships, Slack does not, add-by-URL carries the rest

**Decision.** The one default connector at launch is **GitHub**, as a remote
`http` connector at `https://api.githubcopilot.com/mcp` with the documented
headers `X-MCP-Toolsets: repos,issues,pull_requests`, `X-MCP-Readonly: true`
and `X-MCP-Lockdown: true`, authorised by the **device authorization grant**
against a Hearthscale-registered **GitHub App**. Remote HTTP spawns no process,
so the Windows "the sandbox account cannot execute a command binary outside its
working tree" limit never applies; there is no binary to ship or update; and
nothing works offline either way, so local-first is not an argument for a
bundled server here.

Three facts force the shape and are verified:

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
the entry's card says so in one line before Install; that is the outcome Open
question 9 must be told about, because it is a property of the registered App.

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
list Slack the moment those four parts exist. This is Open question 1.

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
at `docs/PLATFORM.md:1088-1089` and the working agent-builder example at
`:1098`. Deleting the prose and leaving the example would leave canon showing a
call that compiles nowhere.

The method that does exist goes with it. `a.tools.connectors()`
(`packages/app-sdk/src/index.ts:115`) is implemented by `makeBuilder` in
`packages/platform/host/app-host.cjs`, sets `agentSpec.connectors = true`, and
is called by `bundled/chat/backend.js:50` — and **nothing in
`packages/platform/src` ever reads it**; the core's own default even types the
field as an array while the host writes a boolean. It is dead by code principle
2, and `packages/app-sdk` is the one package with a stability promise, so it
must not carry a method that does nothing. The SDK type, the builder, the
`AgentSpec` field and the `bundled/chat/backend.js` call are all deleted in the
same slice that settles how narrowing works.

Read-only GitHub with three toolsets is roughly 30 definitions against a 4,096
token budget on the 16,384 token chat model. The switches are what make it fit,
and the measured cost is what tells the user which tools to spend the budget
on. Nothing about the switches is GitHub-specific: they narrow every connector,
which is why the shipped entry uses GitHub's toolset headers to bound what is
served and leaves per-tool choice to the page.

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
granted to, recorded against and revoked from the *caller*, resolved from the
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
capability gate. The caller declares nothing, and `bundled/chat/app.json` is
not touched. The consequence is stated rather than hidden: an app that attaches
the `schedules` connector can cause a trigger to be created without
`uses:scheduler` on its own enable card. What the caller's user does see is the
`schedule` card, raised in the calling session, naming the calling app — and
the `schedule` grant recorded against the caller, listed and revocable in
Permissions. That card plus that grant is the whole consent for the caller, and
the enable card deliberately does not repeat it, because at enable time the app
has no attachment and there is nothing true to say. This is written into §7.11
because it changes what an enable card discloses about scheduling.

The plugin cannot widen anything: it can only ask the core to schedule a turn
for whoever called it, under a card that names that caller.

This same seam is what §7.3's account-wide memory app needs ("a first-party app
that owns the store and publishes it as a connector"), so it is a general
capability-as-a-plugin mechanism, not a one-off.

Alongside it, the scheduler is finished, because a user-facing authoring
surface makes each of these a visible defect rather than a latent one:

| Fix | Why |
| --- | --- |
| `DELETE /schedule/:id`, `PATCH /schedule/:id { enabled }`; the Schedules page and the per-app section gain Remove and an on/off switch | §7.3 says the user "lists and revokes"; revoke does not exist today |
| `catchUp` passes through instead of being forced to `'skip'` (`apps.ts:1281`) | an invented default hiding a missing input |
| the resolved timezone is written onto the record at creation | §7.2 says every schedule carries one; today it is often undefined |
| `fire()` persists `lastFiredAt` for declared triggers too, so `schedules.json` becomes `{ created: ScheduleSpec[], declaredLastFired: Record<triggerId, iso> }` | `catchUp: 'once'` is inert across the only sleep that matters, a restart; `save()` writes `this.created` alone today, so a declared trigger has nowhere to put a stamp |
| `scheduler.set` on an unknown id throws instead of returning silently | a silent no-op is not error handling |
| at most 20 created triggers per app; over it the tool returns an error the model is told in words | a scheduled prompt is model-authored text that becomes a future `user` entry; the cap plus the visible list plus revoke is the brake |
| before firing, an app whose attached connector is `needs_auth` defers with one `app` entry and one notification, and does not retry until the state changes | §8 line 1585, unimplemented |
| `session: 'new' \| 'named' \| 'here'` — `'here'` writes `namedSession = run.sessionId` at creation, and is **refused in a manifest** | "remind me in this conversation" is the first thing anyone asks for; `'named'` binds a session only on first fire, so it cannot answer it |

**`bundled/chat/app.json` is not touched at all.** Adding `"schedules"` to its
`recommends` looks free and is not: `recommends:<id>` is a consented fact
(`packages/contract/src/app.ts:309`), `scanOne` (`apps.ts:285-296`) parks an
enabled app in `needs-review` and stops its host on any added fact, and
`installBundledApps` ships the new `bundled/chat` on the next boot — so the
first launch after the update would show a review card on the app the user
lives in. It also buys nothing: `recommends` is a hint the app page prints, and
the attachment below is automatic anyway.

The plugin is enabled and attached to `chat` once on any data root whose
`apps.json` holds no `schedules` entry — a fresh install and an existing one
alike, because an existing machine is exactly the one that had the capability
before. Enabling a new app parks nothing: the review rule compares an app's
facts against what that same app was consented at, and `schedules` has no prior
record. The attachment is recorded in `authority.jsonl` and is detachable
afterwards. It is defensible because the plugin discloses nothing, opens no
network and starts no process until a tool is called, and because it replaces a
core capability, so its default state must match what the core did. It is
nonetheless a stated exception to D11's "that click is the consent", and it is
Open question 5.

### D8. Uninstall exists, and the daemon is the deleter

**Decision.** `DELETE /app/:id` stops the host and deletes `<data>/apps/<id>`;
the existing `GET /app/leftover` and `DELETE /app/leftover/:id` then offer the
consent record, grants, attachments, skip entry, `app-data/<id>` and sessions.
The control sits on the app's settings page beside Disable, not in the sidebar.
§7.1 currently names installation and `hearthscale dev` as the only writers of
the apps tree; a store makes the installer and the uninstaller writers, and that
must be written into canon rather than assumed. A bundled app has no Remove
control, because `installBundledApps` would put it straight back.

**D11 and D18 contradict each other, and D11 wins.** `DESKTOP.md` D18 says
`POST /app/:id/revoke` must drop connector bindings as well as grants and
roots, and that "**Remove app is wired to it only then**". D11 says the
opposite — "revoking its permissions leaves its attachments alone: a connector
the user chose is a setting, not a grant" — and the code follows D11
(`apps.ts:531-542`). D11 is right and this plan does not soften it: revoke is
about what the app may reach on its own, and an attachment is a choice the user
made and can unmake on the same page. So D18's "drops connector bindings" and
its Remove precondition are **struck**, dated, and D18 keeps only its true
half: revoke drops every grant and root of the app and says so.

Remove is therefore not wired to revoke at all; it is wired to deletion, and
nothing about it is silent:

- `DELETE /app/:id` removes the folder and the id from `market.json`'s
  `installed`. Grants, attachments, `app-data/<id>`, the skip entry and the
  sessions all survive it, exactly as they survive an app folder that moved.
- The app then appears under `GET /app/leftover`, and
  `DELETE /app/leftover/:id` is the one call that clears the rest.
  `removeLeftover` (`apps.ts:426-445`) already revokes every grant, calls
  `connectors.detachApp(id)` — so the attachments go there, on an explicit
  request — clears the trust entry, deletes the consent record and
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
today), and the Windows code-signing certificate, since the installer and the
marketplace both write into the data root. From permissions: the decision on
`consent.ts:170` — whether a connector tool passes the consent gate at all. This
plan ships GitHub **read-only** precisely so that decision does not block it,
but a write-enabled GitHub or any Slack default depends on it. From
documentation: a page on the site for the developer policies and the submission
rules, and the privacy page that Open question 10's disclosure sits on, and the
one line that tells a Slack user why Slack cannot be added yet. From onboarding:
nothing. From the legal review §14 already holds open: the licence allow-list
(Open question 12) and the privacy wording — this plan states both as open and
guesses neither.

**Provides.** To the chat and agent plan: four `schedules_*` tools once
attached, and the per-tool narrowing that makes any large connector fit the
budget. To a future account-wide memory app: the caller-scoped published-call
mechanism it needs, including the strict subject resolution and the
subject-scoped `list`. To documentation: the registry repository README, the
developer policies and the hosted `app.schema.json`. To distribution: the
`hearthscale pack` output that a release and a submission both consume, and the
`api.mismatch` producer that §7.7 has never had.

## Build order

Every verification names the thing it runs against, and nothing is verified
against an artefact a later slice produces. Two consequences shape the order:
`headers` and `scope` are authored **only** by a registry entry (D5), so the
registry client and its seed come before them; and the seed
`bundled/registry.json` plus a release on an ordinary personal GitHub
repository are what slices 3 to 7 and 12 verify against — the registry
repository of slice 8 replaces the seed and adds third-party submission, and
nothing before it waits on it.

Where a slice's own UI does not exist yet, the *result* is read through the
real UI that does — the Connectors and Apps settings pages — and the trigger is
the route, from `hearthscale` in a terminal. The whole path is driven from the
Marketplace page again at slices 7 and 12.

**1. Per-tool narrowing on the connector page. [agent]**
*Goal:* a 30-tool connector fits a 16k model.
*Changes:* `connectors.ts` (`off` set in `connector-grants.json`; off deletes
the pin and adds the name, on re-pins at the current hash; `adoptPins` drops an
`off` name whose tool the server stopped listing; the measured per-tool cost),
`packages/contract/src/platform.ts` (`ConnectorTool.tokens`), `server.ts` (the
switch route; the budget refusal text loses the `a.tools.connector(...)`
sentence), `settings/pages/Connectors.tsx` (one switch per tool with its cost).
Deleted: the refusal text naming a method that does not exist;
`a.tools.connectors()` from `packages/app-sdk/src/index.ts`, `makeBuilder` in
`packages/platform/host/app-host.cjs`, the `AgentSpec.connectors` field and its
defaults in `apps.ts`, and the call at `bundled/chat/backend.js:50`.
*Verify:* against the **bundled browser connector**, which is on the machine,
needs no network and publishes 19 tools: attach it to Chat, watch the token
cost fall as tools are switched off, confirm a switched-off tool is absent from
the model's tool list, and confirm it does not return as "new" after a
Reconnect. Then confirm Chat still composes its agent with `connectors()`
deleted.

**2. The OAuth relay to spec. [agent]**
*Goal:* a real remote connector discovers correctly, and a server we cannot
authorise says so.
*Changes:* `oauth.ts` — parse `WWW-Authenticate` for `resource_metadata` and
`scope`; take `resource` from the protected-resource document; send the scope
of the one-line rule in D5; refuse a server advertising no
`code_challenge_methods_supported`; the three-arm grant choice, whose third arm
refuses a confidential-only server with a named message before any browser
opens.
*Verify:* by hand against **`https://mcp.slack.com/mcp`**, added by URL, which
is the one public server this plan has probed and which exercises both halves:
the daemon log shows `resource` resolved to `https://mcp.slack.com` from the
protected-resource document and not `.../mcp` from the configured URL, and the
connector lands in `failed` with "only accepts a client secret" instead of
today's `needs_client_registration`. Dynamic registration is **not** verified
here — no public MCP server has been identified that offers it, so nothing
claims it works. The `scope` on a real authorize or device request is verified
at slice 5, against GitHub.

**3. The registry client and the seed catalogue. [agent]**
*Goal:* the catalogue is in the daemon, offline and online.
*Changes:* new `packages/platform/src/market.ts` (conditional GET, `ETag`,
`<data>/market.json` holding `{ entries, etag, fetchedAt, installed }`),
new `bundled/registry.json` (the seed of Open question 13),
`boot.ts` (the start-up fetch condition, read from `installed`), `server.ts`
(`GET /market`, `POST /market/refresh`). The `market/install` event is not
added here: its only emitter is the download path of slice 6, and a contract
member with no emitter is a stub.
*Verify:* with the network off the seeded catalogue lists through `GET
/market`; with it on, `POST /market/refresh` returns 304 on the second call;
with `installed` empty, no fetch happens at start-up.

**4. `headers` and `scope` on the http transport, and connector install.
[agent]**
*Goal:* the GitHub entry can be expressed and installed.
*Changes:* `packages/contract/src/platform.ts` (`headers?`, `scope?`),
`connectors.ts:443-446` (pass headers to `StreamableHTTPClientTransport`;
refuse an `Authorization` key at `upsert`), `oauth.ts` (the entry's `scope`
wins over the challenge's), `market.ts` (a `connector` entry installs as
`upsert` plus the `installed` append; a refreshed catalogue never rewrites an
installed connector, and the changed-entry line), `server.ts` (`POST
/market/install/:id`, which handles `connector` entries only until slice 6),
`settings/pages/Connectors.tsx` (the changed-entry line and Re-install).
*Verify:* install the seeded GitHub entry; the Connectors settings page shows
GitHub `needs_auth`; the daemon log shows the three `X-MCP-*` headers on the
request; edit the seed's headers, refresh, and confirm `connectors.json` is
unchanged and the page shows the one changed-entry line.

**5. The device authorization grant. [blocked: a registered Hearthscale GitHub App with the device flow enabled]**
*Goal:* GitHub authorises without a client secret.
*Changes:* `oauth.ts` (`startDeviceLogin`, the poller, the entry scope on the
device request, the refresh-failure path to `needs_auth`), `server.ts` (`POST
/connector/:id/login/device`), the `connector.login` ask facts (user code
instead of port), `apps/desktop/src/main/index.ts` (open the verification URI;
the loopback listener is untouched), `settings/pages/Connectors.tsx` (the code
card), `apps/hearthp/src/cli.ts` (the same for the terminal).
*Verify:* Sign in on the GitHub connector, type the code on
`github.com/login/device`, watch the state go `needs_auth → connecting →
connected` and the tool list populate. Then confirm the two unverified facts:
that `api.githubcopilot.com` accepts the GitHub App user token, and, eight
hours later or with the token cleared, whether the refresh succeeds with
`client_id` alone.

**6. `pack`, install, update and uninstall. [agent]**
*Goal:* an app arrives and leaves through the product.
*Changes:* `apps/hearthp/src/cli.ts` (`pack` writes one `<id>-<version>.zip`
with the folder contents at the archive root and prints the registry entry
including `facts`; the per-file `sha256.json` is deleted) — the producer,
first, because nothing else can make an artifact this installer reads;
`market.ts` (the state machine of D3, `fflate`, `safeFetch`, the rename-aside
update, the `installed` list), `packages/contract/src/platform.ts` (the
`market/install` event member, whose emitter this slice is), `apps.ts` (compare
`manifest.api` with the host major at load in both directions, producing the
`api.mismatch` error §7.7 already names), `server.ts` (`POST
/market/install/:id` for artifact entries, `DELETE /app/:id`),
`packages/platform/package.json` (`fflate`).
*Verify:* `hearthscale pack` the scaffold app, attach the zip to a release on
an ordinary personal GitHub repository, add its entry to the seed
`bundled/registry.json`, install it, watch it appear as `found`, accept the
enable card and use it; publish a version with one extra disclosure, update,
and confirm it parks in `needs-review` with the diff **and** that the old
folder was still present until the new one landed; bump the entry's `api` past
the host and confirm the row refuses before it downloads; remove it and clear
the leftovers.

**7. The Marketplace surface. [agent]**
*Goal:* the sidebar row has a destination.
*Changes:* `packages/ui/src/shell-icons.tsx` (`DownloadGlyph` =
`download-fill`, `VerifiedGlyph` = `shield-check-fill`), rerun
`packages/ui/scripts/remix-icons.mjs`, update `packages/ui/CLASSES.md` and
`.design-sync/config.json` and rebuild `packages/ui` in the same commit;
`settings/corePages.tsx` (a Marketplace page after Schedules), a new
`settings/pages/Marketplace.tsx` (search, rows, detail rendering the entry's
`facts` through the existing `settings/Facts.tsx` before any download, Install,
and the four install phases as text in a `SettingRow`), `Sidebar.tsx` (the row
opens it; the "(coming soon)" title is deleted), `settings/pages/App.tsx` (an
update row when the registry version differs, and Remove beside Disable). No
new `packages/ui` component: the two additions are glyphs, and everything else
is drawn with `SettingRow`, `Button`, `Notice` and `Card`.
*Verify:* click the sidebar row, search, open an entry, read the same fact
lines the enable card will show, install, and see the app row offer an update
after the seed advances; confirm the phases read as words and no progress bar
was drawn.

**8. The registry repository, the Action and the hosted schema. [blocked: the repository name and the domain decision of §14]**
*Goal:* a third party can submit.
*Changes:* a new public repository with `registry/<id>.json`, the compile-and-
validate Action (including its one duplicated `consentedFacts` and its one
duplicated `isPlugin` line), GitHub Pages; in this repository,
`apps/hearthp/src/cli.ts` (`doctor` fails a bundle importing anything but
`@hearthscale/app` and Node core), `packages/app-sdk/app.schema.json`
regenerated from the contract and served at
`https://apps.hearthscale.com/app.schema.json`,
`tools/create-hearthscale-app/index.mjs` pointed at it, and
`bundled/registry.json` re-seeded from the compiled file.
*Verify:* `hearthscale pack` on the scaffold app, paste the printed entry into
a pull request, watch the Action check the hash and post the `facts`, merge,
and install the result from the Marketplace on this machine; then break one
fact by hand in the entry and confirm the installer refuses with
`market.mismatch`.

**9. Caller-scoped published calls. [agent]**
*Goal:* a plugin can reach a core capability on the caller's behalf.
*Changes:* `packages/platform/host/app-host.cjs` (`AsyncLocalStorage` around
the tool body; `callId` in the params of the four `schedule.*` calls, as
`tool.output` and `run.file` already do, so `host-rpc.ts` is untouched;
`ctx.schedule.list`), `packages/app-sdk/src/index.ts` (`schedule.list` on the
`AppContext` type), `apps.ts` (`runningAppCalls` carries the caller;
`schedule.create | set | remove | list` resolve the subject strictly from the
running call and throw `schedule.noCall` or `schedule.noAgent` rather than
defaulting; `schedule.list` returns only the subject's triggers; the `schedule`
card gains `run.sessionId` and names the subject app).
*Verify:* a scratch plugin's tool creates a trigger; the card appears **inside
the calling session** naming the calling app; `GET /schedule` shows the trigger
owned by the caller; the plugin's `list` returns that trigger and not another
app's; Permissions lists the `schedule` grant under the caller; a hand-made
call with an unknown `callId` fails by name in the log instead of creating
anything.

**10. The scheduler finished. [agent]**
*Goal:* every schedule can be seen, stopped and trusted.
*Changes:* `packages/platform/src/scheduler.ts` (`schedules.json` becomes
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
*Verify:* create a trigger through the plugin, see it fire into the named
session, switch it off, switch it on, remove it; restart the daemon across a
declared trigger's window with `catchUp: 'once'` and confirm it runs once;
dev-link a scratch app declaring `contributes.heartbeat` and confirm it still
fires into one reused session after the union change, and that the same app
declaring `session: 'here'` in its manifest is refused with `manifest.invalid`;
sign out of GitHub and confirm the next due fire defers with a notification
instead of failing mid-turn.

**11. The bundled `schedules` plugin. [agent]**
*Goal:* Simon's central point for schedules across agents.
*Changes:* new `bundled/schedules/{app.json,backend.js}`, `boot.ts` (the enable
and the single automatic attachment to chat, on any data root whose `apps.json`
holds no `schedules` entry). `bundled/chat/app.json` is **not** touched.
*Verify:* twice. On a scratch data root, first run shows Schedules under
Plugins, already attached to Chat; ask Chat "remind me every weekday at nine to
check the build" and watch the `schedule` card name Chat, the trigger appear on
the Schedules page owned by Chat, fire, and post into the same conversation.
Then on **a real data root carried over from before the update**: the same
thing happens, and — the point of the check — Chat is still `enabled`, not
`needs-review`, because no fact of Chat's changed.

**12. GitHub as the first registry connector. [needs Simon]**
*Goal:* one click adds GitHub.
*Changes:* the registry entry of D1 with the real GitHub App client id and the
read-only `scope`; `settings/pages/Marketplace.tsx` (a connector entry installs
through the existing `POST /connector` and then offers "Attach to Chat").
*Verify:* Install → Sign in → device code → connected; read the consent screen
and confirm it names only the entry's scopes and the repositories the user
picks; attach to Chat; ask it to summarise the open issues on a repository and
watch the tool calls; confirm no write tool is present; measure the served list
against the 4,096-token budget and confirm the toolset headers took effect.

**13. Submission policy and the review copy. [needs Simon]**
*Goal:* the store is honest about what a badge means.
*Changes:* the registry repository README and the developer policies (no
telemetry, no obfuscation, disclosed network use, removal on violation), the
"Reviewed at 1.2.0" badge copy, the removed-entries list and the one line an
installed removed app shows on its settings row.
*Verify:* read every string in the Marketplace page and the enable card against
the policy text; confirm a de-listed entry disappears from browse while the
installed copy keeps working and says so.

## Open questions for Simon

1. **Does Slack ship as a default connector at launch?**
   It matters because Slack needs a Marketplace-published app, a confidential
   client, a Hearthscale-hosted token-exchange endpoint holding the secret and
   a hard-coded scope subset — four parts, one of them a server of ours between
   the user and the workspace.
   *Recommended default:* no. Ship GitHub, keep "add a custom HTTP connector by
   URL", and list Slack in the registry when the four parts exist.
   *If otherwise:* the launch gains a hosted endpoint on the credential path, a
   Slack review lead time, and a §1 amendment, because a token exchange is a
   fourth hosted thing and it does touch a key.
   *Blocks:* nothing. The recommended answer is what the plan builds; the other
   answer adds a slice after 12.

2. **Does `@hearthscale/app` publish at launch, and is the trademark check
   started?**
   The store leaving §1's internal list is the trigger `SOMEDAY.md` names, and
   §12 says the trademark check against Blizzard's *Hearthstone* is due before
   publication.
   *Recommended default:* build the whole client path now and seed the registry
   with connector entries plus one example app, so nothing ships as "coming
   soon"; open third-party app submissions when the check clears and the SDK
   publishes. Start the check this week — it is the longest lead time in the
   plan.
   *If otherwise:* if the check is skipped, a rename later touches an npm scope,
   a CLI on a user's PATH, two service names, a lock file, a log path, an ALPN
   string and a URL scheme.
   *Blocks:* the third-party half of slice 8 — the public submission path — and
   the §1 amendment below, which is written in two branches until this is
   answered.

3. **What are the registry repository's name and the catalogue's domain?**
   `hearthscale/registry` and `https://apps.hearthscale.com/registry.json` are
   assumptions, and §14 already has one open decision covering registry lock and
   CAA for the api and the OAuth client document.
   *Recommended default:* those two names, decided together with §14's domain
   hardening in one pass.
   *If otherwise:* every printed URL in `pack`, the scaffold's `$schema` and the
   shipped seed file change with it.
   *Blocks:* slice 8. Slices 3 to 7 run on the seed file and need no domain.

4. **Schedules: the plugin (D7) or three tools inside Chat?**
   The cheap alternative is `bundled/chat` declaring `uses: ['scheduler']` and
   three tool bodies — zero core change, but every other app repeats the
   wrapper and there is no central point.
   *Recommended default:* the plugin. Beyond the fixes canon already demands, it
   costs about forty lines of new mechanism, and that mechanism is what the
   account-wide memory app of §7.3 needs too.
   *If otherwise:* slices 9 and 11 collapse into one small change to
   `bundled/chat`, and canon §7.9 stays as written.
   *Blocks:* slices 9 and 11, and the §7.9 and §7.11 amendments.

5. **Is the `schedules` plugin attached to Chat automatically?**
   D11 says the attach click is the consent; this would be the platform making
   one binding the user did not click. The same question covers a machine that
   is being updated, not just a fresh one: it is the machine that had the
   capability before.
   *Recommended default:* yes, once, on any data root whose `apps.json` holds no
   `schedules` entry, recorded in the authority log and detachable — it replaces
   a core capability, so its default state should match what the core did.
   *If otherwise:* a fresh install can schedule nothing until the user opens
   settings and attaches Schedules, which most people will never find.
   *Blocks:* slice 11.

6. **Do connector tools stay outside the consent gate (`consent.ts:170`)?**
   Today an attached connector's tool runs silently whatever its `mutating`
   flag, and on Windows it has no fence either. This plan ships GitHub read-only
   so the question does not block launch, but it decides whether a write-enabled
   GitHub or any Slack post is possible.
   *Recommended default:* keep D11 for read-only connectors, and make a
   write-capable toolset a **separate registry entry** whose install card says
   in one line that it can write. The real answer belongs to the permissions
   plan.
   *If otherwise:* if connector tools come under the gate, the browser's every
   click raises a card too, and that is a permissions-plan change, not this one.
   *Blocks:* nothing here; it blocks a write-capable connector entry, which is
   not in this plan.

7. **Do paid apps get a reserved field now?**
   `SOMEDAY.md` names revenue share on paid apps as a north star, §17 says
   licensing returns as an install-time gate when pricing is decided, and
   pricing is the flagged-open area.
   *Recommended default:* no field. Adding `price` later is trivial; a policy
   guessed now is not.
   *If otherwise:* the registry schema gains a field the client must ignore,
   which is exactly the speculative shape rule 5 forbids.
   *Blocks:* nothing; the answer changes the entry schema of slice 3 if it is
   yes.

8. **What happens to an installed app we de-list for a policy violation?**
   *Recommended default:* the registry keeps a `removed` list; the entry
   disappears from browse; the installed app keeps working and its settings row
   shows one line naming the removal. No remote kill switch — a switch that can
   disable software on a private machine is a capability that contradicts the
   product's promise.
   *If otherwise:* a kill switch needs a signed instruction channel and a
   statement in the developer policies about when it is used.
   *Blocks:* slice 13.

9. **Whose identity registers the GitHub App?**
   The client id ships in every build, and abuse of it is our incident to
   handle. §14 already has the same shape of decision open for the signing
   identity ("Individual, in the developer's own name, on both platforms").
   *Recommended default:* the same identity as the signing decision, chosen
   once for both.
   *If otherwise:* moving the app between accounts later re-issues the client id
   and every signed-in user must sign in again.
   *Blocks:* slices 5 and 12. It also decides the App's user-token expiry
   setting, which is what makes D5's eight-hour path routine or rare.

10. **Is a per-machine IP address in GitHub Pages' access log accepted, and
    what does the privacy page say about it?**
    The catalogue GET carries no id and no query string, but it cannot avoid
    carrying an IP address and a timestamp into a log Hearthscale does not
    control and cannot turn off. §1 says "No telemetry, ever", and privacy copy
    is legal, which this plan does not assume.
    *Recommended default:* accept it, disclose it in one line on the privacy
    page, and keep the periodic fetch conditioned on having installed
    something, so a machine that installs nothing is never seen at all.
    *If otherwise:* fetch only while the Marketplace page is open. A machine
    that installed once is then never seen again — and it also never learns
    about an update or a de-listing until the user visits the page, so Open
    question 8's removal notice becomes much weaker.
    *Blocks:* slice 3's start-up fetch condition and the §1 amendment.

11. **Open or invite-only, and what review turnaround do we promise?**
    The author's obligations are copied from Zed (one entry per pull request,
    three open, a three-week response window). Hearthscale's own obligation is
    not stated anywhere, and review is the one part of this design that no
    script scales.
    *Recommended default:* invite-only at launch — first-party entries plus
    hand-picked apps — with the repository README saying so plainly and
    promising no turnaround at all, because a promise that cannot be staffed is
    worse than none. Open submissions when the SDK publishes (Open question 2).
    *If otherwise:* open submissions need a stated answer-time in the developer
    policies and a person behind it from day one.
    *Blocks:* slice 13, and the README half of slice 8.

12. **Which licences are on the accepted-licence allow-list?**
    D1's Action refuses an entry whose `license` is not on it, D4 names it in
    the submission rules, and §14 already holds legal open.
    *Recommended default:* do not guess a list here. Take it from the same
    legal review that §14 holds open, and until it lands the Action refuses no
    licence and the maintainer reads the field by eye.
    *If otherwise:* a list guessed now becomes a policy the store enforces
    against authors.
    *Blocks:* the licence check inside slice 8's Action, and slice 13.

13. **What exactly is in the shipped `bundled/registry.json` seed?**
    Slices 3 to 7 verify against it and slice 12 ships into it, and the plan
    names one connector entry and "an example app" without saying which app or
    where its release lives.
    *Recommended default:* two entries — the GitHub connector of D5, and the
    scaffold app from `tools/create-hearthscale-app` packed by `hearthscale
    pack` and released on a personal Hearthscale-owned GitHub repository, so
    the browse page is never empty and the install path always has something
    real to install.
    *If otherwise:* one connector entry and an empty app list, and the
    Marketplace's app half ships with nothing in it.
    *Blocks:* slice 3.

## Canon changes

Written back per `AGENTS.md:210-215`: platform decisions to `PLATFORM.md`,
client decisions to `DESKTOP.md` §1, deferrals to `SOMEDAY.md`, each dated.

**`docs/PLATFORM.md` §1**

- Amend "We host nothing on the hot path; the two things we host — the device
  directory and the hash-pinned OAuth client document (§8) — carry no
  conversation, no file and no key" → **three** things, adding: "and the app
  and connector registry (§7.12): one static JSON catalogue and the app schema,
  fetched when the Marketplace is open and once at start-up when an installed
  extension came from it, carrying no conversation, no file and no key."
- Amend "Internal — do not communicate publicly, like the store and the
  platform ambition, until the SDK is published on purpose" — **conditional on
  Open question 2**, written in the branch Simon picks and never both:
  - *SDK not published at launch:* "The store ships as a curated list: the
    Marketplace page shows the registry's `connector` entries and first-party
    apps only, submissions are closed, and the repository README says so. The
    store and the platform ambition stay off the public list until
    `@hearthscale/app` is published, which is gated on the trademark check
    (§12)."
  - *SDK published at launch:* "The store leaves the internal list on <the
    date the SDK publishes> (§7.12), which is also when third-party
    submissions open. The trademark check (§12) clears first."
- Add, if Open question 10 is answered as recommended: "The catalogue's host
  keeps an access log with a per-machine IP address and a timestamp, which we
  do not control. It is disclosed on the privacy page, and the periodic fetch
  happens only on a machine that installed something from the catalogue."

**`docs/PLATFORM.md` §5.1** — amend the layout tree, which today lists neither
the store's files nor the scheduler's. Add: `market.json` beside `grants.json`,
`connectors.json` and the rest; `market-staging/<id>-<version>/` as the
installer's staging area, outside `apps/` because that tree is watched, and
empty except during an install; `schedules.json`, the scheduler's durable
record, which §5.1 has never listed; and `apps.json`, the consent record, which
it has never listed either. (2026-09-05)

**`docs/PLATFORM.md` §7.1** — amend "installation and `hearthscale dev` are the
only writers" to name the marketplace installer as installation, and add: "The
uninstaller is the only deleter: `DELETE /app/:id` stops the host and removes
`<data>/apps/<id>`, leaving the consent record, the grants, the attachments and
the sessions to `DELETE /app/leftover/:id`; a bundled app has no Remove
control. (2026-09-05)"

**`docs/PLATFORM.md` §7.2** — amend the `contributes.schedules[].session`
column from `'new' | 'named'` to `'new' | 'named'` **with the note that
`'here'` is a runtime-only value and is refused in a manifest**, because a
declared trigger has no calling run to bind to. The `version` row is unchanged:
"semver and never interpreted" still holds, because the store compares two
version strings for equality only and never orders them. (2026-09-05)

**`docs/PLATFORM.md` §7.3** — amend the schedule paragraph: "`schedule.create`
may create a trigger mid-turn: the first creation raises one card, recorded as
a grant. When the call arrives through a published tool, the grant, the card and
the trigger belong to the **calling** app, which the core resolves from the
running call and never from a parameter; a call whose running call cannot be
resolved fails and is never attributed to the providing plugin; the card renders
in the calling session. A trigger names `session: 'new' | 'named' | 'here'` —
`'here'` binds the calling session at creation and is runtime-only — carries a
required `catchUp` and the resolved time zone, and an app holds at most twenty
created triggers. (2026-09-05)" Delete **both** mentions of
`a.tools.connector(slot, { include, max })`: the prose sentence at
`docs/PLATFORM.md:1088-1089` and the line in the agent-builder example at
`:1098`.

**`docs/PLATFORM.md` §7.6** — amend: "`hearthscale pack` produces one
`<id>-<version>.zip` with the folder contents at the archive root, and prints
the registry entry — id, kind, version, api, sha256, bytes and the app's
consented facts. The per-file `sha256.json` is struck. `hearthscale doctor`
fails an app whose bundle imports anything but `@hearthscale/app` and Node
core. (2026-09-05)"

**`docs/PLATFORM.md` §7.7** — add the store's and the scheduler's refusals to
the error table, so each has one code and one card, as the section requires:
`market.busy` ("An install of this is already running"); `market.artifact`
("The download did not match the registry"), which covers a non-`https` URL, a
byte count that overruns, a hash mismatch and an archive that fails a cap;
`market.mismatch` ("The package is not what the registry describes"), which
covers id, version, `api`, `kind` and a facts difference; `schedule.limit`
("This app already has twenty reminders"); `schedule.deferred` ("A reminder is
waiting for <connector> to be signed in again"); `schedule.noCall` and
`schedule.noAgent`, both of which are model-facing only. `api.mismatch` and
`storage.full` already exist and gain producers rather than rows. (2026-09-05)

**`docs/PLATFORM.md` §7.9** — amend the Scheduler row: "core owns the timer, the
durable record and the fire path; the authoring surface is the bundled
`schedules` plugin, which publishes the `schedules` connector, and an attached
app's triggers run under its own principal. (2026-09-05)"

**`docs/PLATFORM.md` §7.11** — add: "A published tool runs in the providing
plugin's process under the calling app's principal. A core capability the
plugin reaches on the caller's behalf is granted to, recorded against and
revoked from the caller. **The capability itself is declared by the plugin, in
the plugin's own `uses`, and is checked against the plugin's manifest** — the
caller declares nothing and its enable card does not name the capability,
because at enable time the caller has no attachment. The caller's consent is
the attachment plus the card the core raises in the calling session, naming the
caller, and the grant recorded against the caller and revocable in Permissions.
The subject is resolved from the running call; a call whose running call cannot
be resolved fails by name, and is never attributed to the plugin.
(2026-09-05)"

**`docs/PLATFORM.md` §7.12, new — The store.** The registry file and its three
entry kinds; the entry carrying the app's consented facts verbatim, so browse
and enable show one list; one public repository, one file per entry, compiled by
an Action in that repository and published to GitHub Pages; a shipped seed copy
in the program folder that the fetched copy replaces wholesale; a refreshed
catalogue never rewriting anything installed; the conditional GET policy; the
install state machine with its refusals; `api` checked at browse, at install and
at load, in both directions; nothing is ever installed automatically;
"verified" means integrity, provenance and reviewed-at-a-version, and the badge
greys when the installed version is not the reviewed one; the submission rules
(one entry per pull request, at most three open, a three-week response window,
an accepted-licence allow-list); a de-listed entry leaves browse and the
installed copy keeps working. Dated 2026-09-05.

Two parts of `SOMEDAY.md`'s store entry are **struck** in the same amendment
rather than carried in silently: "a code scan" and "an OSV check on `npx`
packages". An app bundle is one CommonJS file that may import only
`@hearthscale/app` and Node core, which `hearthscale doctor` checks and the
maintainer reads, so there is no dependency tree to scan and no `npx` package to
check. If the bundle rule ever changes, both come back with it.

**`docs/PLATFORM.md` §8** — amend: the `http` transport carries
`headers?: Record<string, string>` and an `Authorization` key is refused, so
OAuth stays the only credential path, plus `scope?: string`; the identity
ladder gains the device authorization grant, chosen when the authorization
server advertises `device_authorization_endpoint`, and refuses a server that
offers neither that endpoint nor a `none` token-endpoint auth method, before
any browser opens; the client sends the connector's own `scope` when it has
one, else the `scope` in the `WWW-Authenticate` challenge, else none, and never
the protected-resource document's `scopes_supported`; a `403
insufficient_scope` is surfaced and never silently widened; `resource` comes
from the protected-resource document; discovery refuses a server advertising no
`code_challenge_methods_supported`. Amend the narrowing order: "In order:
per-tool switches on the connector page, each showing its measured token cost;
descriptions clamped to 400 characters; and only then is the turn refused with
`budget.tools`." **Strike** "defaults live in an editable file, never in a
constant" and replace it with: "There are no built-in connectors at all. The
shipped defaults are `connector` entries in the catalogue — data, not
configuration — and nothing enters `connectors.json` until the user installs
one; none ships enabled, and the GitHub entry ships read-only." The sentence it
sits beside, "A connector presented as a built-in is a lie the connector list
cannot correct", is kept and is the reason for the replacement. (2026-09-05)

**`docs/PLATFORM.md` §13** — add the store, the connector and the scheduler
slices to the build status.

**`docs/PLATFORM.md` §14** — move two of this plan's open questions into the
section that owns them: the registry repository's name and the catalogue's
domain into "Decisions still open", beside the existing domain-hardening line
they are decided with; and the identity that registers the GitHub App into
"Blocked on a human", beside the signing identity, because it is the same
decision in the same shape.

**`docs/PLATFORM.md` §17** — add two reversals: "**The scheduler as a core-only
capability.** Reversed: the timer, the record and the fire path stay core; the
authoring surface is a bundled plugin." And "**The per-file `sha256.json` from
`hearthscale pack`.** Deleted; the registry entry carries one hash for one
artifact."

**`docs/DESKTOP.md` §1, a new decision — "The Marketplace".** The settings nav
gains **Marketplace** after Schedules; the sidebar foot's mark opens it and its
"(coming soon)" title is struck; a row is name, author and version with the kind
mark and the reviewed chip, and a row the host cannot run says so instead of
offering Install; a detail page shows the description and the entry's consent
facts before any download, drawn by the same component the enable card uses, and
one Install button; the four install phases are words in the row and there is no
progress bar; an app's settings row offers an update when the registry version
differs, and Remove sits beside Disable.

**`docs/DESKTOP.md` §1, a new decision — "Schedules and connector
narrowing".** The Schedules page gains Remove and an on/off switch and still
never authors; the connector detail page gains one switch per tool with its
measured token cost, and the switched-off set is durable.

Both are named by **title, not by number**. `DESKTOP.md` ends at D18, and eight
other launch plans also propose a "D19"; the number is assigned when the change
is written, in the order the changes land, so no two plans claim one.

**`docs/DESKTOP.md` D11** — amend: "An attachment contributes every pinned tool
of its connector … a disabled one contributes none, and a tool switched off on
the connector page contributes nothing to any app. (2026-09-05)" Add the single
exception: the bundled `schedules` plugin is attached to `chat` once, on any
data root whose consent record holds no `schedules` entry.

**`docs/DESKTOP.md` D18** — D11 and D18 contradict each other and D11 wins, so
D18 is amended rather than left to be discovered. **Strike** "drops connector
bindings as well as" and "**Remove app is wired to it only then**", and write in
their place: "`POST /app/:id/revoke` drops every grant and root of the app and
says so. It leaves the app's attachments alone, because D11 makes a connector
the user chose a setting, not a grant. Remove app is a separate control: it
deletes the folder, and `DELETE /app/leftover/:id` is what clears the grants,
the attachments, the consent record, the app data and the sessions.
(2026-09-05)"

**`docs/DESKTOP.md` Slice 2** — the sidebar foot's marketplace slot now has a
destination; the "(coming soon)" wording is deleted.

**`docs/SOMEDAY.md`**

- **Retire "The store"** — the trigger fires; the entry moves to
  `PLATFORM.md` §7.12. Two named parts of it do not move and are struck there
  with their reason: "a code scan" and "an OSV check on `npx` packages". Struck,
  not silently dropped — a part of a decision that lands in neither plan is
  undecided, not decided.
- **Amend "Apps callable over MCP — the inbound server"** — its trigger reads
  "the store, and a stability decision"; the store alone does not fire it.
  Restate as: "an outside program that needs to call a Hearthscale app's tools,
  and a stability decision, because an exposed tool name becomes public API the
  moment an outside agent depends on it."
- **New: Extra registry URLs.** A user-addable second catalogue, Homebrew-tap
  shaped; entries from it never carry the reviewed badge and gain one extra line
  on the enable card. *Trigger:* the first author we will not list.
- **New: Signing the registry file.** Ed25519 over the catalogue, verified with
  `node:crypto` in five lines, the public key in the shipped build. *Trigger:*
  the catalogue served from an origin we do not fully control.
- **New: Slack as a default connector** (if Open question 1 is answered "no").
  *Trigger:* a Slack Marketplace listing and a decision to host a token-exchange
  endpoint.
- **New: `hearthscale publish`.** One command that opens the submission pull
  request, after Raycast. *Trigger:* the tenth third-party submission.
- **Unchanged, noted as not fired:** "File watchers and webhooks as trigger
  types" — the schedules plugin adds no non-time trigger. "The inward MCP tier"
  — no author yet who cannot write TypeScript. "Sandbox memory and CPU limits" —
  a store makes third-party apps real, but no app has misbehaved.

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Slack as a shipped default | Open question 1 answered yes, plus a Slack Marketplace listing and a hosted token exchange |
| The hosted Client ID Metadata Document (§8, decided but unbuilt) | the first connector whose authorization server advertises `client_id_metadata_document_supported` |
| A bundled stdio MCP server, and shipping the platform's Node on the connector PATH | a connector worth having that has no remote endpoint |
| Extra registry URLs | the first author we will not list |
| Signing the registry file or any artifact | the catalogue moving off an origin we control |
| Download counts, "popular" and "trending" | never, while "No telemetry, ever" stands; GitHub's own `download_count` may be summed by the Action if a sort order is ever wanted |
| Ratings and reviews | never at this scale — they need identity, moderation and abuse handling, that is a server and a person |
| Paid apps, a `price` field and the install-time licence gate | pricing decided (§14, §17) |
| A remote kill switch for a de-listed app | a policy incident that a warning line cannot answer |
| `hearthscale publish` opening the pull request | the tenth submission |
| `find_tools` deferred loading | a curated local model that searches tools well; a 7–14B model does not |
| A connector directory fed from `registry.modelcontextprotocol.io` | more connector entries than one person can curate by hand |
| Non-time triggers (file watchers, webhooks) in the schedules plugin | an app that needs one |
| Authoring a schedule in settings | never — §7.3 says the user lists and revokes but never authors; the model authors on the user's request |
| A per-entry version history in the registry, so an older host can find a build it runs | a supported major older than the current one, which is the first time two builds of one app are both current |
| A progress bar in `packages/ui`, and byte counts on the install event | a second surface that needs one; one page's four phases are four words |
| Dynamic client registration verified against a real server | a public MCP server that advertises `registration_endpoint`; none has been identified, so the code path ships unexercised and is not claimed to work |
| A code scan and an OSV check on submissions | a bundle rule that allows an import beyond `@hearthscale/app` and Node core |

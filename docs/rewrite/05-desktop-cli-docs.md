# Desktop, CLI, documentation, release, api

## 1. Desktop

The desktop's look is final. What changes is how it talks to the platform.

### Main process

- `connectPlatform` (`main/index.ts:79-125`, inventory) keeps its attach path
  and loses its in-process start. When no daemon answers the discovery file,
  it spawns `resources/hearthp/hearthp.mjs serve` with `ELECTRON_RUN_AS_NODE=1`
  as a child, the way `server-app.ts` spawns the Server, waits for the
  discovery file, verifies the HMAC on `/hello`, and attaches. It supervises
  the child like the Server: a crash shows a bar in every window with a
  Restart action, main starts the child again on that action only, and
  every window then registers again and resumes its stream, as
  `02-contract.md` section 4 says; a daemon another process started is
  re-attached through the discovery file the same way. Quit sends
  `POST /shutdown` only for a daemon the desktop started and no other surface
  holds; `hearthscale stop` on that child shows the same bar; while the tray
  runs with no window, main keeps one attachment of its own with
  `commands: false` so a parked ask reaches a notification; after a restart
  main resumes each window's stream with its old token first and registers
  again on `unauthorized`. The desktop's `dev` script
  passes `--dev` to the child; a packaged build never does. Main owns each
  window's attachment and its realm and view tokens (`01-architecture.md`
  4.1).
  The updater's drain count sends an attachment token (today it reads
  `hello.running` without one and always sees zero, **critique**).
- Realm admission (`realms.ts`): realms become shell-owned `WebContentsView`s
  in slice 3, placed, clipped and hidden under cards from that slice, and
  MCP Apps views join in slice 7, as in `04-apps.md` 5. Path-tagged calls
  are replaced by realm and view tokens bound to the window's attachment and
  the guest's `webContents` id; IPC is attributed by registered
  `webContents`. One filtered event stream per window with `after` and
  resync. The `will-attach-webview` admission for realms is deleted in
  slice 3; the browser panel keeps its `<webview>` and `webviewTag` stays.
- The OAuth loopback listener stays in main and calls the client package.
- The Windows sandbox setup becomes a call to `POST /sandbox/setup`; the
  tray and the Server supervision stay. The headless browser windows and the
  authentication probe become the executor of the contract's surface
  command set for any app, with no app named.
- `@hearthscale/platform` imports are replaced by `@hearthscale/client` and
  two helpers moved into the desktop: the data-root path and the inference
  token reader (`server-app.ts:13`, inventory). `@napi-rs/keyring` stays a
  desktop dependency for the bootstrap token. `HEARTHSCALE_DATA_DIR` (unread,
  inventory) and `irohWorkerPath` are deleted.

### Renderer

- `api.ts` is deleted in slice 1; every component imports
  `@hearthscale/client`, whose methods arrive slice by slice. Until its
  slice lands, a part whose routes do not exist leaves the navigation: the
  Permissions until slice 2a, the right panel until slice 2b, the App settings page until
  slice 3, Providers and the onboarding until slice 4, Connectors and the
  Marketplace view until slice 6a. The hand-copied types go with `api.ts`. The four raw fetches outside `api.ts`
  (`ChatView.tsx:2228, 2249`, `RightPanel.tsx:1325, 1551, 1632, 1671`) go
  through the client.
- `<Chat>` in `packages/ui` replaces the transcript and composer inside
  `ChatView.tsx` in slice 1, driven by the client's event iterator and the new
  entry types (`Content[]`, `view`, `origin`, `agent.part` used on reload,
  `budget.reached`, `reasoning` parts). A fold shows as a card, "Earlier
  messages were summarised to fit this model", that opens to the summary,
  names the model and says when the summary left the machine; a failed fold
  shows as a card too; cleared tool output shows a one-line placeholder; a
  pin action on any message; "Summarise now" with an optional focus. The
  context meter reads the platform's estimate from the harness route
  instead of computing its own (today the two disagree, report); the harness
  view shows the measured cost of every prompt layer, the listing, the
  eager and deferred tool counts, the loaded tools, and each layer's text
  with the prefix hash, so a person can see that two turns sent one prefix.
  A child's final answer shows in the parent as the `delegate` tool's result
  row, and the subagent strip shows running children. Child permission cards appear in
  the root conversation, naming the child, app and permission scope.
  A Memory page in Settings lists
  the memory files for reading, editing and deleting and holds the Memory
  switch, on by default, that turns memory off for every agent (O19). Tool lines take their words from the
  tool's `title` in the manifest, so the word table keyed on the `browser_`
  prefix goes (D9). The ask cards, the subagent strip and the model picker
  are `packages/ui` components the desktop shell draws, rewritten against
  the new shapes when their slice lands; the `schedule` card goes with the `schedule` right.
- The docs page's "Ask Ash" button becomes "Ask in…": the desktop lists the
  installed apps whose manifest has an agent and a chat main view, shows one
  button carrying that app's name when there is one, a menu when there are
  several, and nothing when there are none; `contributes.main` has no
  default kind; a plugin's Help opens the apps page.
- Ask cards: one component per kind over the `AskKind` union, drawn in the
  shell's own region wherever the person is (today only inside the chat,
  inventory), with `GET /asks` at boot and on resync so no card is lost, and
  with input to guests paused while a card is open.
  Restore durable ask ids after restart; unknown outcomes show "Interrupted;
  outcome unknown", with no automatic retry.
- The event stream passes `hello.seq` as the first `after`.
- Settings pages: Providers gains the role per kind and loses the Codex
  row and its sign-in state; the harness view shows tool costs with no
  withheld list; the App page shows the
  environment kind and enforcement, the offered capabilities, the views it
  hosts, the memory roots, the apps it may start conversations in (all, or
  the ones the person narrowed to), and loses the inference-slot section,
  the Publishes section and the publisher lookups; the enable card and the
  install confirm draw `recommends` with a toggle each and lose the
  scheduler, heartbeat, addons and worker words; Permissions
  lists every right including `sessions.create` and `origin`, listens to
  `grant.changed`, and gets the quarantine Enable control; Connectors listens
  to `connector.changed` instead of polling, shows which apps use each
  connector and marks the unused ones, loses the "published by an app"
  group and mark, and the install form sets `endpoints`; every page reads
  the one error shape and shows refusals.
- The Marketplace view learns the suggestion chip, the environment word,
  connector entries with a repository, and the install confirm's toggles.
- The right panel keeps browser, files, diff and terminal over the renamed
  routes; the terminal re-attach does not rewrite history on every grant
  change (inventory defect).
- The browser driver becomes the executor of surface commands for any app:
  its op table stays, its name check and its `callApp('browser', …)` answer
  go, one executor per session, the visible handoff; a command arrives once
  and is answered once (`02-contract.md`, "Surface attachments and
  commands").
- Onboarding reads `/models/device` for the tier models and the catalogue's
  `recommendedAtFirstRun` entries for what to offer; no app id in code.
- The update dialog's sentence about scheduled turns goes; the stale
  comments the orphan sweep lists (`main/index.ts:47-50, 779-780`,
  `Shell.tsx:433-434, 2208-2212`, `EnableCard.tsx:71-73`, `App.tsx:171`) go
  with their code.

## 2. The CLI

`hearthscale` is one bundle with one entry, `hearthp.mjs`, in `apps/hearthp`.
Every client command registers its own surface attachment through
`@hearthscale/client` with `commands: false`, keeps its event stream open
for its duration, and detaches on completion.
Commands, in the window's words:

| Command                       | Does                                                                                                                                                                                                                                         | Runs        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `serve`                       | runs the daemon in the foreground; `--data-root`, `--port`, `--dev` (the real dev switch; today the flag is named in errors and parsed nowhere, inventory)                                                                                   | alone       |
| `stop`                        | `POST /shutdown`                                                                                                                                                                                                                             | client      |
| `doctor`                      | as today with real token costs from the daemon, plus the environment kinds and what each enforces                                                                                                                                            | client      |
| `logs [app]`                  | as today                                                                                                                                                                                                                                     | reads files |
| `authority`                   | tails the authority log                                                                                                                                                                                                                      | client      |
| `dev [dir]`                   | builds and dev-links, answers the `app.dev` ask; copies `views/`                                                                                                                                                                             | client      |
| `pack [dir]`, `publish [dir]` | on the new manifest; a repository's direct children, `plugins/*` and `connectors/*` are packed each into `<id>-<tag>.zip` under one version; `pack` prints the consent facts                                                                 | alone       |
| `pair`, `unpair`              | slice 9                                                                                                                                                                                                                                      | client      |
| `account [link                | unlink                                                                                                                                                                                                                                       | cancel]`    | as today plus cancel | client |
| `connector login <id>`        | as today                                                                                                                                                                                                                                     | client      |
| `sandbox status               | setup`                                                                                                                                                                                                                                       | as today    | alone                |
| `model role <kind> [card]`    | without a card prints the role and the cards of that kind; with one sets it (`PUT /models/roles/:kind`); in slice 1 the only way to set the chat role                                                                                        | client      |
| `chat`                        | one completion on the chat role through `/models/complete`                                                                                                                                                                                   | client      |
| `fsck`                        | rewritten for api 2: repairs each log's tail, rebuilds `index.db`, reports asset rows without bytes and bytes without rows, references to sessions that no longer exist, and root folders with no grant, importing the shared tree-entry set | alone       |

`findDaemon` loses its fallback to the dev root with the fixed token `dev`
(inventory): a dev daemon writes a discovery file like any other.

## 3. Documentation

The developer documentation is rewritten on the new contract. Every page in
the inventory's "rewrite" list is replaced, not edited: `developers/index`,
`start/setup`, `start/first-app`, `start/workflow`, `apps/index`, `apps/manifest`,
`apps/agent`, `apps/tools`, `apps/permissions`, `apps/storage`, `apps/ui`,
`apps/models`, `extensions/plugins`, `reference/cli`, `reference/client`,
`reference/context`, and also `extensions/connectors`, `publish/index`,
`publish/packaging`, `publish/verified-source` (connectors from a
repository, `environment.network`, the `connectors/` layout). New pages:
`apps/capabilities` (the bus), `apps/views`, `apps/environment` (kinds,
enforcement, services, network, sockets, what an app cannot be),
`apps/roots` (home, workspace, project, memory), `apps/jobs`,
`apps/sessions` (starting conversations in another app), `reference/bridge`
(the realm and view bridges), `reference/surface` (the surface command set).
On the app side, `app/use/schedules` is deleted (it documents a Marketplace
app; that app's repository documents it), and `app/use/browser`,
`app/use/apps`, `app/use/panels`, `app/extend/connectors`,
`app/settings/permissions`, `app/settings/troubleshooting`, `app/index`,
`app/use/conversations` and `marketplace/index` are rewritten where they
describe built-in apps, app-published connectors or platform schedules,
with their screenshots retaken. The other pages the inventory marks "check"
are read once against the finished product. The anchors the desktop's Help
map names (`device`, `plugins`, `level`, `sandbox`) are kept; the `plugins`
anchor now documents plugins as Marketplace packages. `docs-dates.mjs`
reruns after the pages change (it writes the untracked `last-updated.json`).
`app.schema.json` is generated into `packages/app` and into `apps/landing`
so its `$id` answers (backlog). The root `README.md` and
`apps/desktop/README.md` are rewritten for the headless daemon.

## 4. Release and staging

- `apps/hearthp/build.mjs` bundles the daemon and CLI to
  `apps/hearthp/dist/hearthp.mjs`, with `web-tree-sitter` and
  `tree-sitter-bash` external (today bundled by mistake, inventory), and
  stages `host/`, `data/` (the registry seed) and `packages/ui/dist` beside
  it; the desktop's `dev` script runs it first. `link-resources.mjs` points
  `apps/desktop/resources/hearthp` at that folder
  (its `bundled` link goes in slice 0, its `platform/host` link in slice 1);
  `stage-resources.mjs` keeps only its inference copies and drops the
  import of the link script.
- In slice 0: the `bundled/*/ui` workspace member, its lockfile importer,
  the `bundled` lines in `eslint.config.js`, `.gitignore`, `.dockerignore`
  and `.design-sync/NOTES.md`, the `@hearthscale/schedules-ui` build steps in
  `release.yml`, `tools/release/package.mjs` and the desktop's `dev` script,
  the `bundled` extraResources entry, and the `bundled/` layout row in
  `CLAUDE.md` and `AGENTS.md` all go with the folder; the eslint CommonJS
  block points at `apps/hearthp/host/*.cjs`; `tools/seed-registry.mjs`
  writes `apps/hearthp/data/registry.json`.
- `electron-builder`: the platform's and bundled `extraResources` entries
  leave (`host`, `bundled`, `@number0`, `app.asar.unpacked/hearthp`) and one
  `hearthp/` entry carries the daemon, its host scripts, its data and the
  ui copy; icons, tray, notices, themes, fonts and inference stay; the
  platform's native dependencies leave `apps/desktop/package.json` except the
  keyring; `asarUnpack` shrinks to the desktop's own natives.
- `stamp-version.mjs` stamps `apps/hearthp` and `packages/contract`.
- `tools/mock-engine.mjs` is a person-run OpenAI-compatible stand-in for
  an engine, answering an empty reply, a context overflow or a normal
  completion as its flag says, for the slice 5a checks.
- `release.yml` read-back drops the `bundled/schedules/*`, `host/*` and
  `cli.mjs` entries and checks `hearthp/hearthp.mjs`, both host entries
  under `hearthp/host`, the iroh binding, `data/registry.json` and the
  `ui/` folder.
- The AppArmor profile on Linux follows the AppImage as today; the Windows
  `bin/hearthscale.cmd` shim runs `hearthp.mjs`.
- `apps/landing/scripts/seed-demo.ts`, which imports platform sources today,
  is deleted in slice 0 and rewritten on the client in slice 8.
- The verify repository's workflow rebuilds "the way `pack` does"; it is
  updated with `pack` in slice 8.

## 5. The api and the site

`apps/api` imports `parseManifest`, `consentFacts` and `isPlugin` (a
package with no `contributes.main`) from the contract in slice 0, so the
workspace typechecks from the first commit; in that slice the scan reads
`environment.network` where it read `disclosures.network` and drops the
rule that an archive must hold `backend.js` or `ui.js` (a manifest-only
agent app is valid). In slice 6a the scan emits the listing's
`capabilities` summary and gains a connector branch that lists a repository's `connectors/<id>/` folders (found by
`connector.json` as packages are found by `app.json`) as connector entries
with the artifact fields of a package (url, sha256, bytes, version,
repository, icon) under verified source, refuses a stdio connector whose
entry is not a JavaScript file that requires only `@modelcontextprotocol/sdk`
and Node, and re-runs over every listed package when the contract's major
changes; listings on api 1 are delisted with a notice, because the installer
compares facts byte for byte. The admin route that writes an http connector
row stays for connectors with no repository. The catalogue gains
`recommendedAtFirstRun` on entries, set by an admin. `MarketConnectorEntry`
gains the artifact fields and `ConnectorConfig` moves to `session.ts`; the
db comment that a connector has no repository and no owner goes.
`packages/ui/src/market/facts.ts`, `MarketDetail.tsx` (a connector's
version, size, licence and repository; no app-transport row) and the
openapi description change with them. The registry seed
`apps/hearthp/data/registry.json` is regenerated after the rescan; the
`artifacts` plugin listed today is delisted for good (O14). Nothing else on the site changes.

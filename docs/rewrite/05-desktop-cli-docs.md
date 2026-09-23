# Desktop, CLI, documentation, release, api

## 1. Desktop

The desktop's look is final. What changes is how it talks to the platform.

### Main process

- `connectPlatform` (`main/index.ts:79-125`, inventory) keeps its attach path
  and loses its in-process start. When no daemon answers the discovery file,
  it spawns `resources/hearthp/hearthp.mjs serve` with `ELECTRON_RUN_AS_NODE=1`
  as a child, the way `server-app.ts` spawns the Server, waits for the
  discovery file, verifies the HMAC on `/hello`, and attaches. It supervises
  the child like the Server: a crash is shown, not hidden; quit sends
  `POST /shutdown` only for a daemon the desktop started and no other surface
  holds. The updater's drain count sends the surface token (today it reads
  `hello.running` without one and always sees zero, **critique**).
- The realm admission (`realms.ts`) keeps its `will-attach-webview` rules,
  turns the Chromium sandbox on for every guest, replaces path-tagged calls
  with a realm or view token per guest requested from the daemon, attributes
  every bridge message by `webContents` id, and holds one filtered event
  stream per window with `after` and resync handling.
- The OAuth loopback listener stays in main and calls the client package.
- The Windows sandbox setup becomes a call to `POST /sandbox/setup`; the
  headless browser windows, the tray, the Server supervision and the
  `hs:browser-authenticated` probe stay.
- `@hearthscale/platform` imports are replaced by `@hearthscale/client` and
  two helpers moved into the desktop: the data-root path and the inference
  token reader (`server-app.ts:13`, inventory). `@napi-rs/keyring` stays a
  desktop dependency for the surface token. `HEARTHSCALE_DATA_DIR` (unread,
  inventory) and `irohWorkerPath` are deleted.

### Renderer

- `api.ts` is deleted; every component imports `@hearthscale/client`. The
  hand-copied types go with it. The four raw fetches outside `api.ts`
  (`ChatView.tsx:2228, 2249`, `RightPanel.tsx:1325, 1551, 1632, 1671`) go
  through the client.
- `<Chat>` in `packages/ui` replaces the transcript and composer inside
  `ChatView.tsx` in slice 1, driven by the client's event iterator and the new
  entry types (`Content[]`, `view`, `origin`, `agent.part` used on reload,
  `budget.reached`, `reasoning` parts). The ask cards, the subagent strip and
  the model picker stay in the desktop shell and are rewritten against the
  new shapes when their slice lands.
- Ask cards: one component per kind over the `AskKind` union, drawn in the
  shell's own region wherever the person is (today only inside the chat,
  inventory), with `GET /asks` at boot and on resync so no card is lost, and
  with input to guests paused while a card is open.
- The event stream passes `hello.seq` as the first `after`.
- Settings pages: Providers gains the role per kind; the App page shows the
  environment kind and enforcement, the offered capabilities, the views it
  hosts, the memory roots, and loses the inference-slot section; Permissions
  lists every right including `sessions.create` and `origin`, listens to
  `grant.changed`, and gets the quarantine Enable control; Connectors listens
  to `connector.changed` instead of polling and the install form sets
  `endpoints`; every page reads the one error shape and shows refusals.
- The Marketplace view learns the suggestion chip and the environment word.
- The right panel keeps browser, files, diff and terminal over the renamed
  routes; the terminal re-attach no longer rewrites history on every grant
  change (inventory defect).
- The browser driver keeps its protocol, with the single-executor rule and
  the visible handoff.
- Onboarding reads `/models/device` for the tier models.

## 2. The CLI

`hearthscale` is one bundle with one entry, `hearthp.mjs`, in `apps/hearthp`.
Commands, in the window's words:

| Command | Does | Runs |
|---|---|---|
| `serve` | runs the daemon in the foreground; `--data-root`, `--port`, `--dev` (the real dev switch; today the flag is named in errors and parsed nowhere, inventory) | alone |
| `stop` | `POST /shutdown` | client |
| `doctor` | as today with real token costs from the daemon, plus the environment kinds and what each enforces | client |
| `logs [app]` | as today | reads files |
| `authority` | tails the authority log | client |
| `dev [dir]` | builds and dev-links, answers the `app.dev` ask | client |
| `pack [dir]`, `publish [dir]` | as today on the new manifest; `pack` prints the consent facts | alone |
| `pair`, `unpair` | slice 9 | client |
| `account [link|unlink|cancel]` | as today plus cancel | client |
| `connector login <id>` | as today | client |
| `sandbox status|setup` | as today | alone |
| `chat` | one completion on the chat role through `/models/complete` | client |
| `fsck` | rewritten for the api-2 log, index, assets and roots, importing the shared tree-entry set | alone |

`findDaemon` loses its fallback to the dev root with the fixed token `dev`
(inventory): a dev daemon writes a discovery file like any other.

## 3. Documentation

The developer documentation is rewritten on the new contract. Every page in
the inventory's "rewrite" list is replaced, not edited: `developers/index`,
`start/setup`, `start/first-app`, `start/workflow`, `apps/index`, `apps/manifest`,
`apps/agent`, `apps/tools`, `apps/permissions`, `apps/storage`, `apps/ui`,
`apps/models`, `extensions/plugins`, `reference/cli`, `reference/client`,
`reference/context`. New pages: `apps/capabilities` (the bus), `apps/views`,
`apps/environment` (kinds, enforcement, services, network, sockets, what an
app cannot be), `apps/roots` (home, workspace, project, memory), `apps/jobs`,
`reference/bridge` (the realm and view bridges). The pages the inventory marks
"check" are read once against the finished product and corrected; the two
contradictions it found (dev-link enable, install enable) are fixed. The
anchors the desktop's Help map names (`device`, `plugins`, `level`, `sandbox`)
are kept, and `docs-dates.mjs` runs after the pages change. `app.schema.json`
is generated into `packages/app` and into `apps/landing` so its `$id` answers
(backlog).

## 4. Release and staging

- `apps/hearthp/build.mjs` bundles the daemon and CLI to
  `apps/desktop/resources/hearthp/hearthp.mjs`, with `web-tree-sitter` and
  `tree-sitter-bash` external (today bundled by mistake, inventory), and
  stages `host/`, `data/` (the registry seed and the model table) and
  `packages/ui/dist` beside it. `link-resources.mjs` links that one folder;
  `stage-resources.mjs` drops its platform half. The `bundled/` folder and
  its workspace members are deleted.
- `electron-builder`: `extraResources` for `hearthp/` only; the platform's
  native dependencies leave `apps/desktop/package.json` except the keyring;
  `asarUnpack` shrinks to the desktop's own natives; the `@number0` copy moves
  under `hearthp/`.
- `stamp-version.mjs` stamps `apps/hearthp` and `packages/contract`.
- `release.yml` read-back checks `hearthp/hearthp.mjs`, all three host
  entries, the iroh binding, `data/registry.json`, `data/model-table.json`
  and the `ui/` folder.
- The AppArmor profile on Linux follows the AppImage as today; the Windows
  `bin/hearthscale.cmd` shim runs `hearthp.mjs`.
- `apps/landing/scripts/seed-demo.ts`, which imports platform sources today,
  is deleted in slice 0 and rewritten on the client in slice 8.
- The verify repository's workflow rebuilds "the way `pack` does"; it is
  updated with `pack` in slice 8.

## 5. The api and the site

`apps/api` imports `parseManifest` and `consentFacts` from the contract in
slice 0, so the workspace typechecks from the first commit. The scan reads
`environment.network` where it read `disclosures.network`, emits the
listing's `capabilities` summary, lists a repository's `connectors/<id>/`
folders as connector entries with their own artifacts under verified source,
refuses a stdio connector whose entry is not JavaScript, honours a plugin's
`requires` on install, and re-runs over every listed package when the
contract's major changes; listings on api 1 are delisted with a notice,
because the installer compares facts byte for byte. `packages/ui/src/market/facts.ts`
renders the new fact strings. The registry seed `apps/hearthp/data/registry.json`
is regenerated after the rescan. Nothing else on the site changes.

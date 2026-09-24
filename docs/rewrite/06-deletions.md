# The deletion ledger

Everything here is deleted in the rewrite. "Replaced by" names where the
behaviour lives afterwards, or says **nothing** when the behaviour ends. Line
counts are from commit `25318373`. The first commit of the rewrite branch
deletes the packages and folders in section 1 whole; the later sections
delete their items when the replacement lands, in the slice named in
`07-order-of-work.md`.

## 1. Deleted whole, in slice 0

| Path | Lines | Replaced by |
|---|---|---|
| `packages/platform/` | 17 362 | `apps/hearthp/src/*` and `apps/hearthp/host/*` |
| `packages/agent/` | 3 156 | `apps/hearthp/src/session/*` and `src/tools/*` |
| `packages/app-sdk/` | 890 | `packages/app/` |
| `apps/hearthp/` (the old CLI) | 1 121 | `apps/hearthp/` (the daemon and CLI) |
| `packages/contract/src/platform.ts`, `app.ts`, and the platform-only types in `control.ts` and `generation.ts` | ~1 900 | `manifest.ts`, `session.ts`, `events.ts`, `channel.ts`, `bridge.ts` |
| `bundled/` (`browser/` 1 429 lines, `schedules/` 1 764 lines, `registry.json`), the `bundled/*/ui` workspace member and its lockfile importer, the `bundled` lines in `eslint.config.js:14-15, 41, 53`, `.gitignore:50-52`, `.dockerignore:13`, `.design-sync/NOTES.md:26-27`, the `@hearthscale/schedules-ui` build in `release.yml:133-135`, `tools/release/package.mjs:33` and the desktop `dev` script, the `bundled` extraResources entry (`apps/desktop/package.json:75-81`), the `bundled` link in `tools/release/link-resources.mjs:30`, the `bundled/` rows in `CLAUDE.md` and `AGENTS.md` | — | Browser and Schedules as Marketplace packages in their own repositories (D9); the seed at `apps/hearthp/data/registry.json`, written by `tools/seed-registry.mjs` |
| `apps/landing/scripts/seed-demo.ts` | — | rewritten on the client in slice 8 |
| `packages/ui/src/shell-icons.tsx:172-179` (`RunGlyph`, `PauseGlyph`, `StopGlyph`, `PlayGlyph`), their exports in `index.ts:73-76`, their `.design-sync/config.json` rows and previews, and the `StopGlyph` sample in `previews/IconButton.tsx` | — | nothing: only the Schedules page used them; the Schedules repository draws its own |

Pure modules copied into the new tree with their comments audited, listed so
nobody rewrites them: `packages/agent/src/session/jsonl.ts`,
`packages/agent/src/session/seq.ts`, `packages/agent/src/tools/edit-match.ts`,
`packages/agent/src/walk.ts`, `packages/platform/src/review/judge.ts` (rule
table and self-check), `packages/platform/host/iroh-endpoint.cjs`,
`packages/platform/src/oauth.ts` (`safeFetch` and `assertPublicHost`, with
the listed gaps closed), `packages/platform/src/deny-read.ts`.
`packages/platform/src/model-table.ts` is not copied and has no replacement:
a card's size comes only from what its provider publishes (P28, O8).

## 2. Behaviours, fields and routes that end

### Contract and manifest

| Item | Where today | Reason |
|---|---|---|
| `contributes.partKinds`, `statusItems`, `immersive`, `panels[].kind`, `askKinds[].fields/choices/title`, `formats[].title/magic`, `dev.watch` and `dev`, `agent.description`, `homepage`, `tools[].grantable`, `sessions: 'one'` | `contract/src/app.ts:77-122, 338, 349, 365` | read by nothing (inventory) |
| `uses: addons`, `worker`, and `exec` in its unfenced meaning | `app.ts:134`; `apps.ts:1329-1332` | native code and unfenced children (P19); `exec` stays only as the sandboxed namespace |
| `uses: heartbeat`, `tools.file`, `tools.image`, `tools.shell`, `memory.session` | `app.ts:134` | checked by nothing; core tools are named in `agent.tools`; session memory is a root |
| `contributes.schedules`, `contributes.heartbeat`, `uses: scheduler`, `scheduler.all`, the host's `ctx.schedule` and `ctx.schedules`, the `schedule` grant and ask, `scheduler.ts` (522 lines) and its `croner` dependency, `schedules.json`, the `schedule.*` handlers, the timers-only-while-held rule | `app.ts:132-133`; `app-host.cjs:287-308`; `scheduler.ts`; `boot.ts:426-440`; `apps.ts:2134-2303` | the platform has no scheduler; the Schedules app owns them (D10) |
| `sandbox: 'own' \| 'core'` and `ownSandbox` | `app.ts:356-364`; `apps.ts:1600-1603` | a manifest fact must not change scrutiny |
| `disclosures.network`, `disclosures.pathsOutsideDataRoot` | `app.ts:54-56` | `environment.network` and `agent.roots` |
| Manifest inference slots, `ctx.inference.run`, the plan holding, target, repair, `apps.json.inference` | `app.ts:166-249`; `apps.ts:651-1100` | cards per kind (P5) |
| `publishes`, the `app` connector transport, `isPlugin` as "has `publishes`" | `app.ts:412-414`; `connectors.ts:340-365`; `apps.ts:1145-1181` | an app's tools are capabilities; one consent path; `isPlugin` is "no `contributes.main`" |
| `recommends` attaching connectors at enable; `apps.json.recommended`; `ENABLED_ON_RECOMMEND` | `apps.ts:161-163, 258-264, 1183-1207` | offered on the install confirm with a toggle each; no app is enabled without a card (D9, D11) |
| `projects.list` and `models.for` open to every app | `apps.ts:2332-2345`; `app-host.cjs:311-313` | a `sessions.create` grant covering the named app |
| `extends` and `ctx.extensions()` | `app.ts`; `apps.ts:2307`; `app-host.cjs:309` | nothing: a manifest never names another app; data for another app goes through its capability (D12) |
| `contributes.main.kind: 'core-session'` | `app.ts:89` | `'chat'` |
| `SandboxPolicy` | `contract/src/platform.ts:565-577` | never imported |
| `tool_result.spill`, `display` | `platform.ts:281` | never written; content is typed |
| `AskAnswer.grant` chosen by the answerer | `platform.ts` | the core computes the options |
| String tool results, `[type content omitted]`, the `{text, gate}` shape | `agent/src/types.ts:79`; `connectors.ts:820-830`; `app-host.cjs:374-383` | `Content[]` and `origins` |
| `ctx.tools.register` | `app-host.cjs:184`; `apps.ts:1728` | exported bodies checked against the manifest |
| `ctx.prompt.skills`, `ctx.agent(build)` | `app-host.cjs:174, 199` | manifest `agent.skills`, `agent.prompt`; `agent.layer` for dynamic text |
| `ctx.files.read`, `ctx.files.bytes` | `apps.ts:2069-2097` | `assets.get`, `fs.read` on mounts |
| `ctx.sessions.continue` | `apps.ts:2012` | `sessions.send` |
| `ctx.sandbox.provideProvider`, `record.sandboxProvider` | `app-host.cjs:275`; `apps.ts:1811` | written and never read |
| `consentedFacts` format for api 1 | `app.ts:681-` | `consentFacts` over the new fields |
| The `vision-cache` and `DescriptionEntry` by handle | `vision.ts:195-211` | `asset.described` |
| The Codex provider: `codex/index.ts` (757 lines), `codex/bridge.ts` (142), `codex/protocol.ts` (238), `host/codex-bridge.cjs` (93), the `codex` provider kind and its derived record, the `binPath` and `account` fields, the unattended-run refusal, the Providers page's Codex row, `codexBridgePath` in the desktop | `packages/platform/src/codex/*`; `host/codex-bridge.cjs`; `inference.ts:233-245, 424-433, 1537-1550`; `contract/src/control.ts:149`; `Providers.tsx:511-541`; `main/index.ts:110` | nothing: local models only; cloud models come later through the Server's endpoint (D14) |
| `tools[].minParams`, the 25% tool-definition budget, the `withheld` list on the harness view, the delegation depth-one and fan-out-four caps, Ash's "delegate only above 100B" rule | `contract/src/app.ts:76`; `harness.ts:14, 62-73`; `apps.ts:85-90, 1962-1970`; Ash's `app.json` | nothing: the app decides; only the window and the app's budget bound a session (D13) |
| `MarketConnectorEntry` without an artifact; `market.ts` importing `ConnectorConfig` from `platform.ts`; the db comment that a connector has no repository and no owner | `contract/src/market.ts:11, 140-155`; `packages/db/src/schema.ts:190-194` | connector entries with artifact fields; `ConnectorConfig` in `session.ts` (D11) |

### Routes

| Route | `server.ts` | Reason |
|---|---|---|
| `GET /v1/models`, `POST /v1/chat/completions`, `POST /v1/images/generations`, `GET/POST /control/renders/*` (the relay for token holders) | 536-548 | the per-app model API and jobs; no caller in the repo (inventory) |
| `POST /grant` open to any authenticated caller | 983 | the surface scope: only a surface adds a grant |
| `DELETE /reader/:ext` | 1634 | promote with `null` does it; no caller |
| `GET /session?updatedAfter=` | 594 | no caller |
| `GET /app/:id/inference`, `POST …/prepare`, `PUT …/target`, `POST …/repair` | 1459-1487 | slots end |
| `POST /session/:id/describe` | 725 | `POST /assets/:id/describe` |
| `GET /session/:id/file/:name` | 916 | `GET /assets/:id` |
| `POST /app/:id/root` | 1398 | `POST /sessions/:id/roots` as a surface act |
| `POST /app/:id/call` | 1904 | `POST /apps/:id/invoke` (private), `POST /capabilities/:app/:name/call` (offered), `POST /surfaces/commands/:id` (the executor's answer) |
| `/hello.catalogSeq`, `.index`, `.identity`, `.node` | 356-361 | read by nothing |
| `core` principal branches over HTTP | 737, 970, 2146 | unreachable |
| `/surface/pair*`, `DELETE /surface/:id`, `GET /surface` | 1073-1102 | `POST /surfaces` and `DELETE /surfaces/:id` in slice 1; pairing rebuilt with remote surfaces in slice 9 |
| `GET /artifacts/:id` and the artifact document's CSP | `server.ts` | nothing: no app publishes an artifact (O14) |

### Platform internals

| Item | Where today | Reason |
|---|---|---|
| The turn driver inside the HTTP server | `server.ts:2579-2890` | `session/turn.ts` |
| Today's loop rules: calls always one after the other, no retry on a transient engine error or an empty reply, an interrupt that leaves unstarted calls without a result, no identical-call guard | `packages/agent/src/loop.ts:106-219`; `server.ts:2819-2870` | the loop in `03-hearthp.md` (P36) |
| Today's prompt rules: turn and dynamic layers inside the system string on every call, the 1% skills index that drops every description at once, skill handles minted per load, the fixed image-fence string, ten descriptions of 512 tokens regardless of the card, every image resent every turn on a vision card | `packages/agent/src/prompt.ts:32-64`; `skills.ts:81`; `store.ts:701-768`; `vision.ts:21-25`; `apps.ts:1464-1491` | the stable prefix and the turn block (P37) |
| Today's tools' gaps: `read` without line numbers, no content search, `bash` without a default timeout, the spill labelled "Full output" past 400 KB, `find` literal-only and blind to dot-folders, `edit` answering only a count, `write` dropping a file's BOM and line ending | `files.ts:194, 232`; `shell.ts:24, 132, 162-168, 193`; `walk.ts:58, 83-90`; `edit-match.ts:214-220` | the core tools in `03-hearthp.md` (P39) |
| Today's compaction: the 70%/25% rule of the raw window, the 800 and 24 000 character cuts that drop the first request, attachments' handles, image descriptions, refusals and tool arguments, the fold that returns null when one entry is large, the check only at turn start, the swallowed fold error, the empty summary appended, the summary sent as the person's words, the client's own context estimate | `packages/agent/src/compaction.ts`; `server.ts:2671-2680, 2845-2869`; `store.ts:440-471`; `ChatView.tsx:515-530, 1010-1030` | the two-tier design in `03-hearthp.md` (P35) |
| One full-authority bearer token as the only identity | `server.ts:333-348` | scoped tokens |
| Realm calls tagged by URL path as `surface:local` | `apps/desktop/src/main/realms.ts:109-117, 208-225` | realm and view tokens |
| Realm guests with `sandbox: false` | `realms.ts:83` | the Chromium sandbox on every guest |
| Realms as `<webview>` guests admitted by `will-attach-webview` | `realms.ts:75, 88`; `AppMainView.tsx` | shell-owned `WebContentsView`s (slice 3); the browser panel keeps its `<webview>` |
| `runningAppCalls` without an owner check; call ids from `Math.random` | `apps.ts:1545, 2169-2177, 2347-2379` | owner-checked calls, ids from `crypto` |
| The `ask` handler placing cards into any session with app-written facts | `apps.ts:2022-2040` | app asks in their own style, no grant |
| The session-wide shared network allowlist; the one `origin.read` grant for every site; the level approving every violation at Auto and Full | `sandbox.ts:108-118`; `apps.ts:1610-1629, 2683-2690` | per-app policy; per-origin grants; violations refused at Auto and Full |
| The reviewer on the session's own card; reading every `user` entry as the user's words | `boot.ts:247-259`; `packages/platform/src/review/reviewer.ts:97-120` | utility card; `user` and `steer` origins only |
| Non-path grant subjects entering the fence flags | `apps.ts:1317-1326` | file grants only |
| `activationSession`, `registered[*].title`, `MODEL_TABLE[*].vision`, `StoredTokens.issuer`, `OpenLogin.principal/authorizationEndpoint`, `ServerOptions.scheduler`, `snapshotPart(force)` | `apps.ts:278, 1743`; `model-table.ts:15`; `oauth.ts:33, 47, 55`; `server.ts:190, 2700` | written and never read (inventory) |
| `removeWindowsSandbox`, `SessionLogStore.headerOf`, `PlatformHandle.pairSurface`, `endpointAddr`, `DiscoveryFile.endpointId` | `sandbox.ts:657`; `packages/agent/src/session/store.ts:627`; `boot.ts:44-45, 99-103, 524-531` | no caller |
| Per-session key-value stores | `apps.ts:1898-1913` | memory roots |
| State files loading as empty on a parse error | `grants.ts:18-24`; `surfaces.ts:14-20` | a parse error stops the boot with the path |
| The `.deleting` filter in the app watcher; the `systemRoots` filter under a never-true branch; the `startSweep` timer dropped; the `abort` listener leak in Codex; `EngineLink.pump` calling `onLost` after close; the unfreed tree-sitter trees; the race in `answer()` | `apps.ts:514`; `connectors.ts:425-433, 170-174`; `codex/index.ts:328`; `inference.ts:1837`; `review/judge.ts:595`; `consent.ts:136-148` | defects (inventory) |
| The device-grant stub that refuses any server offering a device endpoint | `oauth.ts:175-181, 225-227` | the device grant is written |
| The 500 MB floor written twice; the duplicated `isInside`/`isInsideAny`/`stripBom` | `boot.ts:176`, `server.ts:87`; `platform/src/paths.ts:31-45`, `apps.ts:2738` | one copy each |
| `LEVEL_WORDS` that do not match the control's words | `server.ts:97-103` | the label the person saw |
| The `--dev` flag named in errors and the README but parsed nowhere | `apps.ts:1258`; `server.ts:1682`; `apps/hearthp/README.md` | a real `--dev` on `serve` |
| The CLI's fallback to the dev root with the token `dev`; the CLI's own tool-cost estimate; `fsck`'s own tree-entry set; `pack` without `connectors/*` and `views/` | `cli.ts:56-74, 88-131, 337-376, 440`; `fsck.ts:34-42` | one discovery path; the daemon's costs; the shared set; `pack` covers connectors and views |
| The platform's asar rewrite for `apply-seccomp` | `sandbox.ts:57-67` | no asar around the daemon (P20) |
| The in-process `startPlatform` in the desktop and the dev runner `dev/serve.ts` | `apps/desktop/src/main/index.ts:104-122`; `packages/platform/dev/serve.ts` | the daemon is a process |
| `HEARTHSCALE_DATA_DIR`, `irohWorkerPath`, `bundledDir` in the desktop | `main/index.ts:111-112, 241` | unread or gone |
| The updater's tokenless `hello.running` read | `main/index.ts:797` | the token is sent |
| The desktop's copies of platform native dependencies (except the keyring); the `host`, `@number0` and `app.asar.unpacked/hearthp` extraResources; `asarUnpack` of platform natives | `apps/desktop/package.json:59-70, 82-96, 194-204` | ship under `hearthp/` |
| The CLI bundle carrying the whole platform and `tree-sitter-bash.wasm` | `apps/hearthp/build.mjs:25` | externals fixed |
| The `platform/host` link | `tools/release/link-resources.mjs:31` | the `hearthp/` link (slice 1) |
| The `prompt/` folder copied by `buildApp` that nothing reads | `apps/hearthp/src/cli.ts:95` | `agent.prompt` names files, so the folder is read |
| The api scan's rule that an archive must hold `backend.js` or `ui.js`; the scan's two-branch shape without connectors | `apps/api/src/market/scan.ts:152-213` | a manifest-only agent app is valid; a connector branch (D11) |
| Every place that names an app id: the comment that no app id is named while `browser` and `schedules` are | `apps.ts:258-263`; `boot.ts:544` | nothing: no app id is named in code (D9) |

### Stale comments (deleted with their files, listed so none is copied)

`contract/src/platform.ts:52-56, 74-76, 83-87`; `contract/src/app.ts:400-403`;
`consent.ts:1-5, 44-50`; `review/reviewer.ts:10-11, 17, 31`;
`sandbox.ts:13-15, 110-113, 167, 171, 177`; `deny-read.ts:3-5`; `grants.ts:3`;
`connectors.ts:6-9`; `oauth.ts:5-6, 168-169`; `iroh.ts:10-11, 219-224`;
`iroh-endpoint.cjs:10-22`; `pairing.ts:7-11`; `paths.ts:3`; `boot.ts:1-5`;
`server.ts:141-143, 313-314, 320, 1104-1105, 2346-2354, 2483-2485`;
`inference.ts:10-13, 737-740`; `vision.ts:176-177`; `codex/protocol.ts:8-12`;
`app-host.cjs:24, 376`; `packages/agent/src/compaction.ts:11-16`;
`packages/agent/src/session/store.ts:551-557`; `packages/agent/src/types.ts:116-123`;
`packages/agent/src/session/jsonl.ts:14-15`; the README file tables in
`platform` and `agent`; `apps/desktop/src/main/index.ts:47-50, 56, 779-780`;
`apps/desktop/README.md:36-38, 49-52`; `Shell.tsx:177, 433-434, 2208-2212`;
`ChatView.tsx:104, 513-516, 1761-1763, 2211-2212`; `EnableCard.tsx:71-73`;
`settings/pages/App.tsx:171`; `preload/index.ts:192-193`;
`packages/ui/src/shell-icons.tsx:255` ("Schedules" on `ClockGlyph`).

### Desktop and UI

| Item | Where today | Replaced by |
|---|---|---|
| `renderer/src/api.ts` and its local types | 680 lines | `@hearthscale/client` |
| Hand-copied `PermissionLevel`, `CHAT_ICON_NAMES`, `MarketListing` | `packages/ui/src/PermissionLevelControl.tsx:18`; `chat-icons.tsx:45`; `api.ts:420` | contract imports |
| `ScheduleDraft`/`SchedulePatch` | `app-sdk/src/index.ts:111-125` | nothing: the Schedules app owns its shapes (D10) |
| `UnknownPart`'s `PartRenderer`, `derivePartView`, the JSON dump for app entries, the `schedules.due` preview | `packages/ui/src/UnknownPart.tsx:60-87`; `.design-sync/previews/UnknownPart.tsx:34-37` | views and typed content |
| The transcript and composer inside `ChatView.tsx`; the `BROWSER` word table keyed on the `browser_` prefix | `apps/desktop/src/renderer/src/shell/ChatView.tsx:252-294` | `packages/ui` `<Chat>`; tool words from `tools[].title` |
| The browser driver's name check and its `callApp('browser', 'result', …)` answer | `browserDriver.tsx:329-340` | the executor of surface commands for any app, answering on `/surfaces/commands/:id` |
| The `schedule` ask card; the `schedule` grant filter; the scheduler and heartbeat words on the enable card; the update dialog's scheduled-turns sentence | `Shell.tsx:2324-2338`; `GrantGroups.tsx:7-8, 78`; `EnableCard.tsx:78-85, 124`; `updates.tsx:42` | nothing (D10) |
| `recommends` rendered as "attaches the X connector" | `EnableCard.tsx:93` | the install confirm's toggles (D11) |
| The Publishes section and publisher lookups on the App page; the "Published by an app" group; `ConnectorMark`'s plug mark; the `'publishes'` icon role | `settings/pages/App.tsx:1-4, 158-161, 339, 501-515`; `Connectors.tsx:118-139`; `ConnectorMark.tsx:4, 41-42`; `packages/ui/src/ui-icons.tsx:35` | nothing (D11) |
| "Ask Ash" as a fixed label; `main.kind` defaulting to `'core-session'`; a plugin's Help pointing at the connectors page; the orphaned `schedules` docs-map entry | `DocsView.tsx:182`; `Shell.tsx:1050`; `docs/targets.ts:47-56`; `docs/map.json:27-30` | "Ask" plus the selected app's name; no default; the apps page; deleted (D9) |
| `harnessUrl` naming | `env.d.ts:14`, `preload:88`, `api.ts:37` | `platformUrl` |
| The resync loop on a cursor ahead of the writer; the missing `after` on first connect | `api.ts:656-660` | the client package |
| `part` entries ignored on reload; the terminal history rewrite on `grant.changed`; the raw `terminal.bound` code shown | `ChatView.tsx:935`; `RightPanel.tsx:1937, 1873-1879` | fixed in their slices |
| The connector strip and table without version, size, licence and repository; the `transport.kind === 'app'` row | `packages/ui/src/market/MarketDetail.tsx:351-353, 390-401`; `facts.ts:39-42` | connector entries with a repository (D11) |

### Ash

| Item | Replaced by |
|---|---|
| Ash 0.3.x: its own `delegate` tool, the fence and artifact prompt text, root selection by label substring, `create_image` | a manifest with prompt files; core tools |
| `bundled/registry.json` seed with api-1 entries, the placeholder GitHub `clientId`, and the `artifacts` plugin on api 1 | `apps/hearthp/data/registry.json`, regenerated from the rescanned registry; the GitHub row waits on the app registration (backlog); the `artifacts` plugin delisted for good (O14) |

### Documentation

The twenty developer pages and the eleven app-side pages named in
`05-desktop-cli-docs.md`, section 3, are deleted or rewritten with their
screenshots; `docs-dates.mjs` reruns. The root `README.md` and
`apps/desktop/README.md` are rewritten.

### Scripts outside the repository

The `hs-verify` harnesses that start the old platform in-process or rely on
`bundled/` (`market/s2.mjs`, `market/s4.mjs`, `slice6/pairing-test.mjs`,
`slice7/*`, `slice8/*`, `slices/p8/s6*`, `cdp/ash-schedule.mjs`) stop working
at slice 0 and are not ported; `hearthscale serve --dev` and a local
catalogue at `apps/hearthp/data/` replace them where a slice needs a harness.

## 3. What is deliberately kept

So that no one deletes it by mistake: the whole of `apps/inference`; the
hearthd half of `packages/contract`; `market.ts` and its Marketplace shapes;
`packages/ui` except the items above; `apps/desktop` except the items above;
`apps/api` except the scan changes, the connector branch and the
`capabilities` and `recommendedAtFirstRun` fields; `apps/installer`;
`tools/release/*` except the staging halves named in
`05-desktop-cli-docs.md`; `tools/seed-registry.mjs` (repointed); the readers
mechanism (O9); the `.design-sync` vocabulary except the four glyphs; every
`hs-*` class in `packages/ui/CLASSES.md`; `Shell.tsx:955`'s `corePanels`
check on the word `browser`, which names a core panel, not an app; the
browser panel's `<webview>` and the desktop's `webviewTag` setting.

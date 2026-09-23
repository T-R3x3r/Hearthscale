# The deletion ledger

Everything here is deleted in the rewrite. "Replaced by" names where the
behaviour lives afterwards, or says **nothing** when the behaviour ends. Line
counts are from commit `25318373`. The first commit of the rewrite branch
deletes the packages in section 1 whole; the later sections delete their
items when the replacement lands, in the slice named in `07-order-of-work.md`.

## 1. Packages deleted whole

| Path | Lines | Replaced by |
|---|---|---|
| `packages/platform/` | 17 362 | `apps/hearthp/src/*` and `apps/hearthp/host/*` |
| `packages/agent/` | 3 156 | `apps/hearthp/src/session/*` and `src/tools/*` |
| `packages/app-sdk/` | 890 | `packages/app/` |
| `apps/hearthp/` (the old CLI) | 1 121 | `apps/hearthp/` (the daemon and CLI) |
| `packages/contract/src/platform.ts`, `app.ts`, and the platform-only types in `control.ts` and `generation.ts` | ~1 900 | `manifest.ts`, `session.ts`, `events.ts`, `channel.ts`, `bridge.ts` |
| `apps/landing/scripts/seed-demo.ts` | — | rewritten on the client in slice 8 |

Pure modules copied into the new tree with their comments audited, listed so
nobody rewrites them: `agent/src/session/jsonl.ts`, `agent/src/session/seq.ts`,
`agent/src/tools/edit-match.ts`, `agent/src/walk.ts`, `platform/src/review/judge.ts`
(rule table and self-check), `platform/host/iroh-endpoint.cjs`,
`platform/src/oauth.ts` (`safeFetch` and `assertPublicHost`, with the listed
gaps closed), `platform/src/deny-read.ts`. `platform/src/model-table.ts` is
not copied: its content becomes `bundled/model-table.json` (O8).

## 2. Behaviours, fields and routes that end

### Contract and manifest

| Item | Where today | Reason |
|---|---|---|
| `contributes.partKinds`, `statusItems`, `immersive`, `panels[].kind`, `askKinds[].fields/choices/title`, `formats[].title/magic`, `dev.watch` and `dev`, `agent.description`, `homepage`, `tools[].grantable`, `sessions: 'one'` | `contract/src/app.ts:77-122, 338, 349, 365` | read by nothing (inventory) |
| `uses: addons`, `worker`, and `exec` in its unfenced meaning | `app.ts:134`; `apps.ts:1329-1332` | native code and unfenced children (P19); `exec` stays only as the sandboxed namespace |
| `uses: heartbeat`, `tools.file`, `tools.image`, `tools.shell`, `memory.session` | `app.ts:134` | checked by nothing; core tools are named in `agent.tools`; session memory is a root |
| `sandbox: 'own' \| 'core'` and `ownSandbox` | `app.ts:356-364`; `apps.ts:1600-1603` | a manifest fact must not change scrutiny |
| `disclosures.network`, `disclosures.pathsOutsideDataRoot` | `app.ts:54-56` | `environment.network` and `agent.roots` |
| Manifest inference slots, `ctx.inference.run`, the plan holding, target, repair, `apps.json.inference` | `app.ts:166-249`; `apps.ts:651-1100` | cards per kind (P5) |
| `publishes` and the `app` connector transport | `app.ts`; `connectors.ts:340-365`; `apps.ts:1145-1181` | an app's tools are capabilities; one consent path |
| `contributes.main.kind: 'core-session'` | `app.ts:89` | `'chat'` |
| `contributes.schedules`, `contributes.heartbeat`, `uses: schedule`, `schedule.all`, the `schedule` grant and ask, `scheduler.ts`, `schedules.json`, the `/schedule*` routes and the timers-only-while-held rule | `app.ts`; `scheduler.ts` (522 lines); `boot.ts:426-440`; `apps.ts:2134-2303` | the platform has no scheduler; the Schedules app owns them (D10) |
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

### Routes

| Route | `server.ts` | Reason |
|---|---|---|
| `GET /v1/models`, `POST /v1/chat/completions`, `POST /v1/images/generations`, `GET/POST /control/renders/*` (the relay for token holders) | 536-548 | the per-app model API and jobs; no caller in the repo (inventory) |
| `POST /grant` open to any authenticated caller | 983 | `local` scope |
| `DELETE /reader/:ext` | 1634 | promote with `null` does it; no caller |
| `GET /session?updatedAfter=` | 594 | no caller |
| `GET /app/:id/inference`, `POST …/prepare`, `PUT …/target`, `POST …/repair` | 1459-1487 | slots end |
| `POST /session/:id/describe` | 725 | `POST /assets/:id/describe` |
| `GET /session/:id/file/:name` | 916 | `GET /assets/:id` |
| `POST /app/:id/root` | 1398 | `POST /sessions/:id/roots` as a `local` act |
| `POST /app/:id/call` | 1904 | `POST /apps/:id/invoke` (private) and `POST /capabilities/:app/:name/call` (offered) |
| `/hello.catalogSeq`, `.index`, `.identity`, `.node` | 356-361 | read by nothing |
| `core` principal branches over HTTP | 737, 970, 2146 | unreachable |
| `/surface/pair*`, `DELETE /surface/:id`, `GET /surface` | 1073-1102 | rebuilt with remote surfaces in slice 9 |

### Platform internals

| Item | Where today | Reason |
|---|---|---|
| The turn driver inside the HTTP server | `server.ts:2579-2890` | `session/turn.ts` |
| One full-authority bearer token as the only identity | `server.ts:333-348` | scoped tokens |
| Realm calls tagged by URL path as `surface:local` | `apps/desktop/src/main/realms.ts:109-117, 208-225` | realm and view tokens |
| Realm guests with `sandbox: false` | `realms.ts:83` | the Chromium sandbox on every guest |
| `runningAppCalls` without an owner check; call ids from `Math.random` | `apps.ts:1545, 2169-2177, 2347-2379` | owner-checked calls, ids from `crypto` |
| The `ask` handler placing cards into any session with app-written facts | `apps.ts:2022-2040` | app asks in their own style, no grant |
| The session-wide shared network allowlist; the one `origin.read` grant for every site; the level approving every violation at Auto and Full | `sandbox.ts:108-118`; `apps.ts:1610-1629, 2683-2690` | per-app policy; per-origin grants; violations refused at Auto and Full |
| The reviewer on the session's own card; reading every `user` entry as the user's words | `boot.ts:247-259`; `reviewer.ts:97-120` | utility card; `user` and `steer` origins only |
| Non-path grant subjects entering the fence flags | `apps.ts:1317-1326` | file grants only |
| `activationSession`, `registered[*].title`, `MODEL_TABLE[*].vision`, `StoredTokens.issuer`, `OpenLogin.principal/authorizationEndpoint`, `ServerOptions.scheduler`, `snapshotPart(force)` | `apps.ts:278, 1743`; `model-table.ts:15`; `oauth.ts:33, 47, 55`; `server.ts:190, 2700` | written and never read (inventory) |
| `removeWindowsSandbox`, `SessionLogStore.headerOf`, `PlatformHandle.pairSurface`, `endpointAddr`, `DiscoveryFile.endpointId` | `sandbox.ts:657`; `store.ts:627`; `boot.ts:44-45, 99-103, 524-531` | no caller |
| Per-session key-value stores | `apps.ts:1898-1913` | memory roots |
| State files loading as empty on a parse error | `grants.ts:18-24`; `scheduler.ts:185-205`; `surfaces.ts:14-20` | a parse error stops the boot with the path |
| The `.deleting` filter in the app watcher; the `systemRoots` filter under a never-true branch; the `startSweep` timer dropped; the `abort` listener leak in Codex; `EngineLink.pump` calling `onLost` after close; the unfreed tree-sitter trees; the `race in answer()` | `apps.ts:514`; `connectors.ts:425-433, 170-174`; `codex/index.ts:328`; `inference.ts:1837`; `judge.ts:595`; `consent.ts:136-148` | defects (inventory) |
| The device-grant stub that refuses any server offering a device endpoint | `oauth.ts:175-181, 225-227` | the device grant is written |
| The 500 MB floor written twice; the duplicated `isInside`/`isInsideAny`/`stripBom` | `boot.ts:176`, `server.ts:87`; `platform/src/paths.ts:31-45`, `apps.ts:2738` | one copy each |
| `LEVEL_WORDS` that do not match the control's words | `server.ts:97-103` | the label the person saw |
| The `--dev` flag named in errors and the README but parsed nowhere | `apps.ts:1258`; `server.ts:1682`; `apps/hearthp/README.md` | a real `--dev` on `serve` |
| The CLI's fallback to the dev root with the token `dev`; the CLI's own tool-cost estimate; `fsck`'s own tree-entry set | `cli.ts:56-74, 440`; `fsck.ts:34-42` | one discovery path; the daemon's costs; the shared set |
| The platform's asar rewrite for `apply-seccomp` | `sandbox.ts:57-67` | no asar around the daemon (P20) |
| The in-process `startPlatform` in the desktop and the dev runner `dev/serve.ts` | `apps/desktop/src/main/index.ts:104-122`; `packages/platform/dev/serve.ts` | the daemon is a process |
| `HEARTHSCALE_DATA_DIR`, `irohWorkerPath` in the desktop | `main/index.ts:111, 241` | unread |
| The updater's tokenless `hello.running` read | `main/index.ts:797` | the token is sent |
| The desktop's copies of platform native dependencies (except the keyring); the `@number0` extraResources; `asarUnpack` of platform natives | `apps/desktop/package.json:82-96, 194-204` | ship with `hearthp/` |
| The CLI bundle carrying the whole platform and `tree-sitter-bash.wasm` | `apps/hearthp/build.mjs:25` | externals fixed |
| The `prompt/` folder copied by `buildApp` that nothing reads | `apps/hearthp/src/cli.ts:95` | `agent.prompt` names files, so the folder is read |
| The comment saying no app id is named while `schedules` and `browser` are | `apps.ts:258-263`; `boot.ts:544` | the bundled ids are named once, in code, as such |

### Stale comments (deleted with their files, listed so none is copied)

`contract/src/platform.ts:52-56, 74-76, 83-87`; `consent.ts:1-5, 44-50`;
`reviewer.ts:10-11, 17, 31`; `sandbox.ts:13-15, 110-113, 167, 171, 177`;
`deny-read.ts:3-5`; `grants.ts:3`; `connectors.ts:6-9`; `oauth.ts:5-6, 168-169`;
`iroh.ts:10-11, 219-224`; `iroh-endpoint.cjs:10-22`; `pairing.ts:7-11`;
`paths.ts:3`; `boot.ts:1-5`; `server.ts:141-143, 313-314, 320, 1104-1105, 2346-2354, 2483-2485`;
`inference.ts:10-13, 737-740`; `vision.ts:176-177`; `protocol.ts:8-12`;
`app-host.cjs:24, 376`; `agent/src/compaction.ts:11-16`; `store.ts:551-557`;
`types.ts:116-123`; `jsonl.ts:14-15`; the README file tables in `platform` and
`agent`; `apps/desktop/src/main/index.ts:56`; `apps/desktop/README.md:37`;
`Shell.tsx:177`; `ChatView.tsx:104, 513-516, 1761-1763, 2211-2212`;
`preload/index.ts:192-193`.

### Desktop and UI

| Item | Where today | Replaced by |
|---|---|---|
| `renderer/src/api.ts` and its local types | 680 lines | `@hearthscale/client` |
| Hand-copied `PermissionLevel`, `CHAT_ICON_NAMES`, `MarketListing`, `ScheduleDraft`/`SchedulePatch` | `packages/ui/src/PermissionLevelControl.tsx:18`; `chat-icons.tsx:45`; `api.ts:420`; `app-sdk/src/index.ts:111-125` | contract imports |
| `UnknownPart`'s `PartRenderer`, `derivePartView`, the JSON dump for app entries | `packages/ui/src/UnknownPart.tsx:60-87` | views and typed content |
| The transcript and composer inside `ChatView.tsx` | `apps/desktop/src/renderer/src/shell/ChatView.tsx` | `packages/ui` `<Chat>` |
| `harnessUrl` naming | `env.d.ts:14`, `preload:88`, `api.ts:37` | `platformUrl` |
| The resync loop on a cursor ahead of the writer; the missing `after` on first connect | `api.ts:656-660` | the client package |
| `part` entries ignored on reload; the terminal history rewrite on `grant.changed`; the raw `terminal.bound` code shown | `ChatView.tsx:935`; `RightPanel.tsx:1937, 1873-1879` | fixed in their slices |

### Bundled apps and Ash

| Item | Replaced by |
|---|---|
| `bundled/browser` (1 429 lines), `bundled/schedules` (1 764 lines), the `bundled/` folder, its workspace members, `installBundledApps`, `ENABLED_ON_RECOMMEND`, the desktop's name check on `browser` for executor commands | Marketplace packages in their own repositories, rewritten on api 2; `executor: 'surface'` on tools; `recommends` on install confirms (D9) |
| Ash 0.3.x: `delegate` tool, fence and artifact prompt text, root selection by label substring, `create_image` | a manifest with prompt files; core tools |
| `bundled/registry.json` seed with api-1 entries and the placeholder GitHub `clientId` | `apps/hearthp/data/registry.json`, regenerated from the rescanned registry; the GitHub row waits on the app registration (backlog) |

### Documentation

The sixteen developer pages in `05-desktop-cli-docs.md`, section 3, are
deleted and replaced; `apps/landing/docs/last-updated.json` is regenerated.

## 3. What is deliberately kept

So that no one deletes it by mistake: the whole of `apps/inference`; the
hearthd half of `packages/contract`; `market.ts` and its Marketplace shapes;
`packages/ui` except the items above; `apps/desktop` except the items above;
`apps/api` except the scan's imports and the `capabilities` summary;
`apps/installer`; `tools/release/*` except the staging halves named in
`05-desktop-cli-docs.md`; the registry seed as a file (moved); the readers
mechanism (O9); the `.design-sync` vocabulary; every `hs-*` class in
`packages/ui/CLASSES.md`.

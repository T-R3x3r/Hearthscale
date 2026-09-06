# Digest: apps, plugins, connectors and the scheduler

Repository: `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`, branch `feat/greenfield`, read 2026-09-05 at commit `f7fbde2`. All paths below are relative to that root. Line numbers are from the files as read; they move with the next edit.

Canon read: `AGENTS.md`, `docs/archive/PLATFORM.md`, `docs/archive/DESKTOP.md`, `docs/SOMEDAY.md`. Code read: `packages/contract/src/{app,platform}.ts`, `packages/platform/src/{apps,connectors,scheduler,oauth,consent,boot,server,sandbox,secrets,grants,authority,trust,surfaces,host-rpc}.ts`, `packages/platform/host/app-host.cjs`, `packages/app-sdk/src/index.ts`, `packages/app-sdk/app.schema.json`, `bundled/{chat,browser}/{app.json,backend.js}`, `examples/coding-app/*`, `tools/create-hearthscale-app/index.mjs`, `apps/hearthp/src/cli.ts`, and the desktop settings surface under `apps/desktop/src/renderer/src/shell/settings/`.

---

## 1. Vocabulary: app, plugin, connector, schedule

**An app** is a folder under `<data>/apps/<id>/` with an `app.json` manifest. Canon (`PLATFORM.md` §1, line 37): "An app is a separate program inside Hearthscale — its own folder, its own sessions, its own tools, memory, skills, panels and, if it wants, its own sandbox".

**A plugin** is derived from the manifest, not declared. Canon (`PLATFORM.md` §7.11, lines 1498-1505, decided 2026-09-02):

> "A publisher with no agent and no main view is a plugin, not an app (decided 2026-09-02, `isPlugin` in `contract/src/app.ts`). An _app_ is something the user opens — it has an agent or a main view and appears in the sidebar. A _plugin_ only publishes a connector for other apps to bind; it has no window of its own, never appears in the sidebar, and lives in a separate **Plugins** section of settings. The browser is a plugin. An app that publishes a connector but is also interactive stays an app. The distinction is derived from the manifest, not a declared field."

Code: `packages/contract/src/app.ts:213-215`:

```ts
export function isPlugin(manifest: AppManifest): boolean {
  return Boolean(manifest.publishes) && !manifest.agent && !manifest.contributes?.main;
}
```

A plugin still runs as an app: same folder, same forked host (`app-host.cjs`), same `apps.json` consent record, same enable card. Only the settings section and the sidebar differ.

**A connector** is a named source of tools the runtime owns. Canon (`PLATFORM.md` §7.9, line 1395): "A connector is a named source of tools that the runtime owns. Most are MCP servers; a first-party app may publish one too." Three transports exist in `packages/contract/src/platform.ts:481-484`: `{ kind: 'stdio'; command; args? }`, `{ kind: 'http'; url }`, `{ kind: 'app'; app }`.

**A schedule** is a declaration on an App, never a noun of its own. Canon (`PLATFORM.md` §2, line 152): "A _slot_, a _reader_, a _schedule_, a _panel_ and a _status item_ are declarations on an App."

---

## 2. The app substrate: folder, manifest, install, enable, update, remove

### 2.1 Folder and manifest

Canon §7.1 (lines 887-897) fixes the names: `app.json` (required), `backend.js` (CommonJS, one file), `ui.js` (ESM), `ui.css`, `skills/<name>/SKILL.md`, `prompt/<layer>.md`, `assets/**`, `icon.svg`. "Fixed names, no configurable entry points; the presence of a file declares the half. `id` equals the folder name."

`AppManifest` (`contract/src/app.ts:128-172`): `id`, `name`, `version`, `api`, `disclosures { network[], pathsOutsideDataRoot[] }` (all required, validated at `app.ts:219-296`), then optional `agent`, `sessions: 'many' | 'one'`, `projects`, `tools[]`, `contributes`, `uses[]`, `recommends[]`, `formats[]`, `publishes { connector }`, `sandbox`, `models[]`, `providers[]`, `dev`.

Validator rules that matter for a store: `id` must match `^[a-z0-9][a-z0-9-]*$`; tool names `^[a-zA-Z0-9_-]{1,64}$`; a tool may not take a core tool name unless the app has no agent and publishes (`app.ts:246`); `publishes` requires at least one declared tool (`app.ts:289-293`); `projects` requires `sessions: 'many'`; `agent` requires `sessions`.

**Consented facts** (`app.ts:306-331`, `consentedFacts`): `uses:*`, `recommends:*`, `network:*`, `path:*`, `format:*`, `sandbox:own`, `publishes:<id>`, `schedule:<id>:<spec>`, `heartbeat:<every>`, and one line per tool with its `mutating`/`outbound`/`grantable` flags. The list is sorted and stored verbatim in `<data>/apps.json` (canon §7.2 says "a hash"; the code stores the strings, which is stricter and more useful).

### 2.2 Discovery and state

`AppSupervisor` (`packages/platform/src/apps.ts`):

- `init()` (169-185) reads `<data>/apps.json` into `PersistedState { [id]: { enabled: boolean; facts: string[] } }` (124-126), scans `<data>/apps`, and starts one recursive `fs.watch` (344-364). A folder is parsed only when its size and newest mtime hold still across two 300 ms windows (366-393).
- `scanOne()` (263-328): parses `app.json`, refuses a folder whose name differs from `manifest.id` (270-272), computes the `ui.js` sha256 (330-339). If the app is enabled and the new facts add anything, the app goes to `needs-review` and its host stops (285-299). A parse failure is recorded on a stub record with `error` so the settings row can show it (303-326).
- `catalog()` (395-409) answers `GET /app` with `AppCatalogEntry { manifest, state: 'found' | 'enabled' | 'needs-review' | 'quarantined', review?, ui, error? }`.

### 2.3 Install today

There is no install route. Canon §7.1 (lines 905-911): "**A folder that appears is found, not installed.** ... No principal writes into the apps folder or into any prompt or skill source; installation and `hearthscale dev` are the only writers."

Two writers exist:

1. **Bundled first-party apps.** `boot.ts:453-484` `installBundledApps(bundledDir, appsDir)`: for every folder in `bundled/`, compare `app.json.version` with the installed copy; on any difference, `rm -rf` the target and `cp -r` the source. It runs on every boot (`boot.ts:277-279`). The desktop passes `bundledAppsDir: join(import.meta.dirname, '..', '..', '..', '..', 'bundled')` (`apps/desktop/src/main/index.ts:67`) — a source-tree path. The chat app is auto-enabled once, when `apps.json` has no `chat` key (`boot.ts:283-288`).
2. **Dev-link.** `POST /app/dev { path }` (`server.ts:1098-1117`) is refused unless the daemon started with `dev: true`; it raises an `app.dev` ask naming the resolved path; `apps.devLink()` (544-569) registers the folder in place, already enabled, exempt from quarantine (651). `hearthscale dev` (`apps/hearthp/src/cli.ts:119-189`) bundles `backend.ts`/`ui.tsx` with esbuild into `%TEMP%/hearthscale-build-<hash>` and answers its own ask (193-210).

`hearthscale pack` (`cli.ts:212-239`) writes `<name>-dist/` beside the project with `sha256.json` (one hash per file) and prints the `require()` import list. Nothing consumes `sha256.json`. `create-hearthscale-app` (`tools/create-hearthscale-app/index.mjs`) writes the smallest app: one tool `greet`, one panel, `"$schema": "https://hearthscale.com/app.schema.json"` (line 25).

### 2.4 Enable, disable, revoke, remove

- `enable(id)` (`apps.ts:480-496`): stores `{ enabled: true, facts }`, mints one `fs.read` grant per `disclosures.pathsOutsideDataRoot` entry (498-516, label `read <path> (disclosed on the enable card)`), creates `~/Hearthscale/<App name>/` when `projects: true` (194-197), appends `app.enabled` to `authority.jsonl`, emits `app/enabled`. Route: `POST /app/:id/enable` (`server.ts:1028`). Accepting a review is the same call.
- `disable(id)` (518-527) stops the host; the route aborts running turns first with `stopAs: 'app-disabled'` (`server.ts:1038-1055`).
- `revoke(id)` (531-542) drops every Grant of the app; comment at 529-530: "A connector the user attached is a setting and survives." Route `POST /app/:id/revoke`. This matches `DESKTOP.md` D11 ("revoking its permissions leaves its attachments alone") and contradicts `PLATFORM.md` §6.3 line 774 and D18, which say revoke drops connector bindings too. D11 is the later decision and the code follows it.
- **Remove** has no route. The user deletes the folder; the watcher removes the record and emits `app/changed`; the bus subscriber in `boot.ts:369-381` then calls `scheduler.forget(app)` and `syncPublished(app)` (which removes an app-backed connector). What stays — consent record, grants, attachments, skip entry, `app-data/<id>`, sessions — is reported by `GET /app/leftover` (`server.ts:984-1005`, shape `AppLeftover` at `contract/src/app.ts:177-190`) and deleted by `DELETE /app/leftover/:id` (1007-1024 → `apps.removeLeftover`, 427-447). The desktop surfaces this in `settings/pages/Permissions.tsx:160-218`. The sidebar "Remove app" item is not wired (no match for "Remove app" in `Shell.tsx`).

### 2.5 The host and what a backend can do

`ensureHost()` (`apps.ts:592-693`) forks `host/app-host.cjs` with `--permission --allow-fs-read=<hostPath,appDir,dataDir,each granted root> --allow-fs-write=<dataDir>` plus `--allow-child-process` / `--allow-addons` / `--allow-worker` when `uses` names `exec` / `addons` / `worker` (606-616); env is `HEARTHSCALE_APP_ID` plus `PATH, HOME, USERPROFILE, SYSTEMROOT, SystemRoot, TEMP, TMP` (618-621). Three exits in five minutes quarantine the app (60-62, 644-657). `activate` has a 5 s deadline (64).

`app-host.cjs` serves `require('@hearthscale/app')` from a require-cache shim (103-115) and builds `ctx` from the `capabilities` list (175-338): `tools.file/shell/image` behind `tools.file`/`exec`/`tools.image`; `roots` behind `roots`; `sessions` behind `sessions` (list/open/append/on*; no `spawn`, `continue`, `wait`, `context` — those exist only as SDK types, `app-sdk/src/index.ts:159-170`); `secrets`, `notify`, `schedule`, `readers`, `sandbox` behind their capability names. `ctx.connectors` is `{ tools(), onChange(fn) }` (232-235); the SDK type at `index.ts:178-182` matches. `ctx.models` is in the SDK type (190-194) but is not built by the host — dead type.

Core-side handlers are `serviceHandlers()` (`apps.ts:888-1323`). Tool registration (`tools.register`, 930-952) refuses a name the manifest did not declare and always takes `mutating`/`outbound` from the manifest, never from the registration.

---

## 3. Connectors

### 3.1 Files and shapes

`ConnectorSupervisor` (`packages/platform/src/connectors.ts`) owns two files:

- `<data>/connectors.json`: `Record<id, Omit<ConnectorConfig, 'id'>>`. App-backed entries are **not** persisted (`saveRegistry`, 280-291, comment 283-286: derived state re-registered from the manifest on every scan).
- `<data>/connector-grants.json`: `GrantsFile { bindings: ConnectorBinding[]; pins: Record<connector, Record<toolName, sha256(description)>> }` (67-71).

`ConnectorConfig` (`platform.ts:476-495`): `id`, `transport`, `enabled`, `timeouts? { connectMs, callMs }`, `envSecrets? Record<envVar, keychainRef>` (ref must start `connector:<id>/`, enforced at `connectors.ts:231-235`), `endpoints?` (hosts the fence allows), `clientId?` (pre-registered OAuth client).

`ConnectorInfo` (`platform.ts:507-517`, built at `connectors.ts:191-211`): `config`, `state`, `error?`, `tools: { name, description, pinned }[]`, `tokenCost` (chars/4 of pinned definitions, 214-225), `bindings: { app, connector, disabled? }[]`.

States (`platform.ts:470-471`): `disabled | connecting | connected | needs_auth | needs_client_registration | failed`, published as the transient `connector/status` event. Canon §8 line 1524.

### 3.2 Install (stdio and http)

`POST /connector { config, secrets? }` (`server.ts:759-787`): validates a kebab-case id and a transport that is either `stdio` with a non-empty `command` or `http` with an `http(s)://` URL (770-776). `kind: 'app'` is refused here — it is derived, never installed. `upsert()` (`connectors.ts:230-258`) writes secret values to the keychain under the `connector:<id>/...` reference, saves the registry, creates `<data>/connectors/<id>/`, appends `connector.installed` to the authority log, and connects.

The desktop's install form (`settings/pages/Connectors.tsx:304-370`): fields `id`, kind select (`command (stdio)` / `url (http)`), one command line split on whitespace into `command` + `args` (73-75), one optional secret env var with a masked value that becomes `envSecrets: { VAR: 'connector:<id>/VAR' }` (77-86). The form exposes no `endpoints`, `timeouts` or `clientId`.

Connection (`connect()`, 307-379): MCP `Client` from `@modelcontextprotocol/sdk` (^1.30.0), connect timeout 30 s (54), call timeout 120 s (55). A `UnauthorizedError` or HTTP 401 sets `needs_auth` (368-371). A connector that never connected gets three tries at 2 s (48-52); one that dropped gets exponential backoff 1 s to 60 s, ten tries, then `failed` with a Reconnect button (44-46, 449-473).

stdio transport (`buildTransport`, 384-439): env is `getDefaultEnvironment()` plus `HEARTHSCALE_CONNECTOR_DIR=<data>/connectors/<id>` plus each resolved `envSecrets` value; `cwd` is that folder; `stderr: 'ignore'` (429, 437). The SDK spawns through `cross-spawn` with `shell: false` (`node_modules/.pnpm/@modelcontextprotocol+sdk.../client/stdio.js:1,65-73`), so `npx` resolves to `npx.cmd` on Windows when npm is on PATH.

http transport (443-446): `StreamableHTTPClientTransport` with `Authorization: Bearer <oauth token>` when a token exists. **No other credential path exists for http** — no header from `envSecrets`, no static token.

### 3.3 Authentication (`oauth.ts`)

Canon §8 lines 1563-1577 describes the relay; the code follows it:

- `startLogin(config, redirectUri, principal)` (136-202): http only; `redirectUri` must be `http://127.0.0.1:<port>` or `http://localhost:<port>` (144-150); `discover()` (265-307) runs RFC 9728 protected-resource metadata, then RFC 8414, then OIDC discovery; client identity ladder is `config.clientId` → RFC 7591 dynamic registration (`registerClient`, 310-329, public PKCE client) → throw `needs_client_registration` (162), which the route maps to state `needs_client_registration` and HTTP 409 (`server.ts:814-817`). A `connector.login` ask names connector, issuer and port (164-169) before any URL is issued. PKCE S256, `state`, `resource` (RFC 8707) are set; the login is single-use with a 10 min TTL (19, 185).
- `finishLogin(loginId, { code, state, iss })` (206-253) validates `state` and `iss`, redeems with the verifier that never left the daemon, stores `StoredTokens` (26-37) as JSON in the keychain under `connector:<id>/oauth` (`tokenAccount`, 22-24), and calls `onAuthorized` → `reconnect`.
- `accessToken()` (69-88) refreshes past half-life; `startSweep()` (92-98) runs every 5 min over http connectors.
- `safeFetch()` (339-358) re-checks the host on every redirect; `assertPublicHost()` (374-390) refuses loopback, RFC 1918, link-local, CGNAT and unique-local. Loopback is allowed only when the connector URL itself is loopback (155).

Two surfaces host the loopback listener: the desktop main process (`apps/desktop/src/main/index.ts:387-441`, IPC `hs:connector-login`, 10 min browser deadline, `shell.openExternal`) and the CLI `hearthscale connector login <id>` (`cli.ts:304-364`), which also answers the login ask from the terminal.

The hosted client-ID metadata document is not deployed (canon §8 lines 1578-1584: "Until the document is deployed (2026-09-02), the identity ladder runs pre-registered `clientId` → dynamic registration → `needs_client_registration`").

Secrets: `KeychainSecretStore` (`secrets.ts:16-42`) uses `@napi-rs/keyring` with service name `` `hearthscale-platform (${dataRoot})` ``. Namespaces: `connector:<id>/<env>`, `connector:<id>/oauth`, `app:<id>/<name>` (`apps.ts:1229,1233`), `token`, `iroh-secret`.

### 3.4 Attachment (D11) and how tools reach an agent

Canon `DESKTOP.md` D11 replaced slots: "A connector attaches to an app; there are no slots... The user attaches an installed connector to an app from the app's settings page — that click is the consent, so there is no bind card... An attachment contributes every pinned tool of its connector, named `<connector>_<tool>`; a disabled one contributes none."

Routes (`server.ts:859-893`): `PUT /connector/attach/:app/:connector`, `DELETE ...`, `PATCH ... { disabled }`. Writers: `setAttached()` (635-653), `setBindingDisabled()` (660-673), `detachApp()` (676-688); each appends to the authority log and emits `grant/changed`. Every change also calls `apps.noticeConnectorChanged()` (`apps.ts:878-884`), which fires the host's `ctx.connectors.onChange` hooks.

Tool composition: `apps.agent()` appends `this.options.connectors.toolsFor(id)` unconditionally (`apps.ts:765`). `toolsFor()` (692-705) walks the app's enabled bindings and emits one `Tool` per pinned tool, named `` `${connector}_${t.name}` `` (`toolDefinition`, 756-762), `origin: 'connector'`, `mutating: !t.readOnly`, `outbound: true` (713-714). The call path (`wrapTool`, 707-753) dispatches app-backed connectors to `appBacked.execute` (717-722) and MCP connectors to `client.callTool` with progress and the run's abort signal (726-735); results over 50,000 chars spill to the session's `files/` (59, 743-749); non-text content becomes `[<type> content omitted]` (740).

**Pins and the pending card** (`adoptPins`, 564-587): the first sight of a connector's tools pins them all ("the install was the card", 577-580); a later new name or changed description enters pending and reaches no agent until a `connector.tools` ask (`raisePendingCard`, 590-606, principal `core`, no session) is accepted, in bulk. A pin for a tool the server stopped listing is dropped (568-574). Descriptions are clamped to 400 chars (63).

**Consent at call time** (`consent.ts:153-233`, `gateFor`): line 170 `if (tool.origin === 'connector') return { run: true, by: 'grant' };` — an attached connector's tool runs silently and writes a `consent` entry with `by: 'grant'`. Only the deny-read path check and an own-sandbox app bypass this. The bundled `chat` app calls `a.tools.connectors()` (`bundled/chat/backend.js:50`), but the flag it sets (`agentSpec.connectors`, `app-host.cjs:156-158`) is never read by the core.

**Budget** (`server.ts:1956-1990`): `TOOL_BUDGET_FRACTION = 0.25` of the model's context; at the 16,384-token chat model that is 4,096 tokens for every definition. Over budget, the turn is refused (1648-1651) with a message that names per-connector counts and says "Narrow with a.tools.connector(slot, { include, max })" — a method that does not exist in `app-host.cjs` (`makeBuilder`, 139-171) or the SDK (`AgentBuilder`, `index.ts:103-119`).

### 3.5 An app publishes a connector (the browser)

Canon §7.11 lines 1493-1497 (decided 2026-09-02): "**The `browser` connector is app-backed**: a third connector transport `{ kind: 'app', app }` beside `stdio` and `http`. The providing app's enablement is the connector's lifecycle, tool calls ride the existing app-host channel, and the slot, bind card, per-connector grants and tool pinning apply unchanged. No MCP process, no new auth path."

How it works, end to end:

1. Manifest: `bundled/browser/app.json` declares `"publishes": { "connector": "browser" }` (line 11), one ask kind `handoff` (13), no `agent`, no `contributes.main`, and 19 tools (15-168): `navigate, search, show, go_back, state, click, input, send_keys, scroll, find_text, search_page, find_elements, dropdown_options, select_dropdown, extract, evaluate, wait, screenshot, close`; all `outbound: true` except `show`; `click, input, send_keys, select_dropdown` are `mutating: true`; every tool has `timeoutMs: 630000`. `disclosures` are empty. It is therefore a plugin.
2. Sync: `boot.ts:332-362` `syncPublished(appId)` upserts `{ id: publishes.connector, transport: { kind: 'app', app }, enabled: true }` when the app is enabled, disconnects it when disabled, removes it when the folder is gone, and refuses (log only) when the id is already taken by another connector. It runs for every catalog entry at boot (363-366) and on `app/enabled|disabled|changed` (369-381).
3. Connect: `connectors.ts:319-344` — connecting an app-backed connector is `appBacked.tools(app)` → `apps.publishedTools()` (`apps.ts:1547-1560`), which starts the host and returns the manifest's declared tools with the parameter schemas the backend registered; then `adoptPins`.
4. Call: `wrapTool` → `apps.executePublished(app, name, args, run, caller)` (1566-1599): `tool.execute` over the host RPC with `{ name, callId, args, sessionId: run.sessionId }`; a result `{ text, gate: { origin, authenticated } }` (`app-host.cjs:387-392`) makes the core run `gateOrigin(caller, origin, run)` (1604-1636): the first authenticated read of an origin raises one `origin.read` ask in the caller's session and records a durable grant labelled `` `${caller} may read ${origin} signed in` ``.
5. The browser backend (`bundled/browser/backend.js`) never touches a page: each tool emits one command on the event stream, the client that owns the tab runs it, and the answer returns through `ctx.call` (817-818) over `POST /app/browser/call`. A challenge page raises the `handoff` ask (853-854).

The chat app names the browser in `recommends: ["browser"]` (`bundled/chat/app.json:35-37`), which the per-app page prints as a hint (`App.tsx:254-256`).

### 3.6 The Windows sandbox and stdio servers

Canon §8 lines 1533-1543: "**On Windows the fence does not apply to connectors** (decided 2026-09-02): the sandbox account cannot execute a command binary outside its working tree, so a `node`/`npx` server never starts under it — the same limit §9 documents. There a connector runs as an ordinary child process with the user's permissions, isolated by process and by the consent gate (every connector tool is outbound, so it asks unless the skip is set), matching what Claude Code ships by default; the trusted core stays outside any sandbox regardless. macOS and Linux grant reads by path without that limit, so the fence holds there."

§9 lines 1682-1691 gives the mechanism: "srt-win grants ancestor traverse only for the working tree, not for arbitrary `allowRead` paths, so a spawned `node`/`npx` server never starts under it, even from `Program Files`."

Code: `sandbox.ts:170-172` `canFenceConnectors(): boolean { return process.platform !== 'win32' && this.enforced(); }`; `connectors.ts:401-431` wraps the command with `sandbox.wrapConnector()` (`sandbox.ts:313-334`: write only its own folder, read its folder plus the command's own directories, network only its `endpoints`) when that is true, else spawns plainly (432-438). Memory note `pressure-test-findings` records the diagnosis and the fix commit `2c77219`; `94d1068` added the fail-fast first connect. Two facts follow: the macOS and Linux sandbox providers "report `none` and are unbuilt" (`PLATFORM.md` §13 Build status, line 1955), so today **no platform fences a connector process**; and the canon sentence "so it asks unless the skip is set" is not what `consent.ts:170` does after D11 (see Findings).

---

## 4. The scheduler and heartbeat

### 4.1 Canon

§7.2 line 937: `contributes.schedules`: "`{ id, spec, timezone?, prompt, session?: 'new' | 'named', catchUp?: 'skip' | 'once' }[]` — Standing rhythms disclosed at enable; the core owns the timer; `timezone` defaults to the platform machine's zone and is written onto the schedule record at creation, so every schedule carries one". Line 938: `contributes.heartbeat`: "`{ every, prompt }` — One recurring prompt per session of this app, idle-only, missed ticks coalesced".

§7.3 lines 1070-1077: "**`schedule.create` may create a trigger mid-turn**: the first creation by an app raises one card ("may this app schedule its own reminders"), recorded as a grant; after that the app creates, retimes and removes its own triggers. Declared and created schedules appear in the same settings list, where the user lists and revokes but never authors. The core owns the timer and the durable record with `lastFiredAt`, so a lazily started app's trigger fires without the host running first. Every schedule carries a time zone; after a long sleep, `catchUp` decides once and never replays a backlog."

§7.9 line 1373: "Scheduler and heartbeat | core, opt-in | declared in the manifest, created at runtime under a grant; the core owns the timer". §8 line 1585: "**The scheduler checks connector health before it fires**: a trigger whose required slot is `needs_auth` is deferred, written as one `app` entry and raised as one notification, never retried in a loop." §7.8 line 1348: "**An app never rigs a runtime capability up out of its Node access** — no private timer instead of a schedule". §17 line 2329: "**The scheduler's dynamic half is dropped.** Reversed: an app creates its own triggers under a grant." `SOMEDAY.md` line 46: file watchers and webhooks are "the same trigger shape with a different source".

### 4.2 Code

`Scheduler` (`packages/platform/src/scheduler.ts`, `croner` ^10):

- `ScheduleSpec` (17-39): `id` (`<app>:<local id>`), `app`, `spec` (cron, or `@every <ms>` for a heartbeat), `timezone?`, `prompt`, `session: 'new' | 'named'`, `catchUp: 'skip' | 'once'`, `heartbeat?`, `lastFiredAt?`, `namedSession?`, `declared?`, `enabled?`.
- Two populations: `declared` (a `Map`, rebuilt from each enabled manifest by `applyManifest`, 77-114; never saved) and `created` (an array persisted to `<data>/schedules.json`, 65-72, 215-217).
- `applyManifest` folds `contributes.schedules` and turns `contributes.heartbeat.every` (`30m`, `2h`, `90s`, `everyToMs` 50-55) into `spec: '@every <ms>'`, `session: 'named'`, `catchUp: 'skip'`.
- `create/set/remove` (118-144) act only on `created`; `set` on an id that is not in `created` returns silently (133).
- `reschedule` (163-198) stops everything and rebuilds: `@every` → `setInterval`; cron → `new Cron(spec, { timezone, protect: true })`. `catchUp: 'once'` fires at once when `cron.nextRun(lastFiredAt) <= now` (188-191).
- `fire` (200-213) stamps `lastFiredAt`, calls `options.fire(spec)`, stores the returned session id for `named`, and saves **only when `!spec.declared`** (212).

Wiring (`boot.ts:239-243`): `fire: (spec) => serverRef?.runScheduled(spec)`. `runScheduled` (`server.ts:1890-1932`): `apps.agent(spec.app)` (null → return, so a plugin or a disabled app never fires); refuse below the 500 MB floor; reuse `namedSession` when it still exists, else `store.create(app)`; return early if that session has an active turn (idle-only); append a `user` entry with `origin: 'heartbeat' | 'scheduler'` and `by: { kind: 'core' }`; run the turn; emit `notify { title: <app name>, body: 'A scheduled run finished.', sessionId }`.

Who may create:

1. **The manifest**, consented at enable (`consentedFacts` lines `schedule:<id>:<spec>` and `heartbeat:<every>`). The enable card prints "Runs on a schedule: <spec>" (`App.tsx:432`).
2. **The app at runtime**, through `ctx.schedule.create/set/remove` (`app-host.cjs:318-324`), which needs `uses: ['scheduler']` and, on the first `create`, a `schedule` grant: `apps.ts:1250-1285` raises `broker.ask('schedule', principal, { tool: 'schedule', argumentsText: '<id> may schedule its own reminders' })` with **no session id** (renders as a global card), records `Grant { capability: 'schedule', subject: <app id> }`, then forwards with `catchUp: 'skip'` forced (1281) and `timezone` passed through possibly undefined.
3. **Nobody else.** The only route is `GET /schedule` (`server.ts:1068`). No surface can create, disable or remove a trigger. The Schedules page (`settings/pages/Schedules.tsx`) and the per-app section (`App.tsx:348-364`) are read-only. Revoking the `schedule` grant in Permissions removes the grant but not the triggers in `schedules.json`, which keep firing.

No shipped app declares a schedule or uses `scheduler`: `bundled/chat/app.json` `uses` is `tools.file, tools.image, exec, roots`. The capability was verified with test manifests (memory `slice7-complete`) and is otherwise unused.

---

## 5. How the desktop lists apps, plugins, connectors and schedules

- **Sidebar (chat mode).** `Shell.tsx:350-363` draws only `a.state === 'enabled' && a.manifest.contributes?.main`; so a plugin never appears. Logo: the brand `Mark` for `chat`, `PlugGlyph` for every other app. The sidebar foot holds a `MarketGlyph` button titled "Plugin Marketplace (coming soon)" (`Sidebar.tsx:494-508`, wide form at 996-1004) with no handler.
- **Settings nav.** `settings/SettingsNav.tsx:33-34` splits the catalog with `isPlugin` into an **Apps** section and a **Plugins** section (145-174); fixed pages from `corePages.tsx:9-17`: General, Appearance, Keybindings, Providers, Connectors, Permissions, Schedules. Icons: `UiIcon name="plugin"` vs `"app"` (22-29).
- **Per-app page** (`settings/pages/App.tsx`): header, Information (`Kind: Plugin | App`, version, state chip, sandbox, the "Agreed to" lines from `disclosureLines()` 405-439), Permissions (skip toggle, `GrantGroups`, revoke button), **Connectors** (apps only, 227-307: an "Attach a connector" `SettingsSelect` listing installed connectors with pinned-tool counts; one row per attachment with Detach and an on/off switch; the `recommends` hint), **Publishes** (plugins only, 309-346: connector id, state, "Attached to", pinned tools), Schedules (348-364), Archive and Sessions (apps only), Disable. Connectors are polled every 2 s (82).
- **Connectors page** (`settings/pages/Connectors.tsx`): two groups, "Installed by you" (`transport.kind !== 'app'`) and "Published by an app" (116-119); a row shows id, pinned count, "used by <app names>", state; the detail page shows transport, `Runs`/`URL`, tools with token cost, "Used by", pending tools, and Manage: Connect/Reconnect, Review new tools (a reconnect), Sign in (http + `needs_auth`, via `window.hearthscale.connectorLogin`, 197-208), Log out, Disconnect, Remove. The install form is described in §3.2.
- **Schedules page**: one row per `ScheduleRow` (`api.ts:113-124`): app (with "(heartbeat)"), prompt, last run, spec (`describeSpec` turns `@every` into "every 30m").
- **Permissions**: `GrantGroups.tsx:80` homes `reader` and `schedule` grants elsewhere and puts `connector`, `sessions.spawn`, `panel.place` in an "Other" list (173) — canon D12 calls its presence "a bug signal, not a fallback".

`GET /hello` (`server.ts:247-262`) carries no `apps` or `connectors` array; the desktop fetches `GET /app` and `GET /connector` separately and polls the latter.

---

## 6. What schedules-as-a-bundled-plugin would take

Today no user-facing path creates a schedule: chat has no `scheduler` capability and no tool, and no route authors one. Two shapes fit the canon.

**Shape A — the simplest (rule 11): chat gets `uses: ['scheduler']` and its own `schedule_*` tools.** Cost: three manifest tool lines (`mutating: true`, `outbound: false`), three `ctx.tools.register` bodies calling `ctx.schedule.*`, and the first-use `schedule` card the core already raises. No core change. Weakness: every other app that wants schedules repeats the same tools, which is exactly the "two apps would otherwise invent it" test of §7.9 — but the core already owns the timer, so what would be duplicated is only the tool wrapper.

**Shape B — a bundled `scheduler` plugin publishing a `scheduler` connector** with tools such as `create`, `list`, `set`, `remove` (reaching a consumer as `scheduler_create` and so on). Consumers attach it like the browser. What is missing in the core for this to work:

1. **The caller's identity must reach the published tool body.** `executePublished()` knows `caller` (`apps.ts:1571`) but sends the host only `{ name, callId, args, sessionId }` (1588). The scheduler plugin would call `ctx.schedule.create`, which creates triggers under the **plugin's** app id (`scheduler.create(id, ...)`, 1275), and `runScheduled` would then look up `apps.agent('scheduler')`, find no agent, and return (1898-1899). The trigger would never fire a turn. Required: the core resolves the target app from the running published call (`runningAppCalls.get(callId)` plus the caller recorded at `executePublished`) and creates the trigger under the caller's principal — never from a parameter the plugin could set (rule 4, §7.8 "no grant widening").
2. **The `schedule` grant must belong to the consumer.** Code checks `grants.covers(principal, 'schedule', id)` with the calling host's principal (1260). For Shape B the check and the card must name the consuming app and render in `run.sessionId`.
3. **Targeting a session.** The consumer will want "remind me in this conversation"; `session: 'new' | 'named'` cannot name an existing session (`namedSession` is set on first fire only, `scheduler.ts:206`). A `session: { id }` form is a contract addition (optional field, so not a break).
4. **User-visible authoring surface.** Canon says the user "lists and revokes but never authors" (§7.3). A tool the model calls is authoring by the app on the user's request, which fits; but revoke does not exist (§4.2 point 3), so a plugin that lets the model create triggers needs the missing `DELETE`/`PATCH` route and its settings rows first.
5. **Prompt safety.** A scheduled `prompt` is model-authored text that becomes a future `user` entry. The memory-safety rules of §7.3 (lines 1134-1140: "the card shows the exact text ... the store is append-only and capped with a refusal rather than a silent drop") apply and are not implemented for schedules: no cap on count, no card showing the prompt when the grant already covers the app.
6. **Connector health before fire** (§8 line 1585) is unimplemented — the scheduled turn would fail with `connector.unavailable` mid-turn instead of deferring with an `app` entry and a notification.

Both shapes keep the timer, the record and the fire path in the core, as canon requires. Shape B adds one core change (caller-scoped scheduling through a published tool) that also unlocks any future "capability as a plugin" pattern (the account-wide memory app in §7.3 has the same shape: a first-party app publishing a connector, grant-gated).

---

## 7. Findings

### 7.1 Marketplace substrate: gaps

1. **No install, download, verify or update path for third-party apps.** Installation is a folder copy by hand or `hearthscale dev`. `hearthscale pack` writes `sha256.json` (`cli.ts:229`) but nothing reads it; there is no signature, no code scan, no registry client. `installBundledApps` (`boot.ts:453-484`) is the only updater and only for `bundled/*`; it also downgrades on any version difference.
2. **The `api` major is not enforced at load.** Canon §7.5 (1236-1238): "The runtime refuses any other major at load and the slots show one of two cards". `apps.ts` never compares `manifest.api` with `options.api` (only uses it at 312 and 666). The `api.mismatch` error of §7.7 has no producer.
3. **`hearthscale doctor` does not fail non-SDK imports.** Canon §7.5 line 1250: "`hearthscale doctor` fails an app whose bundle imports anything but `@hearthscale/app` and Node core." `pack` prints the import list (`cli.ts:230-237`); `doctor` (241-293) prints states and budgets only.
4. **`app.schema.json` is stale and unhosted.** Top-level properties are `id, name, version, api, description, author, homepage, icon, license, disclosures, agent, tools, contributes, uses, connectors, formats, sandbox, models, providers, dev` — it still has `connectors` (deleted slots) and lacks `publishes`, `recommends`, `sessions`, `projects`. The scaffold points `$schema` at `https://hosthscale.com/app.schema.json`-style URL `https://hearthscale.com/app.schema.json` (`index.mjs:25`), which nothing in `apps/landing` serves.
5. **The SDK is not publishable as-is**: `packages/app-sdk/package.json` is `"private": true` with `main: src/index.ts`. Canon §7.5 (1253-1257) wants published types plus schema plus docs; `SOMEDAY.md` line 157-163 keeps "The store" with trigger "the platform ambition leaving the internal list", and `PLATFORM.md` §1 line 89-91 marks the store and the platform ambition "**Internal — do not communicate publicly** ... until the SDK is published on purpose". A launch plan that mentions a marketplace must clear this line first.
6. **No packaging exists.** `apps/desktop` has only `electron-vite` scripts and no builder config; `bundledAppsDir` and `uiDir` are source-tree relative paths (`main/index.ts:67-68`). §3.5's installer is decided, not built, and §13 has no packaging slice.
7. **Consent facts are stored verbatim**, not as a hash (`PersistedState`, `apps.ts:124-126`) — a benign deviation from §7.2, and the better substrate for a review-diff UI.
8. **Dead SDK surface**: `ctx.models`, `sessions.spawn/continue/wait/context` are typed (`index.ts:159-170, 190-194`) and never built; canon's Build status admits `sessions.spawn`. `agentSpec.defaultPanel` and `compactionKeep` cross the wire and are read nowhere in `packages/platform/src`.
9. **A marketplace UI placeholder already exists** (`Sidebar.tsx:494` "Plugin Marketplace (coming soon)") with no handler.

### 7.2 Bundling GitHub and Slack connectors by default: gaps

1. **No defaults file.** Canon §8 line 1616: "defaults live in an editable file, never in a constant", and §15 rule 4: "Nothing that discloses to a third party ships enabled". `connectors.json` is only ever written by `upsert`. A shipped default needs a new source (a bundled defaults file copied into the registry once, `enabled: false`) and a decision about what "install once" means for an entry the user did not add.
2. **http transports authenticate with OAuth only** (`connectors.ts:443-446`). A GitHub personal access token over the remote MCP endpoint is impossible; the UI's secret field applies only to stdio env vars.
3. **Client identity.** The hosted client document is not deployed; the ladder is `clientId` → dynamic registration → `needs_client_registration`. Whether GitHub's and Slack's authorization servers accept RFC 7591 dynamic registration must be verified; if not, the default entry must ship a pre-registered `clientId` (`ConnectorConfig.clientId` exists; the install form has no field for it).
4. **stdio servers need a runtime the product does not ship.** `npx`-based servers need Node and npm on the user's PATH; the platform's own Node "lives inside its program folder" (§3.5) and is not offered to connectors. GitHub's local server is distributed as a Docker image. On Windows the process runs unfenced (§3.6); everywhere, `stderr: 'ignore'` (`connectors.ts:429,437`) discards the server's startup error, so the only diagnostic is "the connector did not start — check its command and arguments" (462).
5. **The tool budget will refuse a large connector.** 4,096 tokens at a 16k context (`TOOL_BUDGET_FRACTION = 0.25`, `server.ts:1960`) is less than a full GitHub server's tool list, and the only remedy the refusal names, `a.tools.connector(slot, { include, max })`, does not exist. Pins are all-or-nothing per connector (`adoptPins` pins every first-seen tool; there is no per-tool disable).
6. **Silent mutation after attach.** `consent.ts:170` runs every attached connector tool by `grant` with no card. Canon §4.4 line 383-385 says a connector tool's `readOnlyHint` "may lower the loudness of a card and never removes one", and §8 line 1538-1540 says a connector "asks unless the skip is set"; D11 says "that click is the consent". The code follows D11. For `slack_post_message` or `github_create_issue` shipped by default, the plan must decide whether one attachment click is enough consent for every future outbound mutation.
7. **`endpoints` are not collectable in the UI**, so even where the fence works (macOS/Linux, once built) a default connector must ship its allowed hosts in the defaults entry.

### 7.3 Schedules: bugs and gaps

1. **No revoke path.** §7.3 says the user "lists and revokes"; only `GET /schedule` exists and the pages are read-only. Revoking the `schedule` Grant does not stop created triggers (the scheduler never consults grants at fire time).
2. **Connector health before fire is unimplemented** (§8 line 1585); `runScheduled` never checks `needs_auth`.
3. **`catchUp: 'once'` is inert for declared schedules across a restart**: `fire()` saves `lastFiredAt` only for created specs (`scheduler.ts:212`), and `applyManifest` rebuilds declared specs without it, so after the only sleep that matters (a restart) `lastFiredAt` is undefined and 188-191 never fires.
4. **No time zone is written onto the record** (§7.2 line 937 says it is); `applyManifest` and `schedule.create` pass `timezone` through possibly undefined. Behaviour is the local zone, but the settings row shows none.
5. **`ctx.schedule.set` on a declared id succeeds silently and changes nothing** (`scheduler.ts:133`). `ctx.schedule.create` forces `catchUp: 'skip'` (`apps.ts:1281`), so a created trigger can never catch up.
6. **The `schedule` ask has no session** (`apps.ts:1261-1264`), so it renders as a global card while the memory notes record that other asks were moved inline.
7. **`schedules.json` is not in the §5.1 layout** (lines 507-521 list `grants.json connectors.json connector-grants.json surfaces.json trust.json`; `apps.json` and `projects.json` are also absent from that tree, `projects.json` appears only in `DESKTOP.md` D4).
8. **`uses: 'heartbeat'` is inert** (canon Build status line 1996 admits it).

### 7.4 Canon-versus-code inconsistencies around connectors

1. `PLATFORM.md` §7.2 line 940 still lists the manifest field `connectors` (slots) and §7.3 line 1020-1022 lists `ctx.connectors.request(slot, purpose)` and `a.tools.connector(slot, ...)`; D11 deleted slots, the contract has no `connectors` field (a dangling doc comment about slots remains at `contract/src/app.ts:153-155` above `recommends`), and the SDK has no `request`. §8 "Slots" (1544-1549) carries the D11 pointer but the §7 text does not.
2. `PLATFORM.md` §6.3 line 774 ("`POST /app/:id/revoke` drops every grant, root and connector binding") and D18 contradict D11 and the code (`apps.ts:529-542`).
3. `PLATFORM.md` §6.3 route table names `POST /connector/:id/{reconnect,disconnect,logout}` and `DESKTOP.md` slice 4 names `PUT/DELETE/PATCH /connector/attach/:app/:connector`; both exist. `GET /hello` lacks the `apps, connectors, models` of §6.2 line 744.
4. `app.ts:246` allows a publishing app without an agent to declare core tool names (`read`, `bash`...) because consumers see `<connector>_<name>`. Fine, but note the Facts row "Kind" and the enable card do not say the plugin's tools will appear under another app's agent.
5. **`syncPublished` refusal is invisible in the UI**: a taken connector id is logged only (`boot.ts:345-351`); the plugin page then reads "Not registered — enable the plugin" (`App.tsx:323`), which is wrong advice.
6. **Slot-era wording survives** in `Ask.facts` (`slot`, `choices`, `platform.ts:105-107`) and in the budget refusal text.

---

## 8. Questions the plan must answer

1. **Is a marketplace in scope for launch at all?** Canon marks the store "Internal — do not communicate publicly ... until the SDK is published on purpose" and lists it in `SOMEDAY.md`. Publishing `@hearthscale/app` is "a separate, deliberate act". The plan must decide the order: SDK publication → registry → in-app install, or none of it at launch with the sidebar placeholder removed.
2. **Trust model for third-party app bundles.** Canon pins trust to the consented manifest, not the bundle (§7.4 point 2), and `SOMEDAY.md` names "a code scan, an OSV check on `npx` packages plus human review". Which of signature, hash pinning by the registry, or review-only does the first store ship, and who signs?
3. **Where does the registry live and who hosts it?** §1 forbids hosting on the hot path except the directory and the OAuth document; a catalog and a download origin are new hosted things. Same domain-hardening decision as §14 (registry lock, CAA)?
4. **Paid apps and licensing.** §17 line 2338-2339: "licensing returns as an install-time gate when pricing is decided". Pricing is open (§14). Does launch ship free apps only?
5. **Default connectors: which, and in what state?** Rule §15.4 forces `enabled: false`. Do GitHub and Slack ship as disabled entries in an editable defaults file, as `recommends` hints on chat, or as first-party plugins (an app-backed connector written by us, which avoids the Node/Docker dependency and the http-token gap)?
6. **GitHub and Slack client identity.** Pre-registered `clientId` per provider in the shipped build, the hosted client document (undeployed), or dynamic registration if the providers support it — this needs verification against each provider's current OAuth behaviour before the plan commits.
7. **Consent for bundled mutating connector tools.** Keep D11 (attach click is the whole consent) or restore a per-call card for `mutating` connector tools as §4.4 and §8 still describe? This decides whether a default Slack connector can post without a card.
8. **Connector narrowing.** Which of per-tool disable in the UI, an `include`/`max` builder method, or the `find_tools` deferred loading of `SOMEDAY.md` fixes the budget for a 40-tool connector on a 16k model?
9. **Schedules: Shape A or Shape B (§6)?** And does the user get authoring in settings (contradicting §7.3 "never authors") or only through the model?
10. **Schedule revoke and limits.** Add `DELETE /schedule/:id` and `PATCH` (enabled) for surfaces? Cap on created triggers per app? Does a scheduled prompt need the memory-safety card?
11. **Uninstall.** Does the product get a "Remove app" action that deletes the folder (making the daemon a writer of `<data>/apps`, which §7.1 forbids today), or does removal stay a folder deletion plus the leftover cleanup?
12. **Node for connectors.** Ship the platform's Node on the connector PATH, bundle a runtime, or accept that stdio servers need a developer machine — which also decides whether "install a connector" is a launch-facing feature at all.

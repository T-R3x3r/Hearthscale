# Permissions — codebase digest

Research date: 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`. Repository root `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale` (all paths below are relative to it). Nothing was modified.

This digest maps every place the product decides "may this run", what the user sees, what is written to disk, and where the code and the canon differ. Section 9 (Findings) traces the two reported symptoms: the global skip that "seems to do nothing", and the "signed in" chip on every visited site. Section 10 lists every decision point a single permission-level picker would have to reach.

## 1. Canon that binds this topic (verbatim)

`docs/archive/PLATFORM.md` §2 rule 2:

> **Silent reads, consented mutations.** A tool that changes nothing on the machine and sends nothing off it runs silently. Every mutation and every outbound action asks, unless a durable grant the user created covers it or the user has set the skip (§4.4).

§4.3 Grants (the type and the rules):

```ts
interface Grant {
  principal: Principal; // who holds it: an app, or a surface
  capability:
    | 'fs.read'
    | 'fs.write' // subject: a folder or a single file
    | 'connector' // subject: a connector id, with the slot
    | 'sessions.spawn' // subject: the target app id
    | 'panel.place' // subject: the app whose window hosts the panel
    | 'schedule' // subject: the app allowed to create its own triggers
    | 'reader' // subject: the extension an app serves install-wide
    | 'origin.read'; // subject: a web origin the browser may read signed in
  subject: string;
  label: string; // what the user was shown, verbatim
  createdAt: string;
}
```

> - **A root is a folder or a single file, read or write.** `fs.write` covers create, edit and delete. [...] Attaching a file to a message mints an `fs.read` grant on that file for the app that owns the session, so attaching never asks.
> - Grants are scoped to the app that asked. [...]
> - `GET /grant` lists every grant; `POST /grant/revoke` removes one; a `grant/changed` event follows both.
> - **An append-only authority log.** Pairing, unpairing, grant, revoke, skip set, app enabled, app dev-linked, connector installed and bound, reader promoted — each is one line in `<data>/authority.jsonl` with the label the user saw. `grants.json`, `surfaces.json` and `trust.json` are state; the log is history.

§4.4 The consent decision:

> Approvals must not be a hazard: a person who is asked too often sets the skip and approves everything. So the model is two-state, with one skip. A grant is what moves ahead of time, so work can run later without the user present; an ask is for the moment the user is there, which is why an unattended ask refuses instead of waiting (§4.5).
>
> ```
> 1. deny list                                        -> refused, always
> 2. the resolved path is in the deny-read set        -> ask
> 3. tool is not mutating and not outbound            -> runs silently
> 4. the call runs in an enforced quiet sandbox (§9)  -> runs silently
> 5. a durable grant covers it                        -> runs silently
> 6. the skip is set (per app, then global)           -> runs silently
> 7. otherwise                                        -> ask
> ```
>
> - **Who says what a tool is.** A core tool's flags are the core's. An **app** tool's `mutating` and `outbound` flags are read from `app.json` and believed (rule 7); registration cannot lower them. A **connector** tool is always treated as outbound, because it leaves the process; its `readOnlyHint` may lower the loudness of a card and never removes one.
> - **The deny list** holds regardless of the skip: writes into the platform data root or the apps folder; any tool of a quarantined app; a call whose arguments fail the declared schema.
> - **The skip** (`trust.json`) is set from any paired surface, per app and then globally, and covers every call of that app that would otherwise ask — every mutating call and every outbound one, including `bash` and every connector tool — whatever started the turn: a user, a schedule, another app. A global skip is the same switch with no app named; it covers every enabled app, and the settings page shows it above the per-app rows. It is honest about one consequence: on a machine without sandbox enforcement (§9) the skip also silences unsandboxed `bash`, and the settings page says so beside the switch. An automatic classifier that approves on the user's behalf is a later idea (`SOMEDAY.md`), not this.
> - **Every silent call still writes a `consent` entry** with `by: 'grant' | 'skip' | 'manifest' | 'sandbox'`. The skip silences the prompt, never the record.
> - **The deny-read set.** `.ssh`, `.aws`, `.gnupg`, keychain and credential stores, browser profile directories, and the platform data root — except `sessions/*/files/`, `apps/<caller>/` and `app-data/<caller>/`, which the core resolves for the caller. Reading one raises an ask even for a read-only tool, for every principal, in `read`, `find`, `ctx.files.read`, `/fs/*` and every sandbox policy. [...]
> - **Cards show core-computed facts**: the resolved absolute path, the resolved host, the connector id, the tool name, the app name. Prose an app or a connector wrote is rendered as quoted untrusted text in a visibly separate block.

§4.5 Asks:

> An ask is a durable, addressed event, never a connection-bound request. `ask/opened` carries `subject`, `kind`, the facts above and a `deadline`. Every paired surface receives it; `POST /ask/:id` answers; first answer wins; `ask/closed { answeredBy }` drops the card everywhere. `GET /ask` lets a surface that connects late see pending cards.
>
> - **An unattended ask refuses; it never waits.** When no surface is attached, the ask is recorded, a notification is raised, and at the deadline the call fails with `consent.unattended`; the turn continues with a tool error and the model is told in words. Open asks per session are capped. [...]
> - **Ask kinds.** `tool` (a parked call), `root` (folder or file, read or write), `connector.bind`, `reader.promote`, `surface.pair`, `manifest.review`, and app-defined kinds declared as data in the manifest and drawn by the client from `packages/ui`.
> - **The `root` ask is answered from the platform machine's filesystem**: the client draws it with `/fs/list`, the answer is `{ path, capability }`, and the core validates the path by `stat` on its own disk.

§9 Sandbox, the parts that bind consent:

> **Two tiers, and the quiet tier is the point.** With read, write and network enforcement, a shell call first runs in a quiet tier — reads everywhere except the deny-read set, writes only session temp and `app-data/<id>/`, no network — silently, because a process that cannot write or connect is a read; this is step 4 of the decision in §4.4. On a violation the loop raises a card naming the denied path or host and re-runs in the consented tier; [...] The quiet run has a 10 s wall deadline; a longer command goes straight to the consented tier with the card labelled "not pre-checked". Without enforcement there is no quiet tier and `bash` asks on every call, labelled "unsandboxed" — unless the skip is set, which the settings page says beside the switch (§4.4).
>
> **App-provided sandboxes.** `sandbox: 'own'` [...] every tool that runs under it is ask-tier, with the card naming the sandbox.

§7.11 The browser: "**The first read of an authenticated origin asks once per origin** and is recorded as a grant; it is the one brake on 'the app that holds the browser slot reads your mail'."

§8 Connectors: "**Every connector tool is treated as outbound** (§4.4). Silence comes from a per-connector durable grant or the skip. Two cards survive the skip, because they name something the user has never seen: the first use of a new tool name, and a changed tool description." And on Windows: "a connector runs as an ordinary child process with the user's permissions, isolated by process and by the consent gate (every connector tool is outbound, so it asks unless the skip is set)".

§17 What was reversed: "**A one-shot egress card after reading untrusted content**, and a never-auto-approve rule for unsandboxed `bash`. Not adopted: approvals are two-state with one skip."

`docs/archive/DESKTOP.md` D11: "The user attaches an installed connector to an app from the app's settings page — that click is the consent, so there is no bind card". D12: "Grants group by app. `fs.read`/`fs.write` subjects are **Local files**; `origin.read` subjects are **Websites**; [...] The global skip toggle stays above the groups; each app's skip is in its group."

`docs/SOMEDAY.md`: "**An automatic approval classifier.** [...] A classifier model that decides on the user's behalf — with the skip's authority and a record of every decision — is the way to make the middle ground safe. _Trigger:_ a local model small enough to run beside the chat model and good enough to be trusted with it."

## 2. State on disk and the shapes

| File under `<data>/` | Shape | Owner |
| --- | --- | --- |
| `grants.json` | `Grant[]` (contract `packages/contract/src/platform.ts:40-48`) | `GrantStore`, `packages/platform/src/grants.ts:13-82` |
| `trust.json` | `TrustState { global: boolean; apps: string[] }` (`platform.ts:52-56`) | `TrustStore`, `packages/platform/src/trust.ts:9-38` |
| `authority.jsonl` | one line per act: `{ at, event, label, ...fields }`; `AuthorityEvent` union at `packages/platform/src/authority.ts:9-28` | `AuthorityLog.append` |
| `connector-grants.json` | `bindings: { app, connector, disabled? }[]` plus `pins: { [connector]: { [tool]: sha256(description) } }` (`packages/platform/src/connectors.ts:69`) | `ConnectorSupervisor` |

`GrantStore` API (`grants.ts`): `covers(principal, capability, path)` at 33-42 matches on the principal key, the same capability (an `fs.write` grant also covers an `fs.read` request), and `isInside(path, subject)`. `add` at 45-56 dedupes on principal+capability+subject. `revoke` at 59-77 removes the exact triple. Grants are never expired.

`TrustStore` API (`trust.ts`): `skipCovers(appId)` at 30-32 is `this.state.global || this.state.apps.includes(appId)`. `set(next)` at 34-37 replaces the whole state and writes the file. There is no per-surface state; the skip is machine-wide.

The deny-read set is built once at boot by `denyReadRoots(dataRoot)` (`packages/platform/src/deny-read.ts:11-59`): the data root, `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.password-store`, then per OS the credential stores and the Chrome, Edge, Brave and Firefox profile folders. `boot.ts:197` computes it; `boot.ts:207-216` passes it to the `ConsentBroker` with `denyWrite: [dataRoot]` (the apps folder is `<data>/apps`, so it is inside the deny-write root).

Ask shapes: `Ask` (`platform.ts:81-133`) has `id`, `kind: 'tool' | 'root' | (string & {})`, `principal`, optional `sessionId`, `facts` (tool, path, command, argumentsText, denyRead, shape, want, slot, purpose, choices, connector, tools, issuer, port, paths, hosts, notPreChecked, unsandboxed, sandbox, origin), `createdAt`, `deadline`. `AskAnswer` (137-142) is `{ allow, grant?: { path, capability }, connector? }`.

The log record: `ConsentEntry` (`platform.ts:223-231`) has `callId, name, app, decision, by: 'user' | 'grant' | 'skip' | 'manifest' | 'sandbox', answeredBy?, grantAdded?`. The canon §5.2 table omits `'sandbox'` from the union while §4.4 lists it; the code follows §4.4.

## 3. The decision ladder as implemented

`ConsentBroker.gateFor(appId, sessionId, cwd, signal)` at `packages/platform/src/consent.ts:153-233` returns the `ToolGate` (`packages/agent/src/types.ts:82-84`) the loop calls before every tool body (`packages/agent/src/loop.ts:158`). The gate is created per turn at `packages/platform/src/server.ts:1724` with `cwd = homedir()`. It reads `trust` and `grants` live on every call, so a change to `trust.json` through `PUT /trust` takes effect on the very next tool call with no restart.

Step by step (line numbers in `consent.ts`):

1. **Deny-write** (158-161): only when `tool.mutating && path && isInsideAny(path, denyWrite)`. `path` comes from `pathOf` (239-246), which resolves only for `read`, `write`, `edit` and returns `undefined` for an attachment token. A `bash` command that writes into the data root is not caught here; only the sandbox's quiet tier denies it, and only where the sandbox is enforced.
2. **Deny-read** (164): `denyRead = path in denyRead set`. Together with `own = tool.origin === 'app' && ownSandbox(appId)` (165) it decides whether the silent block runs at all (166). If either is true the code falls straight to the ask at 199. The skip is never consulted for these two cases.
3. **Connector tools** (170): `if (tool.origin === 'connector') return { run: true, by: 'grant' }`. The comment states that the attachment the user made is the per-connector durable grant. This runs before the mutating/outbound test, so **no connector tool ever asks**, whatever its `mutating` flag and whatever the skip says. This includes every browser tool (`bundled/browser/app.json` marks `click`, `input`, `send_keys`, `select_dropdown` as `mutating: true, outbound: true`).
4. **Silent reads** (174-178): `!mutating && !outbound` runs with `by: 'manifest'` for app tools and `by: 'silent'` for core tools. The loop writes no `consent` entry for `'silent'` (`loop.ts:160`).
5. **Enforced bash** (182-184): `definition.name === 'bash' && sandboxEnforced()` returns `by: 'sandbox'`. The two-tier body then raises its own violation cards (section 4, item 2).
6. **Durable grant** (186-193): only for `write`/`edit` (`WRITE_GRANTABLE`, line 27), not outbound, with `grants.covers(principal, 'fs.write', path)`.
7. **Skip** (195): `trust.skipCovers(appId)` returns `by: 'skip'`.
8. **Ask** (199-231): kind `'tool'`, facts `tool`, `argumentsText`, `path`, `command` (bash), `denyRead`, `unsandboxed` (bash without enforcement), `sandbox: 'app:<id>'`. A `null` resolution (deadline or abort) returns the error `nobody was available to approve this call` with `record.decision = 'unattended'`; a refusal returns `The user did not consent to this call.`

`ConsentBroker.ask` (73-96): `ASK_DEADLINE_MS = 10 min` (line 23), emits `ask/opened`, parks on a promise. `answer` (100-115): records a `grant` riding the answer through `recordGrant` (117-134: label `read <path>` or `read and write <path>`, `grant.added` authority line, `grant/changed`), and adds any allowed `fs.read` path to `approvedReads` (in-memory, cleared at restart). `close` (136-149) emits `ask/closed { askId, allow, answeredBy?, outcome: 'answered' | 'expired' }`.

There is no check for an attached surface, no notification on an open ask, and no per-session cap on open asks. The canon's "when no surface is attached, the ask is recorded, a notification is raised" is not implemented; an unattended scheduled turn simply waits ten minutes per ask.

## 4. Every place a permission decision is made

Each row is one seam a permission-level picker would have to reach. "Skip?" says whether `trust` is consulted today.

| # | Where | Kind / effect | Skip? | Grants? | Who answers |
| --- | --- | --- | --- | --- | --- |
| 1 | `consent.ts:153-233` `gateFor` | `tool` ask for `write`/`edit`/`bash`/app tools; deny-write refusal; deny-read ask | yes (step 6) | `fs.write` covers write/edit | `PermissionAsk` in `ChatView.tsx:2142` |
| 2 | `sandbox.ts:385-453` `bashTool` → `apps.ts:828-840` `buildBashTool` | `sandbox.violation` ask on a fence hit or a >10 s quiet run (`notPreChecked`); approval widens `CoreSandbox.session` sets (`sandbox.ts:178-186`) for the daemon's life, not a durable grant | **no** | no | `PermissionAsk` |
| 3 | `apps.ts:1604-1636` `gateOrigin` (from `executePublished` 1591) | `origin.read` ask; yes mints a durable `origin.read` grant labelled `<caller> may read <origin> signed in` | **no** | yes, exact origin match | `PermissionAsk` |
| 4 | `apps.ts:1138-1155` host RPC `ask` | app-declared kinds `app:<id>/<kind>` (the browser's `handoff`, `bundled/browser/backend.js:850-863`, declared at `app.json:13`) | **no** | no | `PermissionAsk` (`appAsk` branch) |
| 5 | `apps.ts:1033-1062` host RPC `roots.request` | `root` ask with `shape` and `want` but no path; the answer must carry `grant.path`; the picked path must lie inside the data dir or a disclosed path | n/a | mints through `broker.answer` | `GlobalAskBody` — falls to the file-open branch (Finding 8) |
| 6 | `server.ts:966-980` `POST /app/:id/root` | `root` folder ask from the composer's "Attach external folder" | n/a | yes | `GlobalAskBody:1575-1598` (Read / Read and write) |
| 7 | `server.ts:1353-1369` `GET /fs/read` | `root` file ask: `deny-read` (403, confirmation only) or `outside-roots` (403, offers a folder `fs.read` grant); `GET /fs/list` at 1311-1318 refuses deny-read paths with no ask | n/a | `readInRootSet` 1344-1351: any app's fs grant or `approvedReads` | `GlobalAskBody:1600-1624` |
| 8 | `apps.ts:1250-1285` host RPC `schedule.create` | `schedule` ask once per app, then a durable `schedule` grant (subject = app id) | **no** | yes | `GlobalAskBody` — no branch; falls to the file-open text (Finding 8) |
| 9 | `connectors.ts:590-606` `raisePendingCard` | `connector.tools` ask (principal `core`) for new names / changed descriptions; accept pins them (`pinAll` 608-622); unpinned tools are excluded from every agent (`toolsFor` 692-705) | no, by canon | pins in `connector-grants.json` | `GlobalAskBody:1514-1543` |
| 10 | `oauth.ts:164-169` `startLogin` | `connector.login` ask naming issuer and port | n/a | no | `GlobalAskBody:1545-1558` |
| 11 | `server.ts:1097-1109` `POST /app/dev` | `app.dev` ask, remembered in memory per path | n/a | no | `GlobalAskBody:1560-1573` |
| 12 | `apps.ts:480-516` `enable` / `mintDisclosureGrants` | the enable card is the consent for `disclosures.pathsOutsideDataRoot`; each becomes an `fs.read` grant labelled `read <path> (disclosed on the enable card)` (chat discloses `~` and `~/Hearthscale/Chat`, `bundled/chat/app.json:7-12`) | n/a | mints | the enable card (`App.tsx`) |
| 13 | `server.ts:1481-1508` `appendUserEntry` | attaching a file mints `fs.read` labelled `read <path> (attached)` silently | n/a | mints | none |
| 14 | `apps.ts:1505-1539` `promoteReader` | `reader` grant (subject = extension) | n/a | mints | Permissions page `ReadersSection` |
| 15 | `apps.ts:958-1020` host RPCs | `uses.has(...)` capability checks (`capability.denied: ...`): `tools.file`, `exec`, `roots`, `tools.image`, `memory.session`, `sessions`, `readers`, `secrets`, `notifications`, `scheduler` — manifest facts consented at enable | n/a | no | none (refusal) |
| 16 | `packages/agent/src/tools/files.ts:106-112` `confine` | `read`/`write`/`edit` refuse a path outside the kit's root or `grantedRoots(id)` (`apps.ts:1437-1447`) before the gate sees the call | n/a | yes | none (refusal) |
| 17 | `apps.ts:705`, `apps.ts:650-653` | a quarantined or needs-review app has no agent at all (the "any tool of a quarantined app" deny rule is implemented as no turn, not as a gate step) | n/a | no | none |
| 18 | `sandbox.ts:170-172` `canFenceConnectors` | on Windows, connector processes run unfenced; the canon relies on "the consent gate" here, and row 1 item 3 auto-allows connector tools | — | — | — |
| 19 | `server.ts:857-895` attach routes | `PUT/DELETE/PATCH /connector/attach/:app/:connector`: the click is the consent (D11); no ask | n/a | binding | Connectors and per-app pages |
| 20 | `server.ts:693-711` `PUT /trust` | sets the skip; writes `skip.changed` to the authority log; **emits no event** | — | — | Permissions page, `GrantGroups`, `App.tsx` |

Routes for grants: `GET /grant` (639), `POST /grant { app, path, capability: 'fs.read' | 'fs.write' }` (641-672, explicit app required), `POST /grant/revoke { principal, capability, subject }` (674-691), `POST /app/:id/revoke` (1057-1065 → `apps.revoke` 531-542, which drops every grant of the app and leaves attachments, per D11's "a connector the user chose is a setting"). `GET /ask` (617), `POST /ask/:id` (619-637; the server re-resolves `grant.path` and accepts only `fs.read`/`fs.write` grants riding an answer).

## 5. The desktop side

Event routing: `Shell.tsx:243` keeps asks **without** a `sessionId` as `globalAsk` and renders `GlobalAskBody` (1502-1625) through `ChatView`'s `serverAsk` prop (1104-1111). `ChatView.tsx:696-709` keeps asks **with** this session's id whose kind passes `sessionCardKind` (2129-2136: `tool`, `sandbox.violation`, `origin.read`, `app:*`) and renders `PermissionAsk` (2142-2330) under the transcript. `ChatView.tsx:685-693` fetches `GET /ask` on session switch to pick up a parked card. Both flows answer through `answerAsk` (`api.ts:179-180`).

`PermissionAsk` labels: `PERMISSION · SIGNED-IN ORIGIN`, `THE <APP> APP ASKS`, `PERMISSION · SANDBOX` / `NOT PRE-CHECKED`, `PERMISSION · PROTECTED PATH`, `PERMISSION · FILE WRITE`, `PERMISSION · RUN COMMAND` / `(UNSANDBOXED)`. Buttons: Deny, Allow, and "Always allow in this folder" only when `tool` is `write`/`edit`, a path exists and it is not deny-read (2156); that button answers with `grant: { path: folderOf(path), capability: 'fs.write' }` (`ChatView.tsx:1050-1057`). There is no "always allow" for `bash`, for app tools, for origins (the yes is already durable) or for sandbox violations (whose approval is daemon-lifetime only).

Settings:

- `settings/pages/Permissions.tsx:107-112` — `ToggleRow id="skip" title="Skip approvals for every app"` bound to `trust.global`; `flipGlobal` (69-72) calls `setTrust({ ...trust, global: !trust.global })` and stores the reply in the page's own state. The row carries no `sub` or `help` (the `ToggleRow` in `packages/ui/src/settings.tsx:236-254` offers both), so the canon sentence about unsandboxed `bash` is not shown. Above it, the sandbox status sentence and the "Set up (administrator)" button (77-105).
- `settings/GrantGroups.tsx` — fetches `grants`, `trust` and `apps` once on mount (66-71). Per-app `ToggleRow title="Skip approvals"` (189) bound to `trust.global || trust.apps.includes(id)` (185); the sub-lists fold while skipped (191). Rows: Local files (`fs.read`/`fs.write`), Websites (`origin.read`), Other (anything else). `GrantRow` (277-355) shows the chip `signed in` for every `origin.read` grant (280-281), `read & write` / `read` for fs grants, and a Revoke button that calls `POST /grant/revoke`.
- `settings/pages/App.tsx:195-225` — the same per-app toggle and fold, plus "Revoke every permission of this app" (`POST /app/:id/revoke`). `trust` is fetched on mount and on app change (74-84).

No component subscribes to a trust change, because none exists in the `PlatformEvent` union (`platform.ts:405-432`).

## 6. Trace: what "Skip approvals for every app" changes at runtime

Path: `Permissions.tsx:71` → `PUT /trust { global: true, apps }` → `TrustStore.set` (`trust.ts:34-37`) → `trust.json` → `authority.jsonl` line `skip everything for every app`. Every later `gateFor` call reads `skipCovers(appId)` live (`consent.ts:195`).

What the flag **does** silence:

- `write` and `edit` to a path outside every `fs.write` grant of the app (the `PERMISSION · FILE WRITE` card).
- `bash` on a machine **without** sandbox enforcement (the `RUN COMMAND (UNSANDBOXED)` card).
- App-declared tools with `mutating` or `outbound` true (none in the two bundled apps: chat has no own tools; the browser's tools reach chat as connector tools).

What the flag **does not** silence, on this machine (Windows, sandbox enforced per §9's 2026-09-02 verification):

1. **Sandbox violation cards** (`sandbox.ts:420, 434` → `apps.ts:831`): `bash` passes the gate at step 4 before the skip is read, and the tool body's own ask never consults `trust`. Every command that touches a file outside `~/Hearthscale/Chat` or a network host raises `PERMISSION · SANDBOX`, skip or not. Canon §4.4 says the skip covers "every call of that app that would otherwise ask — every mutating call and every outbound one, including `bash`".
2. **Signed-in origin cards** (`apps.ts:1616`): `gateOrigin` checks only the `origin.read` grants and never `trust`. With the browser attached, this card is raised for nearly every site (section 7).
3. **App-declared asks** (`apps.ts:1147`): the browser's `handoff` is a human task, so this is correct, but nothing distinguishes it from a skippable app ask.
4. **Deny-read asks** (`consent.ts:164-166`) — correct per the ladder order (step 2 before step 6).
5. **Own-sandbox apps** (`consent.ts:165-166`): `own` bypasses the whole silent block, so an app with `sandbox: 'own'` always asks; the skip is ignored. §9 says "every tool that runs under it is ask-tier" and §4.4 says the skip covers every call: the two sentences conflict and the code picked the first.
6. **`schedule`, `connector.tools`, `connector.login`, `app.dev`, `root`** asks — all outside the gate; canon wants `connector.tools` to survive the skip and the rest are user-initiated or need a path answer.
7. **Connector tools never ask anyway** (`consent.ts:170`), so the skip has nothing to silence there.

Net effect: with the browser attached and the sandbox enforced, the two most frequent cards (sandbox violations from `bash`, and signed-in origins) both ignore the switch, while the only card it silences (a file write outside a write grant) is rare because chat's file kit already reaches `~` for reads and most writes land in the workspace the sandbox permits. The switch therefore appears to do nothing.

The UI adds a second reason. `PUT /trust` emits no event, `GrantGroups` reads `trust` once on mount, and `PermissionsPage.flipGlobal` updates only its own state. So after the flip, the per-app "Skip approvals" toggles inside the groups stay off and their lists do not fold — the page itself gives no sign that anything changed. `App.tsx` shows the right state only after navigating to it.

## 7. Trace: when a website becomes "signed in"

1. Every browser command result carries `PageInfo` (`apps/desktop/src/renderer/src/browserDriver.tsx:130-157`): `origin` is `new URL(url).origin` for `http(s)` pages, and `authenticated = await window.hearthscale.browserAuthenticated(origin)`.
2. The preload forwards to `ipcMain.handle('hs:browser-authenticated')` (`apps/desktop/src/main/index.ts:318-322`), which returns `session.defaultSession.cookies.get({ url: origin }).length > 0`. **Any cookie counts**: a consent banner's choice, an analytics id, a CSRF token, an A/B bucket, an anonymous session id. Nearly every commercial site sets one on the first visit. The panel's `<webview>` (`RightPanel.tsx:1069, 1588`, no `partition`) and the hidden window (`index.ts:342-347`, `session: session.defaultSession`) both share that default session, so the measurement matches the profile the agent browses in.
3. The plugin's `gated(out, text)` (`bundled/browser/backend.js:884-889`) attaches `gate: { origin, authenticated }` to every result that has an origin. `stateOf` (894-923) is gated, and `after()` (926-930) returns a state, so `navigate`, `click`, `scroll`, `extract`, `evaluate` — effectively every action — carries the gate.
4. `AppSupervisor.executePublished` (`apps.ts:1583-1594`) sees `outcome.gate.authenticated` and calls `gateOrigin(caller, origin)` (1604-1636): no matching `origin.read` grant → `origin.read` ask → allow → grant `{ principal: app:chat, capability: 'origin.read', subject: origin, label: 'chat may read <origin> signed in' }`.
5. `GrantRow` (`GrantGroups.tsx:278-281`) renders every `origin.read` grant with the chip `signed in`, and the card text (`ChatView.tsx:2221`) says "a site you are signed in to".

So the chain is exact: cookie present → "authenticated" → one card per origin → a durable grant → a "signed in" chip. The label is honest only for the subset of origins where the cookie is a login. The measurement has no notion of a login (no `Set-Cookie` classification, no `HttpOnly`/`Secure` heuristic, no user signal), and the browser plugin cannot improve it because the plugin never sees cookies (`apps/desktop/README.md:36-38` keeps that in the client).

## 8. Where the code matches canon and is worth keeping

- The gate is the single seam the loop calls; the renderer never decides (`apps/desktop/README.md:36-38`).
- Grants are principal-scoped, deduped, revocable, listed on one route, and every add/revoke writes the authority log and `grant/changed`.
- The deny-read set is enumerated once and applied in the gate, `/fs/list`, `/fs/read` and the sandbox's `denyRead` input (`boot.ts:200-205`).
- Cards render core facts; the model's `argumentsText` is separate.
- `POST /ask/:id` re-resolves any riding path on the daemon and accepts only fs capabilities.
- The unattended case fails the call instead of holding the turn forever.

## 9. Findings

1. **The global skip does not reach the two most frequent cards.** `sandbox.violation` (`sandbox.ts:420, 434`, via `apps.ts:831-839`) and `origin.read` (`apps.ts:1616`) never read `trust`. Canon §4.4 says the skip covers every call that would otherwise ask, including `bash`. This is the runtime half of "the switch does nothing".
2. **The skip has no event and the page does not refresh.** `PUT /trust` (`server.ts:695-711`) emits nothing; `GrantGroups.tsx:66-71` reads `trust` once; `Permissions.tsx:69-72` updates only its own state. After the flip, the per-app toggles and folds on the same page do not move. A second surface never learns of the change either.
3. **Connector tools never ask** (`consent.ts:170`). Canon §8 says every connector tool asks unless a per-connector durable grant or the skip covers it, and that two cards survive the skip. The code treats the attachment as the grant, which D11 supports for the bind step only. Consequence on Windows: `canFenceConnectors()` is false (`sandbox.ts:170-172`), so a third-party MCP tool has neither a fence nor a card — the §8 sentence "isolated by process and by the consent gate" is not true today.
4. **"signed in" means "has any cookie"** (`index.ts:320-321`). Every visited site with a consent or analytics cookie raises the origin card and gets a "signed in" grant. The label overstates what was measured.
5. **The settings page does not say what the skip does to unsandboxed `bash`.** Canon §4.4 and §9 require the sentence beside the switch; `Permissions.tsx:107-112` passes neither `sub` nor `help`.
6. **Unattended asks wait, they do not refuse.** `consent.ts:73-96` has no attached-surface check, raises no notification, and caps nothing; a scheduled turn with a skip-less app parks ten minutes per card. Canon §4.5 says "the ask is recorded, a notification is raised".
7. **The gate resolves relative paths against `homedir()`** (`server.ts:1724`), while the file kit resolves against the app's root subject (`files.ts:106-112`, `apps.ts:958-966`). For chat the root is `~`, so they agree; for an app whose root is its data dir, a relative `write` is gated on the wrong absolute path.
8. **Two asks render with the wrong card.** `schedule` (`apps.ts:1261`, no `sessionId`, no `path`) and `roots.request` (`apps.ts:1043`, no `path`) reach `GlobalAskBody` and fall to the file-open branch at `Shell.tsx:1600-1624` ("Open ?" / "Open once"). The `roots.request` answer then carries no `grant.path`, so `apps.ts:1047` returns `null` and the app gets no root. No first-party code calls either RPC today (`grep roots.request schedule.create` finds only `app-host.cjs:285` and the SDK type), so this is latent.
9. **Deny-write does not apply to `bash`** without enforcement (`consent.ts:159`: only path-carrying tools). Canon's deny list "holds regardless of the skip"; an unsandboxed skipped shell can write into `<data>`.
10. **Own-sandbox apps ignore the skip** (`consent.ts:165-166`); canon §9 and §4.4 disagree on this and the code follows §9.
11. **Canon lists ask kinds that do not exist and misses ones that do.** §4.5 names `connector.bind`, `reader.promote`, `surface.pair`, `manifest.review`; the code has `tool`, `root`, `sandbox.violation`, `origin.read`, `schedule`, `connector.tools`, `connector.login`, `app.dev`, `app:<id>/<kind>`. D11 deleted the bind card; `reader.promote` and `manifest.review` are a settings select and the enable card; pairing has its own confirm route.
12. **Sandbox violation approvals are daemon-lifetime session state** (`sandbox.ts:178-186`), not grants: they are invisible on the Permissions page, not in `authority.jsonl`, and reset at restart. A user who approves the same path every day has no durable way to stop the card.
13. **Three `GrantCapability` values have no minting path**: `connector`, `sessions.spawn`, `panel.place` (`platform.ts:30-32`; only `GrantGroups`' Other list references them). DESKTOP.md Slice 3 already names this as "a bug signal, not a fallback"; it is dead vocabulary under principle 2.
14. **The `consent` table in §5.2** (`PLATFORM.md:547`) lists `by` without `'sandbox'`; §4.4 and the contract include it.

## 10. Designing a single permission-level picker against this code

If the plan replaces the two-state-plus-skip model with a picker (for example: **manual** = ask as today; **auto-approve** = every skippable ask answers yes and is recorded; **no checks** = nothing asks), these are the facts to design against:

- **State and route.** `TrustState` and `PUT /trust` are the natural home (one file, one route, one authority line). A picker is a `level` field on `TrustState`, per app and global, replacing `global: boolean` and `apps: string[]`; `TrustStore.skipCovers` becomes `levelFor(appId)`. Principle 3 forbids keeping the boolean beside it.
- **Seams that must read the level** (from section 4): the gate (row 1), the sandbox violation ask (row 2), the origin gate (row 3), app-declared asks (row 4, with a way for an app to mark a kind as human-only — the browser handoff must never auto-approve), `schedule` (row 8). Rows 6, 7, 10, 11 are user clicks and stay. Row 9 (`connector.tools`) is a canon "survives the skip" card. Row 5 needs a path and cannot be auto-answered.
- **What "no checks" cannot bypass without a canon change.** The deny-write list (`consent.ts:159`), the deny-read set, the schema check, quarantine, and the `confine` root check (`files.ts:106`) are all "hold regardless of the skip" in canon. The deny-read step sits **above** the skip in the ladder; a level that silences it is a §4.4 reversal and a §4.6 threat-model change (the deny-read set is "the one barrier the remote surface never crosses").
- **The record must stay.** `ConsentEntry.by` needs one more value for an automatic yes (today `'skip'` is the closest); `loop.ts:160` writes an entry for every non-`'silent'` decision already.
- **A trust event is required** for any level UI to be coherent across `GrantGroups`, `App.tsx`, and a second surface; the union at `platform.ts:405-432` has none.
- **Connector tools** have to be brought under the gate (row 1 item 3) or the level has no meaning for them — and today that is the whole browser.
- **The `origin.read` label** needs a measurement that distinguishes a login from a cookie, or a different word on the card and the chip.
- **Canon to amend if the picker lands**: §2 rule 2 ("one skip"), §4.4 (the two-state statement and the ladder's step 6), §17 (the reversal of never-auto-approve), `SOMEDAY.md` (the classifier as the only "middle ground"), D12 (the toggle above the groups), and the noun budget's `Skip`.

## Questions the plan must answer

1. Does the picker replace the skip (two-state, one skip, §4.4) or sit beside it? Canon and the noun budget name `Skip`; a third state is a dated §4.4 decision and a §17 note.
2. Which asks does "auto approve" cover: only the `tool` gate, or also sandbox violations, signed-in origins, `schedule`, and app-declared kinds? Which app-declared kinds are human-only (the browser handoff), and how does an app declare that?
3. Does "no checks" bypass the deny-read set for reads? Today that set is the one barrier a full-authority remote surface never crosses (§4.6, adversary 3). Bypassing it needs a threat-model amendment.
4. Should connector tools pass the consent gate (canon §8) or keep the attachment-is-the-grant rule (`consent.ts:170`)? On Windows this decides whether a third-party MCP tool has any check at all.
5. What does "signed in" mean? Options: any cookie (today), a cookie-based heuristic, a per-origin user declaration ("I am signed in here"), or dropping the gate for the plugin the user attached. The label on the card and the chip follows.
6. Should sandbox violation approvals become durable grants (visible, revocable, logged) or stay daemon-lifetime state?
7. Is the level per app, global, or both — and if both, does an app's level override the global one in both directions, or only towards more asking?
8. Should an unattended ask under "manual" refuse at once when no surface is attached (canon §4.5), keep the ten-minute deadline, or fall back to the app's level?
9. Should the unminted capabilities `connector`, `sessions.spawn`, `panel.place` be deleted from `GrantCapability` now, or kept for the router app (`PLATFORM.md` Build status names `sessions.spawn` as declared but unbuilt)?

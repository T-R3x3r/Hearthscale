# 05 — Permissions and approvals

Date: 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`. This is a plan, not
code. Every path is relative to `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`.

## The ask

> auto approval of commands and different settings in composer, auto approve,
> manual and no checks at all. the auto approve modelled after LM studios system
> from the blog

> there is a bug with the approval process for websites and files seemingly, i
> dont think the allow all permissions switch does anything? either way this
> needs to be revisited and rolled into the permission level picker inside the
> composer as outlined above somewhere.

> actually there does seem to be something up with the browser plugin too and how
> it says "signed-in" in the settings on any page it visited, which obviously is
> not true. this sign in status seems to not be accurate to when a user is
> actually signed into an account with auto and all of that saved in the cookies.

## Where we stand

Sources: `_research/codebase-permissions.md` (the whole file, in particular §§3, 4,
6, 7, 9, 10), `_research/codebase-canon-digest.md` §5 and §12, `_research/ext-lmstudio-approvals.md`
§§2, 3, 5, and `_research/codebase-desktop-shell.md` §§5.4, 5.5, 6.4. Every line
reference below was re-read in the repository.

### The mechanism today

Canon `PLATFORM.md` §4.4 fixes a seven-step ladder and one switch:

```
1. deny list                                        -> refused, always
2. the resolved path is in the deny-read set        -> ask
3. tool is not mutating and not outbound            -> runs silently
4. the call runs in an enforced quiet sandbox (§9)  -> runs silently
5. a durable grant covers it                        -> runs silently
6. the skip is set (per app, then global)           -> runs silently
7. otherwise                                        -> ask
```

`ConsentBroker.gateFor` (`packages/platform/src/consent.ts:153-233`) implements
it. The gate is built per turn at `packages/platform/src/server.ts:1724` with
`cwd = homedir()` and is the single seam the agent loop calls before every tool
body (`packages/agent/src/loop.ts:158`). The state is
`TrustState { global: boolean; apps: string[] }`
(`packages/contract/src/platform.ts:52-56`), stored in `<data>/trust.json` by
`TrustStore` (`packages/platform/src/trust.ts`), read live through
`skipCovers(appId)`, written through `PUT /trust`
(`packages/platform/src/server.ts:693-711`).

Grants are `Grant { principal, capability, subject, label, createdAt }`
(`platform.ts:40-48`) in `<data>/grants.json`, with `GrantCapability` =
`fs.read | fs.write | connector | sessions.spawn | panel.place | schedule | reader | origin.read`
(`platform.ts:27-35`). Three of those eight have no minting path anywhere:
`connector`, `sessions.spawn`, `panel.place`. Every grant add and revoke writes
`<data>/authority.jsonl` and emits `grant/changed`.

The surfaces: the in-transcript `PermissionAsk`
(`apps/desktop/src/renderer/src/shell/ChatView.tsx:2142-2330`), the session-less
`GlobalAskBody` (`.../shell/Shell.tsx:1502-1625`), the Permissions page
(`.../shell/settings/pages/Permissions.tsx`) and `GrantGroups.tsx`, and the
per-app page (`.../shell/settings/pages/App.tsx:195-225`).

### Bug 1 — "the allow all permissions switch does nothing"

Three causes, all real.

**(a) The two loudest cards never read the switch.** The gate is not the only
place a card is raised.

| Card | Raised at | Reads `trust`? |
| --- | --- | --- |
| `tool` (file write, unsandboxed `bash`, app tools) | `consent.ts:199` | yes, step 6 |
| `sandbox.violation` | `sandbox.ts:420, 434` through `apps.ts:828-840` | **no** |
| `origin.read` | `apps.ts:1616` (`gateOrigin`) | **no** |
| `app:<id>/<kind>` | `apps.ts:1147` | **no** |
| `schedule`, `connector.tools`, `connector.login`, `app.dev`, `root` | outside the gate | **no** |

On Windows with the sandbox enforced, `bash` leaves the gate at step 4 with
`by: 'sandbox'` before step 6 is ever reached; the tool body then raises its own
violation card on any write outside `~/Hearthscale/Chat` or any network host, and
that card never consults `trust`. The origin card is raised after an app tool
returns, also outside the gate. So the two cards a user actually sees keep coming
with the switch on. Canon §4.4 says the opposite: the skip "covers every call of
that app that would otherwise ask — every mutating call and every outbound one,
including `bash` and every connector tool".

**(b) The one card the switch does silence is rare.** With the skip on, the gate
silences a `write`/`edit` outside an `fs.write` grant, an unsandboxed `bash`, and
app tools flagged mutating or outbound. Chat's file kit already reaches `~` and
most writes land inside the sandbox workspace. The app-tool branch is reached by
no bundled app at all: `bundled/browser/app.json` does declare eighteen tools
`outbound` and four (`click`, `input`, `send_keys`, `select_dropdown`)
`mutating`, but the browser publishes them as a connector
(`publishes.connector: "browser"`), so they arrive at the gate with
`tool.origin === 'connector'` and leave the ladder at the short circuit on
`consent.ts:170`, above the mutating test. `bundled/chat/app.json` declares no
tools of its own. There is almost nothing left for the switch to do.

**(c) The page gives no sign that anything happened.** `PUT /trust` emits no
event — `PlatformEvent` (`platform.ts:405-432`) has no member for it.
`GrantGroups.tsx:66-71` reads `trust` once on mount; `Permissions.tsx:69-72`
stores the reply in its own state only. After the flip the per-app "Skip
approvals" toggles in the same page do not move and their lists do not fold. A
second paired surface never learns at all.

### Bug 2 — "signed-in on any page it visited"

The chain is exact and every link is in the repository:

1. `apps/desktop/src/main/index.ts:318-322` —
   `ipcMain.handle('hs:browser-authenticated')` returns
   `session.defaultSession.cookies.get({ url: origin })` and answers
   `cookies.length > 0`. **Any cookie counts**: a consent banner's choice, an
   analytics id, an A/B bucket, an anonymous session id.
2. `apps/desktop/src/renderer/src/browserDriver.tsx:151-155` puts that boolean on
   every `PageInfo` as `authenticated`.
3. `bundled/browser/backend.js:884-889` — `gated(out, text)` attaches
   `gate: { origin, authenticated }` to every result carrying an origin, and
   because `after()` returns `stateOf()`, every browser tool carries it.
4. `packages/platform/src/apps.ts:1591` sees `outcome.gate.authenticated` and
   calls `gateOrigin`, which raises one `origin.read` ask per origin and, on yes,
   mints a grant labelled `chat may read <origin> signed in`.
5. `GrantGroups.tsx:278-281` renders every `origin.read` grant with the chip
   `signed in`; `ChatView.tsx:2221` says "a site you are signed in to".

So "signed in" means "this origin has at least one cookie in the profile", which
is nearly every commercial site on first visit. The word overstates the
measurement, and the volume of cards is what makes the origin gate feel broken.

### What already exists and is worth keeping

The gate is one seam and the renderer never decides. Grants are
principal-scoped, deduped, revocable, listed on `GET /grant` and logged. The
deny-read set is computed once at boot (`deny-read.ts:11-59`) and applied in the
gate, `/fs/list`, `/fs/read` and the sandbox policy. Cards render core-computed
facts and keep app prose separate. `POST /ask/:id` re-resolves any riding path on
the daemon.

### What is missing

- A permission level anywhere. `packages/ui/src/Composer.tsx:19-27` declares
  `AgentPermissionMode = 'manual' | 'auto' | 'trusted' | 'bypass'` with a
  `PERMISSION_MODES` copy table and a `ComposerPermissionControl` prop; **no file
  in the repository passes `permission=`**, and the desktop defines its own
  composer at `ChatView.tsx:1334`. Four modes, no consumer: dead code under
  principle 2.
- `consent.ts:170` returns `{ run: true, by: 'grant' }` for **every** connector
  tool before the mutating test. No connector tool ever asks, at any setting. On
  Windows `canFenceConnectors()` is false (`sandbox.ts:170-172`), so a
  third-party MCP server has neither a fence nor a card.
- Canon §4.5's unattended behaviour. `consent.ts:73-96` has no attached-surface
  check, raises no notification and caps nothing; an unattended turn parks ten
  minutes per ask. §4.5's own status sentence — "Today the loop awaits a consent
  with no deadline, which holds a headless session forever" — is itself stale:
  `ASK_DEADLINE_MS = 10 * 60_000` at `consent.ts:23`.
- Two asks render with the wrong card: `schedule` (`apps.ts:1261`) and
  `roots.request` (`apps.ts:1043`) carry no `sessionId` and no `path`, so they
  fall through `GlobalAskBody` to the file-open branch at `Shell.tsx:1600-1624`.
  The `root` answer then carries no `grant.path`, so `apps.ts:1047` returns
  `null` and the app gets no root.
- **The deny list and the deny-read set do not reach a shell command.** The gate
  applies the deny list only when `tool.mutating && path` (`consent.ts:158-161`)
  and the deny-read test only when a path resolved (`consent.ts:163`), and
  `pathOf` (`consent.ts:239-246`) resolves a path for `read`, `write` and `edit`
  and for nothing else. A `bash` command carries no path. Where §9 enforces, the
  sandbox policy carries both lists instead (`sandbox.ts:255-261`:
  `denyWrite = [dataRoot, appsDir]`, `denyRead` from the same set); where it
  reports `none`, nothing carries them for a command. This is the permissions
  digest's finding 9, and it decides how the floor may be printed — see D-4.
- **A third shell card shape nothing has classified.** `sandbox.ts:415-425`
  raises `sandbox.violation` with facts `{ tool: 'bash', command, notPreChecked: true }`
  — no `paths`, no `hosts` — for any command that passes the 10 s quiet wall.
- **The gate resolves a relative path against the wrong root.** `gateFor` is
  built with `cwd = homedir()` (`server.ts:1724`) while the file kit resolves
  against the root subject it was built with (`files.ts:106-112`,
  `apps.ts:958-966`). For chat the root is `~`, so they agree; for any app whose
  root is its data directory the gate decides on a different absolute path than
  the one the kit will open — it can pass a write the kit refuses, and it tests
  the deny-read set against a path nothing will read. Digest finding 7.
- **An app under `sandbox: 'own'` ignores the switch.** `consent.ts:165-166`
  makes `own` skip the whole silent block, so every tool of such an app asks,
  reads included. §9 ("every tool that runs under it is ask-tier") and §4.4 (the
  skip "covers every call") already contradict each other and the code follows
  §9. Digest finding 10. No bundled app declares it; the conflict is still canon
  and must be settled here.
- **`schedule` has no level semantics at all.** The first runtime
  `schedule.create` raises a card and mints a `schedule` grant
  (`apps.ts:1250-1265`) with no `sessionId` and no `signal`.

## What we copy, and from whom

Everything in quotation marks was fetched from the named URL by
`_research/ext-lmstudio-approvals.md`; the placement claim is marked inferred
there and is repeated as inferred here.

**LM Studio Bionic 1.1.0** (2026-08-27) — <https://lmstudio.ai/changelog/bionic-v1.1.0>
and <https://lmstudio.ai/blog/how-auto-review-works>. This is the system Simon
means. Changelog, verbatim: "Composer controls for **disabled, manual review,
auto review, and allow-all** shell modes."

Copied: the **placement** (a control on the message box, not a settings-only
switch — inferred from "Composer controls for … shell modes" plus "Bionic's
command approval menu"); the **shape** (a small number of named levels rather
than a checkbox matrix); the **plain-noun naming** with no scare words; the
**hard ceiling printed with the picker** — "If a command is too destructive … we
never run it, even if the user explicitly allows it."

Adapted: Bionic's levels gate the shell only, with MCP tools on a separate
per-tool grant. Hearthscale's level gates every tool class, because the core
already computes `mutating` and `outbound` for every tool and one dial over both
is simpler than two dials.

Not copied: Bionic's fourth level, **Disabled**, which removes the shell tool
from the model entirely. Hearthscale has no level that takes a tool away,
because the tool set is resolved from the app's manifest at the turn boundary
and a level that edited it would be a second place a capability lives beside the
manifest and the grant list. A user who wants an app without a shell installs an
app without a shell. That sentence is dated in the `DESKTOP.md` D19 change below,
because `packages/ui/src/Composer.tsx:14-18`'s "There is no 'off'" is a
design-system assertion and not a decision.

Not copied: the Auto Review pipeline. **Open question 9** puts that decline to
Simon, because it is this plan's largest departure from his own words. Bionic
parses each command to an AST (mvdan/sh, BSD-3-Clause, <https://github.com/mvdan/sh>;
PowerShell's own parser, MIT), extracts a `ShellCapability`, matches it against a
rule DSL, and falls back to a reviewer subagent scoring risk, authorisation and
correctness. That is 11,651 tests of machinery to reach a claimed 82 %
auto-approval. Hearthscale already owns the deterministic half in a stronger
form: the sandbox's **quiet tier** (`PLATFORM.md` §9) is enforcement, not
analysis, so it cannot be talked past. Building a second, weaker analyser beside
it fails principle 5.

Three Bionic rules are recorded here for the day a reviewer ever lands: reject
unknown AST shapes rather than guessing; reject every environment-variable
assignment; and "we never tell the model if a command is rejected. We always fall
back to the human."

**Codex CLI** — <https://learn.chatgpt.com/docs/agent-approvals-security>. Copied
the conceptual split, verbatim: "Sandbox Mode defines *what operations are
technically possible*; Approval Policy determines *when user confirmation is
required*." Hearthscale keeps the sandbox tier (§9) and the level as two
independent dials. Also copied the shape of the legacy ladder
`suggest | auto-edit | full-auto` — files silent, commands still asking — which is
a cut **by tool class, not by a risk score**, and is the direct ancestor of the
design below.

**Claude Code** — <https://code.claude.com/docs/en/permission-modes>. Copied one
structural idea: a published list headed *"Actions no mode auto-approves"*, and
the rule "Deny rules block in every mode, including `bypassPermissions`."
Hearthscale states its floor in the picker itself rather than only in a document,
and states the floor's own limit in the same place (D-4).

**Cursor** — <https://cursor.com/docs/agent/security/run-modes>. Copied nothing
in mechanism. Taken as evidence: Cursor's earlier command **denylist** was
publicly broken (<https://www.backslash.security/blog/cursor-ai-security-flaw-autorun-denylist>)
and an env-var allowlist bypass has an advisory (`GHSA-82wg-qcm4-fp2w`). Reason
enough not to build a command-string list at any level.

**Jan, Cline, OpenCode** — surveyed, not copied. Jan is two-state, Cline is a
nine-checkbox matrix, OpenCode is a config-file allow/ask/deny map. None matches
Simon's description.

**Electron** — `session.cookies.get()` returns `Cookie` records carrying
`httpOnly` and `secure`. Verified in the repository at
`apps/desktop/src/main/index.ts:320`, which already calls it. The narrowing in the
Design section uses only fields that call already returns.

## Design

### D-1. Three levels replace the skip. There is one dial, not two

`Manual`, `Auto approve`, `No checks` — Simon's own three words. The skip is
deleted, not kept beside them: canon §4.4's two-state-with-one-skip becomes a
three-state ladder, and principle 3 forbids a boolean surviving next to the
level.

```ts
type PermissionLevel = 'manual' | 'auto' | 'none';

interface LevelState {
  global: PermissionLevel;
  /** An app's own level. Absent means the global one. */
  apps: Record<string, PermissionLevel>;
}
```

`<data>/levels.json` replaces `<data>/trust.json` (deleted, not migrated).
`LevelStore.levelFor(appId)` replaces `TrustStore.skipCovers(appId)`. `GET /level`
and `PUT /level` replace `GET/PUT /trust`. The authority line `skip.changed`
becomes `level.changed` with the label the user saw ("auto approve for chat",
"no checks for every app").

`PUT /trust` replaces the whole state (`server.ts:695-711`). `PUT /level` does
not, because four controls and a second paired surface write it:

```
PUT /level   { app?: string; level: PermissionLevel | null }
             absent `app`      -> the global level; `level` may not be null
             an `app` id       -> that app's entry
             level: null       -> that app's entry is deleted; the app follows
                                  the global level again
reply        the whole LevelState, so the caller redraws from the truth
```

One assignment per request, so two surfaces writing different apps at the same
moment cannot lose each other's change. `GET /level` returns the same shape.

`level: null` has a control, so it is not an unreachable branch: **the per-app
picker carries four options** — *Follow the global level* first, then the three
levels — and the global picker carries three. Without the fourth option an app
whose level was ever set could never follow the default again, and D-2's
override would be one-way in practice. The same component draws both; a `scope`
of `'global'` or `'app'` decides whether the follow option is present.

`AppLeftover.trusted` becomes `AppLeftover.level: PermissionLevel | null`, where
`null` means the app has no entry of its own. The leftover row names a held
level only when it is not `null`.

The noun budget stays at eleven: **Skip** leaves it, **Level** takes its place.

### D-2. The level is per app, with a global default; a per-app level overrides in both directions

The gate only ever knows an app id (`gateFor(appId, …)`), schedules and
unattended turns have no composer, and `DESKTOP.md` D12 already puts a global
control above the groups and a per-app one inside each group. A per-app level may
be lower or higher than the global one — "everything auto except this app" is as
legitimate as its opposite, and a clamp is a rule with no payoff.

### D-3. The level cuts by tool class: the machine, then the network

`Manual` asks for every mutation and every outbound call. `Auto approve` silences
mutations on this machine and keeps the outbound cards. `No checks` silences
both. The core already computes `mutating` and `outbound` per tool, so the cut
costs one comparison, not a classifier.

The semantics, by action class. Every row names a producer that exists in the
repository today:

| Action class | Produced by | Manual | Auto approve | No checks |
| --- | --- | --- | --- | --- |
| File read inside the app's root | `read`, `/fs/read` | silent | silent | silent |
| File read in the deny-read set | `read`, `/fs/read` | **ask** | **ask** | **ask** (floor) |
| File read outside the app's root with no grant | `confine` (`files.ts:106-112`) | refused | refused | refused |
| File write or edit covered by an `fs.write` grant | `write`, `edit` | silent | silent | silent |
| File write or edit elsewhere inside the root | `write`, `edit` | ask | silent | silent |
| Shell command, machine enforces, no violation | `bash` quiet tier | silent | silent | silent |
| Shell violation naming **paths** | `sandbox.violation` | ask | silent | silent |
| Shell violation naming **hosts** | `sandbox.violation` | ask | **ask** | silent |
| Shell command too long to pre-check | `sandbox.violation` with `notPreChecked` | ask | silent | silent |
| Shell command, no enforcement | `bash`, `unsandboxed: true` | ask | silent | silent |
| App tool declared `mutating` | `app.json` flags | ask | silent | silent |
| App tool declared `outbound` | `app.json` flags | ask | **ask, every call** | silent |
| Any tool of an app under `sandbox: 'own'` | the manifest's `sandbox` field | **ask, reads included** | as its class above | as its class above |
| Website access with the browser profile | `origin.read` | ask once per app and origin, mints the grant | ask once per app and origin, mints the grant | silent, mints nothing |
| Connector tool | any attached connector | ask once per app and connector, mints the `connector` grant | same | silent, mints nothing |
| Any ask raised outside a session | `schedule`, `root`, `connector.tools`, `connector.login`, `app.dev` | ask | ask | **ask** (floor) |
| App-declared ask (`app:<id>/<kind>`) | e.g. the browser handoff | ask | ask | **ask** (floor) |
| Write into the platform data root or apps folder | deny-write | refused | refused | refused |
| Any tool of a quarantined app | no agent at all | n/a | n/a | n/a |

Six notes the table cannot carry.

*The host half of a sandbox violation.* `SandboxProvider.violationsFor` already
returns `{ paths, hosts }` separately (`sandbox.ts:378-381`), so the level can
answer a path violation and still raise a card for a host. That is the same
machine-versus-network line the rest of the table draws.

*The command too long to pre-check.* This third card shape is argued, not
inherited. Its consented run is still wrapped (`sandbox.ts:462`, `tier: 'consented'`),
so its write denies still carry `<data>` and `<data>/apps` (`sandbox.ts:259`),
and the network allow set is session level and does not widen for it (the class
note at `sandbox.ts:6-14`). A command that reaches this card is therefore a
machine-side action with the fence still on and no host named, which puts it on
the same side of the line as a path violation: silent at `Auto approve`.

*The unsandboxed shell.* At `Auto approve` an unfenced `bash` runs silently, and
with it the floor of D-4 stops holding for commands. This is not an oversight:
canon §17 already records "a never-auto-approve rule for unsandboxed `bash`" as
**not adopted**, and §4.4 requires the consequence to be stated beside the
control. The picker prints it — see D-4 and D-6. Open question 4 is the place to
reverse it.

*An app under its own sandbox.* `consent.ts:165-166` puts `own` above the whole
silent block, so at `Manual` every tool of such an app asks, a read included.
That is §9's "every tool that runs under it is ask-tier", and it stays. At the
other two levels the level answers, exactly as it does for any other app: the
level is the user's one dial, and an app that authors its own policy is
disclosed on its enable card. §9 and §4.4 disagree on this today; the canon
change below settles it in §9's words for `Manual` and the level's words above
it.

*An outbound app tool has no subject to remember,* so it asks on every call at
both `Manual` and `Auto approve`. Neither bundled app declares one today; the
branch exists because the gate already has it.

*What the table does not cover.* Canon's core tool kit budgets a `find` tool
(§2 tool budget, §13 line 1364) that the repository does not have — the kit is
`read`, `write` and `edit` (`files.ts:124, 204, 231`). `ctx.files.read`
(`apps.ts:1183`) takes a handle, not a path, so it never resolves into the
deny-read set and is a silent read like any other handle read. The deny-read
floor reaches exactly the tools `pathOf` resolves; the slice that builds `find`
extends `pathOf` in the same change, or the floor does not hold for it.

### D-4. The floor holds where the gate can hold it, and the picker says where that is

Nothing the level can reach:

- the deny list (a write into `<data>` or `<data>/apps`) and the deny-read set
  (`.ssh`, `.aws`, `.gnupg`, keychains, browser profile directories, the data
  root), for the tools that carry a path;
- a call whose arguments fail its declared schema;
- a quarantined app, and the `confine` root check;
- an app-declared ask;
- **any ask raised outside a session** — `schedule`, `root`, `connector.tools`,
  `connector.login`, `app.dev`.

The last one is a rule, not a list, and it has a reason the code makes plain.
The level's yes must be recorded (D-8), and the only record a per-call yes has is
the session tree's `consent` entry. An ask raised from an app RPC handler carries
no `sessionId` and no turn (`apps.ts:1250-1265` for `schedule`, `apps.ts:1043`
for `root`), so a silent yes there would be written down nowhere at all, and for
`schedule` and `root` it would also mint a durable grant whose `label` is "what
the user was shown, verbatim" when nothing was shown. So no level answers them.
This subsumes the two connector cards §8 already says survive the skip.

`No checks` therefore does **not** silence the deny-read ask. §4.6 adversary 3
names that set as the one barrier a full-authority paired surface never crosses,
and the level is settable from any paired surface; a level that opened the
keychain folder would be a threat-model change made in a menu. The copy is
honest about it rather than pretending otherwise.

An app-declared ask never auto-answers at any level. An app declares its own kind
precisely because a human must act — the browser's `handoff` asks the person to
solve a challenge in the visible tab. No manifest field is needed to mark that:
**all** app-declared kinds are human-only.

**What the floor rests on, and where it does not reach.** For `read`, `write` and
`edit` the gate resolves an absolute path (`consent.ts:239-246`) and both lists
hold at every level. For `bash` the gate resolves no path, so the gate applies
neither list to a command (`consent.ts:158-163`). Where §9 enforces, the sandbox
policy carries both instead (`sandbox.ts:255-261`) and the fence holds them
whatever the level says. Where §9 reports `none` — macOS and Linux today, whose
providers §13 records as unbuilt — nothing carries them for a command: at
`Manual` the card is the only thing between the model and `<data>`, and at
`Auto approve` and `No checks` there is nothing. That is a property of the
machine, not of the level, and the picker says so in its second foot line rather
than printing a floor the gate cannot hold. It is also why open question 4 names
the platform.

### D-5. Connector tools come under the gate, and the `connector` grant gets its minting path

`consent.ts:170` is deleted. A connector tool is outbound (canon §8), so it falls
to a new step: a `connector` grant for `(app, connector)` makes it silent;
otherwise the first call raises one `connector.use` ask naming the connector, the
tool and the app, and the yes mints

```
{ principal: { kind: 'app', id: '<app>' },
  capability: 'connector',
  subject: '<connector id>',
  label: '<app> may use <connector>',
  createdAt: … }
```

**The gate needs a field it does not have.** `Tool`
(`packages/agent/src/types.ts:46-58`) carries `origin`, `mutating`, `outbound`,
`definition` and `execute`; the connector id survives only inside the composed
tool name `${connector}_${t.name}` (`connectors.ts:756-762`), and splitting that
name would need a rule plus a constraint on connector ids that contain an
underscore. So `Tool` gains one optional field, `connector?: string`, set by
`ConnectorRegistry` where it composes the definition and present exactly when
`origin === 'connector'`. The grant subject and the ask facts read that field.

This closes three holes at once. Canon §8's sentence "Silence comes from a
per-connector durable grant or the skip" becomes true. The orphan
`GrantCapability` value `connector` gains the minting path DESKTOP.md Slice 3
calls "a bug signal, not a fallback". And a third-party MCP server on Windows —
unfenced, per §8's 2026-09-02 decision — finally passes something.

**This changes what `DESKTOP.md` D11 promises, and the canon change says so.**
D11 ends "revoking its permissions leaves its attachments alone: a connector the
user chose is a setting, not a grant", and `AppSupervisor.revoke`
(`apps.ts:530-542`) drops every grant of the app. After this change the
attachment still survives a revoke — it is a binding in the connector registry,
not a grant — but the **use** grant does not, so "Revoke every permission of this
app" makes the next connector call ask again. That is the honest meaning of the
button, and D11's last clause is amended to say it. `PLATFORM.md` §4.3's
capability comment still reads `'connector' // subject: a connector id, with the
slot`, naming a concept D11 deleted; the slot clause goes in the same edit.

The grant is revocable on the Permissions page, so it appears in a third list in
each app group beside **Local files** and **Websites**: **Connectors**. Detaching
the connector revokes it in the same act.

### D-6. The composer carries the picker; the settings page carries the same control

A chip in the composer's action row, left of the `ContextRing`, labelled with the
current level and opening a menu. The menu is `MenuSurface` + `MSection` +
`MItem`s from `packages/ui/src/ShellMenu.tsx` — `MItem` already takes `label`,
`sub` and `checked`, so no new primitive is invented. The chip and its menu ship
as one exported component in `packages/ui` (`PermissionLevelControl`), because
canon rule 13 requires it and because the copy belongs where the choice is made.

The copy:

| Level | Note under it |
| --- | --- |
| Follow the global level (per-app control only) | Uses whatever is set above for every app. |
| Manual | Asks before it changes anything on this computer, and before it reaches anything off it. |
| Auto approve | Changes files and runs commands without asking. Still asks the first time it reaches a website or a connector. |
| No checks | Nothing asks that can be answered inside a conversation. |

Foot of the menu, always: "Some things ask at every level: protected folders and
keys, Hearthscale's own files, an app's own request, and anything asked outside a
conversation."

Foot of the menu, only while `GET /hello` reports the sandbox unenforced: "Shell
commands are not fenced on this computer — protected folders and Hearthscale's
own files are held for file tools, not for a command."

The mark is `LockClosedGlyph` (`lock-fill`) at `Manual` and `LockOpenGlyph`
(`lock-unlock-fill`) at the other two, both already named in
`packages/ui/src/shell-icons.tsx:176-178`. No new icon is drawn or picked.

Changing the level in the composer changes the level of the **app that owns the
session**, immediately, everywhere, and writes one `level.changed` authority
line. There is no session-scoped level and no "remember this?" step: the chip
always shows the current level, so the setting is never invisible.

**The settings page draws the same component, not a `SettingsSelect`.**
`SettingsSelect` (`packages/ui/src/settings.tsx:178-229`) renders a chip and a
menu of items with a per-option `sub` and has no foot line and no help slot,
while the `ToggleRow` it would replace carried both (`settings.tsx:236-254`).
Canon §4.4 and §9 require the unfenced-shell consequence to be stated beside the
control, and D-4's floor line belongs beside every place the level is set. One
component with the two foot lines built in satisfies both surfaces and keeps one
copy of the words. It sits in the two places D12 already reserves — above the
groups (global, three options) and inside each app group and on each app page
(that app, four options).

The old controls are deleted:

- `settings/pages/Permissions.tsx:107-112` — `ToggleRow id="skip" title="Skip approvals for every app"`.
- `settings/GrantGroups.tsx:189` — `ToggleRow title="Skip approvals"` **and** the `hs-fold` wrapper around each group's lists (`GrantGroups.tsx:191`).
- `settings/pages/App.tsx:197-224` — the same toggle and the same fold (`App.tsx:204`).

The fold goes because the grant list is the answer to "what did I allow, and
when", and hiding it behind a level is the opposite of that. Those two wrappers
are the only `hs-fold` consumers in the repository, so the class goes with them
(`packages/ui/src/theme.css:453-472`), leaving `.hs-sess` — the sidebar's own
fold — untouched.

The desktop's in-transcript ask is drawn on `packages/ui`'s existing
`PermissionCard` (`packages/ui/src/PermissionCard.tsx`, exported at
`index.ts:83`), which is a complete dashed permission card with a mark, a label,
a detail line and the two buttons, and which no application file consumes today
while `ChatView.tsx:2142-2330` draws its own copy. Canon rule 13 says the
component comes from `packages/ui`; principle 2 says the unused one does not
stay. `ChatView` keeps only the facts and the per-kind sentence and passes them
as the card's children.

### D-7. One event, so two panes never disagree

`PlatformEvent` gains `{ type: 'level/changed' }`. `PUT /level` emits it. The
Permissions page, `GrantGroups`, the app page and the composer chip all refetch
on it, and a second paired surface learns at the same moment. Without this the
picker makes bug 1(c) worse, because the level is now visible on every message.

### D-8. The record survives every level, and there is a seam that writes it

`ConsentEntry.by` becomes `'user' | 'grant' | 'level' | 'manifest' | 'sandbox'`
— `'skip'` is deleted. Every call the level silences writes a `consent` entry, at
every level including `No checks`, exactly as §4.4 requires: "The skip silences
the prompt, never the record."

The gate's own decisions already reach the record: `loop.ts:158-168` yields a
`consent` step for every non-`'silent'` gate result and `server.ts:1785-1795`
persists it. The two auto-answers this plan adds do **not** happen at the gate —
the sandbox violation is raised inside the bash tool body
(`sandbox.ts:427-446`, reached from the `buildBashTool` callback at
`apps.ts:827-839`) and the origin gate after an app tool returns
(`apps.ts:1591`, `gateOrigin` at `apps.ts:1603-1636`) — and `ToolRun`
(`packages/agent/src/types.ts:30-43`) carries only `sessionId`, `signal`,
`onUpdate`, `file` and `resolve`. So there is a seam to add, and this is it:

```
ToolRun gains   consent(record: { ask: AskKind; decision: 'allowed'; by: 'level' }): void
loop.ts         execute() forwards each such record as a yielded `consent` step,
                with the callId and name of the call whose body raised it
ConsentEntry    gains `ask?: AskKind` — present only on an entry a tool body raised
```

**A call may carry more than one `consent` entry**, and `ask` is what tells them
apart. A `bash` call on an enforcing machine already writes one with
`by: 'sandbox'` when the gate lets it into the quiet tier; a violation the level
answers writes a second with `ask: 'sandbox.violation'` and `by: 'level'`. The
first says how the call entered the tier, the second says how the card was
answered. Without `ask` the two would read as one call with two contradictory
decisions. `PLATFORM.md` §5.2's `consent` table gains the field in the canon
change below.

The level at the time is not copied into the entry. `authority.jsonl` holds every
`level.changed` line with its label, which is the history; `levels.json` is the
state. That is the same split the document already draws for grants.

### D-9. "Signed in" is measured honestly, or not claimed

`hs:browser-authenticated` narrows to

```
cookies.some(c => c.httpOnly)
```

`httpOnly` alone carries the whole argument: a cookie a page's own script can set
is not `httpOnly`, and consent banners, analytics ids and A/B buckets are all
script-set. `secure` adds nothing to that reasoning and only removes matches, so
it is not in the predicate — and the claim that a login cookie on an HTTPS site
is always `Secure` is not a property of the web platform: `Secure` is mandatory
only for `SameSite=None`, and real login cookies are frequently `HttpOnly`
without it. Every such miss is §7.11's one brake failing silently, in the
direction where no card is raised at all.

**The predicate is still not exact, in both directions, and the plan says which.**
It fires where it should not: a server-set anonymous session or bot-management
cookie is `HttpOnly` too — Cloudflare's `__cf_bm` and `cf_clearance`, and the
ordinary `PHPSESSID`, `JSESSIONID`, `ASP.NET_SessionId`, `AWSALB` — so a share of
first visits still raises a card. It misses where it should fire: a token kept in
`localStorage` is not a cookie at all. Neither share is measured, and a name
denylist is the Cursor evidence above. So slice 5 **measures before it decides**:
list the cookies of ten sites Simon is not signed in to, on his own profile, and
read how many carry an `HttpOnly` cookie. Open question 5 holds the decision the
measurement feeds, and it has a second option that does not depend on the number:
one card per app for "read websites through your browser profile", instead of one
card per origin.

Whatever the predicate ends as, the words change to match what is measured. The
card label `PERMISSION · SIGNED-IN ORIGIN` becomes
`PERMISSION · YOUR BROWSER PROFILE`, and the sentence becomes:

> chat wants to read `mail.google.com` through your browser profile — the site's
> cookies go with the request, so it reads what your account can see. Allowing
> covers this origin from now on.

The grants chip `signed in` becomes `reads as you`. The `origin.read` grant label
becomes `chat may read <origin> through your browser profile`. The empty state in
`GrantGroups` ("a site is granted the first time the agent reads it signed in")
follows the same wording, and so do the three comments that state the old
measurement: `apps/desktop/src/main/index.ts:314-316`,
`apps/desktop/src/renderer/src/browserDriver.tsx:12` and
`apps/desktop/src/renderer/src/shell/ChatView.tsx:2127`.

Nothing else about the origin gate changes: it is still one card per app and
origin, still a durable grant, still §7.11's one brake.

### Process boundaries

Everything above lives in `hearthp` except two pieces. The cookie predicate is in
the Electron main process, because only the client holds the browser profile —
`apps/desktop/README.md:36-38` keeps it there and the browser plugin never sees
cookies. The picker is renderer UI. `hearthd` is untouched: a level is an
authority question and §2 rule 1 keeps authority out of the inference plane.

### What this plan assumes, and what it provides

Assumed from elsewhere: the sandbox stays as §9 describes and the elevated
Windows setup step is owned by the distribution category (it decides whether the
quiet tier exists at all); the Permissions page keeps D12's grouping; onboarding
(blocked on a human design pass, §14) decides whether first run mentions the
level at all. The composer's action row is **not** assumed: `DESKTOP.md` D17
decides the composer's `+` menu contents and says nothing about the action row's
shape, so no canon decides where the chip sits. That is open question 7 and the
reason slice 7 is `[needs Simon]`.

Provided to other categories: `GET/PUT /level` and the `level/changed` event; the
`connector` grant, which the connectors and plugins category can list, revoke and
count; `Tool.connector`, which any surface naming a connector tool can read; the
corrected origin measurement and copy, which the browser category inherits; a
`consent` record with `by: 'level'` and an `ask` field for any future audit
surface; and the deletion of the four-mode `AgentPermissionMode` vocabulary,
which the design system category no longer has to reconcile.

## Build order

Slices 3, 4 and 5 do not start until the questions that decide their content are
answered: **Q3, Q4, Q8 and Q9 for slice 3, Q6 for slice 4, Q5 for slice 5.** Q6 does
not tune slice 4, it decides whether slice 4 mints a capability or deletes one,
so both shapes are written below. Slice 2 waits on Q1 only for its default value.

**1. Write the decision into canon.** [needs Simon]
*Goal:* the three levels exist as a dated decision before any code implements
them.
*Changes:* every edit listed under "Canon changes" in `docs/PLATFORM.md`,
`docs/DESKTOP.md` and `docs/SOMEDAY.md` — every site listed there, not the
headline ones only. No code.
*Why first:* `AGENTS.md:22` — "a decision that is in neither plan is not
decided", and this reverses §4.4, §17, §9, D11 and D12. Simon's approval of this
plan is the decision; the slice is the writing down.
*Verified:* `grep -n "skip" docs/*.md` returns nothing about approvals; no
sentence anywhere still says "two-state, with one skip"; the noun budget lists
Level, not Skip; §17 holds one dated line about the model, not a claim and its
reversal.

**2. The level replaces the skip, end to end.** [agent]
*Goal:* one dial, one file, one route, one event, and the settings page moves
when it is flipped.
*Changes:*

- `packages/contract/src/platform.ts` — `TrustState` deleted, `PermissionLevel`
  and `LevelState` added, `ConsentEntry.by` loses `'skip'` and gains `'level'`,
  `ConsentEntry` gains `ask?: AskKind`, `PlatformEvent` gains `level/changed`.
- `packages/contract/src/app.ts:177-190` — `AppLeftover.trusted` becomes
  `AppLeftover.level: PermissionLevel | null`.
- `packages/platform/src/trust.ts` deleted, `levels.ts` added;
  `packages/platform/src/index.ts:11` re-export follows.
- `packages/platform/src/boot.ts:119, 124, 209, 263, 307` — `TrustStore` becomes
  `LevelStore` in the construction and in all three consumers.
- `packages/platform/src/apps.ts:146` (`AppsOptions.trust` becomes `levels`),
  `:418` (`leftoverIds` counts the apps with their own level), `:436-438`
  (`removeLeftover` drops the app's level entry, so a per-app level does not
  outlive the app and return to a reinstall of the same id).
- `packages/platform/src/server.ts` — `/trust` deleted, `/level` added with the
  event and the `level.changed` authority line; `server.ts:1001` writes
  `level` in place of `trusted`.
- `packages/platform/src/authority.ts` — `skip.changed` deleted, `level.changed`
  added.
- `packages/platform/src/consent.ts` — step 6 becomes the level. **The predicate
  is not `levelFor(appId) !== 'manual'`**: step 6 runs silently when the level is
  `none`, or when the level is `auto` **and** `tool.outbound` is false. An
  outbound app tool still asks at `Auto approve` (D-3).
- `packages/platform/src/consent.ts` and `server.ts:1724` — `gateFor` loses its
  `cwd` parameter and `pathOf` resolves against the root the tool was built with;
  `packages/agent/src/types.ts` gives `Tool` a `root` for the file kit and
  `packages/agent/src/tools/files.ts` sets it. `homedir()` stops being an input.
  This is digest finding 7: today the gate decides on a different absolute path
  than the kit opens for any app whose root is not `~`.
- `packages/agent/src/types.ts:66` and `packages/agent/src/loop.ts:25` —
  `GateResult.by` and the yielded step lose `'skip'` and gain `'level'`.
- `apps/desktop/src/renderer/src/api.ts` — `getTrust`/`setTrust` deleted,
  `getLevel`/`setLevel` added.
- `settings/pages/Permissions.tsx` (the `skip` `ToggleRow` and the leftover row's
  `trusted` line at `:157-181`), `settings/GrantGroups.tsx`,
  `settings/pages/App.tsx` — the three `ToggleRow`s and the two `hs-fold`
  wrappers deleted, three level controls added, all four surfaces refetching on
  `level/changed`.
- `apps/desktop/src/renderer/src/shell/settings/search.ts:103-115` — the
  settings-search entry `id: 'skip'`, titled "Skip approvals for every app",
  becomes `id: 'level'`, "Permission level", "Manual, Auto approve or No
  checks", keywords `approve trust skip`.
- `packages/ui/src/theme.css:453-472` — the `.hs-fold` rules deleted, `.hs-sess`
  kept; `packages/ui/CLASSES.md` holds no `hs-fold` row to remove and `hs-sess`
  stays, so the table changes only if the audit finds the missing row worth
  adding; `.design-sync/config.json` is unchanged because no component enters or
  leaves. `packages/ui` rebuilt — the desktop consumes `dist`.
- `<data>/trust.json` is not read or migrated.

*Verified:* set the global level to Auto approve in settings; the app group's
control follows without a reload. Ask chat to write a file outside
`~/Hearthscale/Chat` — no card. Set the app itself to Manual with the global one
still Auto approve — the card returns for that app only. Set the app back to
*Follow the global level* — no card. Check `authority.jsonl` for one
`level.changed` line per flip. Remove a left-behind app and confirm its level
entry is gone from `levels.json`.

**3. The level reaches the sandbox and the origin gate.** [blocked: Q3, Q4, Q8, Q9]
*Goal:* the two loudest cards obey the dial — the runtime half of bug 1 — and
every automatic yes is written down.
*Changes:*

- `packages/agent/src/types.ts` — `ToolRun` gains `consent(record)`;
  `packages/agent/src/loop.ts` — `execute` forwards each record as a yielded
  `consent` step carrying the call's `callId` and `name`;
  `packages/platform/src/server.ts:1785-1795` — the persisted entry carries
  `ask`. This is the seam D-8 names; without it no auto-answer can be recorded.
- `packages/platform/src/apps.ts:827-839` — the `buildBashTool` ask callback
  consults `levelFor` and the facts, as a **three-way** branch, because
  `sandbox.violation` has three shapes: facts carrying `paths` auto-answer at
  `Auto approve` and `No checks`; facts carrying `hosts` auto-answer only at
  `No checks`; facts carrying `notPreChecked` and neither of those auto-answer at
  `Auto approve` and `No checks`. Facts carrying both `paths` and `hosts` follow
  the `hosts` rule. Every auto-answer calls `run.consent` with
  `{ ask: 'sandbox.violation', decision: 'allowed', by: 'level' }`.
- `packages/platform/src/apps.ts:1603-1636` — `gateOrigin` returns silently at
  `No checks`, calling `run.consent` with `ask: 'origin.read'` and minting no
  grant, because a grant's `label` is "what the user was shown, verbatim" and
  nothing was shown.

*Verified:* with the sandbox enforced and Auto approve set, ask chat to `bash` a
write into `~/Documents` — no card, the write lands, and the session log holds
two `consent` entries for that call: `by: 'sandbox'` with no `ask`, and
`by: 'level'` with `ask: 'sandbox.violation'`. Ask it to `curl` a host — the card
appears, naming the host. Run `sleep 12 && echo done` — no card at Auto approve,
one card labelled "not pre-checked" at Manual. Switch to No checks — no card in
any of the three. Switch to Manual — all three return.

**4. Connector tools come under the gate.** [needs Simon: Q6]
*Goal:* the level means something for MCP, and the `connector` capability stops
being dead vocabulary.
*If Q6 answers "the first-use card" (recommended):*

- `packages/agent/src/types.ts` — `Tool` gains `connector?: string`;
  `packages/platform/src/connectors.ts:756-762` sets it where the definition is
  composed, so the gate never parses `${connector}_${tool}`.
- `packages/platform/src/consent.ts` — the connector short-circuit at line 170
  deleted; a connector tool is outbound and falls to a `connector` grant check on
  `tool.connector`, then to the level, then to a `connector.use` ask. New ask kind
  `connector.use` with facts `{ connector, tool }`.
- `packages/platform/src/server.ts:857-895` — detaching a connector revokes the
  grant in the same act.
- `ChatView.tsx` `sessionCardKind` (`:2127-2135`) and the ask body gain the
  `connector.use` label and sentence. `GrantGroups.tsx` gains the **Connectors**
  list per app group, with the chip `may use`.

*If Q6 answers "the attachment alone":* the slice inverts. `consent.ts:170` stays
and gains the comment that names the attachment as the grant;
`packages/contract/src/platform.ts:27-35` loses `connector` from
`GrantCapability`; `GrantGroups.tsx`'s **Other** list drops it; `DESKTOP.md`'s
"three without a minting path" becomes two; and the plan accepts in writing that
on Windows a third-party connector has neither a fence nor a card at any level.
No `Tool.connector` field is needed. D-5, §8's canon change and the D11
amendment are all withdrawn.
*Verified (first branch):* with the browser attached and Manual set, ask chat to
open a page — one card naming `browser`; the second action raises none. Revoke
the connector grant on the Permissions page — the next action asks again. Use
"Revoke every permission of this app" — the next action asks again and the
attachment is still listed. Set No checks — no card at all, and the `consent`
entries still appear in the session log.

**5. The origin measurement and its words.** [needs Simon: Q5]
*Goal:* bug 2 — "signed in" stops meaning "has a cookie".
*Changes:*

- **First, the measurement, before any predicate changes.** On Simon's own
  profile, list `session.defaultSession.cookies.get({ url })` for ten sites he is
  not signed in to and count how many carry an `HttpOnly` cookie. The number
  decides whether the predicate is enough on its own or Q5's second option wins.
- `apps/desktop/src/main/index.ts:318-322` — the predicate, and the comment at
  `:314-316` that states the old measurement.
- `apps/desktop/src/renderer/src/browserDriver.tsx:12` — the same comment.
- `ChatView.tsx:2127` (the comment), `:2162-2221` (the label and sentence).
- `GrantGroups.tsx:278-281` — the chip and the Websites empty state.
- `apps.ts:1628` — the grant label.

*Verified:* the measurement is written down first, with the ten site names and
their counts. Then: sign in to a real account (Gmail, GitHub) in the panel, ask
chat to read it — one card, with the new wording. The Permissions page shows one
Websites row reading `reads as you`. Visit five ordinary sites afterwards and
count the cards — the count must match what the measurement predicted, or the
slice stops and Q5 is re-asked rather than the predicate being tuned by name.

**6. The ask surface tells the truth when nobody is there.** [agent]
*Goal:* canon §4.5, which is already decided and unimplemented, and which the
level makes visible — an unattended turn at Manual should refuse, not park. This
is what §4.5 has always described; the level only makes it reachable.
*Changes:*

- `packages/platform/src/server.ts` — an attached-stream counter beside the
  `/event` route: `bus.subscribe(enqueue)` at `server.ts:1423` increments it and
  the `stream.onAbort` handler decrements it. **A bus subscriber is not a
  surface**: `EventBus.listeners` (`server.ts:114-125`) is private and
  permanently holds two internal fan-outs registered at boot (`boot.ts:271`,
  `boot.ts:369`), so `listeners.size > 0` is always true and a check on it would
  never fire.
- `packages/platform/src/boot.ts` — the counter is created here and passed both
  to `ServerOptions` and to `ConsentBrokerOptions` as one reader function, since
  the broker is constructed before the server.
- `packages/platform/src/consent.ts:73-96` — before parking, read that function;
  with no attached stream, record the ask, emit `notify`, and fail at once with
  `consent.unattended`; cap open asks per session.
- `Shell.tsx:1502-1625` — one arm each for the `schedule` and `root`-with-`shape`
  asks, which currently fall to the file-open branch at `:1600-1624` and answer
  without the `grant.path` `apps.ts:1047` needs.

*Verified*, in two halves with a vehicle, because no route creates a schedule
(`server.ts:1068` exposes only `GET /schedule`) and neither bundled app declares
`contributes.schedules` or calls `roots.request`:

- Build a throwaway app, dev-link it with `hearthscale dev`, declare one
  `contributes.schedules` entry whose prompt is "write a file called note.txt",
  and give its backend a button that calls `ctx.roots.request` and
  `ctx.schedule.create`.
- *Half one, unattended.* Run `hearthp` standalone through the dev runner with no
  surface attached and let the schedule fire. The scheduled turn's `write` lands
  inside the app's root with no `fs.write` grant, so it reaches step 7 and asks.
  Read the log: the turn ends with `consent.unattended` in seconds, not ten
  minutes, and a notification is recorded. Repeat with the app at Auto approve:
  the turn completes and the file is written.
- *Half two, the two cards.* With the desktop attached, press the button. The
  `root` card draws as a folder request and its answer carries `grant.path`, so
  `apps.ts:1047` returns a root instead of `null`; the `schedule` card draws as a
  schedule request and the yes mints the `schedule` grant. Neither draws as
  "Open ?".

**7. The composer picker, and the ask card comes from `packages/ui`.** [needs Simon: Q2, Q7]
*Goal:* the dial where Simon asked for it, drawn from the one component library.
*Changes:*

- New `packages/ui/src/PermissionLevelControl.tsx` (chip plus menu, built from
  `MenuSurface`/`MSection`/`MItem`, the two lock glyphs, the copy and both foot
  lines of D-6, a `scope` of `'global' | 'app'` deciding the fourth option),
  exported from `packages/ui/src/index.ts`, with its row in
  `packages/ui/CLASSES.md` and its entry in `.design-sync/config.json`, and
  `packages/ui` rebuilt — the desktop consumes `dist`.
- `packages/ui/src/Composer.tsx` — `AgentPermissionMode`, `PERMISSION_MODES`,
  `ComposerPermissionControl`, the `permission` prop and its menu branch
  **deleted**; the four-level vocabulary has no consumer and contradicts the
  three. `packages/ui/src/index.ts:65-70` — the `ComposerPermissionControl` and
  `AgentPermissionMode` re-exports deleted with them.
- `ChatView.tsx:2142-2330` — the ask body renders inside `packages/ui`'s
  `PermissionCard`, which supplies the frame, mark, label, detail and the two
  buttons; `ChatView` keeps the facts and the per-kind sentence as its children.
  `.design-sync/previews/PermissionCard.tsx` stays as the component's preview.
- `ChatView.tsx:1455-1542` — the chip in the action row, left of the
  `ContextRing`.
- `Shell.tsx` — the level fetched with the rest of the shell state and refetched
  on `level/changed`; the settings pages use the same control.

*Needs Simon:* the chip's exact placement, size and mark against a composer he
has been tuning by the pixel, and whether the transcript card's look survives the
move to `PermissionCard`. No canon decides the action row's shape.
*Verified:* open a chat, set Auto approve from the chip, watch the Permissions
page follow without a reload; send a message that writes a file — no card; a
message that opens a new website — one card, drawn on `PermissionCard`. Set the
app to *Follow the global level* from the settings page — the chip follows.

## Open questions for Simon

1. **What is the level on a fresh install?**
   *Blocks:* slice 2 (its default value). It decides what a first-time user
   meets. *Recommended:* `Manual` globally — it is what canon ships today (the
   skip defaults off) and the quiet tier already silences most shell work on an
   enforced machine. *If Auto approve instead:* first run is quieter, but the
   product hands out its own middle level before the user has seen a single card,
   and §4.4's hazard argument cuts the other way.

2. **Is the level ever per session, or only per app?**
   *Blocks:* slice 7. Simon asked for it "in composer", which reads as per
   conversation. *Recommended:* per app only. The gate knows an app, schedules
   and unattended turns have no composer, and a session level is a fourth place a
   permission can live. *If per session:* `gateFor` already carries `sessionId`,
   so it is reachable — but the settings page can no longer show the truth for a
   running conversation, and the level has to be stored per session somewhere.

3. **May `No checks` silence the deny-read ask?**
   *Blocks:* slice 3, and the D-3 row. *Recommended:* no. §4.6 adversary 3 makes
   that set the one barrier a paired remote surface never crosses, and the level
   is settable from any paired surface. *If yes:* §4.6 needs a dated amendment,
   and "No checks" becomes literally true at the cost of a keychain read that no
   card ever names.

4. **May `Auto approve` run an unsandboxed shell command silently — and on which
   platforms does that ship?**
   *Blocks:* slice 3, the D-3 row "Shell command, no enforcement", and the first
   Deferred entry. §13 records the macOS and Linux providers as unbuilt and
   reporting `none`, so on every non-Windows machine `Auto approve` and
   `No checks` mean the same thing for `bash` **on the day this lands**, and D-4's
   floor stops holding for commands there (the deny list and the deny-read set
   never reach a `bash` call in the gate). *Recommended:* yes, with the
   consequence printed in the picker's second foot line and accepted as a dated
   decision rather than a deferral — this is what §17 already decided for the
   skip, and a command denylist is ruled out by the Cursor evidence. *If no:*
   `Auto approve` keeps the unsandboxed card where §9 reports `none`, the middle
   level is worth little on two of three platforms, §17's "not adopted" line
   needs a second dated reversal, and the D-3 row becomes `ask | ask | silent`.
   Either answer must also say **which platforms launch ships**, because that is
   what turns this from a deferral into a decision.

5. **What word replaces "signed in", and is the unit the origin or the profile?**
   *Blocks:* slice 5. *Recommended:* measure first (slice 5's first step), then
   keep one card per origin on `httpOnly` alone, with the card saying "through
   your browser profile — the site's cookies go with the request" and the chip
   saying `reads as you`. *Second option, which does not depend on the
   measurement:* one card per **app** — "chat may read websites through your
   browser profile" — minting one grant instead of one per origin. That is a
   quieter surface and an honest sentence, at the cost of a coarser brake on
   §7.11. *Either way:* the residual is stated in both directions — an
   `HttpOnly` anonymous or bot-management cookie still raises a card, and a token
   in `localStorage` still raises none.

6. **Does a connector's first use raise a card, or is the attachment alone the grant?**
   *Blocks:* slice 4 entirely — the two answers are opposite changes to different
   files, so the slice is written twice above. *Recommended:* the first-use card,
   one per app and connector, minting the `connector` grant. It makes §8 true,
   gives the orphan capability a minting path, and puts one check in front of an
   unfenced third-party MCP server on Windows. It also changes what "Revoke every
   permission of this app" does, and D11's last clause is amended to say so.
   *If the attachment alone:* delete `connector` from `GrantCapability` instead,
   and accept that on Windows a third-party connector has neither a fence nor a
   card at any level.

7. **Where does the chip sit, and what is its mark?**
   *Blocks:* slice 7. No canon decides the composer's action row — D17 decides
   the `+` menu only — so this is undecided rather than inherited.
   *Recommended:* left of the `ContextRing`, closed lock at Manual and open lock
   at the other two, both already named in `shell-icons.tsx`. *If three distinct
   marks:* one new Remix Icon pick, named in `shell-icons.tsx`, with the
   `.design-sync` entry and the rebuild that goes with it.

8. **May an app's level be lower than the global one?**
   *Blocks:* slice 3 (whether the sandbox and origin auto-answers read the app's
   level or the stricter of the two) and slice 2's control shape.
   *Recommended:* yes — a plain override in both directions, so "everything auto
   except this app" is expressible. *If clamped upwards only:* the settings
   control has to disable the options below the global level and say why, which
   is an explanation on a row that D1 does not allow.

9. **Do we build a command reviewer at all?**
   *Blocks:* slice 3 — if yes, the middle level means something different for
   `bash` and the three-way branch is written against a reviewer's verdict rather
   than the fence's facts. This is the plan's largest departure from Simon's own
   words ("modelled after LM studios system from the blog"), so it is asked
   plainly. *Recommended:* no. The quiet sandbox tier is the deterministic half
   already and it enforces rather than analyses, so it cannot be talked past;
   building a second, weaker analyser beside it fails principle 5. *If yes:* it
   becomes its own slice after slice 3, its parser is a new dependency (mvdan/sh,
   BSD-3-Clause, or PowerShell's own parser, MIT — both new to the project), and
   Bionic's three rules above are its starting constraints.

## Canon changes

Every site that names the skip or that this plan falsifies, with its replacement
text, so slice 1 has something to check against. Twenty-two in `PLATFORM.md`,
five in `DESKTOP.md`, three in `SOMEDAY.md`.

### `docs/PLATFORM.md`

**§2 rule 2** (line 108) — replace the last clause. From: "…unless a durable grant
the user created covers it or the user has set the skip (§4.4)." To: "…unless a
durable grant the user created covers it or the app's permission level covers it
(§4.4)."

**§2, the noun budget** — replace `Skip` with `Level`. The budget stays at eleven:
App, Session, Entry, Tool, Ask, Grant, Principal, Connector, Event, **Level**,
Run.

**§3, the full-authority surface** (line 296) — "grants folders, binds
connectors, sets the skip" becomes "grants folders, binds connectors, sets the
permission level".

**§3, the authority log list** (line 356) — "Pairing, unpairing, grant, revoke,
skip set, app enabled…" becomes "…grant, revoke, level set, app enabled…".

**§4.3, the capability comment** (line 334) — `| 'connector' // subject: a
connector id, with the slot` becomes `| 'connector' // subject: a connector id`.
D11 deleted the slot; the grant D-5 mints has no slot in it.

**§4.4, the opening** (lines 364-365) — replace "So the model is two-state, with
one skip." with: "So the model is three levels — **Manual**, **Auto approve**,
**No checks** — set per app with a global default, and the level is the only
dial. Manual asks for every mutation and every outbound call. Auto approve
silences mutations on this machine and keeps the outbound cards. No checks
silences both. Decided 2026-09-05."

**§4.4, the ladder** (line 376) — step 6 becomes "6. the app's level covers it
(its own, then the global) -> runs silently".

**§4.4, the deny-list bullet** (line 385) — after "holds regardless of the
level", add the limit: "The gate applies it to the tools that resolve a path —
`read`, `write`, `edit`. A shell command carries no path, so under an enforced
sandbox (§9) the policy's own `denyWrite` holds it, and on a machine that
reports `none` nothing holds it but the card."

**§4.4, the skip paragraph** (lines 388-394) — delete it entirely and replace with
the level paragraph: the level is set from any paired surface and from the
composer; it is per app with a global default and a per-app level overrides in
both directions; `Auto approve` silences an unsandboxed `bash` on a machine
without enforcement (§9) and the control says so beside itself; `No checks` never
silences the deny-read ask, the deny list, a schema failure, an app-declared ask,
or **any ask raised outside a session** (`schedule`, `root`, `connector.tools`,
`connector.login`, `app.dev`), because a level's yes must be recordable and only
a session carries the record. Add the action-class table of D-3, including the
`notPreChecked` row and the `sandbox: 'own'` row.

**§4.4, the record sentence** (line 399) — `by: 'grant' | 'skip' | 'manifest' |
'sandbox'` becomes `by: 'grant' | 'level' | 'manifest' | 'sandbox'`. The
following sentence becomes "The level silences the prompt, never the record." Add:
"A call may carry more than one `consent` entry — the gate's, and one for a card
raised inside the tool body — told apart by the entry's `ask`."

**§4.5, the unattended bullet** — delete the last sentence, "Today the loop awaits
a consent with no deadline, which holds a headless session forever." It is
already false: `consent.ts:23` has held `ASK_DEADLINE_MS = 10 * 60_000` since the
broker was written. §15 rule 20 makes a stale status note a defect in its own
right. The rest of the bullet is what slice 6 implements, unchanged.

**§4.5, ask kinds** — replace the list with the shipped set: `tool`, `root`,
`sandbox.violation`, `origin.read`, `connector.use`, `connector.tools`,
`connector.login`, `schedule`, `app.dev`, plus app-defined kinds. Delete
`connector.bind` (D11 deleted the bind card), `reader.promote` (a settings
select), `surface.pair` (its own confirm route) and `manifest.review` (the enable
card). Add: "An app-defined kind never auto-answers at any level."

**§4.6** — add one sentence to the adversary-3 paragraph: "No permission level
crosses the deny-read set; a level set from a remote surface cannot open it."

**§5.2, the `consent` table** (line 547) — the `by` column becomes
`'user' | 'grant' | 'level' | 'manifest' | 'sandbox'`, correcting the existing
omission of `'sandbox'` at the same time, and the row gains `ask?` — the kind of
the card an automatic yes answered, absent on a gate decision.

**§7.8, `sessions.spawn`** (line 1058) — "the target app's skip applies to it like
to any of its turns" becomes "the target app's level applies to it like to any of
its turns".

**§7.11** — replace "The first read of an authenticated origin asks once per
origin" with: "The first read of an origin whose profile holds a server-set
cookie (`HttpOnly`) asks once per origin and per app, and is recorded as a grant;
the card names the browser profile, not a claim about the account."

**§8** (line 1552) — "Silence comes from a per-connector durable grant or the
skip" becomes "Silence comes from a per-connector durable grant or the level. The
first tool call of a connector an app has not used raises one `connector.use`
card and the yes mints that grant (`connector`, subject the connector id)." Keep
the two cards that survive every level, and change "survive the skip" to "survive
every level". At line 1540, "it asks unless the skip is set" becomes "it asks
unless the app's level covers it".

**§9, the shell** (line 1701) — "unless the skip is set, which the settings page
says beside the switch" becomes "unless the level is Auto approve or No checks,
which the picker says beside the level, together with what the fence does not
hold on this machine".

**§9, `sandbox: 'own'`** (lines 1703-1705) — "every tool that runs under it is
ask-tier" becomes "every tool that runs under it is ask-tier at **Manual**, reads
included; at Auto approve and No checks the app's level answers it like any other
call". This settles the §9/§4.4 conflict the code has been resolving on its own
(`consent.ts:165-166`).

**§13, build status** (line 2029) — "the skip in `trust.json` read inside the
decision of §4.4" becomes "the level in `levels.json` read inside the decision of
§4.4".

**§16, the walkthrough** (line 2151) — "send mail → a card, unless the skip is
set" becomes "send mail → a card, unless the app's level covers it".

**§17** — **rewrite the existing bullet** at lines 2324-2326, not only add beside
it. Its resolution clause ("Not adopted: approvals are two-state with one skip,
and the consequences are written in §4.4 and §9") becomes false the day this
lands, and §15 rule 20 makes a note that contradicts its subject a defect. One
dated line replaces both: "**A one-shot egress card after reading untrusted
content**, and a never-auto-approve rule for unsandboxed `bash`. Not adopted;
re-examined 2026-09-05 when approvals became three levels — Manual, Auto approve,
No checks, per app with a global default, replacing the skip and `trust.json`,
which are deleted rather than kept beside them. `Auto approve` still runs an
unsandboxed `bash` silently, and the picker says so beside the level (§4.4, §9)."

### `docs/DESKTOP.md`

**D11, the last clause** (lines 114-125) — "revoking its permissions leaves its
attachments alone: a connector the user chose is a setting, not a grant" becomes:
"revoking its permissions leaves its attachments alone — a connector the user
chose is a setting, not a grant — but it does drop the app's `connector` use
grant, so the next call of that connector's tools asks once more." Only if Q6
answers "the first-use card"; the other answer leaves D11 as written.

**D12** (line 131) — replace the last two sentences. From: "The global skip toggle
stays above the groups; each app's skip is in its group." To: "The global
permission level stays above the groups; each app's level is in its group and on
its page, with a fourth option that follows the global one. Nothing folds: the
grant list is the answer to 'what did I allow', and a level never hides it.
`connector` grants render as a **Connectors** list beside Local files and
Websites."

**The Permissions page description** (lines 377-390) — three edits in one place:
"the three without a minting path (`connector`, `sessions.spawn`, `panel.place`)"
becomes "the two without a minting path (`sessions.spawn`, `panel.place`)"; "the
global skip toggle alone" becomes "the global permission level alone"; "the app's
skip toggle, then the sub-lists, which fold away … while the skip is on and
return when it is off — the app's own page folds its lists and its revoke button
the same way. A group is drawn only once the skip state is known…" becomes "the
app's permission level, then the sub-lists, which never fold".

**The per-app page** (line 451) — "(3) Permissions — the app's skip toggle,
`GrantGroups({ appId })`…" becomes "(3) Permissions — the app's permission level,
`GrantGroups({ appId })`…".

**New D19. The permission level lives in the composer.** "A chip in the composer's
action row shows the level of the app that owns the session and opens a menu of
the three levels, each with one line saying what it does, a foot line naming what
asks at every level, and a second foot line, on a machine with no fence, naming
what the fence does not hold. Changing it changes the app's level everywhere at
once and writes one authority line. There is no session-only level. The chip and
its menu are one `packages/ui` component, used in the composer and on both
settings surfaces; the marks are the existing closed and open locks. The
transcript's permission card is `packages/ui`'s `PermissionCard`, not a copy in
the shell. Decided 2026-09-05."

### `docs/SOMEDAY.md`

**An automatic approval classifier** (line 25) — the entry opens "Approvals are
two-state with one skip", which the amendment must name and replace: "Approvals
are three levels — Manual, Auto approve, No checks." Keep the trigger ("a local
model small enough to run beside the chat model and good enough to be trusted
with it"), but amend the body: the classifier is no longer described as "the way
to make the middle ground safe", because the middle ground now exists without
one. It becomes: a classifier would let Auto approve reach the calls that still
ask. **Not fired.**

**New entry — a per-session permission level.** "The level is per app. A
conversation that should run at a different level than the rest of its app has no
way to say so. _Trigger:_ a task that needs a different level for one
conversation, often enough to be named."

**New entry — durable sandbox path approvals.** "An approved sandbox violation
widens the session's fence for the daemon's life (`sandbox.ts:445` calls
`approve`, which adds to `CoreSandbox.session.read`, `.write` and `.hosts` at
`sandbox.ts:176-186`); it is not a grant, not in the authority log and not on the
Permissions page. At `Manual` a human at least saw the card that widened it. At
`Auto approve` and `No checks` the level answers the card, so the fence widens
with no card, no grant and no authority line — only the `consent` entry in the
session log records that anything happened. _Trigger:_ a user at Manual approving
the same path on more than a few days."

## Deferred

- **A command analyser (Bionic's Shell Judge).** The quiet sandbox tier is the
  deterministic half already, and it enforces rather than analyses. Its old
  trigger — "shipping a platform where §9 reports `none`" — is already met, since
  §13 records the macOS and Linux providers as unbuilt, so this is **not** a
  deferral until the platforms ship: it is open question 4's dated decision, and
  it must be written as one. Open question 9 asks whether the analyser is built
  at all. *Trigger, if 4 and 9 both decline it:* a measured rate of shell cards
  on a non-Windows machine high enough that `Auto approve` is unusable there.
- **An approval classifier.** SOMEDAY's trigger is unchanged and unfired.
- **A per-tool "always allow".** It would add a fourth place a permission lives.
  *Trigger:* a shipped app tool declared `outbound` that asks on every call.
- **Durable grants for sandbox path approvals.** *Trigger:* as in the new SOMEDAY
  entry.
- **Deleting `sessions.spawn` and `panel.place` from `GrantCapability`.** This
  plan gives `connector` its minting path and leaves the other two, which the
  apps category owns. *Trigger:* the router app (`sessions.spawn`) and an app
  placing a panel in another app's window (`panel.place`), or a decision that
  neither ships.
- **A better sign-in measurement than `httpOnly`.** A token in `localStorage` is
  missed, and a server-set anonymous or bot-management cookie is caught.
  *Trigger:* a site Simon is signed into that raises no card, or one he is not
  that raises one — which slice 5's measurement will already have counted.
- **A deny-read floor for a `find` tool.** Canon budgets `find` in the core kit
  and the repository does not have it; `pathOf` resolves `read`, `write` and
  `edit` only, so the floor would not reach it. *Trigger:* the slice that builds
  `find`, which extends `pathOf` in the same change.
- **macOS and Linux sandbox providers.** Not this category. Without them the
  `Auto approve` line about the unfenced shell, and the second foot line about
  what the floor does not hold, are the only honest answers on those platforms.
- **A level shown per turn in the transcript.** The `consent` entry records how
  each call was decided, and now which card an automatic yes answered, but
  nothing draws it. *Trigger:* a user asking "why did that run without asking?".

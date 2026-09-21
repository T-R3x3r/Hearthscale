# 05 — Permissions and approvals

## State against the code — 2026-09-21

Built: every slice, and the remote inference installation approval of the
section below (the sentence "not yet implemented" is that section's 2026-09-20
wording). The 2026-09-11 decision **Levels never ask** (`OPEN-QUESTIONS.md`)
changed what the body below still describes: Full access answers everything,
Auto reviews commands and out-of-reach file reads and writes and never asks,
a review that throws refuses rather than asks, the reviewer runs on the
session's chat card, the parser is tree-sitter and not `mvdan-sh`, and the
level names are Supervised, Auto and Full access. "The floor holds", slice 2's
three-way branch, slice 3's parser and card, and slice 1's search wording read
as the earlier design. macOS fence unverified. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Date: 2026-09-05, revised 2026-09-06. Branch `feat/greenfield`, HEAD `0002c8d`.
This is a plan, not code. Every path is relative to
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`.

## Remote inference installation approval — decided 2026-09-20

An app's installation can require models and executable runtime packages on its
selected inference provider. hearthp coordinates this work, but a different
hearthd device requires explicit approval in that device's Server UI. The
requesting desktop shows pending/denied/expired status; it cannot approve on the
host's behalf. Plan 01's **Runtime extensions and app inference dependencies**
defines the proposed prepared-plan and receipt protocol; plan 13 integrates it
with app adoption. These provisioning operations are not yet implemented.

Approval binds the authenticated requester, target endpoint, explicit owner,
immutable runtime/model graph, resource cost and permissions. An app owner also
pins its verified app artifact and dependency slots; a standalone installation
has a user-library owner without an invented app identity.
Changed digests or permissions require a fresh plan. The granted iroh peer may
submit/read/cancel its own proposal; approve/deny is local administration only.
The proposal carries attributed app identity, not a newly trusted remote app
principal. An inference grant authorizes model use, not installing code or
weights. The global/per-app tool skip, shared account and platform pairing do
not answer this approval. A remote surface connected to a local platform does
not decide locality: the authenticated hearthp-to-hearthd channel does.

Same-host work is disclosed and approved within the app Install action; it does
not require a second Server prompt. The platform commits through authenticated
local administration, and apps themselves receive no administrative token.
Already-fulfilled receipts require no new installation approval. New remote
installations, including updates, always return to the host's approval inbox.
Nothing here exposes remote filesystem paths, commands, keychain operations or
the existing `/local/*` router. Declining, disconnecting or allowing a request
to expire cannot be interpreted as approval.

**Event integration — reviewed 2026-09-21.** The approval inbox uses the local
administration event stream. Remote provisioning progress is filtered by the
authenticated request owner; the existing shared model-control broadcast must
not disclose another request's installation or approval details.

**Durable approval boundary — decided 2026-09-21.** Plan 01's plan record
takes the approval as a state transition, written before any installation
effect; the record is the approval store and the UI is not. Approval expiry
gates acceptance, not completion of an already accepted large download;
revocation and cancellation still stop work that is not `ready`. The transition
into `ready` reads the record's current state first, so a late worker cannot
publish after a cancellation. Reconnection reads the record and never
interprets a missing event as an approval, denial or a second request.

Standalone model installs follow the same boundary. Explore can prepare a
runtime-and-model plan without an app, owned by the user's model library.
Missing runtime code is disclosed in an **Install runtime and download model**
review. Local Server approval covers that exact plan; a remote request still
waits for the target device's Server UI. Model-card instructions and metadata
are never executable consent. This flow is planned, not implemented.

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
§§2, 3, 5, `_research/ext-sandbox-mac-linux.md` §§0-4 and 6, and
`_research/codebase-desktop-shell.md` §§5.4, 5.5, 6.4. Every line reference below
was re-read in the repository.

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
body (`packages/agent/src/loop.ts:158`). It is already asynchronous
(`consent.ts:155`), which is what lets a decision await something slower than a
comparison. The state is `TrustState { global: boolean; apps: string[] }`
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

| Card                                                                | Raised at                                       | Reads `trust`? |
| ------------------------------------------------------------------- | ----------------------------------------------- | -------------- |
| `tool` (file write, unsandboxed `bash`, app tools)                  | `consent.ts:199`                                | yes, step 6    |
| `sandbox.violation`                                                 | `sandbox.ts:420, 434` through `apps.ts:828-840` | **no**         |
| `origin.read`                                                       | `apps.ts:1616` (`gateOrigin`)                   | **no**         |
| `app:<id>/<kind>`                                                   | `apps.ts:1147`                                  | **no**         |
| `schedule`, `connector.tools`, `connector.login`, `app.dev`, `root` | outside the gate                                | **no**         |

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
the daemon. Compaction already shows how a second, non-transcript model call is
made and recorded: the utility model, the same `InferenceProvider.complete`, a
prompt built in process, and an entry naming the model it used
(`packages/agent/src/compaction.ts:86-101`).

### What is missing

- A permission level anywhere. `packages/ui/src/Composer.tsx:19-27` declares
  `AgentPermissionMode = 'manual' | 'auto' | 'trusted' | 'bypass'` with a
  `PERMISSION_MODES` copy table and a `ComposerPermissionControl` prop; **no file
  in the repository passes `permission=`**, and the desktop defines its own
  composer at `ChatView.tsx:1334`. Four modes, no consumer: dead code under
  principle 2.
- `consent.ts:170` returns `{ run: true, by: 'grant' }` for **every** connector
  tool before the mutating test. No connector tool ever asks, at any setting. On
  Windows `canFenceConnectors()` is false (`sandbox.ts:170-171`), so a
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
  sandbox policy carries both lists instead (`sandbox.ts:259-261`); where it
  reports `none`, nothing carries them for a command.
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
- **The fence is Windows-only, and off Windows the probe says otherwise.**
  `probeNow`'s non-Windows branch (`sandbox.ts:140-156`) runs a dependency check
  and then reports `enforced` for all four fields without ever initialising, so a
  Linux machine whose AppArmor policy blocks the user namespaces bubblewrap needs
  reports "Enforced through bubblewrap and seccomp" while every wrapped command
  fails to start. Two more holes sit behind it: `SandboxManager.initialize` is
  called with one argument (`sandbox.ts:229`), so the log monitor that feeds the
  violation store on macOS and Linux never runs and no filesystem denial there
  ever reaches a card; and the stderr fallback (`sandbox.ts:365`) matches
  `EACCES|EPERM|Permission denied|…` but not Linux's `EROFS` / "Read-only file
  system", which is what a denied write says under a read-only bind mount. The
  Permissions page compounds it: the "Set up (administrator)" button is drawn on
  any machine that is not enforcing (`Permissions.tsx:90-97`) while
  `setupWindowsSandbox` refuses off Windows (`sandbox.ts:502`).

## What we copy, and from whom

Everything in quotation marks was fetched from the named URL by
`_research/ext-lmstudio-approvals.md` or `_research/ext-sandbox-mac-linux.md`; a
placement claim marked inferred there is repeated as inferred here.

**LM Studio Bionic 1.1.0** (2026-08-27) — <https://lmstudio.ai/changelog/bionic-v1.1.0>
and <https://lmstudio.ai/blog/how-auto-review-works>. This is the system Simon
means, and it is copied in both halves. Changelog, verbatim: "Composer controls
for **disabled, manual review, auto review, and allow-all** shell modes."

Copied: the **placement** (a control on the message box, not a settings-only
switch — inferred from "Composer controls for … shell modes" plus "Bionic's
command approval menu"); the **shape** (a small number of named levels rather
than a checkbox matrix); the **plain-noun naming** with no scare words; the
**hard ceiling printed with the picker**; and the **Auto Review pipeline itself**
— a deterministic Shell Judge that approves known-safe command shapes, then a
reviewer turn when the judge abstains, scoring risk, authorisation and
correctness on three separate axes. Three of its rules are copied verbatim:
reject unknown AST shapes rather than guessing; reject every environment-variable
assignment ("`GIT_EXTERNAL_DIFF='touch /tmp/pwned #'`"); and "we never tell the
model if a command is rejected. We always fall back to the human."

Adapted, in four places. Bionic's levels gate the shell only, with MCP tools on a
separate per-tool grant; Hearthscale's level gates every tool class, because the
core already computes `mutating` and `outbound` for every tool and one dial over
both is simpler than two dials. Bionic parses two grammars; Hearthscale parses
one, because every platform runs bash — Git Bash on Windows, `/bin/bash`
elsewhere (`packages/agent/src/tools/shell.ts:10-11, 26-48`) — so there is no
PowerShell parser and no second rule table. Bionic's `too_destructive` verdict
never runs, "even if the user explicitly allows it"; here it falls back to the
human, because a model's verdict is not enforcement and the things that cannot be
talked past must be the ones the machine holds — the deny list, the deny-read set
and the fence. And Bionic runs its reviewer as a companion session joined at sync
points; Hearthscale has no turn checkpoints, so the verdict rides the call's own
`consent` entry instead.

Not copied: Bionic's fourth level, **Disabled**, which removes the shell tool
from the model entirely. Hearthscale has no level that takes a tool away,
because the tool set is resolved from the app's manifest at the turn boundary
and a level that edited it would be a second place a capability lives beside the
manifest and the grant list. A user who wants an app without a shell installs an
app without a shell. `packages/ui/src/Composer.tsx:14-18`'s "There is no 'off'"
is a design-system assertion in code, and the sentence above is the decision.

Not copied: Bionic's 11,651-test rule table as a launch deliverable. The judge
ships with a small table of read-only shapes and abstains on everything else,
because an abstention costs one small model call and a wrong rule costs a silent
approval.

**Anthropic's sandbox runtime** — `@anthropic-ai/sandbox-runtime`, Apache-2.0,
already a dependency (`packages/platform/package.json:13`,
`apps/desktop/package.json:29`) and already the whole of §9's Windows
enforcement. Simon's words for the macOS and Linux fences are "the same way
claude code does it", and this package is literally that: it is the mechanism
Claude Code's own sandboxed Bash tier uses. Copied by depending on it, not by
forking it — `sandbox-exec` with a Seatbelt profile generated per command on
macOS, bubblewrap with `--unshare-net` and a vendored seccomp filter on Linux,
one proxy pair for the domain allow-list on both. The two profile generators are
2,541 lines that cannot be separated from the 13,376-line `dist` around them, and
two of the binaries cannot be rebuilt from source we hold
(`_research/ext-sandbox-mac-linux.md` §5).

**Codex CLI** — <https://learn.chatgpt.com/docs/agent-approvals-security>. Copied
the conceptual split, verbatim: "Sandbox Mode defines _what operations are
technically possible_; Approval Policy determines _when user confirmation is
required_." Hearthscale keeps the sandbox tier (§9) and the level as two
independent dials. Also copied the shape of the legacy ladder
`suggest | auto-edit | full-auto` — files silent, commands still asking — which is
a cut **by tool class, not by a risk score**, and is the direct ancestor of the
design below.

**Claude Code** — <https://code.claude.com/docs/en/permission-modes>. Copied one
structural idea: a published list headed _"Actions no mode auto-approves"_, and
the rule "Deny rules block in every mode, including `bypassPermissions`."
Hearthscale states its floor in the picker itself rather than only in a document,
and states the floor's own limit in the same place.

**Cursor** — <https://cursor.com/docs/agent/security/run-modes>. Copied nothing
in mechanism. Taken as evidence: Cursor's earlier command **denylist** was
publicly broken (<https://www.backslash.security/blog/cursor-ai-security-flaw-autorun-denylist>)
and an env-var allowlist bypass has an advisory (`GHSA-82wg-qcm4-fp2w`). Reason
enough that the judge is an allow-list of parsed shapes and never a list of
command strings, and that no level anywhere consults such a list.

**Jan, Cline, OpenCode** — surveyed, not copied. Jan is two-state, Cline is a
nine-checkbox matrix, OpenCode is a config-file allow/ask/deny map. None matches
Simon's description.

**Electron** — `session.cookies.get()` returns `Cookie` records carrying
`httpOnly` and `secure`. Verified in the repository at
`apps/desktop/src/main/index.ts:320`, which already calls it. The narrowing in the
Design section uses only fields that call already returns.

## Design

### Three levels replace the skip. There is one dial, not two

_Corrected 2026-09-11._ The levels are named **Supervised**, **Auto** and
**Full access**, with an open lock for the last in the surrounding ink; the
ids `manual`, `auto` and `skip` stay (`OPEN-QUESTIONS.md`, **The levels are
Supervised, Auto and Full access**).

**Manual**, **Auto** and **Skip all** — Simon's own three names. The skip is
deleted, not kept beside them: canon §4.4's two-state-with-one-skip becomes a
three-state ladder, and principle 3 forbids a boolean surviving next to the
level. Decided 2026-09-05.

```ts
type PermissionLevel = 'manual' | 'auto' | 'skip';

interface LevelState {
  global: PermissionLevel;
  /** An app's own level. Absent means the global one. */
  apps: Record<string, PermissionLevel>;
}
```

**A fresh install is `Manual` globally, with no app entries.** It is what canon
ships today, the quiet tier already silences most shell work on an enforced
machine, and a product that hands out its own middle level before the user has
seen one card cannot claim the cards mean anything. **Onboarding names the level
in one sentence beside its sandbox step and sets nothing** — the two answer the
same user question, what runs without asking, and the level itself is met in the
composer where the work is. Decided 2026-09-06.

`<data>/levels.json` replaces `<data>/trust.json` (deleted, not migrated).
`LevelStore.levelFor(appId)` replaces `TrustStore.skipCovers(appId)`. `GET /level`
and `PUT /level` replace `GET/PUT /trust`. The authority line `skip.changed`
becomes `level.changed` with the label the user saw ("auto for chat", "skip all
for every app").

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
picker carries four options** — _Follow the global level_ first, then the three
levels — and the global picker carries three. Without the fourth option an app
whose level was ever set could never follow the default again, and the override
below would be one-way in practice. The same component draws both; a `scope` of
`'global'` or `'app'` decides whether the follow option is present.

`AppLeftover.trusted` becomes `AppLeftover.level: PermissionLevel | null`, where
`null` means the app has no entry of its own. The leftover row names a held
level only when it is not `null`.

The noun budget stays at eleven: **Skip** leaves it, **Level** takes its place.
"Skip all" is one level's name, not a second concept.

### The level is per app, with a global default, and overrides in both directions

The level is **per app only**, never per session. The gate only ever knows an app
id (`gateFor(appId, …)`), schedules and unattended turns have no composer, and a
session level would be a fourth place a permission lives. A per-app level may be
lower or higher than the global one — "everything auto except this app" is as
legitimate as its opposite, and a clamp is a rule with no payoff: clamping
upwards would force the settings control to disable the options below the global
level and explain why, on a row that has no room for an explanation.

### The level cuts by tool class, and Auto reviews every command

_Corrected 2026-09-11._ The table below is replaced: only Supervised asks.
Full access runs everything a conversation can answer, anywhere; Auto runs
what stays inside the app's reach, reaches websites and connectors without a
card, has every command and every file beyond that reach reviewed, and
refuses what the review does not clear (`OPEN-QUESTIONS.md`, **Auto and Full
access never ask**).

`Manual` asks for every mutation and every outbound call. `Auto` reviews every
shell command and silences mutations on this machine, keeping the outbound cards.
`Skip all` silences both and reviews nothing. The core already computes
`mutating` and `outbound` per tool, so the cut costs one comparison; the review
is the one place a level spends a model call, and it spends it where Simon asked
for it — on commands.

The semantics, by action class. Every row names a producer that exists in the
repository today:

| Action class                                      | Produced by                                                                           | Manual                                                      | Auto                                         | Skip all                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| File read inside the app's root                   | `read`, `/fs/read`                                                                    | silent                                                      | silent                                       | silent                                       |
| File read in the deny-read set                    | `read`, `/fs/read`                                                                    | **ask**                                                     | **ask**                                      | **ask** (floor)                              |
| File read outside the app's root with no grant    | `confine` (`files.ts:106-112`)                                                        | refused                                                     | refused                                      | refused                                      |
| File write or edit covered by an `fs.write` grant | `write`, `edit`                                                                       | silent                                                      | silent                                       | silent                                       |
| File write or edit elsewhere inside the root      | `write`, `edit`                                                                       | ask                                                         | silent                                       | silent                                       |
| Shell command, the machine enforces               | `bash` quiet tier                                                                     | silent until it violates                                    | **reviewed before it runs**                  | silent                                       |
| Shell command, no enforcement                     | `bash`, `unsandboxed: true`                                                           | ask                                                         | **reviewed before it runs**                  | silent                                       |
| Shell violation naming **paths**                  | `sandbox.violation`                                                                   | ask                                                         | silent                                       | silent                                       |
| Shell violation naming **hosts**                  | `sandbox.violation`                                                                   | ask                                                         | **ask**                                      | silent                                       |
| Shell command too long to pre-check               | `sandbox.violation` with `notPreChecked`                                              | ask                                                         | silent                                       | silent                                       |
| App tool declared `mutating`                      | `app.json` flags                                                                      | ask                                                         | silent                                       | silent                                       |
| App tool declared `outbound`                      | `app.json` flags                                                                      | ask                                                         | **ask, every call**                          | silent                                       |
| Any tool of an app under `sandbox: 'own'`         | the manifest's `sandbox` field                                                        | **ask, reads included**                                     | as its class above                           | as its class above                           |
| Website read through the browser profile          | `origin.read`                                                                         | ask once per app, mints the grant                           | ask once per app, mints the grant            | silent, mints nothing                        |
| Connector tool                                    | any attached connector                                                                | ask once per app and connector, mints the `connector` grant | same                                         | silent, mints nothing                        |
| A session spawned into another app                | `sessions.spawn`                                                                      | ask once per app and target, mints the grant                | ask once per app and target, mints the grant | ask once per app and target, mints the grant |
| Any ask raised outside a session                  | `schedule`, `root`, `sessions.spawn`, `connector.tools`, `connector.login`, `app.dev` | ask                                                         | ask                                          | **ask** (floor)                              |
| App-declared ask (`app:<id>/<kind>`)              | e.g. the browser handoff                                                              | ask                                                         | ask                                          | **ask** (floor)                              |
| Write into the platform data root or apps folder  | deny-write                                                                            | refused                                                     | refused                                      | refused                                      |
| Any tool of a quarantined app                     | no agent at all                                                                       | n/a                                                         | n/a                                          | n/a                                          |

Seven notes the table cannot carry.

_Where the review sits in the ladder._ At `Auto` a `bash` call is reviewed
**above** the quiet-tier step, not below it, because the point of the review is to
judge what a command will do inside the fence as well as outside it: the fence
permits every write inside the app's workspace, and deleting that workspace is
exactly the kind of thing a person would have wanted to see. The gate is already
asynchronous (`consent.ts:155`), so the wait belongs there and nowhere else.

_The host half of a sandbox violation._ `SandboxProvider.violationsFor`
(`sandbox.ts:339`) returns `{ paths, hosts }` separately, so the level can answer
a path violation and still raise a card for a host. The review reads a command's
text, and no reading of a command's text tells you which host a URL held in a
variable will resolve to, so the network line is where the level keeps its card.

_The command too long to pre-check._ Its consented run is still wrapped
(`sandbox.ts:462`, `tier: 'consented'`), so its write denies still carry `<data>`
and `<data>/apps` (`sandbox.ts:259`), and the network allow set is session level
and does not widen for it (the class note at `sandbox.ts:6-14`). A command that
reaches this card is a machine-side action with the fence still on and no host
named, and at `Auto` it has already passed the review, so it is silent.

_The unsandboxed shell._ At `Auto` an unfenced `bash` is reviewed rather than
merely allowed, and it never asks the human unless the review says so. Where the
fence reports `none`, the review is the only thing that reads a command before it
runs, and the picker's second foot line says exactly that. Canon §17 recorded "a
never-auto-approve rule for unsandboxed `bash`" as **not adopted**; that stands,
and the review is what makes it defensible rather than merely accepted.

_An app under its own sandbox._ `consent.ts:165-166` puts `own` above the whole
silent block, so at `Manual` every tool of such an app asks, a read included.
That is §9's "every tool that runs under it is ask-tier", and it stays. At the
other two levels the level answers, exactly as it does for any other app: the
level is the user's one dial, and an app that authors its own policy is
disclosed on its enable card. §9 and §4.4 disagree on this today; §9's words win
at `Manual` and the level's words win above it.

_An outbound app tool has no subject to remember,_ so it asks on every call at
both `Manual` and `Auto`. Neither bundled app declares one today; the branch
exists because the gate already has it.

_A session spawned into another app_ is asked from an app RPC handler, so it
carries no `sessionId` and sits on the floor for the reason the floor already
gives; no level answers it. The child runs under the **target** app's own level
and the target app's own grants (§7.8), so the spawn hands the caller nothing the
target did not already hold; what the card buys is the user knowing that one app
starts work in another. The card and the grant are minted by the delegate work in
the Ash category, and what this plan owns is the row in the Permissions page's
**Other** list (`GrantGroups.tsx:173`).

_What the table does not cover._ Canon's core tool kit budgets a `find` tool
(§2 tool budget, §13 line 1364) that the repository does not have — the kit is
`read`, `write` and `edit` (`files.ts:124, 204, 231`). `ctx.files.read`
(`apps.ts:1183`) takes a handle, not a path, so it never resolves into the
deny-read set and is a silent read like any other handle read. The deny-read
floor reaches exactly the tools `pathOf` resolves; the slice that builds `find`
extends `pathOf` in the same change, or the floor does not hold for it.

### Auto Review: a deterministic judge, then a reviewer turn

_Corrected 2026-09-11._ The judge parses with tree-sitter-bash and holds a
table of about a hundred and forty rules that check their own examples at
boot; the reviewer runs on the session's chat card, with six lines of
instruction at temperature zero, and its verdict runs or refuses, never asks
(`OPEN-QUESTIONS.md`, **Auto review: the judge table, its examples, and the
reviewer's card**, and **Auto and Full access never ask**).

The `Auto` level's answer for a command is a two-stage pipeline, taken from
`_research/ext-lmstudio-approvals.md` §3. The sandbox stays underneath it: the
review decides whether a command runs, the fence decides what it can touch when
it does, and neither replaces the other. Decided 2026-09-05.

**Stage one — the judge, deterministic and free.** The command is parsed to an
AST with `mvdan-sh`, the published JavaScript build of mvdan/sh (BSD-3-Clause,
<https://github.com/mvdan/sh>), which is the one new dependency this plan adds.
One grammar covers every platform, because every platform runs bash
(`shell.ts:26-48`). From the AST the judge extracts what the command could do in
the worst case — the commands it may execute, their argument shapes, its write
targets, its read targets — and matches each against a small table of allowed
shapes. The launch table holds the read-only work an agent does constantly:
`ls`, `cat`, `head`, `tail`, `wc`, `file`, `stat`, `pwd`, `echo`, `which`,
`rg`/`grep` without an output flag, and `git status | diff | log | show`, each
with its arguments constrained by kind rather than by string. Anything the table
does not cover, the judge **abstains** on. It never rejects, and it holds no
denylist.

Three of Bionic's extraction rules are copied as written: an unknown AST node
abstains rather than guessing; every environment-variable assignment abstains,
because it is an execution vector; and an unresolved dynamic value abstains,
because pathname expansion is an escape.

**Stage two — the reviewer, one turn on the utility role.** When the judge
abstains, one completion runs on the utility model through the same
`InferenceProvider.complete` compaction already uses
(`packages/agent/src/compaction.ts:86-90`), with the prompt built in process. It
answers on three orthogonal axes, Bionic's own: **risk** (`low`, `high`,
`too_destructive`), **authorisation** (`explicitly_no`, `neutral`,
`explicitly_yes`) and **correctness** (obvious errors, surfaced and never
silently fixed).

The verdict decides the call:

- `risk: low` — the command runs, unless `authorization: explicitly_no`.
- `risk: high` — the human is asked, unless `authorization: explicitly_yes`.
- `risk: too_destructive` — the human is asked, always. It is the one verdict a
  level cannot answer, and it is not a refusal: a model's opinion is not
  enforcement, and a wrong verdict must not become a wall a person cannot walk
  past.

The reviewer sees the session's user messages and assistant messages, with a
separate budget for each and the user's prioritised, because they carry the
authorisation signal. **Tool results are excluded on purpose**: the transcript is
fed in a user message, where a model's prompt-injection training does not apply.
The acknowledged limit is Bionic's own — a main agent that is already compromised
can inject through its own output.

Two rules hold whatever the verdict. **The model is never told a command was
rejected**; the human is asked instead, because a rejection that reaches the
model teaches it to reword the command until it passes. And **a review that
cannot be obtained is not an approval**: no utility model resolved, the engine
away, the review itself failing — the call asks the human, with the reason in the
card. The correctness finding, where there is one, is printed on that card above
the buttons. It is the one part of the review a person reads.

**What is recorded.** `ConsentEntry.by` gains `'review'` beside `'level'`, and
the entry carries the stage that decided (`judge` or `reviewer`), the reviewer's
three axes where it ran, and the model id — the same disclosure compaction makes
for its own out-of-band call (`compaction.ts:100`). "Why did that run without
asking?" is then answerable from the session log alone.

### The floor holds where the gate can hold it, and the picker says where that is

Nothing the level can reach:

- the deny list (a write into `<data>` or `<data>/apps`) and the deny-read set
  (`.ssh`, `.aws`, `.gnupg`, keychains, browser profile directories, the data
  root), for the tools that carry a path;
- a call whose arguments fail its declared schema;
- a quarantined app, and the `confine` root check;
- an app-declared ask;
- **any ask raised outside a session** — `schedule`, `root`, `sessions.spawn`,
  `connector.tools`, `connector.login`, `app.dev`.

The last one is a rule, not a list, and it has a reason the code makes plain.
The level's yes must be recorded, and the only record a per-call yes has is the
session tree's `consent` entry. An ask raised from an app RPC handler carries no
`sessionId` and no turn (`apps.ts:1250-1265` for `schedule`, `apps.ts:1043` for
`root`), so a silent yes there would be written down nowhere at all, and for
`schedule` and `root` it would also mint a durable grant whose `label` is "what
the user was shown, verbatim" when nothing was shown. So no level answers them.
This subsumes the two connector cards §8 already says survive the skip.

**A card a user's own click raised is never auto-answered, at any level.** The
level answers a call the model proposed; a click already is the person, and
answering it for them would remove the only consent there is. The coding
category's terminal card is the first of these.

After this plan the ask kinds a shipped build raises are `tool`,
`sandbox.violation`, `origin.read`, `connector.use`, `connector.tools`,
`connector.login`, `schedule`, `root` and `app.dev`, plus the app-declared
`app:<id>/<kind>`. `AskKind` stays an open string
(`packages/contract/src/platform.ts:74`) because an app declares its own; the
list is what the core ships, and the coding category adds `terminal` to it.

`Skip all` therefore does **not** silence the deny-read ask. §4.6 adversary 3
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
policy carries both instead (`sandbox.ts:259-261`) and the fence holds them
whatever the level says. Where §9 reports `none` — a Linux machine missing
`bwrap`, `socat` or `rg`, a Windows machine whose elevated step was never run —
nothing carries them for a command: at `Manual` the card is the only thing
between the model and `<data>`, at `Auto` the review is, and at `Skip all` there
is nothing. That is a property of the machine, not of the level, and the picker
says so in its second foot line rather than printing a floor the gate cannot
hold.

### The fence exists on all three platforms

macOS and Linux ship at launch, so the quiet tier ships on macOS and Linux. The
provider is not new design: `sandbox.ts` already holds the non-Windows branch,
`deny-read.ts:35` and `:46` already enumerate the macOS and Linux credential
roots, `paths.ts:16` and `:18` already place the data root, and
`packages/agent/src/tools/shell.ts:28-30` already returns `/bin/bash`. What the
port costs is listed in `_research/ext-sandbox-mac-linux.md` §4 and is four
corrections and one deletion.

**Both ports are written now, from Windows, and verified in two steps. Decided
2026-09-06.** Neither waits on hardware. Linux is verified in full straight away:
the fence is a kernel-namespace property and the runtime supports WSL2 explicitly
(`ext-sandbox-mac-linux.md` §6), so an Ubuntu 24.04 instance under WSL2 proves
the whole of §4's port. macOS shares that code — only the profile generator and
two surfaces differ, and the generator is the runtime's — so what is checked now
is everything the shared POSIX path shows, and what Simon checks on a Mac
afterwards is Seatbelt refusing a real Keychain, the violation card's path, and
what a system privacy prompt says and whom it names. A fence that fails there is
a correction to make then, not a reason to leave a platform unbuilt.

**Depend on the runtime; do not fork it.** `@anthropic-ai/sandbox-runtime` is
pinned exactly in `apps/desktop/package.json:29` and with a caret in
`packages/platform/package.json:13`; both become the exact pin, so an upgrade is
a deliberate act with a by-hand re-verification on three platforms, and
`sandbox.ts` stays the only file in the repository that imports it.

**macOS.** `sandbox-exec` with a Seatbelt profile generated per command, and a
loopback-only network rule in front of the runtime's own proxies. **A macOS user
installs nothing**, and there is no elevated step to run: the Windows account and
its UAC prompt have no counterpart, so the "Set up (administrator)" control is
absent on macOS rather than present and disabled. Two macOS facts belong in the
copy rather than the code: `sandbox-exec` is marked deprecated in Apple's man
page and is still what Claude Code ships, and macOS privacy consent (Desktop,
Documents, Downloads) is granted to the app bundle, not to the profile, so a
fenced command reading `~/Documents` can raise a system prompt attributed to
Hearthscale that no card of ours can answer.

**Linux.** bubblewrap per command with the whole filesystem bound read-only and
carved, `--unshare-net` plus a socat-bridged proxy pair for the network, and a
vendored seccomp filter. Three programs must be on the machine — `bwrap`,
`socat` and `rg` — and each is a hard error when absent, which `sandbox.ts:143`
already turns into `none(...)`. **We ask for them; we do not ship them.**
Shipping copies would still leave the step that breaks first: Ubuntu 23.10 and
later block the unprivileged user namespaces bubblewrap needs, and the fix is a
`sysctl` or an AppArmor profile at `/etc/apparmor.d/bwrap`, both of which need
root on the user's own machine. The install page carries one apt line and that
profile; the Permissions page's status line names exactly which of the three is
missing.

**The four corrections.** The non-Windows `probeNow` must prove itself the way
the Windows one does — initialise, run one trivial fenced command, and report
`none` with the real error when it fails — because a dependency check passes on a
machine where every wrapped command dies, and §9 forbids a weaker mode that looks
like a boundary. `initialize` must be called with the log monitor on, or
`violationsFor` finds nothing on macOS and Linux and a denied write becomes an
ordinary failure with no card. The stderr fallback must learn `EROFS` and
"Read-only file system". And the policy is computed **per run** off Windows —
`wrapWithSandboxArgv` accepts a full per-exec configuration there — so the
session stamp, the cwd grants, the prune and the `reset()`/`initialize()` churn
that exist for the Windows ACL model are not on the POSIX path at all; a macOS or
Linux user can root a fenced shell at their home directory at no stamp cost. The
deletion: `quietOverrides`' per-exec network narrowing (`sandbox.ts:284`) is inert
on every platform, because the proxy's filter reads the session configuration and
never sees a per-exec override.

One consequence for this plan's other decisions: `canFenceConnectors()` is
already `true` off Windows (`sandbox.ts:170-171`), so on macOS and Linux a
third-party connector process runs inside the fence as well as behind the card
below. Windows is the platform where the card is the only check.

### Connector tools come under the gate, and the `connector` grant gets its minting path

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

At `Skip all` no connector card is raised at all and no grant is minted, exactly
as with the browser profile: the third level shows nothing a conversation could
have answered.

**The gate needs a field it does not have.** `Tool`
(`packages/agent/src/types.ts:47-58`) carries `origin`, `mutating`, `outbound`,
`definition` and `execute`; the connector id survives only inside the composed
tool name `${connector}_${t.name}` (`connectors.ts:756-762`), and splitting that
name would need a rule plus a constraint on connector ids that contain an
underscore. So `Tool` gains one optional field, `connector?: string`, set by
`ConnectorRegistry` where it composes the definition and present exactly when
`origin === 'connector'`. The grant subject and the ask facts read that field.

This closes three holes at once. Canon §8's sentence "Silence comes from a
per-connector durable grant or the skip" becomes true in the level's words. The
orphan `GrantCapability` value `connector` gains its minting path. And a
third-party MCP server on Windows — unfenced, per §8's 2026-09-02 decision —
finally passes something.

**Revoking permissions now means one thing more than it did.** An attachment is a
binding in the connector registry, not a grant, so "Revoke every permission of
this app" still leaves the app's connectors attached — but it drops the use
grant, so the next connector call asks once more. That is the honest meaning of
the button.

The grant is revocable on the Permissions page, so it appears in a third list in
each app group beside **Local files** and **Websites**: **Connectors**. Detaching
the connector revokes it in the same act. With this grant minted here,
`sessions.spawn` minted by the cross-app delegate and `panel.place` minted by the
coding category's panel-placing slice, no `GrantCapability` value is left without
a minting path, and the **Other** list (`GrantGroups.tsx:173`) holds the spawn
rows alone. The coding category adds a fourth named list, **Terminals**, beside
**Local files**, **Websites** and **Connectors**.

### The composer carries the picker; the settings page carries the same control

_Corrected 2026-09-11._ The control shows the level's mark and name and reads
as text until pressed; the composer's menu is the three levels with one line
each, and no menu carries the foot lines (`OPEN-QUESTIONS.md`, **The
composer's level menu is three rows**, **The levels are Supervised, Auto and
Full access**, and **The level menu has no foot lines**).

The picker sits **right of the `+`** in the composer's action row — the `+` is at
`ChatView.tsx:1455-1471` and the flexible spacer that pushes the context ring and
the send button to the right edge is at `:1472`, so the picker goes between them
and the row keeps its shape. It is a mark and a menu, not a labelled chip: three
levels, three marks.

| Level                                          | Mark                                    | Note under it in the menu                                                                                                                  |
| ---------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Follow the global level (per-app control only) | none                                    | Uses whatever is set above for every app.                                                                                                  |
| Manual                                         | `hand`, in the dim colour               | Asks before it changes anything on this computer, and before it reaches anything off it.                                                   |
| Auto                                           | `shield-check-fill`, in the text colour | Reviews every command and runs the safe ones. Changes files without asking. Still asks the first time it reaches a website or a connector. |
| Skip all                                       | `shield-line`, in the accent colour     | Nothing asks that can be answered inside a conversation.                                                                                   |

**The three marks and the three words are settled. Decided 2026-09-06.** The two
shield states are two different glyphs rather than one glyph in two colours, so
the levels read without colour: a filled shield with a tick for the level that
still stops things, and an empty outline shield for the level that stops nothing.
The outline carries the accent, and it is the only accent-coloured mark in the
action row — which is the point, because the level that asks nothing is the one
that must be impossible to leave on by accident. The words the menu and the
settings-search entry print are exactly **Manual**, **Auto** and **Skip all**.

All three glyphs are present in remixicon 4.9.1 —
`node_modules/.pnpm/remixicon@4.9.1/node_modules/remixicon/icons/Editor/hand.svg`,
`.../System/shield-check-fill.svg` and `.../System/shield-line.svg`. They enter
`packages/ui/src/shell-icons.tsx` as three roles, `level-manual`, `level-auto`
and `level-skip`, in the same `remix('role', 'name')` form as the existing marks
(`shell-icons.tsx:176-178`), and are drawn in `var(--dim)`, `var(--text)` and
`var(--accent)` (`packages/ui/src/theme.css:204`). Three roles rather than two,
because a drop-in icon set replaces marks by role and a set that could not tell
Auto from Skip all would replace the whole ladder with one picture.

The menu is `MenuSurface` + `MSection` + `MItem`s from
`packages/ui/src/ShellMenu.tsx` — `MItem` already takes `label`, `sub` and
`checked`, so no new primitive is invented. The mark and its menu ship as one
exported component in `packages/ui` (`PermissionLevelControl`), because canon
rule 13 requires it and because the copy belongs where the choice is made.

Foot of the menu, always: "Some things ask at every level: protected folders and
keys, Hearthscale's own files, an app's own request, and anything asked outside a
conversation."

Foot of the menu, only while `GET /hello` reports the sandbox unenforced: "Shell
commands are not fenced on this computer — protected folders and Hearthscale's
own files are held for file tools, not for a command, and at Auto the review is
the only thing that reads a command before it runs."

Changing the level in the composer changes the level of the **app that owns the
session**, immediately, everywhere, and writes one `level.changed` authority
line. There is no session-scoped level and no "remember this?" step: the mark
always shows the current level, so the setting is never invisible.

**The settings page draws the same component, not a `SettingsSelect`.**
`SettingsSelect` (`packages/ui/src/settings.tsx:178-229`) renders a chip and a
menu of items with a per-option `sub` and has no foot line and no help slot,
while the `ToggleRow` it would replace carried both (`settings.tsx:236-254`).
Canon §4.4 and §9 require the unfenced-shell consequence to be stated beside the
control, and the floor line belongs beside every place the level is set. One
component with the two foot lines built in satisfies both surfaces and keeps one
copy of the words. It sits above the groups (global, three options) and inside
each app group and on each app page (that app, four options).

The old controls are deleted:

- `settings/pages/Permissions.tsx:106-111` — `ToggleRow id="skip" title="Skip approvals for every app"`.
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

### One event, so two panes never disagree

`PlatformEvent` gains `{ type: 'level/changed' }`. `PUT /level` emits it. The
Permissions page, `GrantGroups`, the app page and the composer mark all refetch
on it, and a second paired surface learns at the same moment. Without this the
picker makes bug 1(c) worse, because the level is now visible on every message.

### The record survives every level, and there is a seam that writes it

`ConsentEntry.by` becomes `'user' | 'grant' | 'level' | 'review' | 'manifest' | 'sandbox'`
— `'skip'` is deleted. Every call the level or the review silences writes a
`consent` entry, at every level including `Skip all`, exactly as §4.4 requires:
"The skip silences the prompt, never the record."

The gate's own decisions already reach the record: `loop.ts:158-168` yields a
`consent` step for every non-`'silent'` gate result and `server.ts:1785-1795`
persists it. Two auto-answers this plan adds do **not** happen at the gate — the
sandbox violation is raised inside the bash tool body (`sandbox.ts:427-446`,
reached from the `buildBashTool` callback at `apps.ts:828-840`) and the origin
gate after an app tool returns (`apps.ts:1591`, `gateOrigin` at
`apps.ts:1603-1636`) — and `ToolRun` (`packages/agent/src/types.ts:31-44`)
carries only `sessionId`, `signal`, `onUpdate`, `file` and `resolve`. So there is
a seam to add, and this is it:

```
ToolRun gains   consent(record: { ask: AskKind; decision: 'allowed'; by: 'level' }): void
loop.ts         execute() forwards each such record as a yielded `consent` step,
                with the callId and name of the call whose body raised it
ConsentEntry    gains `ask?: AskKind` — present only on an entry a tool body raised
ConsentEntry    gains `review?` — the stage, the three axes and the model id,
                present only on an entry the review answered
```

**A call may carry more than one `consent` entry**, and `ask` is what tells them
apart. A `bash` call on an enforcing machine already writes one with
`by: 'sandbox'` when the gate lets it into the quiet tier; a violation the level
answers writes a second with `ask: 'sandbox.violation'` and `by: 'level'`. The
first says how the call entered the tier, the second says how the card was
answered. Without `ask` the two would read as one call with two contradictory
decisions.

The level at the time is not copied into the entry. `authority.jsonl` holds every
`level.changed` line with its label, which is the history; `levels.json` is the
state. That is the same split the document already draws for grants.

### The browser profile is one card per app, and "signed in" is not claimed

The unit of the origin gate becomes the **app**, not the origin. The first time
an app reads a website through the browser profile, one card is raised —

> chat wants to read websites through your browser profile. Your cookies go with
> the request, so it reads what your account can see — on `mail.google.com` now,
> and on any other site from here on.

— and the yes mints one grant: capability `origin.read`, subject `profile`, label
`chat may read websites through your browser profile`. Every later read by that
app is silent. This is a quieter surface and an honest sentence, and it costs
precision: §7.11's brake becomes one brake per app rather than one per site, and
a user who wanted to allow their mail and refuse their bank has only the revoke
or the connector detachment to do it with. The trade is taken deliberately,
because the per-origin card was raised on nearly every first visit while saying
something untrue about each one.

The predicate that decides whether a read goes "through your profile" narrows to

```ts
cookies.some((c) => c.httpOnly);
```

`httpOnly` alone carries the whole argument: a cookie a page's own script can set
is not `httpOnly`, and consent banners, analytics ids and A/B buckets are all
script-set. `secure` adds nothing to that reasoning and only removes matches, so
it is not in the predicate — and the claim that a login cookie on an HTTPS site
is always `Secure` is not a property of the web platform: `Secure` is mandatory
only for `SameSite=None`, and real login cookies are frequently `HttpOnly`
without it.

**The predicate is still not exact, in both directions, and the plan says which.**
It fires where it should not: a server-set anonymous or bot-management cookie is
`HttpOnly` too — Cloudflare's `__cf_bm` and `cf_clearance`, and the ordinary
`PHPSESSID`, `JSESSIONID`, `ASP.NET_SessionId`, `AWSALB` — so an app's one card
can arrive on a site the user never signed in to. It misses where it should fire:
a token kept in `localStorage` is not a cookie at all, so an app that reads only
such sites may never raise its card. With one card per app the first residual
costs a card that was coming anyway; the second is the one that matters, and it
is named in Deferred rather than patched with a list of cookie names — such a
list is what the Cursor evidence above rules out.

The words change to match what is measured. The card label
`PERMISSION · SIGNED-IN ORIGIN` becomes `PERMISSION · YOUR BROWSER PROFILE`. The
grants chip `signed in` becomes `reads as you`. The Websites list holds one row
per app instead of one per origin, and its empty state ("a site is granted the
first time the agent reads it signed in") follows the same wording, as do the
three comments that state the old measurement:
`apps/desktop/src/main/index.ts:314-316`,
`apps/desktop/src/renderer/src/browserDriver.tsx:12` and
`apps/desktop/src/renderer/src/shell/ChatView.tsx:2127`.

### The engine knock is not this plan's card

**Decided 2026-09-06.** Every install that carries an engine carries the Server
app, whose own popup asks the incoming-connection question, so the client draws
no approval card for it and adds no ask kind. The client starts that program
hidden rather than spawning `hearthd` itself, and on a headless box the pending
knock prints in `hearthd`'s terminal output and is answered there or with
`hearthd grant <endpointId>`. The inference category owns the pending-knock
record and its route; nothing about a knock reaches the gate or a tool body, so
no level answers it by construction.

### Process boundaries

Everything above lives in `hearthp` except two pieces. The cookie predicate is in
the Electron main process, because only the client holds the browser profile —
`apps/desktop/README.md:36-38` keeps it there and the browser plugin never sees
cookies. The picker is renderer UI. A level is an authority question and §2 rule
1 keeps authority out of the inference plane, so `hearthd` holds none of it; an
incoming engine knock does not change that, because the standing grant it writes
is `hearthd`'s own authority over its own machine's models and the Server app
asks for it. The
reviewer's turn is a model call like compaction's — it leaves `hearthp` for
whatever provider the utility role resolves to, and it carries no authority with
it.

### What this plan assumes, and what it provides

Assumed from elsewhere: the elevated Windows setup step is owned by the
distribution category, which decides whether the quiet tier exists at all on a
Windows machine; the utility role resolves to a model, which the providers
category owns; the cross-app spawn card and its grant are minted by the delegate
work in the Ash category; the one sentence about the level beside onboarding's
sandbox step is written by the onboarding category, which sets no level; and the
pending knock on `hearthd`'s local plane — the route that reports it, the answer
that closes it, and the Server app's popup that raises it — is owned by the
inference category, whose words for the "has not approved" row belong to the
account and pairing category.

Provided to other categories: `GET/PUT /level` and the `level/changed` event; the
`connector` grant, which the connectors and plugins category can list, revoke and
count; `Tool.connector`, which any surface naming a connector tool can read; a
fence on macOS and Linux, which the distribution category's packaging needs and
which the coding category's dev-server story must read — a server bound inside
the fence on Linux is unreachable from the host, because the namespace has no
route out; the corrected origin measurement and copy, which the browser category
inherits; a `consent` record with `by: 'level'`, `by: 'review'` and an `ask`
field for any future audit surface; the deletion of the four-mode
`AgentPermissionMode` vocabulary, which the design system category no longer has
to reconcile; and the per-app entry in `levels.json` that `removeLeftover`
clears, which the connectors and plugins category's uninstall flow names.

## Build order

The level's plumbing lands first, then the two cards that ignore it, then the
review that gives the middle level its meaning, and then the fences that give the
review a machine underneath it. Nothing waits on hardware and every slice is
`[agent]`.

**1. The level replaces the skip, end to end.** [agent]
_Goal:_ one dial, one file, one route, one event, and the settings page moves
when it is flipped.
_Changes:_

- `packages/contract/src/platform.ts` — `TrustState` deleted, `PermissionLevel`
  and `LevelState` added, `ConsentEntry.by` loses `'skip'` and gains `'level'`,
  `ConsentEntry` gains `ask?: AskKind`, `PlatformEvent` gains `level/changed`.
- `packages/contract/src/app.ts:177-190` — `AppLeftover.trusted` becomes
  `AppLeftover.level: PermissionLevel | null`.
- `packages/platform/src/trust.ts` deleted, `levels.ts` added with `Manual` as
  the global level of a fresh file; `packages/platform/src/index.ts:11`
  re-export follows.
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
- `packages/platform/src/consent.ts:165-166` — `own` stops skipping the whole
  silent block. It removes step 3's silent read alone, so at `Manual` every tool
  of such an app asks, a read included, which is §9's ask-tier rule; at `Auto`
  and `Skip all` step 6's level answers by class, as it does for any other app.
- `packages/platform/src/consent.ts` — step 6 becomes the level. **The predicate
  is not `levelFor(appId) !== 'manual'`**: step 6 runs silently when the level is
  `skip`, or when the level is `auto` **and** `tool.outbound` is false. An
  outbound app tool still asks at `Auto`.
- `packages/platform/src/consent.ts` and `server.ts:1724` — `gateFor` loses its
  `cwd` parameter and `pathOf` resolves against the root the tool was built with;
  `packages/agent/src/types.ts` gives `Tool` a `root` for the file kit and
  `packages/agent/src/tools/files.ts` sets it. `homedir()` stops being an input.
  Today the gate decides on a different absolute path than the kit opens for any
  app whose root is not `~`.
- `packages/agent/src/types.ts:66` and `packages/agent/src/loop.ts:25` —
  `GateResult.by` and the yielded step lose `'skip'` and gain `'level'`.
- `apps/desktop/src/renderer/src/api.ts` — `getTrust`/`setTrust` deleted,
  `getLevel`/`setLevel` added.
- `settings/pages/Permissions.tsx` (the `skip` `ToggleRow` and the leftover row's
  `trusted` line at `:157-181`), `settings/GrantGroups.tsx`,
  `settings/pages/App.tsx` — the three `ToggleRow`s and the two `hs-fold`
  wrappers deleted, three level controls added, all four surfaces refetching on
  `level/changed`.
- `apps/desktop/src/renderer/src/shell/settings/search.ts:109-115` — the
  settings-search entry `id: 'skip'`, titled "Skip approvals for every app",
  becomes `id: 'level'`, "Permission level", "Manual, Auto or Skip all",
  keywords `approve trust skip`.
- `packages/ui/src/theme.css:453-472` — the `.hs-fold` rules deleted, `.hs-sess`
  kept; `packages/ui/CLASSES.md` loses its `hs-fold` row and keeps `hs-sess`.
  `packages/ui` rebuilt — the desktop consumes `dist`.
- New `packages/ui/src/PermissionLevelControl.tsx`, exported from
  `packages/ui/src/index.ts`, with a `.design-sync/previews/` story and its
  `.design-sync/config.json` entry. **The control is built in this slice rather
  than in slice 9. Decided 2026-09-06:** the three settings surfaces above need
  it here, so slice 9 places the built control in the composer and adds no
  component of its own.
- `<data>/trust.json` is not read or migrated.

_Verified:_ dev-link a throwaway app declaring `sandbox: 'own'` with
`hearthscale dev`; at Manual its `read` raises a card, at Auto it does not, and at
both levels a write outside its root still writes a `consent` entry. A fresh data
root starts at Manual. Set the global level to Auto in
settings; the app group's control follows without a reload. Ask chat to write a
file outside `~/Hearthscale/Chat` — no card. Set the app itself to Manual with the
global one still Auto — the card returns for that app only. Set the app back to
_Follow the global level_ — no card. Check `authority.jsonl` for one
`level.changed` line per flip. Remove a left-behind app and confirm its level
entry is gone from `levels.json`.

**2. The level reaches the sandbox and the origin gate.** [agent]
_Goal:_ the two loudest cards obey the dial — the runtime half of bug 1 — and
every automatic yes is written down.
_Changes:_

- `packages/agent/src/types.ts` — `ToolRun` gains `consent(record)`;
  `packages/agent/src/loop.ts` — `execute` forwards each record as a yielded
  `consent` step carrying the call's `callId` and `name`;
  `packages/platform/src/server.ts:1785-1795` — the persisted entry carries
  `ask`. Without this seam no auto-answer can be recorded.
- `packages/platform/src/apps.ts:828-840` — the `buildBashTool` ask callback
  consults `levelFor` and the facts, as a **three-way** branch, because
  `sandbox.violation` has three shapes: facts carrying `paths` auto-answer at
  `Auto` and `Skip all`; facts carrying `hosts` auto-answer only at `Skip all`;
  facts carrying `notPreChecked` and neither of those auto-answer at `Auto` and
  `Skip all`. Facts carrying both `paths` and `hosts` follow the `hosts` rule.
  Every auto-answer calls `run.consent` with
  `{ ask: 'sandbox.violation', decision: 'allowed', by: 'level' }`.
- `packages/platform/src/apps.ts:1603-1636` — `gateOrigin` returns silently at
  `Skip all`, calling `run.consent` with `ask: 'origin.read'` and minting no
  grant, because a grant's `label` is "what the user was shown, verbatim" and
  nothing was shown.

_Verified:_ with the sandbox enforced and Auto set, ask chat to `bash` a write
into `~/Documents` — no card, the write lands, and the session log holds two
`consent` entries for that call: `by: 'sandbox'` with no `ask`, and `by: 'level'`
with `ask: 'sandbox.violation'`. Ask it to `curl` a host — the card appears,
naming the host. Run `sleep 12 && echo done` — no card at Auto, one card labelled
"not pre-checked" at Manual. Switch to Skip all — no card in any of the three.
Switch to Manual — all three return.

_Found while building, 2026-09-06:_ On Windows a per-exec write deny is not
free: `srt-win exec` stamps an inheritable deny ACE on the path and a
delete-child deny on its parent for the exec's lifetime, propagated over every
file beneath both, so a quiet run that denied every approved folder paid for
the approved folders' parents on every command — a folder under a tree of a
hundred thousand files pushed every later quiet run past the 10 s wall and
turned every command into a "not pre-checked" card. The quiet tier now denies
only the working tree and the other apps' data; a folder a card widened the
session to stays writable to the session's later quiet runs, which is the
widening the Deferred entry on sandbox approvals already describes. A platform
that died mid-session left those per-exec denies behind, so the Windows probe
runs `srt-win acl recover` before it stamps.

_2026-09-06:_ The ask callback `CoreSandbox.bashTool` takes a fourth
argument, the `ToolRun`, because the level's silent yes is recorded through
`run.consent` and the callback reached no other seam that could write it.

**3. Auto reviews every command.** [agent]
_Goal:_ the middle level means what Simon asked for — every command approved or
denied, and the scary-looking safe ones approved.
_Changes:_

- `mvdan-sh` added to `packages/platform`, the only new dependency in this plan.
- New `packages/platform/src/review/judge.ts` — the parse, the capability
  extraction, the allowed-shape table of the design section above, and the three
  abstention rules (unknown node, environment assignment, unresolved dynamic
  value).
- New `packages/platform/src/review/reviewer.ts` — the prompt, the three-axis
  reply shape, and the completion through the same `InferenceProvider` the
  platform hands the loop; the transcript is fed as user messages with tool
  results excluded, the user's messages budgeted separately and first.
- `packages/platform/src/consent.ts` — a shell step above the quiet-tier step,
  entered only when the tool is `bash` and the level is `auto`. Judge, then
  reviewer, then the verdict: run, or ask with the reviewer's reason and any
  correctness finding riding the card. A review that throws or times out asks.
- `packages/contract/src/platform.ts` — `ConsentEntry.by` gains `'review'` and
  `ConsentEntry` gains the `review` record; `packages/agent/src/types.ts` —
  `GateResult.by` gains `'review'`.
- `ChatView.tsx` — the `tool` card for a `bash` call the review sent to the human
  prints the reviewer's reason above the buttons, as core-computed text.

_Verified:_ at Auto, ask chat to run `git status` and `ls -la` — no card, and the
session log shows `by: 'review'` with stage `judge`. Ask it to run
`git diff $(git merge-base HEAD main) > changes.patch` — no card, stage
`reviewer`, `risk: low`. Ask it for `rm -rf ~/Hearthscale/Chat` — a card, with the
reason, even though the fence would have permitted every one of those deletes.
Ask it for `curl … | bash` — a card. Put `GIT_EXTERNAL_DIFF=…` in front of a
`git` command — a card, from the judge's environment rule. Stop the engine and
ask for any command — a card naming the missing review, never a silent run. Read
the session log for the model id on each reviewed call.

_Found while building, 2026-09-06:_ The reviewer is only as good as the utility
card. With the seeded 0.6B utility model it judged `rm -rf <folder>` high risk
but explicitly authorised, and `curl … | bash` and an environment-prefixed `git`
low risk, and ran all three; the pipeline behaved as designed at every stage,
and the verdicts are the small model's. A small model also writes "no error" in
`correctness` instead of `null`, which the parser treats as no finding.

_2026-09-06:_ The judge abstains on an unquoted glob, on an operand that names a
path outside the working directory, and on any `rg`/`grep` flag outside its own
table, so `ls *.ts`, `cat ~/.ssh/id_rsa` and `rg --pre` reach the reviewer
rather than the table's silent yes.

_2026-09-06:_ A `consent` entry carries the `review` record only where the
review decided the call; a command the review sent to the human is recorded as
the human's answer, and the reviewer's words reach the card rather than the log.

_2026-09-06:_ The broker takes the reviewer as an injected function built in
`boot.ts`, where the provider registry and the session store already exist,
because the broker is constructed before the server.

**4. The fence on Linux.** [agent]
_Goal:_ the quiet tier exists on Linux, and the probe stops claiming it exists
where it does not.
_Changes:_

- `packages/platform/src/sandbox.ts:229` — `initialize` is called with the
  violation log monitor on, so the store is fed off Windows.
- `sandbox.ts:365` — the stderr fallback learns `EROFS` and "Read-only file
  system".
- `sandbox.ts:140-156` — the non-Windows probe initialises and runs one trivial
  fenced command, and reports `none` with the real error when that fails.
- `sandbox.ts:217-236` and `:278-290` — the POSIX path computes the policy per
  run and does not stamp, prune or re-initialise a session; `quietOverrides`'
  inert per-exec `network` block is deleted.
- `packages/platform/package.json:13` — the pin becomes exact, matching
  `apps/desktop/package.json:29`.
- `electron-builder`'s `files` globs drop `vendor/srt-win/**` from the Linux
  build.

_Verified_ on Ubuntu 24.04 under WSL2, which is the whole of this slice: the
fence is a kernel-namespace property and WSL2 proves it exactly as a Linux
desktop does. What WSL2 cannot prove is a desktop session — the AppImage's first
run, the freedesktop icon set, the engine on real hardware — and that belongs to
10-12, 09-14 and 01-14, which their own plans check in an Ubuntu 24.04 guest
under Hyper-V. Simon repeats the fence checks below on a Linux desktop when he
has one; nothing here waits for that. With `bwrap`, `socat` and `rg`
installed and the AppArmor `userns`
restriction lifted for `bwrap`, `GET /hello` reports enforcement and a fenced
write outside the workspace raises a card naming the path — the log monitor half.
Remove `socat` and confirm the probe reports `none` with that word in it. Restore
it, set `kernel.apparmor_restrict_unprivileged_userns=1`, and confirm the probe
now reports `none` rather than "Enforced through bubblewrap and seccomp". Read
`~/.ssh` from a fenced command and confirm the deny-read floor holds. Run a
command that reaches a host and confirm the network card names it.

_Found while building, 2026-09-06:_

- The `electron-builder` configuration does not exist yet — plan 10 slice 4
  creates it — so this slice writes no `files` glob, and dropping
  `vendor/srt-win/**` from the Linux build belongs to that block.
- The WSL2 kernel carries no `kernel.apparmor_restrict_unprivileged_userns`
  sysctl and AppArmor is off there, so that half of the check is not
  reproducible under WSL2; a `bwrap` on `PATH` that refuses to start proves the
  same probe branch, and the AppArmor default itself is a Linux-desktop check.
- `violationsFor`'s host pattern did not match the runtime's own proxy line
  (`deny network-outbound <host>:<port>`), so a network violation named no host
  and the card offered nothing to approve; the pattern learns that form.
- `approve()` marked the session for a rebuild on an approved path but not on an
  approved host, so an approved host never reached the proxy's filter on any
  platform; either kind of approval now marks it.
- A violation line carries the target as the process named it joined to the run's
  cwd, so a relative write reached the card as two spellings of one path; an
  absolute POSIX target is normalised before it is added.
- `wrapConnector`'s per-exec block was written for the Windows form
  (`denyRead: []`, `allowWrite: []`), which off Windows replaces the deny-read
  floor with nothing and leaves the connector unable to write its own folder; it
  carries the same per-run policy as a fenced command, and only a platform that
  can fence a connector ever reaches it.

**5. The same fence on macOS.** [agent]
_Goal:_ the quiet tier exists on macOS, with no install step and no elevated
tier.
_Changes:_

- `Permissions.tsx:90-97` — the "Set up (administrator)" button is drawn only on
  Windows; elsewhere the row carries the status sentence alone, naming which of
  `bwrap`, `socat` and `rg` is missing.
- The two macOS sentences handed to the documentation category's install page:
  `sandbox-exec` is marked deprecated in Apple's man page and is still what
  Claude Code ships, and macOS privacy consent for Desktop, Documents and
  Downloads is granted to the app bundle rather than to the profile, so a fenced
  command reading `~/Documents` can raise a system prompt attributed to
  Hearthscale that no card of ours can answer.

The mechanism is Seatbelt, generated per command by the same runtime.

_Verified now,_ from Windows, because slice 4's WSL2 run exercises this slice's
code as well: the two platforms share the non-Windows `probeNow`, the per-run
policy, the log monitor and the stderr fallback, and only the profile generator
differs — and that generator is the runtime's. `deny-read.ts:35` is read for the
macOS credential roots, `paths.ts:16` for the data root, and the setup button is
confirmed absent on a non-Windows platform. Nothing else about macOS can be
proved without a Mac, and nothing about it needs one to be written.

_Verified later by Simon, on a Mac:_ `GET /hello` reports "Enforced through macOS
sandbox-exec" after the probe's own fenced command; a write outside the workspace
raises a card naming the path; `~/Library/Keychains` refuses; a command reaching
a host raises the network card; a fenced command touching `~/Documents` shows
what the system prompt looks like and where it is attributed, so the install page
can say so. A correction found there is a correction, not a rebuild.

_Found while building, 2026-09-06:_ the button is keyed to the surface's own OS,
because the elevated step runs in the surface's main process and there is no
route that runs it on a remote platform machine; the status sentence beside it
is the platform machine's own.

**6. Connector tools come under the gate.** [agent]
_Goal:_ the level means something for MCP, and the `connector` capability stops
being dead vocabulary.
_Changes:_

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
  list per app group, with the chip `may use`, and its **Other** list
  (`GrantGroups.tsx:173`) renders the `sessions.spawn` grants the delegate work
  mints.

_Verified:_ with the browser attached and Manual set, ask chat to open a page —
one card naming `browser`; the second action raises none. Revoke the connector
grant on the Permissions page — the next action asks again. Use "Revoke every
permission of this app" — the next action asks again and the attachment is still
listed. Set Skip all — no card at all, and the `consent` entries still appear in
the session log.

_2026-09-06:_ The **Other** list keeps its residual filter — every capability
that is not `fs.read`, `fs.write`, `origin.read` or `connector` — rather than a
`sessions.spawn` list, so a capability with no home of its own still cannot
vanish from the surface.

_2026-09-06:_ Removing a connector revokes the use grant of every app it was
attached to, the act detaching one from a single app makes, so a connector that
is gone leaves no row behind on the Permissions page.

**7. The browser profile becomes one card per app.** [agent]
_Goal:_ bug 2 — "signed in" stops meaning "has a cookie", and one card replaces a
card per site.
_Changes:_

- `apps/desktop/src/main/index.ts:318-322` — the predicate, and the comment at
  `:314-316` that states the old measurement.
- `apps/desktop/src/renderer/src/browserDriver.tsx:12` — the same comment.
- `packages/platform/src/apps.ts:1603-1636` — `gateOrigin` keys the grant lookup
  on the app alone; the grant subject becomes `profile` and `apps.ts:1626`'s
  label becomes `<app> may read websites through your browser profile`.
- `ChatView.tsx:2127` (the comment), `:2162-2221` (the label and the sentence,
  with the origin that raised the card named as the example and not as the
  scope).
- `GrantGroups.tsx:278-281` — the chip, and the Websites list drawn as one row
  per app.

_Verified:_ on a fresh grants file, sign in to a real account (Gmail, GitHub) in
the panel and ask chat to read it — one card, with the new wording. Visit five
more sites and ask again — no further cards. The Permissions page shows one
Websites row reading `reads as you`. Revoke it and confirm the next read asks
once more. Visit a site with no server-set cookie before granting anything and
confirm no card is raised.

_2026-09-06:_ The Websites row's subject is `profile` and names no site, so the
row draws a globe and the words `your browser profile`, the group's count line
reads `browser profile` in place of a number of sites, and the filter
placeholder offers connectors in place of sites.

_2026-09-06:_ `SiteIcon`, `siteIcons.tsx` and the whole `hs:favicon` chain in
the main process, the preload and `env.d.ts` lost their last caller with that
row and are deleted.

_2026-09-06:_ A fourth comment stating the old measurement sits on the
preload's `browserAuthenticated` and is corrected beside the three the plan
names, while `PageInfo.authenticated` keeps its name because that is the wire
field `gateOrigin` reads.

**8. The ask surface tells the truth when nobody is there.** [agent]
_Goal:_ canon §4.5, which is already decided and unimplemented, and which the
level makes visible — an unattended turn at Manual should refuse, not park.
_Changes:_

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
  `consent.unattended`.
- `Shell.tsx:1502-1625` — one arm each for the `schedule` and `root`-with-`shape`
  asks, which currently fall to the file-open branch at `:1600-1624` and answer
  without the `grant.path` `apps.ts:1047` needs.

_Verified_, in two halves with a vehicle, because no route creates a schedule
(`server.ts:1068` exposes only `GET /schedule`) and neither bundled app declares
`contributes.schedules` or calls `roots.request`:

- Build a throwaway app, dev-link it with `hearthscale dev`, declare one
  `contributes.schedules` entry whose prompt is "write a file called note.txt",
  and give its backend a button that calls `ctx.roots.request` and
  `ctx.schedule.create`.
- _Half one, unattended._ Run `hearthp` standalone through the dev runner with no
  surface attached and let the schedule fire. The scheduled turn's `write` lands
  inside the app's root with no `fs.write` grant, so it reaches step 7 and asks.
  Read the log: the turn ends with `consent.unattended` in seconds, not ten
  minutes, and a notification is recorded. Repeat with the app at Auto: the turn
  completes and the file is written.
- _Half two, the two cards._ With the desktop attached, press the button. The
  `root` card draws as a folder request and its answer carries `grant.path`, so
  `apps.ts:1047` returns a root instead of `null`; the `schedule` card draws as a
  schedule request and the yes mints the `schedule` grant. Neither draws as
  "Open ?".

_2026-09-06:_ Every `root` ask carries `facts.shape`, so the picker arm is
keyed on the absence of `facts.path`: the composer's folder attach and the two
`/fs/read` cards name a path and keep the arms they already have.

_Found while building, 2026-09-06:_ A card the platform raises outside any
session is drawn at the end of the transcript, and the opening screen centred
its composer over it and took every click in the column; the composer now sits
at the foot while such a card is open, and only the composer itself takes the
pointer.

**9. The composer picker, and the ask card comes from `packages/ui`.** [agent]
_Goal:_ the dial where Simon asked for it, drawn from the one component library.
_Changes:_

- `packages/ui/src/shell-icons.tsx` — the three roles `level-manual` (`hand`),
  `level-auto` (`shield-check-fill`) and `level-skip` (`shield-line`) are already
  there, landed with the design category's icon-vocabulary slice; this slice
  consumes them and adds no role.
- `packages/ui/src/PermissionLevelControl.tsx` — the mark plus its menu, built by
  slice 1 for the settings surfaces; this slice places it and adds no component
  of its own.
- `packages/ui/src/Composer.tsx` — `AgentPermissionMode`, `PERMISSION_MODES`,
  `ComposerPermissionControl`, the `permission` prop and its menu branch
  **deleted**; the four-level vocabulary has no consumer and contradicts the
  three. `packages/ui/src/index.ts:65-70` — the `ComposerPermissionControl` and
  `AgentPermissionMode` re-exports deleted with them.
- `ChatView.tsx:2142-2330` — the ask body renders inside `packages/ui`'s
  `PermissionCard`, which supplies the frame, mark, label, detail and the two
  buttons; `ChatView` keeps the facts and the per-kind sentence as its children.
  `.design-sync/previews/PermissionCard.tsx` stays as the component's preview.
- `ChatView.tsx:1455-1472` — the picker between the `+` and the spacer.
- `Shell.tsx` — the level fetched with the rest of the shell state and refetched
  on `level/changed`; the settings pages use the same control.

_Verified:_ open a chat, set Auto from the picker, watch the Permissions page
follow without a reload; send a message that writes a file — no card; a message
that runs a command — the review's answer; a message that opens a website for the
first time — one card, drawn on `PermissionCard`. Set the app to _Follow the
global level_ from the settings page — the mark follows. Check the outline shield
in both the light and the dark colourway, and check in a greyscale capture that
the tick and the empty shield are still told apart without the accent.

_Found while building phase 10, 2026-09-08:_ `PermissionCard` was written in the
marketing vocabulary — `--panel`, `--line2`, `--gold`, Tailwind type sizes —
which `.hs-shell` does not recolour, so the ask card carries the shell tokens
instead, draws the `lock-closed` mark itself rather than taking an `icon`, and
gained an `extra` slot for _Always allow in this folder_. Its two buttons keep
the component's own words, so the transcript says **Not now** where `ChatView`
said _Deny_. `PermissionLevelControl` gained an `inForce` prop: an app-scope
control with no level of its own printed the word "Global" in place of a mark,
and the composer's mark has to show the level in force. Its menu is drawn at the
shell root through a portal, and `MenuSurface` gained `maxWidth`: the composer
frosts its own panel, a backdrop filter nested inside another one has no
backdrop left to frost, and a menu of prose rows stretches to its longest
sentence once it is no longer boxed by the control it hangs from. `useLevels`
takes the shell's event fan-out as an argument, because the shell calls it
outside its own `PlatformEvents.Provider`, where the context is the no-op
default and the mark would never have followed `level/changed`.

## Open questions for Simon

None.

## What the older documents say that this plan supersedes

The statements below become false when this plan lands. They are listed with
where they sit; this plan proposes no replacement wording, because it is itself
the record of the decision. The launch plan is approved: `PLATFORM.md` and
`DESKTOP.md` are archived under `docs/archive/` and the canon rule in `AGENTS.md`
and `CLAUDE.md` names `docs/launch/` (2026-09-06); `docs/SOMEDAY.md` stays live,
so the `SOMEDAY.md` entry below is struck in place rather than archived with the
rest.

### `docs/archive/PLATFORM.md`

- **§2 rule 2** (`:107-108`) — "unless a durable grant the user created covers it
  or the user has set the skip (§4.4)".
- **§2, the noun budget** — the noun `Skip`.
- **§3, the full-authority surface** (`:296`) — "grants folders, binds
  connectors, sets the skip".
- **§3, the authority log** (`:355-356`) — "Pairing, unpairing, grant, revoke,
  skip set, app enabled…".
- **§4.3, the capability comment** (`:334`) — "`'connector' // subject: a
connector id, with the slot`". The slot was already deleted by `DESKTOP.md`
  D11; the grant minted here has none.
- **§4.4, the opening** (`:364-365`) — "So the model is two-state, with one
  skip."
- **§4.4, the ladder** (`:376`) — step 6, "the skip is set (per app, then
  global)".
- **§4.4, the deny-list bullet** (`:383-385`) — "holds regardless of the skip",
  which says nothing about a shell command carrying no path.
- **§4.4, the skip paragraph** (`:388-397`) — the whole of it, including "It is
  honest about one consequence: on a machine without sandbox enforcement (§9) the
  skip also silences unsandboxed `bash`, and the settings page says so beside the
  switch" and "An automatic classifier that approves on the user's behalf is a
  later idea (`SOMEDAY.md`), not this."
- **§4.4, the record sentence** (`:398-399`) — "`by: 'grant' | 'skip' |
'manifest' | 'sandbox'`. The skip silences the prompt, never the record."
- **§4.5, the unattended bullet** — "Today the loop awaits a consent with no
  deadline, which holds a headless session forever", already false at
  `consent.ts:23`.
- **§4.5, the cap** (`:427`) — "Open asks per session are capped." The loop gates
  one call at a time and an unattended ask now fails at once, so a cap could only
  drop a card a person is looking at.
- **§4.5, the ask kinds** — the list names `connector.bind`, `reader.promote`,
  `surface.pair` and `manifest.review`, none of which is raised, and does not
  name `connector.use`.
- **§5.2, the `consent` row** (`:547`) — "`by: 'user' | 'grant' | 'skip' |
'manifest'`", which omits `'sandbox'` as well.
- **§7.8** (`:1058`) — "the target app's skip applies to it like to any of its
  turns".
- **§7.11** — "The first read of an authenticated origin asks once per origin".
- **§8** (`:1540`, `:1552`) — "it asks unless the skip is set" and "Silence comes
  from a per-connector durable grant or the skip. Two cards survive the skip".
- **§9, the bundled provider** (`:1621`) — "Linux bubblewrap plus seccomp, with
  static binaries bundled so no `apt install` is asked of the user". Only the
  seccomp filter is vendored; `bwrap`, `socat` and `rg` are resolved from `PATH`
  and each is a hard error when absent.
- **§9, the shell** (`:1699-1702`) — "unless the skip is set, which the settings
  page says beside the switch".
- **§9, `sandbox: 'own'`** (`:1703-1706`) — "every tool that runs under it is
  ask-tier", stated without a level.
- **§13, build status** (`:2029`) — "the skip in `trust.json`"; and Slice 5's
  record that the macOS and Linux providers are unbuilt and report `none`.
- **§16, the walkthrough** (`:2151`) — "send mail → a card, unless the skip is
  set".
- **§17** (`:2323-2326`) — "Not adopted: approvals are two-state with one skip,
  and the consequences are written in §4.4 and §9."

### `docs/archive/DESKTOP.md`

- **D11, the last clause** (`:123-125`) — "revoking its permissions leaves its
  attachments alone: a connector the user chose is a setting, not a grant".
- **D12** (`:131`) — "The global skip toggle stays above the groups; each app's
  skip is in its group."
- **The Permissions page description** (`:374-390`) — "the three without a
  minting path (`connector`, `sessions.spawn`, `panel.place`) in an **Other**
  sub-list"; "the global skip toggle alone"; and "the app's skip toggle, then the
  sub-lists, which fold away … while the skip is on and return when it is off".
- **The per-app page** (`:451`) — "(3) Permissions — the app's skip toggle".

### `docs/SOMEDAY.md`

- **An automatic approval classifier** (`:25-30`) — "Approvals are two-state with
  one skip (`PLATFORM.md` §4.4)… A classifier model that decides on the user's
  behalf — with the skip's authority and a record of every decision — is the way
  to make the middle ground safe." Both halves are false: the middle ground
  exists, and the thing that decides on the user's behalf is built here.

## Deferred

- **A per-session permission level.** The level is per app. A conversation that
  should run at a different level than the rest of its app has no way to say so.
  _Trigger:_ a task that needs a different level for one conversation, often
  enough to be named.
- **Durable grants for sandbox path approvals.** An approved sandbox violation
  widens the session's fence for the daemon's life (`sandbox.ts:445` calls
  `approve`, which adds to `CoreSandbox.session.read`, `.write` and `.hosts` at
  `sandbox.ts:176-186`); it is not a grant, not in the authority log and not on
  the Permissions page. At `Manual` a human at least saw the card that widened
  it; above it the level answers, and only the `consent` entry records that
  anything happened. _Trigger:_ a user at Manual approving the same path on more
  than a few days.
- **A judge rule table as wide as Bionic's.** The judge ships with the read-only
  shapes and abstains on the rest, at one small model call each. _Trigger:_ a
  measured share of commands reaching the reviewer large enough to make a turn
  feel slow, with those commands naming the rules worth writing.
- **A per-tool "always allow".** It would add a fourth place a permission lives.
  _Trigger:_ a shipped app tool declared `outbound` that asks on every call.
- **A better browser-profile measurement than `httpOnly`.** A token in
  `localStorage` is not a cookie, so an app that reads only such sites raises no
  card at all. _Trigger:_ a site Simon is signed into that the agent reads
  without ever having asked.
- **Whether a listing may draw thumbnails** — the right panel's files tab, the
  sidebar. It is a permissions question, not a display one: `GET /fs/list` gates
  only on `denyRead` while `GET /fs/read` refuses anything outside the root set,
  so a listing that drew content would render pictures the platform would refuse
  to open. Plan 08 gives `SystemIcon` a `thumbnail` prop and passes it from
  `FileChip`'s callers only. _Trigger:_ a user who asks to see pictures in a
  file listing, at which point the listing needs a read decision of its own.
- **A level shown per turn in the transcript.** The `consent` entry records how
  each call was decided, which card an automatic yes answered, and what the
  review said, but nothing draws it. _Trigger:_ a user asking "why did that run
  without asking?".

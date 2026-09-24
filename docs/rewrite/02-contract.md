# The contract

`packages/contract` keeps its hearthd half byte for byte: `index.ts`
(`CONTRACT_VERSION`, `LOOPBACK_PORT`, `IROH_ALPN`), the hearthd part of
`control.ts` (hello, health, engines, catalogue, `ControlEvent`, plans,
render jobs), `generation.ts` (`AudioSpeechRequest`, `ImageGeneration*`),
`model-settings.ts`, `model-tasks.ts`. `apps/inference/hearthd/src/contract.rs`
mirrors those and does not change. The Server dashboard imports them by name
(inventory).

The platform half is rewritten as six files. `platform.ts` and `app.ts` are
deleted. The platform-only types that sit in `control.ts` and `generation.ts`
today (`ProviderKind`, `ModelKind`, `ModelCard`, `ProviderStatus`,
`AppModelChoice`, `InferenceCatalog`, `ChatMessage`, `ChatCompletionRequest`,
`ChatCompletionChunk`, `ToolCall`, `ToolDefinition`) move to `session.ts`;
they are the platform's own interface, not hearthd wire (inventory).
`market.ts` keeps the Marketplace entry shape the api and the site render
(`MarketEntry`, `CATEGORIES`, `PAYMENT_LABELS`, `perScheme`, `Schemed`,
`archiveFilter`) and changes in four places: the consent facts, a
`capabilities` summary on package entries, connector entries that carry a
repository and an artifact (D11), and a `recommendedAtFirstRun` flag the
onboarding reads. `ConnectorConfig`, which `market.ts` imports from
`platform.ts` today, moves to `session.ts`. `isPlugin` becomes "a package
with no `contributes.main`".

```
packages/contract/src/
  manifest.ts   the app manifest, api 2, its parser, isPlugin and the consent facts
  session.ts    sessions, entries, asks, grants, levels, providers, cards, jobs, assets,
                connector configs, the surface command set
  events.ts     the PlatformEvent union and the transient frames
  channel.ts    the app channel: every method both ways, with its params and result
  bridge.ts     the realm and view bridges: every method the preload exposes
  market.ts     the Marketplace entry (kept), importing from manifest.ts and session.ts
```

`PLATFORM_API = 2`. `GET /hello` stays unversioned and answers `{ api, instanceId }`
before any token; a client whose api differs stops and says so. A manifest
with `api: 1` is refused by the parser with a named error. A data root with
files but no matching `format.json` is refused at boot.

## 1. The manifest (`manifest.ts`)

`app.json` at the package root. One parser, `parseManifest`, used by the
daemon, the CLI, the api's scan and the store. It is a strict zod schema:
unknown fields are refused. `packages/app/app.schema.json` and the copy the
site serves at `https://hearthscale.com/app.schema.json` are generated from it
at build time.

Required: `id`, `name`, `version`, `api`, `description`. Every other field is
absent by default, and absence means "none", never a substitute value.

```jsonc
{
  "id": "mail", "name": "Mail", "version": "1.0.0", "api": 2,
  "description": "…", "icon": "icon.svg" | {"light": "…", "dark": "…"},
  "license": "…", "categories": ["…"], "payment": "free", "author": "…",

  "environment": {                    // required when the package has backend.js or views; absent otherwise
    "kind": "process",                // or "vm"
    "network": ["imap.gmail.com:993", "smtp.gmail.com:587", "oauth2.googleapis.com"],
    "lifetime": "service"             // absent: the host lives while a window or a call needs it
  },

  "agent": {                          // the app's default agent
    "name": "Mail assistant",
    "model": { "kind": "chat", "tools": true, "vision": false, "recommend": ["…"],
               "sampling": { "temperature": 0.2, "topP": 0.9, "maxTokens": 2048 },   // per agent; the runtime's defaults when absent
               "reasoning": "auto" },   // "none" | "auto" | "high", sent where the card's runtime supports it
    "prompt": ["prompt/system.md"],   // static layers, files in the package
    "compaction": { "focus": "Keep every message id and thread id." },   // extra words for the summariser; the algorithm is the core's
    "skills": ["skills"],             // folders of SKILL.md for this agent
    "tools": ["read", "write", "edit", "find", "grep", "bash", "generate", "delegate",
              "tool_search", "tool_describe", "tool_call", "search", "save_draft"],   // core tools and own tools by name
    "roots": ["home", "workspace"],   // the well-known roots the enable card discloses
    "budget": { "tokens": 2000000, "rounds": 200 },
    "sessions": "many", "projects": true
  },
  "agents": {                         // more agents, each a full block like `agent`; a session, a spawn
    "triage": { "name": "Triage", "model": { "kind": "chat" }, "prompt": ["prompt/triage.md"],
                "tools": ["search"], "budget": { "tokens": 50000, "rounds": 10 } }
  },                                  // or `delegate` names one; facts are prefixed `agent:<name>:`

  "models": { "transcription": { "required": true, "recommend": ["…"] } },   // requirements by kind

  "tools": [                          // the app's own tools; bodies live in backend.js
    { "name": "search", "title": "Search mail", "description": "…",
      "input": { /* JSON schema */ }, "output": { /* JSON schema, optional */ },
      "mutating": false, "outbound": false, "timeoutMs": 30000,
      "view": "message-list" },
    { "name": "send", "title": "Send", "description": "…", "input": {…},
      "mutating": true, "outbound": true }
  ],

  "capabilities": {                   // what this app offers to other apps; indexed by the core
    "tools": ["search", "send"],      // names from `tools`; a tool not named here is private
    "views": [ { "id": "message-list", "title": "Messages", "entry": "views/message-list.js",
                 "sizes": ["inline", "panel"] } ],
    "skills": ["skills"]              // folders offered to other agents, as text
  },

  "contributes": {
    "main": { "kind": "chat" | "own" | "markdown", "title": "…" },
    "panels": [ { "id": "…", "title": "…", "icon": "…", "instances": "one" | "many", "offersTo": "*" | ["ash"] } ],
    "corePanels": ["browser", "files", "diff", "terminal"],
    "asks": [ { "kind": "handoff", "title": "…" } ],
    "formats": [ { "id": "eml", "extensions": [".eml"] } ]
  },

  "uses": ["sessions", "sessions.spawn", "sessions.create", "secrets", "notifications",
           "readers", "roots", "exec", "catalogue", "oauth", "surface"],   // backend namespaces
  "recommends": ["browser", "github"],   // Marketplace ids of packages and connectors this app works with
  "onboarding": { "version": 1, "cards": [ … ] }
}
```

No manifest field names another app for interoperation. An app reaches other
apps only through the catalogue (the `tool_search`, `tool_describe`, `tool_call` bridge) and through the
`sessions.create` namespace, both of which work with apps that did not exist
when the manifest was written (D12). `recommends` names Marketplace ids only
to offer installs; it grants nothing and routes nothing.

What changed against api 1 and why:

- `environment` replaces `disclosures`, `sandbox` and the unfenced `exec`,
  `addons` and `worker` capabilities. The network allowlist is enforced by the
  core's relay; an app that needs it is unavailable where the environment
  cannot enforce it. `lifetime: service` keeps the host alive with no window
  (slice 5).
- `agent.prompt`, `agent.skills`, `agent.tools`, `agent.roots` and
  `agent.budget` make an agent app declarative. `agent.tools` names core tools
  and the app's own tools; naming `bash` implies the sandboxed shell, naming
  `tool_call` implies `catalogue`, naming `delegate` implies `sessions.spawn`, so
  `uses` lists only backend namespaces. `agents` declares more agents (a
  triage agent and a drafting agent in a mail app); a session is created or
  spawned for a named agent, `delegate` may name one, and `agent.layer`
  names the agent it feeds. This is the Managed Agents roster. Each agent
  tunes what a Managed Agents definition tunes and nothing more:
  `model.sampling`, `model.reasoning`, `budget`, `tools`, `roots`, `skills`,
  `prompt`, and `compaction.focus`; the loop's rules, compaction's
  algorithm, the consent ladder and the fence are the core's and take no
  parameter from an app (P40).
- `agent.roots` names the well-known roots the enable card discloses: `home`
  (the person's home folder, read-only, minus the deny-read set) and
  `workspace` (`~/Hearthscale/<App name>`, read-write). A project adds its
  folder as `project`, read-write, and `memory` (the project's memory store,
  or the user-wide one the person attaches) exists only when the agent names
  it (P4). An agent that names no roots sees no files. Other folders come
  from cards and grants.
- `models` states requirements per kind. Inference slots are deleted (P5).
- `tools` declares every tool the app implements once; `capabilities.tools`
  names the ones offered to others. A private tool never enters the index. A
  body may drive a tab on the session's executor surface through
  `surface.command` (section 5) when its tool is declared `outbound`; the
  core routes by the call, never by an app's name.
- `capabilities` is what the catalogue indexes and what another app may call.
- `uses: sessions.create` is new: the enable card discloses "may start
  conversations in your other apps" and a yes on that card mints one
  `sessions.create` grant with subject `*`, which Settings can narrow to
  named apps afterwards. No target is named in the manifest (D12).
- `recommends` names Marketplace packages and connectors that the install
  confirm offers with a toggle each; it attaches nothing at enable (D11).
- `extends` and `extensions` are deleted: an app that wants to give another
  app data (a suggestion to a schedules app) calls that app's capability,
  found through the catalogue, so it works with whichever app offers it.
- `contributes.main.kind: 'chat'` replaces `core-session`; `askKinds` becomes
  `contributes.asks`; `publishes` is deleted (an app's tools are offered as
  capabilities, never as a second connector, **critique**);
  `contributes.schedules` and `heartbeat` are deleted because the platform
  has no scheduler: an app that wants a timed run asks the Schedules app
  over the bus, or runs its own timers as a service (D10).
- Deleted because unread or unenforced (inventory): `partKinds`,
  `statusItems`, `immersive`, `panels[].kind`, `askKinds[].fields/choices/title`,
  `formats[].title/magic`, `dev`, `agent.description`, `homepage`,
  `tools[].grantable`, `uses: heartbeat|tools.file|tools.image|tools.shell|memory.session|addons|worker|scheduler|scheduler.all`,
  `sessions: 'one'`.
- Deleted because the platform imposes no model policy on an app (D13):
  `tools[].minParams`, the tool-definition budget of a quarter of the
  window, the delegation depth and fan-out caps, and any "only on models
  above N parameters" rule. What remains is physical or app-declared: a card
  needs a context window to run, a tool set larger than the window refuses
  the turn with the numbers, and the app's `budget` bounds a session and its
  children.

### 1.1 Connectors are Marketplace entries, never part of a package

A package never brings an MCP server inside itself. A connector is its own
Marketplace entry with a global id (`github`), and a package names the
connectors it works with in `recommends`; the install confirm offers them
with a toggle each, and one that is already installed is reused, never
installed twice (D11). A repository submitted to the Marketplace may hold an
app, plugins and connectors side by side (`connectors/<id>/`), and the api
lists each separately, so a connector a developer wrote for their app is
installable and reusable by every other app from the day it is listed.

A connector entry is one of: an `http` server by URL with its OAuth scope
(listed from a repository or by an admin), or a `stdio` server whose folder
holds a `connector.json` and a JavaScript entry that requires only
`@modelcontextprotocol/sdk` and Node, run by the platform on its own Node
under the `process` provider with the `endpoints` the entry declares.
Entries that name a binary, `npx` or `uvx` are refused by the scan, because
nothing downloads or runs native code at run time (P14). A connector is
always free.

A connector belongs to the person, not to an app: removing an app never
removes a connector, the Connectors page shows which apps use each one and
marks the unused ones, and only the person removes one. If a connector is
delisted, installed copies keep working and a `recommends` that names it is
shown as unavailable on new installs.

### 1.2 Consent facts

`consentFacts(manifest)` produces the strings the store shows and the
installer compares byte for byte with the listing (inventory). The format is
`<kind>:<value>`, flags comma-separated and present only when set:

`environment:process`, `network:imap.gmail.com:993`, `lifetime:service`,
`uses:secrets`, `model:chat:tools,vision`, `agent:triage:model:chat`,
`models:transcription:required`, `root:home`, `root:workspace`,
`tool:send:mutating,outbound`, `capability:tool:send`,
`capability:view:message-list`, `capability:skills:<hash>`,
`uses:sessions.create`, `recommends:github`, `format:.eml`, `ask:handoff`.

Each offered tool also has a `pin`, the hash of its name, description, input
and output schemas and flags, stored beside the grant that names it.

`agent.budget`, when present, contains positive integer `tokens` and `rounds`.
Absence means no app-declared cap; it never selects an invented platform
default. A person's session limit may narrow it or explicitly raise it.
Children share the root's accounting and may add tighter local limits
(section 2, "Budgets").

## 2. Sessions, entries and the rest (`session.ts`)

### Entries

```
Entry = { seq, id, at, type, session, parent?, by: PrincipalRef, origin, ...payload }
```

| Domain | Types | Tree? |
|---|---|---|
| `session` | `created { app, appVersion, agent, authoritySession, project?, forkedFrom?, spawnedBy?, startedBy? }`, `title`, `filing { project, pinned, archived, rank }`, `settings { model? }`, `definition { appVersion, agent, revision, model, contextTokens }`, `executor { surfaceId: string | null, epoch }`, `leaf { to }`, `roots { attached: [{ handle, mode }] }`, `budget { tokens, rounds }` | no |
| `turn` | `started { turnId, model, provider, location, revision }`, `finished { turnId, stopReason }` | no |
| `call` | `prepared { callId, turnId?, parentCallId?, name, arguments, context, pin? }`, `dispatched { callId, executor: { principal, instance, epoch? } }`, `settled { callId, content, isError, outcome, wrote?, origins?, view? }` | no |
| `user` | `message { parts: (text | asset)[] }`, origin `user | steer | app | realm` | yes |
| `agent` | `message { parts: (text | reasoning)[], toolCalls?, usage, stop, model, provider, environment }`, `part { partId, text }` | `message` yes, `part` no |
| `tool` | `result { callId, content: Content[], isError, wrote?, origins?, view? }` | yes |
| `consent` | `decision { callId, by, answeredBy?, stage?, review?, ask?, grant? }` | no |
| `ask` | `opened { ask }`, `closed { id, outcome, answeredBy?, option?, decisionId? }` | no |
| `asset` | `described { asset, model, text | reason }` | no |
| `compaction` | `cleared { watermark }` (tier 1, no model call), `folded { tailStart, summary, sections, tokensBefore, tokensAfter, model, provider }`, `failed { reason, model }` | no |
| `pin` | `set { entry }`, `cleared { entry }` (a person's act; pinned messages survive every fold) | no |
| `repair` | `interrupted { calls }`, `tail { cut, skipped }` | `interrupted` yes |
| `app` | `entry { app, kind, data, context?, view? }` | yes |
| `budget` | `reserved { requestId, executingSession, tokens, rounds }`, `dispatched { requestId }`, `settled { requestId, tokens, rounds, usage: 'reported' | 'estimated' | 'unknown' }`, `reached { what }` | `reached` yes, others no |

`agent.message.stop` is `end_turn | tool_calls | length | cancelled | error | refused | interrupted | budget`.
`Content` is a closed union: `text`, `asset` (id plus media type), `json`
(structured output), `resource_link`. A tool result is never a bare string.
`origins` names the web origins a tool's surface commands touched and
whether each was authenticated, which feeds the `origin` right (carried over
from the `{text, gate}` shape, inventory).

### Sessions

```
Session = { id, app, appVersion, agent, project?, startedBy?: PrincipalRef, title, preview, model?, createdAt, updatedAt,
            status: 'idle' | 'running' | 'requires_action' | 'terminated',
            stopReason?: 'end_turn' | 'budget' | 'cancelled' | 'error' | 'app_disabled' | 'app_update' | 'interrupted',
            leaf, entries, bytes, pinned, archived, rank, forkedFrom?, spawnedBy?, authoritySession, budget, roots,
            executor?: { surfaceId, epoch }, pendingCalls, pendingAsks, definitionRevision?, lastTurn? }
```

`requires_action` is a recoverable wait on a card or an available executor;
a lost executor after dispatch interrupts the call. `running` has an open
turn without a blocking wait, `idle` no active turn, and `terminated` follows
disable/removal. `lastTurn` holds the durable id and finish reason.

The core writes `spawnedBy: { session, callId, parentLeaf }` and the root id
as `authoritySession`. Deleting a session cancels and deletes its descendants
through `.deleting`; child deletion never refunds usage. `created.appVersion`
is historical; the summary reflects the latest adopted definition.

### Calls and recovery

- **Identity.** The core mints data-root-unique `callId`s, normalising model
  ids in the adapter. A prepared call stores arguments/assets, context and
  pin. Nested external calls have their own id and `parentCallId`; the
  executor names a host instance or surface attachment, not just an app.
- **Write order.** The session writer fsyncs turn start and call preparation
  before exposing work, dispatch before execution, and settlement before
  notification. Outcomes: `completed`, `failed`,
  `cancelled`, `skipped`, `unknown`. Settlements arrive as calls finish;
  `tool.result` entries project them once, by id, in model call order.
- **Results.** Only the recorded principal and executor instance may answer.
  First settlement wins; an identical retry is acknowledged, conflicting or
  late results get `call.settled`. Only core may settle an undispatched call
  or record an unknown outcome. SSE replay never executes a command; a live
  surface returns its retained result for a duplicate id.
- **Recovery.** Rebuild state before admitting turns. Project saved results
  without rerunning them. An unsettled dispatched call becomes unknown:
  show "Interrupted; outcome unknown", close that turn's asks, skip its
  unstarted calls, append `repair.interrupted` and finish. Tool flags do not
  change this rule. Restore a wait only if saved call/ask records contain
  its whole continuation; lost app callbacks or browser state interrupt it.
  Recheck grants, pins, revision and executor before resuming a saved card.
  Other recovered turns end interrupted and need explicit new work.
- **Asks.** Persist `ask.opened` before display. Under the ask-id lock, fsync
  the decision and computed grant, apply the grant keyed by decision id,
  then fsync `ask.closed` before execution. Recovery completes that order
  once; a recorded decision wins even without its close entry. A changed
  pin invalidates approval; absolute deadlines survive restart. Setup cards
  outside sessions belong to their setup flow.

`sessions.wait` reads durable state. `session.finished` carries
`{ session, turnId, stopReason, lastReplyEntry? }`; an app reconciles missed
notifications by listing/opening sessions it created, never rerunning them.

### Asks

```
Ask = { id, kind, principal, chain, session?, displaySession?, turn?, callId?, facts, options: AskOption[], openedAt, deadline? }
AskKind = 'tool' | 'root' | 'connector.tools' | 'connector.login' | 'sessions.spawn'
        | 'terminal' | 'app.dev' | 'sandbox.violation' | 'origin' | `app:<id>/<kind>`
AskOption = { id, label, grant?: { principal, right, subject, scope: 'session' | 'principal', pin? } } // computed by the core
AskAnswer = { allow: boolean, option?: string }
```

One `tool` kind covers a core tool, an app's own tool, a connector tool and
another app's capability; `facts.source` and `chain` say which
**(critique)**. An app-declared ask (`app:<id>/<kind>`) is drawn in a visibly
different style, labelled with the app, and can carry no grant. A parked
ask (no surface attached) has no deadline.

A child ask names the waiting `session` and root `displaySession`, supplied
by core. The card shows grantee and scope: `session` writes `authoritySession`
into the grant, `principal` grants durably, once creates no grant. On a grant
change, matching pending cards record the decision and close before resuming;
other cards remain. Answers cannot override identity or scope (architecture 4.4).

### Budgets

The root log is the ledger for the whole delegation tree. Each request is
charged once with its executing session. The root writer atomically checks
all ancestor limits against `limit - spent - reserved`; a child adds a
sublimit, never a copy of the remaining allowance.

Before each request, persist a reservation for input plus maximum output and
one round for an agent-loop request, then persist dispatch. Output is bounded
by `maxTokens` or the remaining model window and clamped to finite budgets.
Wait for live reservations to settle; emit `budget.reached` when spent usage
leaves too little for input plus one output token. Use the provider tokenizer
or the shared estimator. Settle reported input/output usage, counting cached
input once and reasoning within output, and release the remainder. Label
estimates; an overrun stops further requests, not a promised billing cap.

Session-caused compaction, descriptions, review and backend completions share
this ledger; only loop requests consume rounds. Retries reserve separately.
Core supplies the session context. A request known not to have dispatched
releases its reservation; missing usage after dispatch charges it as unknown.
Restart, compaction and child deletion refund nothing; raising a limit does
not reset usage.

Standalone completions/jobs are attributed to the app without a session cap
or separate spending-cap setting. Non-text jobs keep native units; no new
session job starts after its budget stops the turn. Asset byte quotas are
separate.

### Providers, cards, roles and jobs

```
ProviderKind = 'hearthd' | 'ollama' | 'lmstudio' | 'openai-compatible'
ModelKind = 'chat' | 'embedding' | 'image' | 'music' | 'speech' | 'transcription'
ModelCard = { id: '<provider>/<model>', kind, provider, label, contextTokens?, params?, vision?, tools?, location, state }
Roles = Partial<Record<ModelKind | 'utility', CardId>>   // descriptions use the engine's own vision model
Job = { id, kind, app, session?, status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled',
        progress?: { fraction?, previews?: AssetId[] }, result?: AssetId[], error?, submittedAt, finishedAt? }
JobInput = { image: { prompt, size? }, music: { prompt, seconds }, speech: { text, voice? },
             transcription: { audio: AssetId, language? }, embedding: { texts: string[] } }
```

`rerank` and `video` are not kinds until an adapter exists **(critique)**.

### Surface commands

```
SurfaceAttachment = { id, peer?, kind: 'desktop' | 'cli', commands: boolean, expiresAt }
SurfaceCommand = { id, session, app, callId, surfaceId, epoch, op: 'open' | 'navigate' | 'evaluate' | 'screenshot' | 'show' | 'close', args }
SurfaceResult  = { id, epoch, origin?, authenticated?, result?, asset?, error? }
```

The token supplies surface identity. `id` is the command's durable child-call
id; `callId` is the owning tool call. A session starts at epoch zero without
an executor. A claim advances the epoch; explicit transfer settles pending
dispatched commands as unknown before rebinding. Stale replies are refused.
Only the bound attachment receives commands; a stream reconnect keeps its
live binding. Detach, lease expiry, peer revocation or host teardown closes
the binding and owned tabs/terminals. Another attachment gets `terminal.bound`.

### Grants, levels, principals

As in `01-architecture.md`. `PrincipalRef = { kind: 'surface' | 'app' | 'view' | 'core', id?, host? }`.

### Assets

```
AssetOwner = { kind: 'app' | 'session' | 'attachment', id }
Asset = { id: sha256, bytes, mediaType, name?, references: AssetOwner[] }
```

One authoritative `assets.db` per data root, using the existing SQLite
dependency, holds two tables; bytes stay in `assets/`:

| Table | Fields and constraints |
|---|---|
| `assets` | `id` (SHA-256 primary key), `bytes`, `mediaType`, `name?` |
| `asset_refs` | `assetId` (foreign key), `ownerKind`, `ownerId`; composite primary key; index on `(ownerKind, ownerId)` |

Core is the sole writer and assigns owners from call context. A session owns
its outputs; an app owns work outside sessions, including realm uploads. An
unsent surface upload belongs to its attachment until the message is durable;
cancel, detach, expiry or restart releases that temporary reference. A fork
adds session references. App `retain` requires access; `release` drops only
its app reference. Session deletion drops its references; app references end
on release or removal of the app's leftover data. Quotas count once per owner;
bytes are deduplicated across owners.

Reads require an app/attachment reference, a readable session, or its active
call context. Sharing checks the sender's access before adding the recipient's
reference; a hash alone grants nothing. Ordinary mounted files stay outside
this store unless imported.

Publication: write, hash and fsync a temporary file, rename it, then commit
metadata and the first reference in one transaction before acknowledging.
Add references before sharing or appending their use; keep an upload's
temporary reference until its session entry is durable. Cleanup follows
recovery and is serialised with publication/retain/release: with zero
references, unlink bytes then delete metadata, completing an interrupted
sweep if bytes are already gone. Remove unregistered publication leftovers
only with no upload active. Missing referenced bytes or a missing/corrupt
registry is a storage error, never grounds for an empty rebuild or sweep.
`index.db` rebuilding does not touch this registry.

## 3. Events (`events.ts`)

Durable events are entries and arrive as `{ type: 'entry', entry }`. Transient
frames:

| Frame | Payload |
|---|---|
| `text.delta` | `{ session, turn, partId, delta, reasoning? }` |
| `run.output` | `{ session, callId, output }` (snapshot) |
| `job.progress` | `{ job, progress }` |
| `surface.command` | a `SurfaceCommand`, to the session's executor surface only |
| `ask.opened`, `ask.closed` | `{ ask }` / `{ id, outcome, answeredBy? }`; notification hints over durable session ask entries |
| `session.changed`, `session.deleted` | `{ session }` / `{ id }` |
| `app.changed` | `{ id, state, available, reason? }` |
| `app.event` | `{ app, name, session?, data }` |
| `capability.changed` | `{ app }` |
| `suggestion` | `{ id, app, entry, reason }` (an install the agent suggested; drawn as a chip, never a card) |
| `grant.changed`, `level.changed`, `project.changed`, `connector.changed`, `provider.changed`, `model.residency`, `plan.changed`, `reader.changed`, `market.install`, `root.changed`, `notify`, `resync` | as today, renamed to `{domain}.{action}` |

## 4. The session API (`surfaces/`)

Scopes: **S** surface (every surface the person paired, the loopback
surface included), **R** realm of the app named in the route, **V** view.
Every write that creates or widens is **S**; a realm may only narrow its
own app. Errors are `{ error: '<code>', message }` everywhere. Codes are a
closed list in `session.ts` (`unauthorized`, `scope`,
`not-found`, `stale-leaf`, `turn-running`, `storage.full`, `unavailable`,
`refused`, `busy`, `invalid`, `call.settled`, `executor.stale`,
`surface.expired`, `terminal.bound`, `definition.changed`).

| Method | Route | Scope | Purpose |
|---|---|---|---|
| GET | `/hello` | none / S | `{ api, instanceId }`; with a token adds `seq`, `environments`, `sandbox`, `running` |
| POST | `/surfaces` | bootstrap token, or authenticated paired peer | register `{ kind, commands }`; returns `{ surface: SurfaceAttachment, token }`, with a core-generated id |
| POST | `/surfaces/:id/heartbeat` | S (that attachment) | renew the 45 s lease; the client sends every 15 s while active, even with SSE open |
| DELETE | `/surfaces/:id` | S (that attachment) | detach and revoke its realm/view tokens; close its terminals and release executor bindings |
| GET | `/events?after=` | S, R (filtered to the app) | the stream |
| GET | `/authority?after=` | S | the authority log |
| POST | `/shutdown` | S | drain and exit |
| **Sessions** | | | |
| POST | `/sessions` | S, R (own app; no roots, no budget above the manifest's) | create `{ app, agent?, project?, title?, message?, budget? }` |
| GET | `/sessions?app=&archived=&spawnedBy=` | S, R (own app) | list |
| GET | `/sessions/:id` | S, R (own app) | summary |
| GET | `/sessions/:id/entries?path=leaf&after=` | S, R (own app) | NDJSON |
| POST | `/sessions/:id/events` | S, R (own app) | `user.message { parts, model?, expectedLeaf? }` (origin from 4.3), `user.interrupt`, `user.tool_result { callId, content, origins? }` (holder only), `user.budget` (a realm may only lower) |
| POST | `/sessions/:id/roots` | S | attach `{ handle }` or a folder the person picked (the picker is the consent) |
| POST | `/sessions/:id/leaf`, `/fork`, `/compact { focus? }` | S, R (own app) | as today; `compact` takes an optional focus text, capped |
| POST | `/sessions/:id/pin` | S | pin or unpin an entry |
| PATCH | `/sessions/:id` | S | title, filing |
| DELETE | `/sessions/:id`, `/sessions?app=` | S | delete |
| GET | `/sessions/:id/harness` | S, R (own app) | the tool budget on the next card |
| PUT, DELETE | `/sessions/:id/executor` | S | claim/transfer to the calling attachment with `{ expectedEpoch }`, or release; compare-and-set, never a body-supplied surface id |
| POST | `/surface/commands/:id` | S (the executor surface the command was sent to) | a `SurfaceResult` |
| **Assets and files** | | | |
| POST | `/assets` | S, R | upload; returns the id |
| GET | `/assets/:id` | S, R (referenced) | bytes, with `Range` |
| POST | `/assets/:id/describe` | S | describe an image again |
| POST | `/assets/:id/retain`, `/assets/:id/release` | R (own app), S (own temporary attachment reference only for release) | retain an accessible asset for the app, or release only the caller's app/temporary reference; never delete another owner's reference |
| GET | `/roots/:handle/file?path=` | R (own app) | ranged read of a file inside a granted root, for large files |
| **Asks and suggestions** | | | |
| GET | `/asks` | S | open asks |
| POST | `/asks/:id` | S | answer |
| GET | `/suggestions`, POST `/suggestions/:id/accept` | S | install suggestions |
| **Authority** | | | |
| GET | `/grants` | S, R (own app) | list |
| POST | `/grants` | S | add `{ principal, right, subject, label }`; the caller is the channel, the grantee is the body |
| POST | `/grants/revoke` | S | revoke |
| GET, PUT | `/levels` | S | levels |
| POST | `/tokens` | S | `{ app, view?, host?, instance }` → a realm or view token, bound to the calling surface and registered UI instance |
| **Models and jobs** | | | |
| GET | `/models` | S, R (own app's choices) | cards, roles, per-app choices |
| GET | `/models/device` | S | this device's library and tiers (relays hearthd `/control/models`) |
| PUT | `/models/roles/:kind`, `/models/apps/:app/:kind` | S | roles and per-app cards |
| POST | `/models/pull` | S | download a card's model |
| GET, POST, PATCH, DELETE | `/providers…` | S | as today |
| POST | `/models/complete` | S, R (own app's card) | one streaming completion; `format` as in section 5 |
| POST | `/jobs`, GET `/jobs/:id`, POST `/jobs/:id/cancel` | S, R (own app's card) | jobs |
| **Apps, capabilities, market** | | | |
| GET | `/apps`, `/apps/:id`, `/apps/leftover` | S, R | catalogue, leftovers |
| POST | `/apps/:id/enable`, `/disable`, `/revoke` | S | state |
| DELETE | `/apps/:id`, `/apps/leftover/:id` | S | remove |
| POST | `/apps/dev` | S | dev-link |
| GET | `/apps/:id/environment` | S, R (own) | kind, enforcement, mounts, network |
| POST | `/apps/:id/invoke` | R (own app) | `{ method, params }` to the app's own backend; private, never indexed |
| GET, PUT | `/apps/:id/store/:key` | R (own app) | the app's key-value store in `app-data/<id>/store.json` |
| GET | `/capabilities?q=` | S | the index |
| POST | `/capabilities/:app/:name/call` | S, R (own app as caller) | a capability call, chain `[surface|app, provider]` |
| GET, POST | `/market`, `/market/refresh`, `/market/install/:id` | S | as today; install offers `recommends` on the confirm |
| POST | `/sandbox/setup` | S | the elevated Windows setup |
| **Connectors** | | | |
| all | `/connectors…` | S | as today, renamed; the list carries which apps use each |
| **Projects, readers, skills, account** | | | |
| all | `/projects…`, `/readers…`, `/skills`, `/account…` | S; `/account/link` gains DELETE | as today, renamed |
| **Local machine surfaces** | | | |
| GET | `/fs/list`, `/fs/read`, `/fs/find` | S | as today, with the root-set check on `list` too |
| GET | `/vcs/repo`, `/refs`, `/diff` | S | as today; `base` validated as a ref name |
| POST | `/terminals` | S | open |
| all | `/terminals/:id…` | S, bound to the holder on every route | as today, with a keepalive and a queue bound |
| **Documents** | | | |
| GET | `/apps/:id/ui/*`, `/ui/*`, `/realm/:id`, `/views/:app/:view`, `/artifacts/:id` | pre-auth by unguessable id or by realm | documents; artifacts are served with `Content-Security-Policy: sandbox allow-scripts`; realm `connect-src` is `'self'`; view resources follow section 6's MCP Apps CSP; a `Host` allowlist on every route |

A local client verifies the daemon before it sends the bootstrap token:
`/hello` answers an HMAC of a client nonce keyed by that token, so a port
reused by another process gets nothing (**critique**, discovery). It then
registers its attachment and uses only that attachment's token for ordinary
routes. The typed client renews the attachment while active and detaches on
close; the lease handles a crashed client.

## 5. The app channel (`channel.ts`)

Every method a backend may call, with the namespace it needs from `uses`
("—" needs none). Handles: a `root` handle names a mount; a path is
`{ root, path }` with a relative path; an asset is an id; a session is an id.

| Method | Uses | Result |
|---|---|---|
| `log { level, message }` | — | — |
| `agent.layer { agent?, name, text, volatility }` | (an `agent` block) | adds a dynamic prompt layer to the named agent, or the default |
| `roots.list`, `roots.request { purpose, shape }` | roots | mounts; `request` raises the `root` card |
| `fs.read { root, path, offset?, limit? }`, `fs.list`, `fs.write`, `fs.edit`, `fs.export { asset, root, path }` | roots | inside mounts only; writes only on read-write mounts |
| `assets.get { id, range? }`, `assets.put { bytes, mediaType, name? }`, `assets.import { root, path }` | — | assets; `import` copies a file from a mount into the store in the core, hashed and deduplicated, without moving bytes over the channel; it counts against the budget, so multi-gigabyte media stays in mounts and only results are imported |
| `assets.retain { id }`, `assets.release { id }` | — | add/drop only this app's persistent reference; retain requires existing access; release does not remove the blob while another owner references it |
| `net.fetch { url, init }` | (`environment.network`) | executed by the core relay; a host outside the list is refused with the host named |
| `net.connect { host, port, tls }`, `net.startTls { conn }`, `net.write { conn, bytes }`, `net.close { conn }` | (`environment.network`) | a TCP or TLS stream relayed by the core; `startTls` upgrades that existing TCP connection; data and lifecycle events as specified below; the same allowlist |
| `oauth.login { issuer, scopes, resource? }` | oauth | the connector relay reused for the app's own service; the issuer host must be in `network`; the token lands in the app's secrets |
| `exec.run { argv, cwd: { root, path }, wall? }`, `exec.wait`, `exec.cancel` | exec | a sandboxed run in the app's environment; refused when `children` is not enforced; `argv[0]` resolves on the fence's PATH; output as content, spilled to an asset; progress as `{hs:'event', name:'exec.output'}` |
| `surface.command { op, args }` | surface | a tab command on the session's executor surface, allowed only inside a body whose tool is declared `outbound`; the `SurfaceResult` comes back with the page's origin and authentication |
| `models.complete { messages, tools?, format?, sampling?, reasoning?, stream }` | — | a streaming completion on the app's chosen card or the chat role; `format` asks for JSON against a schema and is sent to the runtime, which refuses with the reason where it does not support it; chunks arrive as `models.delta` events; session-context calls share its budget, standalone calls are attributed to the app |
| `jobs.submit { kind, input }`, `jobs.get`, `jobs.cancel` | — | jobs on the app's card of that kind; progress as `job.progress` events |
| `sessions.list`, `sessions.open`, `sessions.create { app?, agent?, project?, message?, title? }`, `sessions.send { id, event }`, `sessions.spawn { app?, agent?, title?, message, context? }`, `sessions.wait` | sessions; `spawn` needs sessions.spawn; `create` with another `app` needs sessions.create and the grant covering that app; `wait` needs either | `send` posts `origin: 'app'` and is allowed only into the app's own sessions and sessions it created elsewhere; list/open/wait also cover those created sessions for recovery; `create` starts a separate top-level authority/budget scope and records `startedBy`; `spawn` requires a live parent call context, inherits its authority scope and shared budget, and records `spawnedBy` |
| `store.get`, `store.set`, `store.delete` | — | the app's key-value store, shared with the realm's `storage.remote` |
| `secrets.get`, `secrets.set` | secrets | the second keychain service, `app:<id>/<name>` |
| `ask { kind, session?, facts }` | (`contributes.asks`) | `AskAnswer`; drawn as an app ask, no grant |
| `events.emit { name, session?, data, durable }` | — | `app.entry` or `app.event` |
| `notify { title, body, session? }` | notifications | an OS notification prefixed with the app's name, through the surfaces |
| `readers.register { format }` → disposer | readers | — |
| `artifacts.publish { root, path }` | roots | an artifact id for `/artifacts/:id` |
| `capabilities.search { queries, limit? }`, `capabilities.describe { names }`, `capabilities.call { name, input }` | catalogue | the same bridge a backend uses over the bus and the connectors, with this app as the caller |
| `apps.list`, `projects.list { app }`, `models.for { app }` | — / a `sessions.create` grant covering that app / the same | enabled apps with capability names and whether each has an agent; another app's projects and card, so the creator of a session there can file and model it |
| `tool.progress { callId, output }` | — | a `run.output` frame |

Core to app: `activate { app, version, api, mounts, environment }`,
`tool.execute { callId, name, input, context }` → `{ content, origins?, view? }`,
`tool.cancel`, `agent.evaluate { agent, layer, session }`, `invoke { method, params, context }`
(a private call from the app's own realm), `reader.invoke`,
`event { name, data }` (`connector.changed`, `session.deleted`,
`session.finished` for a session this app started elsewhere, `root.changed`,
`net.data`, `net.end`, `net.error`, `net.closed`, `exec.output`, `models.delta`, `job.progress`, `surface.result`),
`dispose { reason }`.

### Relayed sockets

`net.connect` returns `{ conn, state: 'plain' | 'tls' }` after connection or
verified TLS handshake. Handles belong to the opening app/host instance;
core pins the checked destination and verifies the original hostname or IP.

`net.startTls` upgrades an open plain socket after the app's protocol exchange:
drain prior writes, pause plain delivery, wrap the same socket with
[Node TLS](https://nodejs.org/api/tls.html#tlsconnectoptions-callback), then
return `{ conn, state: 'tls' }` after verification. Refuse writes during
upgrade, repeated upgrades and foreign handles. Failure closes the socket;
no redial, destination change or plain continuation. Protocol parsing stays
in the app.

`net.write` awaits backpressure; bounded relay queues pause reads while the
channel drains. Events are ordered `net.data { conn, bytes }`, EOF
`net.end { conn }`, failure `net.error { conn, code, message }`, then exactly
one `net.closed { conn }`. Bytes have no message boundaries. Close is
idempotent; host death, disable, revoke and shutdown close handles. Restart
restores no sockets and replays no protocol.

A backend exports its bodies; there is no registration call:

```js
module.exports = {
  activate(ctx) { … }, deactivate() { … },
  tools: { search(input, run) { … }, send(input, run) { … } },
  invoke: { openMessage(params, ctx) { … } },
  readers: { eml(handle) { … } },
}
```

The host checks the exported tool names against the manifest at activate; a
name in the manifest with no body, or a body with no manifest entry, fails
activation with the name.

Timeouts stay as today: activate 5 s, a tool from its declaration or 120 s,
cancel 5 s, evaluate 30 s, dispose 2 s then kill (inventory). An unknown
method answers `capability.denied`.

## 6. The realm and view bridges (`bridge.ts`)

The realm document imports `ui.js` and calls its default export with a
client whose methods the preload serves. Every method is a JSON message to
the desktop's main process, attributed by `webContents` id, and forwarded to
the daemon with the realm token:

| Method | Backing |
|---|---|
| `app`, `appearance` | `GET /apps/:id` |
| `view(renderer)`, `panel(id, renderer)`, `slot(listener)`, `panels.open/close` | shell IPC, as today |
| `invoke(method, params)` | `POST /apps/:id/invoke` |
| `sessions.list/open/create/send/entries/leaf/fork` | the R-scoped session routes |
| `events(listener)` | the filtered stream |
| `assets.get/put/retain/release`, `files.read(root, path, range)` | `/assets…`, `/roots/:handle/file` |
| `roots.list`, `roots.request` | `GET /grants` (R); `request` opens the shell's picker, and the pick is the person's act on a surface that adds the grant |
| `models.complete`, `jobs.*` | the R-scoped model routes |
| `capabilities.call(name, input)` | `POST /capabilities/:app/:name/call` with this app as the caller |
| `storage.get/set` (local), `storage.remote.get/set` | `localStorage` on the partition; `/apps/:id/store/:key` |
| `open({ session } | { url } | { view, key })` | shell IPC; `url` must be `https:` and needs user activation |
| `terminals.open/write/resize/close`, `terminals.stream` | the `/terminals…` routes, only for an app that holds a `terminal` right on the folder (a card answered on a surface); the shell process stays the core's, the plugin renders it |
| `ready()` | the handshake |

A realm has no `localhost` network of its own: its CSP `connect-src` is
`'self'` (the daemon), so every outbound request goes through the backend's
relay.

### Views

Use [MCP Apps 2026-01-26](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
and `@modelcontextprotocol/ext-apps`: `App` in the view, `AppBridge` in the
trusted host, SDK protocol types. Adapt to the existing capability router;
local apps need no separately listening MCP server. Realm and fork APIs stay
Hearthscale's. Placement and sandboxing are in `04-apps.md`, section 5.

Each declared view becomes `ui://<app>/<view>`, MIME
`text/html;profile=mcp-app`, built from its packaged entry and shared UI assets.
A tool's `view` maps to `_meta.ui.resourceUri`; offered tools include `app` in
`_meta.ui.visibility`. Returned views must match the tool declaration.
Private tools stay private; a missing view leaves content and a named error.

| Method | Hearthscale policy |
|---|---|
| `ui/initialize`, `ui/notifications/initialized` | view initiates; only then send SDK input/result, cancellation and host-context notifications; incompatible versions fail visibly |
| `tools/call` | provider's offered tools, principal `view:<host>/<app>`, origin `view`, chain `[host app, view app]`; current schema, pins and ladder; mutating/outbound needs activation in the view |
| `resources/read` | provider's declared views and assets delivered in this instance's input/results, subject to the normal asset read check |
| `ui/message` | draft text in the composer for the person to submit; refuse unsupported content |
| `ui/open-link` | `https:` with user activation; session navigation stays in the shell |
| `ui/notifications/size-changed`, `ui/request-display-mode` | shell bounds; manifest `panel` maps to MCP `inline`, `fullscreen` to its standard mode; theme/dimensions from `packages/ui` |
| `ui/resource-teardown` | bounded wait, then remove the frame and revoke the instance |

Advertise only supported SDK capabilities. Views have no realm/session API,
Node or token; CSP allows packaged resources and authorised media, denies
external connections and nested frames, and refuses unmet resource policies.
Network work goes through gated tools.

The result adapter maps text to MCP text, JSON to `structuredContent.items`,
assets to `hearthscale-asset://<id>` resource links with media types, and links
to MCP resource links; preserve `isError`. Asset reads return MCP text/blob
content, renderable through a blob URL under the resource CSP. View calls
record `call.*` and an `app.entry` in the owning session, without a `turnId`,
model turn or unmatched `tool.result`. Opening a view never reruns its tool.
SDK references: [App](https://apps.extensions.modelcontextprotocol.io/api/classes/app.App.html),
[AppBridge](https://apps.extensions.modelcontextprotocol.io/api/classes/app-bridge.AppBridge.html).

## 7. The client package (`packages/client`)

`@hearthscale/client` exports `connect({ url, token })` returning a typed
client with one method per route, an `events(after)` async iterator with the
resync and `hello.seq` handling built in, and the types re-exported from the
contract. The desktop renderer, the desktop main process and the CLI use it.
A realm does not hold a client; it holds the bridge. The hand-copied types in
`api.ts`, `settings/*`, `app-sdk` and `packages/ui` are deleted in favour of
imports (inventory).

## 8. What hearthd keeps unchanged and where the platform meets it

The platform reaches hearthd through `POST /hello`, `/control/endpoint`,
`/control/events`, `/control/models`, `/v1/chat/completions`,
`/v1/embeddings`, `/v1/images/generations`, `/control/renders/:id` and its
cancel, the plans routes, and the audio routes, exactly as `inference.ts`
and `apps.ts:1058-1098` do today (inventory). The jobs module maps `Job`
onto hearthd's render jobs for `image` and onto the synchronous music,
speech, transcription and embedding routes for the others; a synchronous
route is a job that completes in one step. `AudioSpeechRequest` is
`deny_unknown_fields` on the Rust side, so the speech adapter sends nothing
extra. Image editing inputs (an init image, a mask, a strength) enter
`JobInput` in the release where hearthd's render route serves them. If a
later release adds asynchronous music or video routes to hearthd, only the
adapter changes.

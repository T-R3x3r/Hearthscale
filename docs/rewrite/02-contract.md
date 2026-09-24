# The contract

`packages/contract` keeps its hearthd half: `index.ts`
(`CONTRACT_VERSION`, `LOOPBACK_PORT`, `IROH_ALPN`), the hearthd part of
`control.ts` (hello, health, engines, catalogue, `ControlEvent`, plans,
render jobs), `generation.ts` (`AudioSpeechRequest`, `ImageGeneration*`),
`model-settings.ts`, `model-tasks.ts`. One field changes on both sides
(section 8, O26): the catalogue's chat row gains the per-request window
and the slot count beside the pool. `apps/inference/hearthd/src/contract.rs`
mirrors that change and nothing else. The Server dashboard imports them by name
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
  bridge.ts     the realm bridge: every method the preload exposes; the view policy over the MCP Apps SDK types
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
    "panels": [ { "id": "…", "title": "…", "icon": "…", "instances": "one" | "many" } ],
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
  (slice 5c).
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

`consentFacts(manifest, files)` produces the strings the store shows and the
installer compares byte for byte with the listing (inventory). The format is
`<kind>:<value>`, flags comma-separated and present only when set:

`environment:process`, `network:imap.gmail.com:993`, `lifetime:service`,
`uses:secrets`, `model:chat:tools,vision`, `agent:triage:model:chat`,
`models:transcription:required`, `root:home`, `root:workspace`,
`tool:send:mutating,outbound`, `capability:tool:send`,
`capability:view:message-list`, `capability:skills:<hash>`,
`uses:sessions.create`, `recommends:github`, `format:.eml`, `ask:handoff`,
and one `tool:core:<name>` per core tool the agent names, so an update that
adds `bash` parks the app in `needs-review`. The skills hash is SHA-256 over
the offered `SKILL.md` files, each as `path\0bytes`, sorted by path; `files`
is the package's file list, which `pack`, the scan and the installer all
have.

Each offered tool also has a `pin`, the hash of its name, description, input
and output schemas and flags, stored beside the grant that names it.

`agent.budget`, when present, holds positive integers `tokens` and `rounds`,
each optional. A field that is absent is no cap; the platform invents no
default. A person may narrow or raise a session's limits, and a child's
limits count against its ancestors' (section 2, "Budgets").

## 2. Sessions, entries and the rest (`session.ts`)

### Entries

```
Entry = { seq, id, at, type, session, parent?, by: PrincipalRef, origin, ...payload }
```

| Domain       | Types                                                                                                                                                                                                                                                                                                                                           | Tree?                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `session`    | `created { app, appVersion, agent, authoritySession, project?, forkedFrom?, spawnedBy?, startedBy? }`, `title`, `filing { project, pinned, archived, rank }`, `settings { model? }`, `definition { appVersion, agent, revision, model, contextTokens }`, `leaf { to }`, `roots { attached: [{ handle, mode }] }`, `budget { tokens?, rounds? }` | no                                                                                 |
| `turn`       | `started { turn, model, provider, location, revision }`, `finished { turn, stopReason }`                                                                                                                                                                                                                                                        | no                                                                                 |
| `call`       | `prepared { callId, turn?, name, arguments, context, pin? }`, `dispatched { callId, executor: { principal, instance } }`                                                                                                                                                                                                                        | no                                                                                 |
| `user`       | `message { parts: (text                                                                                                                                                                                                                                                                                                                         | asset)[] }`, origin `user                                                          | steer                    | app | realm` | yes |
| `agent`      | `message { parts: (text                                                                                                                                                                                                                                                                                                                         | reasoning)[], toolCalls?, usage, stop, model, provider }`, `part { partId, text }` | `message` yes, `part` no |
| `tool`       | `result { callId, content: Content[], isError, outcome, wrote?, origins?, view? }`                                                                                                                                                                                                                                                              | yes                                                                                |
| `consent`    | `decision { callId, by, stage?, review: { verdict, reason, authorisedBy: EntryId[] }?, ask?, grant?, usage? }`                                                                                                                                                                                                                                  | no                                                                                 |
| `ask`        | `opened { ask }`, `closed { id, outcome, answeredBy?, option?, grant? }`                                                                                                                                                                                                                                                                        | no                                                                                 |
| `asset`      | `described { asset, model, text                                                                                                                                                                                                                                                                                                                 | reason, usage }`                                                                   | no                       |
| `compaction` | `cleared { watermark }` (tier 1, no model call), `folded { tailStart, summary, sections, tokensBefore, tokensAfter, model, provider, usage }`, `failed { reason, model }`                                                                                                                                                                       | no                                                                                 |
| `pin`        | `set { entry }`, `cleared { entry }` (a person's act; pinned messages survive every fold)                                                                                                                                                                                                                                                       | no                                                                                 |
| `repair`     | `interrupted { calls }`, `tail { cut, skipped }`                                                                                                                                                                                                                                                                                                | `interrupted` yes                                                                  |
| `app`        | `entry { app, kind, data, context?, view? }`                                                                                                                                                                                                                                                                                                    | yes                                                                                |
| `budget`     | `reached { what }`                                                                                                                                                                                                                                                                                                                              | yes                                                                                |

`agent.message.stop` is `end_turn | tool_calls | length | cancelled | error | refused | interrupted | budget`.
`turn.finished.stopReason` and `Session.stopReason` share one union:
`end_turn | length | budget | cancelled | error | refused | app_disabled | app_update | interrupted`.
`tool.result.outcome` is `completed | failed | cancelled | skipped | unknown`.
`Content` is a closed union: `text`, `asset` (id plus media type), `json`
(structured output), `resource_link`. A tool result is never a bare string.
`usage` is `{ input, output, cached?, estimated? }` in tokens as the runtime
reported them, or as the shared estimator counted them with `estimated: true`.

Two records outside the session log share the entry envelope:

```
AuthorityEntry = { seq, at, by: PrincipalRef, type, ...payload }
  surface.registered { id, commands } · surface.detached { id, reason: 'closed' | 'detached' | 'restart' }
  token.minted { kind: 'bootstrap' | 'realm' | 'view', app? } · app.enabled { app } · and one type per later act
  (a grant added or revoked, a level set, a connector attached, a card answered, an executor bound)
AppRecord = { id, manifest, facts, state: 'found' | 'needs-review' | 'enabled' | 'disabled' | 'quarantined' | 'error',
              available, reason?, dev }
```

`GET /authority?after=` pages the authority log by `seq`; `GET /apps` lists
`AppRecord`s.

`tool.result.wrote` lists the paths a call changed, for the summariser's
Files section and the "file changed" turn notice. `origins` lists the
origins a browser call touched and whether each was authenticated, which
feeds the `origin` right (carried over from the `{text, gate}` shape,
inventory).

### Sessions

```
Session = { id, app, appVersion, agent, project?, startedBy?: PrincipalRef, title, preview, model?, createdAt, updatedAt,
            status: 'idle' | 'running' | 'requires_action' | 'terminated', stopReason?,
            leaf, entries, bytes, pinned, archived, rank, forkedFrom?, spawnedBy?, authoritySession,
            budget: { tokens?, rounds? }, spent: { tokens, rounds, reserved }, roots, lastTurn? }
```

`requires_action` is a wait on a card, or on an attachment that can run the
session's surface commands; a dispatched call whose executor is gone settles
`unknown` and the turn ends `interrupted`. `running` has an open turn without
a blocking wait, `idle` no active turn, and `terminated` follows disable or
removal. `lastTurn` holds the last turn's id and stop reason.

The core writes `spawnedBy: { session, callId, parentLeaf }` and the root
session's id as `authoritySession`; a top-level session is its own root. A
caller never sets either. Deleting a session cancels and deletes its
descendants through `.deleting`. `created.appVersion` is historical; the
summary reflects the latest adopted definition.

A session's **definition** is the agent block it runs under, pinned by
`revision`: the app version for an installed app, and `<appVersion>+<n>` for
a dev-link, where `n` counts the watcher's signature changes. The core
writes `session.definition` at creation and whenever it adopts a new
revision, card or per-request window, always between turns; a fold rebuilds
the prefix on the definition already recorded (`03-hearthp.md`,
`prompt.ts`).

### Calls and recovery

- **Identity.** The core mints call ids unique within the data root,
  normalising the model's ids in the adapter. `call.prepared` stores the
  arguments, the context and the pin; `call.dispatched` names the executor
  instance (an app host's pid and start time, or a surface attachment id),
  never just an app.
- **Write order.** The session writer fsyncs `turn.started` and every
  `call.prepared` of a batch before any call runs, `call.dispatched` before
  the executor sees the call, and `tool.result` before the client is told.
  Results are written as calls finish, one entry each, and the transcript
  projects them in the model's call order.
- **Results.** Only the dispatched executor instance may answer a call; a
  second answer, a late answer or one from another instance gets
  `call.settled`. Only the core writes `outcome: unknown`.
- **Recovery.** At boot the index says which sessions have an open turn;
  only those are read before turns are admitted. A saved result is
  projected, never re-run. An unstarted call of an open batch runs. A
  dispatched call without a result settles `unknown`: the transcript shows
  "Interrupted; outcome unknown", the turn's asks close, its unstarted calls
  settle `skipped`, `repair.interrupted` is appended and the turn ends
  `interrupted`. Tool flags do not change this rule. A turn waiting on a
  card resumes from the card if `call.prepared` and `ask.opened` hold its
  whole continuation; the core rechecks the grant, the pin, the revision and
  the executor first. Any other open turn ends `interrupted`, and the person
  or the app sends new work.
- **Asks.** `ask.opened` is fsynced before a card is shown. An answer is one
  fsync of `ask.closed` with the option and the grant the core computed;
  the grant is applied keyed by ask id, so recovery applies it once, and
  the call it gated is dispatched only after that entry. A changed pin
  invalidates an approval. Deadlines are absolute and survive a restart. A
  setup card outside a session (`connector.tools`, `connector.login`,
  `app.dev`) belongs to its setup flow and is not an entry.

`sessions.wait` reads durable state. `session.finished` carries
`{ session, turn, stopReason, lastReplyEntry? }`; an app that missed it
reconciles by listing and opening the sessions it created, never by running
them again.

### Asks

```
Ask = { id, kind, principal, chain, session?, turn?, callId?, facts, options: AskOption[], openedAt, deadline? }
AskKind = 'tool' | 'root' | 'connector.tools' | 'connector.login' | 'sessions.spawn'
        | 'terminal' | 'app.dev' | 'sandbox.violation' | 'origin' | `app:<id>/<kind>`
AskOption = { id, label, grant?: { principal, right, subject, scope: 'session' | 'always', pin? } }   // computed by the core
AskAnswer = { allow: boolean, option?: string }
```

One `tool` kind covers a core tool, an app's own tool, a connector tool and
another app's capability; `facts.source` and `chain` say which
**(critique)**. An app-declared ask (`app:<id>/<kind>`) is drawn in a visibly
different style, labelled with the app, and can carry no grant. A parked
ask (no live attachment with `commands: true`, so no window to draw it) has
no deadline.

A child's ask names the child as `session`; the shell draws it in the root
conversation, which it finds through the child's `authoritySession`. The
card shows the grantee and the scope: `session` writes the root session's
id into the grant's `session`, `always` grants durably, once creates no
grant. When a grant that covers a pending card arrives, that card closes
with the grant as its answer and its call resumes; other cards stay. An
answer cannot change the grantee, the right, the subject or the scope
(`01-architecture.md` 4.2). The options per kind: `tool` and `root` offer
once, session and always; `origin`, `sessions.spawn` and
`sandbox.violation` offer yes, which mints, and no; the rest offer yes and
no.

### Budgets

A budget is `tokens` and `rounds`, from the manifest, narrowed or raised by
a person on the session; a field that is absent is no cap. The root
session's log is the ledger of its delegation tree: every request charged
to a descendant counts against the root's limits and against each ancestor's
own sublimit down to the executing session, and `usage` on the summary is
the sum of the `usage` fields the log already holds (`agent.message`,
`compaction.folded`, `asset.described`, `consent.decision`).

In-flight requests are reserved in memory under the single session writer:
before a request the core adds its input estimate plus `maxTokens` (or the
remaining per-request window) and, for a loop request, one round, checks
`limit − spent − reserved` on every ancestor, and refuses the request,
writing `budget.reached`, when the sum would not leave room for the input
plus one output token. Concurrent children therefore wait on each other's
reservations rather than overspend. A settled request replaces its
reservation with the usage the runtime reported, or the estimator's count
when it reported none. A reservation lost to a crash charges nothing. Only
loop requests consume rounds; a retry reserves again; compaction, review and
descriptions count against tokens. Restart, compaction, child deletion and a
raised limit refund nothing. A completion or job an app runs outside a
session context counts against no budget.

### Providers, cards, roles and jobs

```
ProviderKind = 'hearthd' | 'ollama' | 'lmstudio' | 'openai-compatible'
ModelKind = 'chat' | 'embedding' | 'image' | 'music' | 'speech' | 'transcription'
ModelCard = { id: '<provider>/<model>', kind, provider, label, contextTokens?, slots?, params?, vision?, tools?, location, state }
Roles = Partial<Record<ModelKind | 'utility', CardId>>   // descriptions use the engine's own vision model
Job = { id, kind, app, session?, status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled',
        progress?: { fraction?, previews?: AssetId[] }, result?: AssetId[], error?, submittedAt, finishedAt? }
JobInput = { image: { prompt, size? }, music: { prompt, seconds }, speech: { text, voice? },
             transcription: { audio: AssetId, language? }, embedding: { texts: string[] } }
```

`contextTokens` is the window one request gets and `slots` how many run at
once; for a Server card both come from hearthd (section 8), for Ollama and
LM Studio from their own local APIs, and for an OpenAI-compatible record
from the number the person entered. `rerank` and `video` are not kinds
until an adapter exists **(critique)**.

### Surface attachments and commands

```
SurfaceAttachment = { id, peer?, commands: boolean }
SurfaceCommand = { id, session, app, callId, op: 'open' | 'navigate' | 'evaluate' | 'screenshot' | 'show' | 'close', args }
SurfaceResult  = { id, origin?, authenticated?, result?, asset?, error? }
```

An attachment is one registered client: a desktop window, the desktop's
tray, or one CLI command. It is live while its event stream is open, plus
the grace of `01-architecture.md` 4.1, and ends when the stream stays
closed, when it detaches, or when the daemon restarts. `commands: true`
means a desktop window, which can draw cards and execute surface commands;
the tray and the CLI register `false`.

A session's **executor** is the live attachment with `commands: true` that
posted the turn's newest `user` message; when there is none, or it is gone,
the first live attachment with `commands: true` that reads the session's
entries becomes the executor. The binding is held in memory. The core sends each command to the
executor only, as a `surface.command` frame, and accepts the answer from
that attachment only. An undispatched command waits in `requires_action`
for an executor; a dispatched command whose executor ended settles
`unknown`. `id` is the command's own call id; `callId` is the tool call that
issued it.

### Grants, levels, principals

As in `01-architecture.md`. `PrincipalRef = { kind: 'surface' | 'app' | 'view' | 'core', id?, host? }`.

### Assets

```
AssetOwner = { kind: 'app' | 'session', id }
Asset = { id: sha256, bytes, mediaType, references: { owner: AssetOwner, name? }[] }
```

One authoritative `assets.db` per data root, on `node:sqlite` like
`index.db`, holds two tables and a format row; bytes stay in `assets/`:

| Table        | Fields and constraints                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `assets`     | `id` (SHA-256 primary key), `bytes`, `mediaType`                                                                                    |
| `asset_refs` | `assetId` (foreign key), `ownerKind`, `ownerId`, `name?`; composite primary key on the first three; index on `(ownerKind, ownerId)` |

The core is the sole writer and assigns the owner from the call context. A
session owns what its turns produce and what a surface uploads into it: a
composer upload goes into the session the composer belongs to, and a new
chat creates its session when its first attachment is added, so no upload is
ownerless. An app owns work outside sessions, including realm uploads. A
fork adds the new session's references. `release` drops only the calling
app's own reference. Session deletion drops that session's references; an
app's references end on release or when its leftover data is removed.
Quotas count bytes once per owner; bytes are deduplicated across owners.

A read needs a reference held by the caller's app or a session it may read,
or the id delivered in the input of the call now running. Sharing checks the
sender's access before adding the recipient's reference; a hash alone grants
nothing. Ordinary mounted files stay outside this store unless imported.

Publication: write to `assets/.partial/<random>`, hash while writing, fsync,
rename into place, then commit the metadata row and the first reference in
one transaction before acknowledging. Cleanup runs at boot after recovery
and after any release that leaves an asset with zero references, serialised
with publication: unlink the bytes, then delete the row, finishing an
interrupted sweep whose bytes are already gone; a file in `assets/` with no
row is removed when no publication is in progress. Missing bytes for a
referenced asset, or a missing or corrupt registry, is a storage error,
never grounds for an empty rebuild or a sweep. Rebuilding `index.db` never
touches this registry.

## 3. Events (`events.ts`)

Durable events are entries and arrive as `{ type: 'entry', entry }`. Transient
frames:

| Frame                                                                                                                                                                                                   | Payload                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `text.delta`                                                                                                                                                                                            | `{ session, turn, partId, delta, reasoning? }`                                                                         |
| `run.output`                                                                                                                                                                                            | `{ session, callId, output }` (snapshot)                                                                               |
| `job.progress`                                                                                                                                                                                          | `{ job, progress }`                                                                                                    |
| `surface.command`                                                                                                                                                                                       | a `SurfaceCommand`, to the session's executor only                                                                     |
| `ask.opened`, `ask.closed`                                                                                                                                                                              | `{ ask }` / `{ id, outcome, answeredBy? }`, only for a setup ask outside a session; a session's asks arrive as entries |
| `session.changed`, `session.deleted`                                                                                                                                                                    | `{ session }` / `{ id }`                                                                                               |
| `app.changed`                                                                                                                                                                                           | `{ id, state, available, reason? }`                                                                                    |
| `app.event`                                                                                                                                                                                             | `{ app, name, session?, data }`                                                                                        |
| `capability.changed`                                                                                                                                                                                    | `{ app }`                                                                                                              |
| `suggestion`                                                                                                                                                                                            | `{ id, app, entry, reason }` (an install the agent suggested; drawn as a chip, never a card)                           |
| `grant.changed`, `level.changed`, `project.changed`, `connector.changed`, `provider.changed`, `model.residency`, `plan.changed`, `reader.changed`, `market.install`, `root.changed`, `notify`, `resync` | as today, renamed to `{domain}.{action}`                                                                               |

## 4. The session API (`surfaces/`)

Scopes: **S** surface (every attachment of every paired surface), **R**
realm of the app named in the route, **V** view instance. Every write that
creates or widens is **S**; a realm may only narrow its own app. Errors are
`{ error: '<code>', message }` everywhere. Codes are a closed list in
`session.ts`:

| Code                                                                     | When                                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `unauthorized`                                                           | no token, or a token of an ended attachment or an earlier boot                        |
| `scope`                                                                  | the route is not open to the caller's scope                                           |
| `not-found`, `invalid`, `busy`, `unavailable`, `refused`, `storage.full` | as today                                                                              |
| `stale-leaf`, `turn-running`                                             | as today                                                                              |
| `call.settled`                                                           | a result for a call that has one, or from an instance that was not dispatched it      |
| `terminal.bound`                                                         | a terminal route from an attachment that is not the holder                            |
| `schema.changed`                                                         | a `tool_call` against a schema the caller described before it changed; describe again |
| `capability.denied`                                                      | a channel method or capability the caller's manifest does not allow                   |

| Method                                 | Route                                                | Scope                                                                                                | Purpose                                                                                                                                                                                                                                    |
| -------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET                                    | `/hello?nonce=`                                      | none / S                                                                                             | `{ api, instanceId, proof }` where `proof` is the HMAC-SHA256 of `nonce` keyed by the bootstrap token; with an attachment token adds `seq`, `attachments: SurfaceAttachment[]`, `environments`, `sandbox`, `running`                       |
| POST                                   | `/surfaces`                                          | the bootstrap token, or an authenticated paired peer (slice 9)                                       | register `{ commands }`; returns `{ surface: SurfaceAttachment, token }` with a core-generated id                                                                                                                                          |
| DELETE                                 | `/surfaces/:id`                                      | S (that attachment)                                                                                  | detach: revoke its realm and view tokens, close its terminals, end its executor bindings                                                                                                                                                   |
| GET                                    | `/events?after=`                                     | S, R (filtered to the app)                                                                           | the stream; an attachment's liveness                                                                                                                                                                                                       |
| GET                                    | `/authority?after=`                                  | S                                                                                                    | the authority log                                                                                                                                                                                                                          |
| POST                                   | `/shutdown`                                          | S                                                                                                    | drain and exit                                                                                                                                                                                                                             |
| **Sessions**                           |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| POST                                   | `/sessions`                                          | S, R (own app; no roots; a budget no wider than the manifest's, and none when the manifest has none) | create `{ app, agent?, project?, title?, message?, budget? }`                                                                                                                                                                              |
| GET                                    | `/sessions?app=&archived=&spawnedBy=`                | S, R (own app)                                                                                       | list                                                                                                                                                                                                                                       |
| GET                                    | `/sessions/:id`                                      | S, R (own app)                                                                                       | summary                                                                                                                                                                                                                                    |
| GET                                    | `/sessions/:id/entries?path=leaf&after=`             | S, R (own app)                                                                                       | NDJSON                                                                                                                                                                                                                                     |
| POST                                   | `/sessions/:id/events`                               | S, R (own app)                                                                                       | `user.message { parts, model?, expectedLeaf? }` (origin from `01-architecture.md` 4.3), `user.interrupt`, `user.budget` (a realm may only lower)                                                                                           |
| POST                                   | `/sessions/:id/roots`                                | S                                                                                                    | attach `{ handle }` or a folder the person picked (the picker is the consent)                                                                                                                                                              |
| POST                                   | `/sessions/:id/leaf`, `/fork`, `/compact { focus? }` | S, R (own app)                                                                                       | as today; `compact` takes an optional focus text, capped                                                                                                                                                                                   |
| POST                                   | `/sessions/:id/pin`                                  | S                                                                                                    | pin or unpin an entry                                                                                                                                                                                                                      |
| PATCH                                  | `/sessions/:id`                                      | S                                                                                                    | title, filing, `model` (the card the next turn uses)                                                                                                                                                                                       |
| DELETE                                 | `/sessions/:id`, `/sessions?app=`                    | S                                                                                                    | delete                                                                                                                                                                                                                                     |
| GET                                    | `/sessions/:id/harness`                              | S, R (own app)                                                                                       | the prompt as the next turn will send it: each layer's text and measured cost, the listing, the eager and deferred tool counts, the loaded tools, the turn block the next turn will carry, the prefix hash, the context estimate, `spent`  |
| POST                                   | `/surfaces/commands/:id`                             | S (the executor the command was sent to)                                                             | a `SurfaceResult`                                                                                                                                                                                                                          |
| **Assets and files**                   |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| POST                                   | `/assets?session=`                                   | S, R                                                                                                 | upload into a session (S) or for the app (R); returns the id                                                                                                                                                                               |
| GET                                    | `/assets/:id`                                        | S, R, V (a held reference or a delivered id)                                                         | bytes, with `Range`                                                                                                                                                                                                                        |
| POST                                   | `/assets/:id/describe`                               | S                                                                                                    | describe an image again                                                                                                                                                                                                                    |
| POST                                   | `/assets/:id/release`                                | R (own app)                                                                                          | drop the calling app's own reference; never another owner's                                                                                                                                                                                |
| GET                                    | `/roots/:handle/file?path=`                          | R (own app)                                                                                          | ranged read of a file inside a granted root, for large files                                                                                                                                                                               |
| **Asks and suggestions**               |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| GET                                    | `/asks`                                              | S                                                                                                    | open asks, each with its `session` and, for a child, the root it is drawn in                                                                                                                                                               |
| POST                                   | `/asks/:id`                                          | S                                                                                                    | answer                                                                                                                                                                                                                                     |
| GET                                    | `/suggestions`, POST `/suggestions/:id/accept`       | S                                                                                                    | install suggestions                                                                                                                                                                                                                        |
| **Authority**                          |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| GET                                    | `/grants`                                            | S, R (own app)                                                                                       | list                                                                                                                                                                                                                                       |
| POST                                   | `/grants`                                            | S                                                                                                    | add `{ principal, right, subject, label }`; the caller is the channel, the grantee is the body                                                                                                                                             |
| POST                                   | `/grants/revoke`                                     | S                                                                                                    | revoke                                                                                                                                                                                                                                     |
| GET, PUT                               | `/levels`                                            | S                                                                                                    | levels                                                                                                                                                                                                                                     |
| POST                                   | `/tokens`                                            | S                                                                                                    | `{ app, view?, host?, instance }` → a realm or view token bound to the calling attachment and to `instance`: for a realm the guest's `webContents` id, for a view the view-instance id the desktop's main process minted when it framed it |
| **Models and jobs**                    |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| GET                                    | `/models`                                            | S, R (own app's choices)                                                                             | cards, roles, per-app choices                                                                                                                                                                                                              |
| GET                                    | `/models/device`                                     | S                                                                                                    | this device's library and tiers (relays hearthd `/control/models`)                                                                                                                                                                         |
| PUT                                    | `/models/roles/:kind`, `/models/apps/:app/:kind`     | S                                                                                                    | `{ card: CardId                                                                                                                                                                                                                            | null }`; roles and per-app cards, stored in `providers.json` |
| POST                                   | `/models/pull`                                       | S                                                                                                    | download a card's model                                                                                                                                                                                                                    |
| GET, POST, PATCH, DELETE               | `/providers…`                                        | S                                                                                                    | as today                                                                                                                                                                                                                                   |
| POST                                   | `/models/complete`                                   | S, R (own app's card)                                                                                | one streaming completion; the body is the channel method's parameters (section 5), the answer an SSE stream of `models.delta` frames ending in `{ usage, stop }`                                                                           |
| POST                                   | `/jobs`, GET `/jobs/:id`, POST `/jobs/:id/cancel`    | S, R (own app's card)                                                                                | jobs                                                                                                                                                                                                                                       |
| **Apps, capabilities, market**         |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| GET                                    | `/apps`, `/apps/:id`, `/apps/leftover`               | S, R                                                                                                 | catalogue, leftovers                                                                                                                                                                                                                       |
| POST                                   | `/apps/:id/enable`, `/disable`, `/revoke`            | S                                                                                                    | state                                                                                                                                                                                                                                      |
| DELETE                                 | `/apps/:id`, `/apps/leftover/:id`                    | S                                                                                                    | remove                                                                                                                                                                                                                                     |
| POST                                   | `/apps/dev`                                          | S                                                                                                    | dev-link                                                                                                                                                                                                                                   |
| GET                                    | `/apps/:id/environment`                              | S, R (own)                                                                                           | kind, enforcement, mounts, network                                                                                                                                                                                                         |
| POST                                   | `/apps/:id/invoke`                                   | R (own app)                                                                                          | `{ method, params }` to the app's own backend; private, never indexed                                                                                                                                                                      |
| GET, PUT                               | `/apps/:id/store/:key`                               | R (own app)                                                                                          | the app's key-value store in `app-data/<id>/store.json`                                                                                                                                                                                    |
| GET                                    | `/capabilities?q=`                                   | S                                                                                                    | the index                                                                                                                                                                                                                                  |
| POST                                   | `/capabilities/:app/:name/call`                      | S, R (own app as caller), V (the view's provider)                                                    | a capability call, chain `[surface                                                                                                                                                                                                         | app, provider]`, or `[host app, view app]` from a view       |
| GET, POST                              | `/market`, `/market/refresh`, `/market/install/:id`  | S                                                                                                    | as today; install offers `recommends` on the confirm                                                                                                                                                                                       |
| POST                                   | `/sandbox/setup`                                     | S                                                                                                    | the elevated Windows setup                                                                                                                                                                                                                 |
| **Connectors**                         |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| all                                    | `/connectors…`                                       | S                                                                                                    | as today, renamed; the list carries which apps each is attached to; `POST /connectors/:id/attach { app }` and `/detach` are the person's attach act                                                                                        |
| **Projects, readers, skills, account** |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| all                                    | `/projects…`, `/readers…`, `/skills`, `/account…`    | S; `/account/link` gains DELETE                                                                      | as today, renamed                                                                                                                                                                                                                          |
| **Local machine surfaces**             |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| GET                                    | `/fs/list`, `/fs/read`, `/fs/find`                   | S                                                                                                    | as today, with the root-set check on `list` too                                                                                                                                                                                            |
| GET                                    | `/vcs/repo`, `/refs`, `/diff`                        | S                                                                                                    | as today; `base` validated as a ref name                                                                                                                                                                                                   |
| POST                                   | `/terminals`                                         | S, R (own app, with a `terminal` grant on the folder)                                                | open                                                                                                                                                                                                                                       |
| all                                    | `/terminals/:id…`                                    | S, R, bound to the holder on every route                                                             | as today, with a keepalive and a queue bound                                                                                                                                                                                               |
| **Documents**                          |                                                      |                                                                                                      |                                                                                                                                                                                                                                            |
| GET                                    | `/apps/:id/ui/*`, `/ui/*`, `/realm/:id`              | pre-auth by unguessable id or by realm                                                               | documents; realm `connect-src` is `'self'`; a `Host` allowlist on every route                                                                                                                                                              |
| GET                                    | `/views/:app/:view`                                  | S                                                                                                    | the view's `ui://` resource for the host that frames it (section 6)                                                                                                                                                                        |

A local client verifies the daemon before it sends the bootstrap token:
`/hello` answers the HMAC of the client's nonce keyed by that token, so a port
reused by another process gets nothing (**critique**, discovery). It then
registers its attachment, opens the event stream, and uses only that
attachment's token for ordinary routes. When a request answers
`unauthorized`, or `/hello` shows a new `instanceId`, the client registers
again, resumes the stream from its last `seq`, requests new realm and view
tokens for its guests, and says in words that its terminals closed. A
client that ends cleanly detaches; a crashed client ends when its stream
closes.

## 5. The app channel (`channel.ts`)

Every method a backend may call, with the namespace it needs from `uses`
("—" needs none). Handles: a `root` handle names a mount; a path is
`{ root, path }` with a relative path; an asset is an id; a session is an id.

| Method                                                                                                                                                                                                         | Uses                                                                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `log { level, message }`                                                                                                                                                                                       | —                                                                                                                                              | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `agent.layer { agent?, name, text, volatility }`                                                                                                                                                               | (an `agent` block)                                                                                                                             | adds a dynamic prompt layer to the named agent, or the default                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `roots.list`, `roots.request { purpose, shape }`                                                                                                                                                               | roots                                                                                                                                          | mounts; `request` raises the `root` card                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `fs.read { root, path, offset?, limit? }`, `fs.list`, `fs.write`, `fs.edit`, `fs.export { asset, root, path }`                                                                                                 | roots                                                                                                                                          | inside mounts only; writes only on read-write mounts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `assets.get { id, range? }`, `assets.put { bytes, mediaType, name? }`, `assets.import { root, path }`                                                                                                          | —                                                                                                                                              | assets; `import` copies a file from a mount into the store in the core, hashed and deduplicated, without moving bytes over the channel; it counts against the asset quota, so multi-gigabyte media stays in mounts and only results are imported                                                                                                                                                                                                                                                                                        |
| `assets.release { id }`                                                                                                                                                                                        | —                                                                                                                                              | drop this app's own reference; the bytes stay while another owner references them                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `net.fetch { url, init }`                                                                                                                                                                                      | (`environment.network`)                                                                                                                        | executed by the core relay; a host outside the list is refused with the host named                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `net.connect { host, port, tls }`, `net.startTls { conn }`, `net.write { conn, bytes }`, `net.close { conn }`                                                                                                  | (`environment.network`)                                                                                                                        | a TCP or TLS stream relayed by the core; `startTls` upgrades that existing TCP connection; data and lifecycle events as specified below; the same allowlist                                                                                                                                                                                                                                                                                                                                                                             |
| `oauth.login { issuer, scopes, resource? }`                                                                                                                                                                    | oauth                                                                                                                                          | the connector relay reused for the app's own service; the issuer host must be in `network`; the token lands in the app's secrets                                                                                                                                                                                                                                                                                                                                                                                                        |
| `exec.run { argv, cwd: { root, path }, wall? }`, `exec.wait`, `exec.cancel`                                                                                                                                    | exec                                                                                                                                           | a sandboxed run in the app's environment; refused when `children` is not enforced; `argv[0]` resolves on the fence's PATH; output as content, spilled to an asset; progress as `{hs:'event', name:'exec.output'}`                                                                                                                                                                                                                                                                                                                       |
| `surface.command { op, args }`                                                                                                                                                                                 | surface                                                                                                                                        | a tab command on the session's executor surface, allowed only inside a body whose tool is declared `outbound`; the `SurfaceResult` comes back with the page's origin and authentication                                                                                                                                                                                                                                                                                                                                                 |
| `models.complete { messages, tools?, format?, sampling?, reasoning?, stream }`                                                                                                                                 | —                                                                                                                                              | a streaming completion on the app's chosen card or the chat role; `format` asks for JSON against a schema and is sent to the runtime, which refuses with the reason where it does not support it; chunks arrive as `models.delta` events; a call made inside a tool body counts against that session's budget, a call outside any session context against none                                                                                                                                                                          |
| `jobs.submit { kind, input }`, `jobs.get`, `jobs.cancel`                                                                                                                                                       | —                                                                                                                                              | jobs on the app's card of that kind; progress as `job.progress` events                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `sessions.list`, `sessions.open`, `sessions.create { app?, agent?, project?, message?, title? }`, `sessions.send { id, event }`, `sessions.spawn { app?, agent?, title?, message, context? }`, `sessions.wait` | sessions; `spawn` needs sessions.spawn; `create` with another `app` needs sessions.create and the grant covering that app; `wait` needs either | `send` posts `origin: 'app'` and is allowed only into the app's own sessions and sessions it created elsewhere; `list`, `open` and `wait` cover those created sessions too, so a service reconciles after a restart; `create` starts a top-level session with its own authority scope and budget and records `startedBy`; `spawn` is allowed only from a tool body running for the app's own session, inherits that session's authority scope and budget, and records `spawnedBy`; from a body serving another app's call it is refused |
| `store.get`, `store.set`, `store.delete`                                                                                                                                                                       | —                                                                                                                                              | the app's key-value store, shared with the realm's `storage.remote`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `secrets.get`, `secrets.set`                                                                                                                                                                                   | secrets                                                                                                                                        | the second keychain service, `app:<id>/<name>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ask { kind, session?, facts }`                                                                                                                                                                                | (`contributes.asks`)                                                                                                                           | `AskAnswer`; drawn as an app ask, no grant                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `events.emit { name, session?, data, durable }`                                                                                                                                                                | —                                                                                                                                              | `app.entry` or `app.event`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `notify { title, body, session? }`                                                                                                                                                                             | notifications                                                                                                                                  | an OS notification prefixed with the app's name, through the surfaces                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `readers.register { format }` → disposer                                                                                                                                                                       | readers                                                                                                                                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `capabilities.search { queries, limit? }`, `capabilities.describe { names }`, `capabilities.call { name, input }`                                                                                              | catalogue                                                                                                                                      | the same bridge a backend uses over the bus and the connectors, with this app as the caller                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `apps.list`, `projects.list { app }`, `models.for { app }`                                                                                                                                                     | — / a `sessions.create` grant covering that app / the same                                                                                     | enabled apps with capability names and whether each has an agent; another app's projects and card, so the creator of a session there can file and model it                                                                                                                                                                                                                                                                                                                                                                              |
| `tool.progress { callId, output }`                                                                                                                                                                             | —                                                                                                                                              | a `run.output` frame                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Core to app: `activate { app, version, api, mounts, environment }`,
`tool.execute { callId, name, input, context }` → `{ content, origins?, view? }`,
`tool.cancel`, `agent.evaluate { agent, layer, session }`, `invoke { method, params, context }`
(a private call from the app's own realm), `reader.invoke`,
`event { name, data }` (`connector.changed`, `session.deleted`,
`session.finished` for a session this app started elsewhere, `root.changed`,
`net.data`, `net.end`, `net.error`, `net.closed`, `exec.output`, `models.delta`, `job.progress`),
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

| Method                                                                         | Backing                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app`, `appearance`                                                            | `GET /apps/:id`                                                                                                                                                                                               |
| `view(renderer)`, `panel(id, renderer)`, `slot(listener)`, `panels.open/close` | shell IPC, as today                                                                                                                                                                                           |
| `invoke(method, params)`                                                       | `POST /apps/:id/invoke`                                                                                                                                                                                       |
| `sessions.list/open/create/send/entries/leaf/fork`                             | the R-scoped session routes                                                                                                                                                                                   |
| `events(listener)`                                                             | the filtered stream                                                                                                                                                                                           |
| `composer.draft(listener)`                                                     | shell IPC: text a hosted view sent with `ui/message`, for the realm's `<Chat>` composer                                                                                                                       |
| `assets.get/put/release`, `files.read(root, path, range)`                      | `/assets…`, `/roots/:handle/file`                                                                                                                                                                             |
| `roots.list`, `roots.request`                                                  | `GET /grants` (R); `request` opens the shell's picker, and the pick is the person's act on a surface that adds the grant                                                                                      |
| `models.complete`, `jobs.*`                                                    | the R-scoped model routes                                                                                                                                                                                     |
| `capabilities.call(name, input)`                                               | `POST /capabilities/:app/:name/call` with this app as the caller                                                                                                                                              |
| `storage.get/set` (local), `storage.remote.get/set`                            | `localStorage` on the partition; `/apps/:id/store/:key`                                                                                                                                                       |
| `open({ session }                                                              | { url }                                                                                                                                                                                                       | { view, key })` | shell IPC; `url` must be `https:` and needs user activation |
| `terminals.open/write/resize/close`, `terminals.stream`                        | the R-scoped `/terminals…` routes with the realm token, only for an app that holds a `terminal` right on the folder (a card answered on a surface); the shell process stays the core's, the plugin renders it |
| `ready()`                                                                      | the handshake                                                                                                                                                                                                 |

A realm has no `localhost` network of its own: its CSP `connect-src` is
`'self'` (the daemon), so every outbound request goes through the backend's
relay.

### Views

Use [MCP Apps 2026-01-26](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
through `@modelcontextprotocol/ext-apps` at the release that implements that
specification date, pinned exactly: `App` in the view, `AppBridge` in the
trusted host, the SDK's protocol types. The host side registers request
handlers on the `AppBridge` that call the capability router directly; there
is no MCP client and no MCP server per app. Realm and fork APIs stay
Hearthscale's. Placement and sandboxing are in `04-apps.md`, section 5.

Each declared view becomes `ui://<app>/<view>`, MIME
`text/html;profile=mcp-app`, built from its packaged entry and shared UI
assets, and read by the host through `GET /views/:app/:view`. A tool's
`view` maps to `_meta.ui.resourceUri`; offered tools include `app` in
`_meta.ui.visibility`. A returned view must match the tool's declaration.
Private tools stay private; a missing view leaves the content and a named
error.

| Method                                                     | Hearthscale policy                                                                                                                                                                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/initialize`, `ui/notifications/initialized`            | the view initiates; only then does the host send the SDK's input and result, cancellation and host-context notifications; an incompatible version fails visibly                                                       |
| `tools/call`                                               | the provider's offered tools, principal `view:<host>/<app>`, origin `view`, chain `[host app, view app]`; the current schema, pins and ladder; a mutating or outbound call needs user activation in the view          |
| `resources/read`                                           | the provider's declared views, and assets whose id the host delivered to this instance in the tool's input or result and which the owning session references                                                          |
| `ui/message`                                               | draft text in the composer for the person to submit; unsupported content is refused                                                                                                                                   |
| `ui/open-link`                                             | `https:` with user activation; session navigation stays in the shell                                                                                                                                                  |
| `ui/notifications/size-changed`, `ui/request-display-mode` | shell bounds; the manifest's `sizes` map to the SDK's display modes: `inline` is inline in the transcript, `panel` is inline in the sidebar slot, `fullscreen` is fullscreen; theme and dimensions from `packages/ui` |
| `ui/resource-teardown`                                     | a bounded wait, then the frame is removed and the instance revoked                                                                                                                                                    |

The host advertises only the SDK capabilities it implements. A view has no
realm or session API, no Node and no token. The iframe is created with
`sandbox="allow-scripts"` and never `allow-same-origin`, on the SDK's
sandbox-proxy origin, distinct from the shell's and from every realm's; its
CSP allows the packaged resources and the media the host delivered, denies
external connections and nested frames, and refuses a resource whose policy
is not met. Network work goes through gated tools.

The result adapter maps text to MCP text, JSON to `structuredContent.items`,
assets to `hearthscale-asset://<id>` resource links with their media types,
and links to MCP resource links, preserving `isError`. An asset read returns
MCP text or blob content, renderable through a blob URL under the resource
CSP. A view's call records `call.*`, `tool.result` and an `app.entry` in the
owning session with no `turn`, so no model turn sees it. Opening a view
never reruns its tool.
SDK references: [App](https://apps.extensions.modelcontextprotocol.io/api/classes/app.App.html),
[AppBridge](https://apps.extensions.modelcontextprotocol.io/api/classes/app-bridge.AppBridge.html).

## 7. The client package (`packages/client`)

`@hearthscale/client` exports `connect({ url, token })` and
`connect({ transport })` returning a typed client with one method per
route, an `events(after)` async iterator with the resync and `hello.seq`
handling built in, and the types re-exported from the contract. The
desktop's main process and the CLI connect by URL and token; the desktop
renderer connects over an IPC transport main provides, so the window's
attachment token and its one event stream stay in main.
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
extra. The one change hearthd makes for this plan (O26): its catalogue row for a
loaded or planned chat model reports `contextTokens` as the window one
request gets and `slots` as the parallel slot count, beside the pool it
reports today, in `control.ts` and `contract.rs` in the same commit, built
and staged into `apps/desktop/resources/inference` in slice 2a, because the
read caps and compaction are sized on that number from then on. Image
editing inputs (an init image, a mask, a strength) enter `JobInput` in the
release where hearthd's render route serves them. If a
later release adds asynchronous music or video routes to hearthd, only the
adapter changes.

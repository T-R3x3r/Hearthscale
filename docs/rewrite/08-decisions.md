# Decisions

The plan rests on the decisions below. The first group was made by Simon in
conversation on 2026-09-23. The second group is the plan's own defaults: each
names the alternative, and each can be overturned before its slice starts
without changing the rest of the plan. The third group is open and names the
slice it blocks.

## Decided

| # | Decision |
|---|---|
| D1 | The platform backend is rewritten from scratch. Nothing is refactored in place. |
| D2 | The core is modelled on Claude Managed Agents: agent definitions, environments, sessions as a state machine, a typed event log, custom tools that pause the session, files, memory, secrets held by the core, skills, budgets. |
| D3 | The single-call model API stays beside the loop. An app that wants one completion never pays for a session. |
| D4 | Non-text models (image, music, speech, transcription) are reached through one job primitive, and the loop gets them as tools over that primitive. |
| D5 | Both execution environment kinds ship as declared kinds: `process` now, `vm` later. **The app declares which one it uses.** There is no automatic downgrade; an app whose kind, or whose enforcement needs, the machine cannot provide is unavailable, with the reason shown. |
| D6 | The VM is not built in this rewrite. The rewrite builds the seams the VM needs (`01-architecture.md`, "Environments"). |
| D7 | A pro DAW with native plugins and an inbound mail server are out of scope and the developer docs say so. A mail client with a local store and AI drafting is in scope; it is buildable after slice 6 (sockets from slice 3, the service lifetime and `agents` from slice 5, app OAuth from slice 6) and complete after slice 7 (its view). |
| D8 | The plan lives in `docs/rewrite/` until the rewrite ships, then it is deleted. |
| D9 | No app is hardcoded and nothing ships inside the platform as an app. Ash, Browser and Schedules are Marketplace packages in their own repositories, plain folders like any third-party package; Browser is a plugin Ash recommends. Nothing in code names an app id; what a new install is offered comes from a catalogue flag. The `bundled/` folder goes. |
| D10 | The platform has no scheduler and no special rule for Schedules. Schedules is an app with a service lifetime and its own timers; other apps create or suggest schedules in it over the bus; it starts conversations in other apps under a `sessions.create` right the person grants once per app. The manifest's schedule fields, the `scheduler` namespaces, the `schedule` right and card, and the core scheduler are deleted. Any app may hold `sessions.create` on another, so the same seam serves a mail app that starts a drafting conversation or a render that reports into a chat. |
| D13 | The platform imposes no model policy on an app. No tool is withheld by parameter count, no tool budget below the window, no delegation depth or fan-out cap, no "only above N parameters" rule. An app names its tools, declares its budget and decides whether its agent delegates; a tool set that cannot fit the card's window refuses the turn with the numbers, and that is the only platform-side limit. |
| D14 | Local models only in the platform's providers: this device's Server, paired Servers, Ollama, LM Studio, and the OpenAI-compatible adapter for a key the person holds. The Codex subscription provider is deleted. Cloud models, when they come, arrive as a Server-side addition to its endpoint and touch no app. |
| D12 | No manifest field names another app for interoperation. Apps reach each other only through the catalogue and through rights whose subject is "any app": `uses: sessions.create` mints one grant on `*` that Settings can narrow; data for another app goes through that app's capability found at run time. `starts` and `extends` do not exist. The docs page's "Ask" button lists whichever installed apps have an agent and a chat main view. |
| D11 | Connectors are Marketplace entries with a global id, never part of a package. A repository may list an app, plugins and connectors separately; a package names connectors in `recommends`; an installed connector is reused, never duplicated; a connector belongs to the person and is removed only by the person; a delisted connector keeps working where installed. Connectors are always free. Apps may be paid, and a plugin may be bundled with a paid app so it installs only with it; the entitlement work that makes both real stays in the backlog and comes as one item (slice 9). |

## Defaults this plan takes

| # | Default | Alternative | Why the default |
|---|---|---|---|
| P1 | The core loop is the only agent loop for sessions. An app that wants its own loop uses the single-call API and gets no session. | Apps may bring a loop that writes into a session. | The loop is where consent is enforced. |
| P2 | Agent definitions live in the manifest and version with the app; an app may declare several under `agents`, and a session records the app version and the agent it started with. | Separate editable agent resources. | Simplest; the app version exists. |
| P3 | The core's protocol is resources and events over HTTP plus SSE for surfaces and realms, JSON messages over the fork channel for apps, and the MCP Apps bridge for views, with sequence resume. | ACP or the Codex JSON-RPC as the host boundary. | ACP makes the client own files and terminals, the wrong direction for untrusted apps. |
| P4 | Memory is a root an agent opts into by naming `memory` in `agent.roots`: a folder the core creates per project (and one user-wide the person may attach), mounted with a mode, with `index.md` loaded as quoted untrusted data. The agent uses the file tools on it; an agent that does not name it has no memory. | A memory API and a `memory` tool. | It is what the file tools already do; three fewer surfaces (**critique**). |
| P5 | Model kinds become cards the person picks: chat, embedding, image, music, speech, transcription. An app states a requirement by kind and may recommend a model for download. Manifest inference slots are deleted. | Keep slots that the app pins. | One resolution path. |
| P6 | Video: the job primitive fits it; the kind and the runtime family arrive together with a release, and nothing names either now. | Add a kind now. | No stub for a capability nothing serves. |
| P7 | One package kind, the **app**. "Plugin" is a store label for an app with no window. A **connector** is an external MCP server with its per-app grant, always its own Marketplace entry (D11). An app's own tools are offered only as capabilities, never as a connector. | Agent Plugins `plugin.json` as the manifest; `mcp.json` servers inside packages; `npx` and `uvx` servers. | One consent path per tool body; one installed copy per connector; no run-time downloads. |
| P8 | The level for a cross-app call is the strictest over the caller chain. | The caller's level. | Full access for one app must not widen another. |
| P9 | At Auto, a cross-app call to a mutating or outbound capability goes through the review, which never asks. A grant never silences a mutating or outbound call at Supervised unless the person chose "always". | Runs silently after one yes. | Keeps the decided rule and the review's protection. |
| P10 | An agent's install proposal is a **suggestion chip** beside the turn at every level, never a card; accepting it is a `local` act that installs and shows the enable card, and the turn continues without the app. | An install card at every level (breaks decided rule 5), or no proposals. | Rule 5 has no exception; a chip blocks nothing. |
| P11 | An agent that names the `tool_search`, `tool_describe`, `tool_call` bridge sees every installed app's offered capabilities and the Marketplace listings' summaries, with per-capability grants. Other agents see only what the person attached. | Attached only, for everyone. | Ash needs the catalogue; a single-purpose app does not. |
| P12 | Another app's UI may appear inside Ash's chat and sidebar as that app's own guest with the view bridge, placed by the shell, Chromium sandbox on, in the MCP Apps protocol shape. | Results only as text and assets. | Converged vendor standard; guests already isolate. |
| P13 | Background services are in scope (slice 5): a `lifetime: service` app keeps its host alive with no window and stops only on disable, quarantine and shutdown; a service's own timers are how Schedules fires. Listening ports are not in this rewrite. | An idle policy for services; or ports now. | A service the platform stops on idle is not a service; nothing in scope needs an inbound socket, and the fence cannot enforce `listen`. |
| P14 | Native binaries: per-target artifacts built and hashed by the Marketplace's verified-source pipeline, run only inside the app's environment, in the slice that runs them. Nothing downloads at run time. `exec.run` resolves tools the person installed on PATH inside the fence. | Hash-checked run-time downloads. | The pipeline exists; no stub field. |
| P15 | System-wide inputs: the principal, the right and the events are designed in prose (`04-apps.md`, section 8); nothing enters the contract until the helper slice after Windows signing. There is no `text.insert`. | Never, or now. | Costs nothing now; a retrofit costs a rework. |
| P16 | The headless platform comes first. `hearthp` is its own process from slice 1; the desktop attaches through the discovery file and starts it as a child when none runs. | After the release, as the backlog said. | Scoped principals, services and the helper all need it. |
| P17 | Every session has a budget in tokens and tool rounds; a child's budget is drawn from its parent's; an app's `models.complete` and jobs count against a per-app budget. | None. | Closes the round-cap backlog item; required for background agents. |
| P18 | `<Chat>` (transcript plus composer) moves into `packages/ui` in slice 1, fed by a `ChatSource` the desktop fills from the client and a realm from its bridge. Cards stay the shell's. | Keep it in the desktop. | The chat is rewritten in slice 1 anyway; one rewrite, not two. |
| P19 | The `process` kind is tightened: app backends have no direct network (HTTP through `net.fetch`, sockets through `net.connect`, both relayed and allowlisted), no child processes except through `exec.run` in the fence, no native addons, and the fence is what makes `network` and `children` true. An app whose manifest relies on an enforcement the machine cannot report is unavailable there; a service with an empty `network` list needs no network enforcement. | Keep Node's permission model alone. | Node's own docs call its permission model a seat belt (VM report). |
| P20 | `hearthp` runs under the Electron binary as Node (`ELECTRON_RUN_AS_NODE`) when installed with the desktop. A standalone Node build is a later packaging decision (O13). | Ship a second Node runtime now. | No second runtime to sign and update. |
| P21 | Hono stays as the HTTP layer; `fflate`, `zod`, `esbuild`, `@modelcontextprotocol/sdk`, `@napi-rs/keyring`, `@number0/iroh`, `node-pty`, `web-tree-sitter` + `tree-sitter-bash`, `unpdf`, `@anthropic-ai/sandbox-runtime` stay as dependencies; `croner` leaves with the scheduler and goes to the Schedules app. | Replace any of them. | Each is the smallest thing that does its job; nothing stays without a caller. |
| P22 | The old data root is not migrated. A folder with files and no matching `format.json` is refused with the reason. | Migrate sessions and grants. | Rule 3. There are no third-party users yet. |
| P23 | Session ids stay UUIDv7; entry ids stay short hex; asset ids are the content hash; the JSONL log with the tail repair, the SQLite index and the block-reserved sequence are carried over as designs. | A new store. | They are proven; only their owner changes. |
| P24 | The Ollama and LM Studio adapters and the OpenAI-compatible adapter are carried over as designs into the models module (D14). | Drop the OpenAI-compatible adapter too and route every cloud key through the Server later (O15). | Ollama and LM Studio are local runtimes people already run; the key adapter is verified product surface. |
| P25 | A yes from a non-`local` principal lets one call run and mints nothing; only a `local` answer mints the grant the core offered on the card; an answer never names a subject. | A paired device may mint. | The wire never widens (**critique**). |
| P26 | `mutating` and `outbound` are enforced for the duration of a call by the host and the core where the call is visible to them; an app's own non-mutating tool runs silently at Supervised only while the app holds no read-write mount beyond its app-data root. | Trust the flags. | A manifest fact must not buy silence. |
| P27 | Remote surfaces (the iroh listener, pairing, `surface:<peer>`) are built after the merge, with the pairing confirm as a gesture in the desktop. The dialer to a paired Server stays in slice 4. | In slice 1. | No second machine to verify on; the realm token already gives the `local` scope a non-local principal to matter against. |
| P28 | The static table of vendor-published parameter counts leaves code and becomes `apps/hearthp/data/model-table.json`, refreshed from the api. | Keep it in code. | Nothing in code names a model (rule 4). |
| P29 | A `sessions.create` grant comes from the enable card of an app with `uses: sessions.create`, with subject `*`, narrowable in Settings. No route or method raises it inside a turn. | A card per target app. | No app id in a manifest (D12); local; no ask kind nothing raises. |
| P30 | A tool body drives a tab through `surface.command` with a fixed command set in the contract; the desktop executes that set for any app; the body's tool must be declared `outbound`. | A tool flag that runs on the surface with no body (nothing could translate inputs into tab commands), or a Browser-specific driver (breaks D9). | The body stays an ordinary tool under the ladder, and no app is named. |
| P31 | `_` is forbidden in app ids and connector ids only; a tool name may keep `_` and the model-visible name splits at the first `_`. | Forbid it in tool names and rename the examples. | Third-party MCP tool names use `_`. |
| P32 | `format` on `models.complete` is sent to the runtime, which refuses with the reason where it does not support it; no card flag. | A `format` flag on the card reported by the provider. | No new hearthd surface. |
| P33 | A parked ask (no surface attached) has no deadline. | The deadline starts when a surface attaches. | Simplest; the session is visibly parked. |
| P36 | The turn loop follows the leaders' common rules: non-mutating calls in one message run concurrently and mutating ones in order; transient engine failures before any token and empty replies are retried up to three times with backoff; an interrupt leaves every call with a result; reasoning is sent back only where the template accepts it; every tool failure is an error result and the turn continues; three identical consecutive calls are refused with the reason; adjacent same-role messages are merged before every request. | Keep today's sequential, retry-free loop. | Every harness compared does these; today's loop hangs or dies where they recover (report, turn loop). |
| P37 | The system string and the `tools` array are frozen for a session and rebuilt only at a fold; every per-turn fact goes into one fenced turn block on the newest user message; each layer has a ceiling per card; skill handles derive from the path; every derived block is fenced with a nonce. | Keep per-turn layers in the system prompt. | Today every turn re-prefills the whole conversation on llama.cpp; a fixed end marker is forgeable (report, prompt). |
| P38 | Delegation as in Claude Code, Codex and Hermes: the child gets its agent definition, the task and optional context, never the parent's history; children run in the background and in parallel; only the final text returns, marked partial when the budget stopped it; the child's cards show in the parent naming the child. | The child inherits the parent's transcript (a fork). | Isolation is what makes a child cheap on a small window; a fork can come later as a separate option. |
| P39 | The core tool set is the leaders' common five plus generation and delegation: `read` with line numbers, `write`, `edit` with a result view, `find` with globs, `grep`, `bash` with a default timeout, `generate`, `delegate`, and the three bridge tools, with descriptions of one to three sentences targeting about 1 500 tokens together. | Leave content search to `bash grep`. | Every harness built for local models keeps a grep tool; the number of tools and the length of their descriptions is what a small model is most sensitive to (report, core tools). |
| P35 | Compaction is two-tiered as in Hermes, pi, OpenClaw and Anthropic's context editing: first old tool output is cleared with no model call, then a structured, iterative summary with fixed sections and a size cap, checked before every model call, with the first request, recent user messages and pinned messages kept verbatim, Files and Attachments sections written by code, the summary fenced as untrusted, a visible card per fold and per failed fold, and an overflow retry that always makes progress. Sizes are starting values measured in slice 5 (O18). | Keep today's single-tier summary. | Today's design fails on ordinary local windows (report, compaction). |
| P34 | Deferred tools follow Hermes Agent's design as it is: a fixed `tools` array of core tools, own tools and the `tool_search`, `tool_describe`, `tool_call` bridge; a listing of every deferred tool (name plus first sentence, 60 characters, grouped by source) under `min(5% of the window, 4 000 tokens)` that degrades to names and then to per-source counts; BM25 with stemming, exact name always matches, no match answers the sources; schemas loaded by describe stay in the history; arguments validated locally; the ladder on the real tool name. The manifest declares nothing. | Load every connector tool's schema into `tools` as today; a per-tool `defer` flag; Anthropic's server-side deferral. | Hermes measured the listing mode at eager loading's task success for less context; it keeps the llama.cpp prefix cache; the MCP host guidance converges on it (report). |

## Open, and where each blocks

| # | Question | Blocks |
|---|---|---|
| O1 | Memory scope visible to people: per project by default, plus a user-wide root the person attaches; confirm, or choose per app. | Slice 5. |
| O2 | LibreOffice in the future VM image. | Nothing in this rewrite. |
| O3 | Which app classes the store lists as unsupported beyond D7. | Slice 8 (the docs). |
| O4 | Whether the Windows elevated sandbox step moves into the installer once signing exists. | Nothing in this rewrite. |
| O5 | Whether a paired surface may answer a Supervised card for an app on the host machine (under P25 the answer runs the call and mints nothing). | Slice 9. |
| O6 | The name of the client package on npm at launch. | Nothing; the workspace name is `@hearthscale/client`. |
| O7 | The September design's "Rule L" was struck on 2026-09-01 in favour of one sentence: pairing is the only act that creates authority and it happens on the harness machine; every other call may narrow, refuse or revoke (`C:\Users\Bebob\hs-verify\arch\gaps.md:361, 757`). This plan implements that sentence as the `local` scope of `01-architecture.md` 4.2 plus P25. Confirm. | Slice 1. |
| O8 | The model table as a data file (P28): confirm that a JSON data file of published parameter counts is not "code naming a model". | Slice 4. |
| O9 | Readers: keep the format-claim mechanism (this plan), or replace it with capabilities that declare `formats` and let `read` route to them. The plan keeps readers because Simon kept the four unread manifest fields on purpose earlier and readers are a working feature; the critique argues the bus subsumes them. | Slice 5. |
| O10 | The "always" option on a Supervised card for a mutating capability (P9): offer it, or ask every time with no durable grant for mutating calls at all. | Slice 6. |
| O11 | An app's own question to the person (`app:<id>/<kind>`, the Browser's handoff) during a turn: allowed at Auto and Full access because it is not a permission card and widens nothing, or refused there under decided rule 5. The consent table leaves those cells open until this is answered. | Slice 6 (the Browser). |
| O12 | Full access on a machine where no fence is enforced: available with the fence shown as absent (this plan), or unavailable until the fence is set up. | Slice 2. |
| O13 | A standalone `hearthp` download like the headless Server archive (`install-hearthp.sh` and `.ps1`, a Node runtime shipped or a single executable). Not in the plan; the daemon is a process from slice 1 and runs under the Electron binary when installed with the desktop. Recommendation: add it to slice 8 as one packaging item if a terminal-only platform is wanted at launch. | Slice 8. |
| O14 | The `artifacts` plugin listed today (`T-R3x3r/hearthscale-artifacts`): rewrite its repository on api 2 in slice 7 with views (recommended), or delist it. | Slice 6 (the reseeded catalogue). |
| O15 | The OpenAI-compatible adapter (a cloud key the person pastes into Providers): keep it in the platform (this plan), or delete it with Codex and bring every cloud model through the Server's endpoint later. | Slice 4. |
| O16 | An "always loaded" switch per connector on the Connectors page, which puts that connector's schemas into the `tools` array for every agent the person attached it to (costs window, saves a round trip). This plan has no switch. | Slice 6. |
| O19 | Memory writes: does the agent write memory on its own when it learns a durable fact (this plan, as Claude Code), or only when the person asks? | Slice 5. |
| O20 | Memory taint: may a turn that read web or connector content write memory at all (OpenClaw gates it), or does the nonce fence on recall suffice (this plan)? | Slice 5. |
| O21 | A consolidation pass on the utility card at idle that merges and prunes memory (Claude Code's and Managed Agents' "dreams"): build it, or not in this rewrite (this plan). | Slice 5. |
| O22 | The `grep` engine: a bundled ripgrep per OS (fast, one more binary to sign and to reach from the Windows sandbox account), or a Node scan over the same walk (slower on a broad root, nothing to ship). This plan: the Node scan, measured in slice 2. | Slice 2. |
| O23 | Three small tool choices: `write` refusing to overwrite a file the session has not read (Claude Code, OpenCode, Hermes do); an optional replace-all on `edit`; `bash` running a command in the background. This plan: the first yes, the other two no. | Slice 2. |
| O24 | Small text attachments inlined as a fenced read result under 5% of the usable window (OpenCode, Claude Code), saving a model round, or always by handle (this plan). | Slice 2. |
| O25 | Whether the platform reads `AGENTS.md` or `CLAUDE.md` from a project folder as project instructions, and how a cloned project's file is trusted. This plan: not in the rewrite. | Slice 5. |
| O26 | The meaning of a card's context window on the wire: llama.cpp's `n_ctx` is a pool that its parallel slots share, and hearthd reports `plannedContextLength` before a load and the router's `n_ctx` after it, without the slot count (report, hardware fit). The platform needs the per-request window and the slot count. Either hearthd reports both (a small change to `control.ts` and `contract.rs`, the one Server touch this plan asks for), or the platform divides the pool by a slot count it reads from the load settings. Recommendation: hearthd reports both. | Slice 4. |
| O18 | Three measurements before compaction's sizes are fixed: how far characters/4 is from the real token count for the curated models, whether any shipped chat template rejects two user messages in a row, and where the 60/80% thresholds and the 8% summary cap land on an 8k and a 32k card. | Slice 5. |
| O17 | Two measurements before the deferred design is fixed: the prompt re-run cost on this machine when `tools` changes between rounds, and how often the curated small models succeed at "find, then call". If small models fail the two-step often, the index gets the input schema inline for the cheapest sources. | Slice 6. |

## Later, outside this rewrite

Matching the person's hardware to the best model automatically, from a
maintained dataset of hardware and model measurements pulled from the site
at install time and kept current with new models. It needs nothing from the
app contract: an app states requirements by kind and may `recommend`
models, the Server picks per hardware tier today, and a dataset only changes
how the Server picks. One backlog line in slice 8.

## Backlog dispositions

For slice 8. Lines are `docs/BACKLOG.md` at `25318373`.

| Lines | Item | Disposition |
|---|---|---|
| 22-25 | The GitHub connector | changed: the device grant is written; the registered GitHub App and its client id are still missing |
| 65-67 | Long-running and streaming inference for slots | closed: `models.complete` streams, jobs |
| 68 | A tool-round cap | closed: budgets |
| 69-70 | `DELETE /account/link` | closed |
| 71-72 | Offline discovery of nearby Servers | kept |
| 73-75 | Recoverable app adoption | changed: an unmet model requirement leaves the app `found` with the reason |
| 76-86 | The headless platform, remote surfaces over iroh | changed: headless closed; remote surfaces after the merge (slice 9) |
| 87-89 | Per-session level, durable sandbox grants, per-tool "always allow", the level per turn | changed: "always" on a card mints a pinned grant (O10); the rest kept |
| 90 | A better browser-profile measurement | kept; it feeds the `origin` right for any app's surface commands |
| 91-93 | Connector fencing on Windows | changed: an unfenceable connector is unavailable with the reason; the Node-under-sandbox-account probe is the open item |
| 94-96 | Network for a local connector | closed: the install form and the connector entry set `endpoints` |
| 97-99 | Building an extension without the checkout | kept |
| 100-101 | Idle app-host eviction; idle tabs; the browser panel on `WebContentsView` | changed: eviction closed for non-service apps; the rest kept |
| 102-104 | A per-entry character count | kept |
| 113-115 | `@` outside the workspace; slash commands; nested children; a control over the artifact budget | changed: the root budget control closed; the rest kept |
| 132-134 | `app.schema.json` at its `$id` | closed |
| 145-146 | Ratings, download counts, paid apps, a review queue, a kill switch | changed: paid apps and plugins bundled with them are allowed as listing facts (D11); the rest kept |
| 154-156 | The Claude subscription as a provider; reasoning effort; the model table from a URL | changed: the subscription provider is out with Codex (D14), cloud comes through the Server later; the table closed: `apps/hearthp/data/model-table.json` refreshed from the api |
| new | Hardware-to-model matching from a maintained dataset on the site | added |
| 157-158 | Paid plans, entitlements, seats and billing | changed: adds the paid app and the plugin bundled with it (D11, slice 9) |
| new | Listening ports for services; native binaries per target; the `vm` kind; the system-input helper; remote surfaces; a standalone `hearthp` download (O13) | added, one line each, from slice 9 |

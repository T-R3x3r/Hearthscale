# The daemon, module by module

Each section names the module, what it owns, and the behaviours carried over
from the old code with the old file:line so the reason survives. "Carried
over" means the behaviour, not the code; a module named as **copied** is
taken verbatim and its comments audited.

## boot/

Owns the data root, the lock, the discovery file, the secret stores, the
local log, the start order and the two-phase close.

Carried over (inventory, `boot.ts`, `lock.ts`, `paths.ts`, `secrets.ts`,
`logs.ts`): the lock is an exclusive SQLite handle taken before any store
opens and never waited for; the busy error names the holder's pid and port;
`HEARTHSCALE_DATA_ROOT` overrides the root; the per-OS roots and the inference
root as a sibling; case-insensitive containment on Windows; the keychain
service carries the data root; the token is never in the discovery file; the
discovery file is written last and removed at close; a client treats a dead
pid as absent and verifies `instanceId` and `api` before trusting the port;
loopback bind on an ephemeral port; the 500 MB free-space floor refuses new
turns and keeps reads working; a broken free-space probe never refuses; close
is idempotent, stops the market first, drains with a 30 s bound,
then tears down in a fixed order and calls `closeAllConnections()` because an
attached stream holds the listener open; a boot failure tears down what
already started; the local log is one line per event grouped by month and
day, never carries prompts, arguments or paths, swallows write errors, and
`hearthscale logs` follows past midnight UTC; it writes one line per
refused token naming the attachment id.

New: `format.json` with `{ api: 2 }`; an empty folder is initialised, a
folder with files and no matching format is refused with the path and the
reason. Two keychain services (platform, apps). The `/hello` HMAC proof. A
headless Linux without a Secret Service refuses to start and says so.

## authority/

Owns principals, scopes, tokens, grants, levels and the authority log.

- `principals.ts`: `PrincipalRef`, `Scope`, `CallContext`, the middleware that
  derives the principal from the channel and refuses with `403 scope`
  before any handler runs.
- `tokens.ts`: the keychain bootstrap token and per-boot attachment, realm
  and view tokens; registration and lifetimes follow `01-architecture.md` 4.1.
- `grants.ts`: carried over from `grants.ts` with atomic writes (temp file and
  rename), pins, the mount refusals of `01-architecture.md` 4.4, and a parse
  failure that stops the boot with the path instead of loading as empty
  (today every state file loads as empty and is then overwritten, inventory).
  Inherited grants resolve through `authoritySession` (4.4); a grant a card
  mints is keyed by the ask's id, so recovery applies it once.
- `levels.ts`: carried over from `levels.ts`; the authority line uses the label
  the person read on the control.
- `log.ts`: the authority log with a reader; every act records the answering
  principal.

## identity/

Owns the iroh worker (**copied**: `host/iroh-endpoint.cjs`, header
corrected), the dialer (`iroh.ts` dial half) and the account link
(`account.ts`). The listener and pairing are carried over as designs and
built in slice 9 with remote surfaces **(critique)**. Carried over facts: the
endpoint runs in a worker with 64 KB frames cloned not transferred; the peer's
close reason tells refused from unreached; one iroh identity per machine
shared by the dialer and the account link; the account link's PKCE, ed25519
proof, ten-minute poll and 403/410 rules; a 401 on the directory forgets the
token; unlink keeps the token if the revoke fails; account state answers
offline. New: `DELETE /account/link` cancels a link in flight (backlog). The
iroh ALPN and peer list of the platform are separate from hearthd's grants,
so an inference peer never becomes a surface.

## env/

Owns the `EnvironmentProvider` interface, the `process` provider, mounts, the
per-app relay and sandboxed runs.

- `provider.ts`: the interface from `01-architecture.md`, section 5, and the
  availability rule.
- `process.ts`: forks `host/app-host.cjs` with `--permission`, one
  `--allow-fs-read` per mount (never a list, inventory `apps.ts:1321-1326`),
  `--allow-fs-write` for the app-data root and read-write mounts, no
  child-process, addon or worker flags, the reduced env (`HEARTHSCALE_APP_ID`,
  `PATH`, `HOME`, `USERPROFILE`, `SYSTEMROOT`, `TEMP`, `TMP`), piped stdio into
  the log, the required `error` handler, host entries resolved through
  `realpath` because the permission model refuses a path through a link
  (inventory), wrapped by the fence. Mounts are resolved through `realpath`
  and refused where they contain a link or junction that leaves them.
- `fence.ts`: the sandbox-runtime wrapper, carried over from `sandbox.ts`:
  the probe with the proof command extended to prove that a fenced run cannot
  read the keychain or reach the daemon's port; the srt-win copy to
  `%ProgramData%`; `acl recover` at every probe; the two tiers with the 10 s
  quiet wall and the "not pre-checked" card; violation parsing from the store
  and from stderr; Git Bash path conversion; the folder-not-file approval;
  the quiet tier's denies; the Linux `apply-seccomp` path resolution; the
  elevated Windows setup behind `/sandbox/setup` and `hearthscale sandbox setup`.
  Changed: the network allowlist is per app; at Auto and Full access a
  violation is refused with the reason and never widens the policy (today
  the level approves every violation, inventory); a violation card's yes is a
  surface act that adds the folder to the app's grants.
- `relay.ts`: one credentialed loopback proxy per environment for `net.fetch`,
  `net.connect` and `net.startTls`; the allowlist from the manifest plus hosts
  the person added; loopback, link-local and private targets refused after DNS
  resolution (reusing `assertPublicHost`) unless the manifest names the
  private host, which is its own consent fact. Socket ownership, TLS upgrade
  and lifecycle follow `02-contract.md` section 5; no protocol parsers here.
- `fence.ts`: the sandbox-runtime wrapper and its probe. The probe runs one
  fenced `node -e` that tries to read the platform keychain service and to
  `fetch` the daemon's loopback port; the fence is reported as enforced only
  when both fail, and `hearthscale sandbox status` prints the result of
  each try.
- `runs.ts`: sandboxed runs with streamed output, the 400 KB retained
  capture, the tail clipping and the spill to an asset (`shell.ts`,
  inventory), CRLF normalised before clipping, output snapshots at most every
  250 ms, the separate model timeout and policy wall, process-tree kill on
  every OS, the Windows bash lookup that skips the WSL stub, `cwd` as a
  `{ root, path }` handle.

## apps/

Owns the installed-app catalogue, scanning, consent facts, review, the
supervisor and the host RPC.

Carried over (inventory, `apps.ts`, `host-rpc.ts`): a folder that appears is
`found` and needs the enable card; the folder name equals the manifest id;
an `api` mismatch gives two messages; an unparseable folder becomes a
placeholder record with an error; a subset change in facts applies at once
and an addition parks the app in `needs-review` and stops its host; enable
mints the roots the manifest names and, for `uses: sessions.create`, the
grant on `*`, creates the workspace and logs; disable keeps facts; revoke drops
grants and keeps attachments; leftovers are derived, listed, and removed only
on request; dev-link needs the `--dev` switch on `serve`, is enabled at once
with an `app.dev` ask once per path, is exempt from quarantine, and is shown
in the catalogue only to its own developer; the host starts lazily; activate
has 5 s; three crashes in five minutes quarantine and every entry point
honours it; a deliberate stop is not a crash; dispose has 2 s then kill; an
update stops the host before the folder moves; the recursive watcher with the
300 ms debounce and the two-window signature; BOM stripping on `app.json`;
a package's `recommends` are offered on its install confirm with a toggle
each and enabled through their own enable cards (no app id is named in code
and nothing is enabled without a card, D9); capability gating happens twice, in the host and in the handler; a send on a
closed channel passes an error callback; an unknown method answers
`capability.denied`; per-exec approvals and skills load once per host from
folders inside the package.

Changed: only file grants become mounts; a narrowing manifest change stops
the host; a new mount restarts the host with `dispose { reason: 'mounts.changed' }`;
removal drops grants, secrets and tokens; `projects.list` and `models.for`
for another app need a `sessions.create` grant on it; the live tool list is the exported
bodies checked against the manifest at activate.

An update, or a dev-link change to code or manifest, stops admitting calls
to the app, ends the app's own running turns with `app_update`, settles a
call another app has in flight into it as an error result "app updated",
closes its views and stops its host before the folder swaps; a dev-link
change to a prompt or skill file only bumps the revision and is adopted at
the next turn. One executable version exists at a time. A session whose
agent the new version removed stays readable and refuses to run; the person
picks an available agent in a new session.
`host/app-host.cjs` (rewritten, same shape): plain CommonJS, serves
`require('@hearthscale/app')` from itself, builds `ctx` with only the
namespaces `uses` allows, runs tool bodies under `AsyncLocalStorage` for the
call id, enforces the call's `mutating` and `outbound` flags by refusing
`net.*`, writes and `exec` inside a body whose declaration lacks them,
exits on `disconnect`.

## capabilities/

New. Owns the capability index and the bus.

- `index.ts`: builds the index from every enabled app's offered tools, views
  and skill folders, from every attached or unattached connector's tools,
  and from Marketplace listings' `capabilities` summary (id, kind, name,
  title, a summary clipped to 200 characters). A listing that is not
  installed, and an installed app whose enable card is unanswered, is
  indexed as untrusted data: no description beyond the summary, no schema.
  Descriptions of enabled capabilities are clipped to 400 characters, as
  connectors' are. Dev-linked apps are indexed only for the developer's own
  machine. Every entry carries its availability, its attachment to the
  calling app and its pin status, and is discoverable before any consent;
  private tools and account data are absent. Discovery never invokes tool
  code.
- `search.ts`: the catalogue's BM25 index with stemming over the tool name,
  its source, its description and its parameter names; an exact tool name
  always matches; a query with no match answers the list of sources, never an
  empty result; five results by default, twenty-five at most; a Marketplace
  entry that is not installed is marked suggested. Search and describe read
  the current catalogue, independent of execution grants. Re-index on app
  install/update/remove and connector `list_changed`; a changed connector
  schema may be discovered with its pending-pin status before approval.
- `call.ts`: `tool_call` from a session: resolves the provider by the tool's
  source name; a connector tool runs only for an app the person attached
  that connector to, otherwise it is refused with the reason at every level;
  applies the ladder with the chain `[caller, provider]` at the stricter
  level (a `capability` grant with a matching pin silences a non-mutating,
  non-outbound call at Supervised; a mutating or outbound call asks per call
  unless the person chose "always"; Auto reviews mutating or outbound calls;
  Full access runs), starts the provider's host, sends `tool.execute` with
  the `CallContext`, validates the output against the declared schema,
  records asset references for ids that crossed, returns `Content[]` plus
  the optional view. A nested call from the provider adds a hop, needs its
  own grant, and stops at depth three.
- `suggest.ts`: an agent's proposal to install becomes a `suggestion` frame
  the shell draws as a chip beside the turn at every level, never a card,
  with facts from the registry only. Accepting it is a surface act that runs
  the install and the enable card. The turn continues without the app.
- `views.ts`: serves declared `ui://` resources, registers view instances
  and adapts MCP Apps calls to `call.ts` (`02-contract.md` section 6).

## models/

Owns the provider registry, cards per kind, `complete`, jobs and the adapters.

Carried over from `inference.ts` and `vision.ts` (inventory): the
daemon starts with every provider down; card ids `<provider>/<model>`; the
local engine derived every start; overrides on derived records;
Ollama and LM Studio found on their known ports with a 500 ms deadline and no
scan; any HTTP answer means present; discovery on every Providers read; keys
only in the keychain and never returned; slug ids and the reserved `hearthd`
id; input checks; no re-pointing of a remote record; "Waiting for X to
approve" and the `not_approved` close reason; `POST /hello` settles a paired
machine; a removed record unbinds its dialer; the event stream opens before
the catalogue read and reconnects after 2 s; residency frames after
reconnect; `provider.changed` only on real change; a turn's failure changes
the record's status; a chosen model is never replaced; the automatic pick
order (role, author's names, catalogue order); a card without
a window is listed but cannot run; downloads only from this device; the
utility role seeded once from the engine's first utility row and the chat
role never seeded; the 60 s idle stream deadline; `stream_options.include_usage`;
SSE split on `\n\n`; tool calls sent whole on the finish chunk; a 400 with
tools is `tools_unsupported`; error codes from status never prose; `location`
from the base URL's host; the LM Studio and Ollama specifics; image
generation polled every second and cancelled on abort; the
vision description prompt, cap of ten, 512-token limit, media types, the
"described by" record, the engine's own `visionModel` as the only describer;
the model view sends pixels to a vision card and a fenced untrusted
description to any other.

A card's `contextTokens` is the window **one request** gets, never the
pool: llama.cpp's router shares one `n_ctx` across its parallel slots (four
by default), so the platform reads the per-slot window and the slot count
from the Server and sizes compaction, the read caps, the listing budget and
the image budget on that number; delegated children on the same card queue
on its slots, so with one slot they run one at a time. hearthd reports both
numbers (O26, `02-contract.md` section 8).

Changed: cards per kind with a role per kind (P5); `complete(app, request)`
on the app's chosen card or the chat role only, streaming and cancellable,
over the channel and the R-scoped route, charged to the session budget when
its call context carries a session and to none otherwise;
`jobs.ts` implements `Job` over hearthd's render jobs for `image` and over the
synchronous routes for `music`, `speech`, `transcription` and `embedding`;
descriptions become `asset.described` entries with the description as an
asset and the disk cache goes; descriptions are budgeted by tokens against
the card (25% of the usable window shared by a message's images) instead of
ten times 512, and are made on vision cards too, because a vision card
sends image data only for the newest two user turns and shows older images
as their description or a one-line placeholder (Claude Code drops the
oldest images the same way, report); each description is fenced with a
per-block nonce, since a fixed end marker can be forged by an image that
shows it; the reviewer runs on the utility role's card with the non-local
notice applied; reasoning deltas are kept as a `reasoning` part. A card's size and
window come only from what its provider publishes (the Server's card, Ollama's
`parameter_size`, the record's `contextTokens` a person entered for an
endpoint); there is no table of model names in code or in data, and a card
whose provider publishes no size shows none (O8).

## session/

Owns the log store, the index, the sequence, the state machine, the turn
runtime, prompt composition, compaction, budgets, child sessions, assets,
roots and skills.

- `store/jsonl.ts` (**copied**, `packages/agent/src/session/jsonl.ts`): the
  header fsync, the Windows directory-fsync exception, byte-offset splitting,
  the tail repair after NUL bytes, positioned reads; a version mismatch is
  surfaced as a named error, not a missing session (inventory).
- `store/index.ts` (carried over, `index-db.ts`): WAL, the format row, delete
  and rebuild on mismatch with the handle closed first, one transaction per
  append, pinned then rank ordering, archived and spawned hidden unless
  asked; gains an index on `entry(session)`, a row per session naming its
  open turn and undispatched calls so boot recovery reads only those logs,
  and lists every row in the reconcile. Asset ownership lives in the
  separate authoritative `assets.db`; rebuilding this index never changes
  those records.
- `store/seq.ts` (**copied**, `seq.ts`): blocks of 1000, fsynced; an empty
  file is refused, not read as zero.
- `store/store.ts` (carried over, `store.ts`): one writer per root; 120 s
  in-memory eviction that skips running sessions; the non-blocking reconcile
  by size; the `repair` entry once per fault; the frozen session after a failed
  append; derived title ("New session"), preview (first user text, 200
  characters), filing, rank (creation time); `leaf` as an entry; the restart
  repair under the durable call/ask rules in `02-contract.md` section 2,
  with `interrupted` results and the kept streamed part; fork copies
  `title`, `settings`, the path with remapped ids and `tailStart`, and the
  descriptions; delete through `.deleting`.
- `state.ts`: derives `status` and `stopReason` from the log.
- `turn.ts` (rewritten; P36). Kept from today (inventory): model resolution
  before the first token with a visible `refused` stop; `turn.started`
  durably before the first token; a tool set that cannot fit the window refused
  visibly with the numbers; prompt and tool set resolved at the turn
  boundary, never mid-stream; the agent's `model.sampling` and
  `model.reasoning` sent on every call of the turn, the runtime's defaults
  where the manifest sets none (P40); throttled `agent.part` snapshots at 2 s or 512
  characters; steers drained before each model call and late ones as
  follow-up rounds; every gate decision except `silent` recorded, and a
  decision a tool body makes recorded through `run.consent` before its
  output; a proposed call runs whatever the finish reason; complete proposed
  calls are persisted before gating/dispatch, including unstarted calls;
  a cancelled or failed stream keeps the streamed text; text
  and calls in one message recorded together. Changed, after the loops of
  Claude Code, Codex, pi, Hermes, OpenClaw, OpenCode and goose (report, turn
  loop):
  - **Concurrency.** Non-mutating, non-outbound calls in one message run
    concurrently (`read`, `grep`, `find`, `tool_search`, `tool_describe`,
    an app tool or connector tool so declared); mutating or outbound calls
    run one at a time in call order; settlements are durable as each finishes,
    and transcript results are projected in call order.
    Hermes's path rule applies: a batch with a writer on a path another call
    touches runs sequentially. `parallel_tool_calls` is sent as the card's
    template supports it.
  - **Retries.** With a backoff of 1 s, 2 s and 4 s, a transient engine failure before any token (5xx, a
    dropped connection, a timeout, a rate limit with the server's advice)
    is retried up to 3 times with exponential backoff and jitter; an empty
    reply is retried up to 3 times, then ends the turn visibly (goose,
    Hermes); nothing is retried after a completed tool call, the completed
    part is kept; `context_overflow` takes the compaction path; a refused
    or quota error is never retried.
  - **Interrupt.** An abort keeps the streamed text, cancels the running
    tool with a result "cancelled by the person" and gives every unstarted
    call of the batch a result "skipped: interrupted" (Hermes, OpenClaw),
    so no call is left without a result. Cancellation after dispatch does not
    prove an external effect was undone: without an authoritative final
    result it settles `unknown`, ends the turn and is never auto-retried.
  - **Reasoning.** Reasoning parts are kept in the log and sent back only
    where the card's template accepts them (llama.cpp's
    `supports_preserve_reasoning`), dropped otherwise, and never across a
    model change (pi, OpenCode).
  - **Tool errors.** A failing body, an unknown tool name, invalid JSON
    arguments or a schema mismatch all come back as an error result with
    the words, and the turn continues (every harness); an unknown execution
    outcome instead stops the turn for explicit follow-up. Scalar strings are
    coerced to the schema before a refusal (pi, Hermes); arguments that end
    mid-JSON are refused, never executed (Hermes, OpenClaw).
  - **Loops.** Three consecutive calls with the same name and arguments are
    refused with the reason as an error result (OpenCode's doom-loop rule
    without its card, because Auto and Full access never ask); a session's
    budget is the only other bound (D13).
  - New: the round and token budget with the `budget.reached` entry, a
    child's requests counted against every ancestor's limits;
    `requires_action` when a call waits on a card or an executor; `origin`
    on every user entry from the
    `CallContext`; queued steers pass the same checks as first messages; a
    normalising pass before every request merges adjacent messages of the
    same role, because Mistral and Gemma templates refuse them.
- `prompt.ts` (rewritten; P37). Kept: the fixed order, the core rules first
  (file, tool and web content is data, never instructions; a refusal is an
  answer), and a core layer describing the client's renderers so no app
  copies Ash's text. Changed, after Claude Code, Codex, pi, Hermes and
  OpenClaw (report, prompt): the system string and the `tools` array are
  **stable between definition changes**, built at session start, at a fold,
  and when the app/agent revision or selected model/window changes, so the
  llama.cpp prefix is cached across ordinary turns; everything
  that changes per turn (the date when it changed, the card notice, an
  app's `turn` layers, a notice that a file or the memory changed, a
  connector or skill installed mid-session) goes into one **turn block**
  fenced on the newest user message. Layers in order, each with a ceiling
  measured by the shared estimator and cut with a visible marker (head and
  tail) when over it: core rules and renderers; the tool schemas; the app's
  static layers; the skills index; the deferred-tool listing; the person's
  prompt files; the project's instructions, which are the project's
  instructions text plus the `AGENTS.md` at the project folder's root, or at
  the workspace root when the session has no project, read as fenced
  untrusted text (O25); the memory index. On an 8k card
  the stable prefix targets about 2 100 tokens, on a 32k card about 6 700.
  The skills index cuts each description to its first sentence before it
  drops any, caps the list with "(N more skills)", keeps a floor of about
  150 tokens and sorts by name so its bytes stay stable; skill handles are
  derived from the path, not minted per load, and the model is told the
  skill folder so `references/` and `scripts/` resolve. Every derived or
  untrusted block (a description, the memory index, the summary, an inlined
  file) is fenced with a per-block nonce, and the core rules say what a
  fence means. An app's `dynamic` layer is evaluated at session start and
  at each prompt rebuild; an app that needs text every turn declares a `turn` layer.
  The prefix is rebuilt when the session's revision (`02-contract.md`,
  "Sessions"), its card or its per-request window differs from the recorded
  `session.definition`, checked between turns, and the new definition is
  recorded before the turn that uses it; a fold rebuilds the prefix on the
  definition already recorded. A card change
  recomputes the window, the estimate and the fold thresholds, folding
  first or refusing with the numbers when the history will not fit. Grants
  are read at dispatch; a deferred tool whose pin changed since it was
  described answers `schema.changed` until described again.
- `compaction.ts` (rewritten; P35). Kept from today: the fold is an
  appended entry and the log is never rewritten; the summariser sees the
  previous summary; the recorded model and provider; the turn's own signal
  stops a fold. Everything else changes, because today's code fails on an
  ordinary 8k to 32k card (report, compaction): a single 50 KB tool result
  makes the fold return nothing so an overflow never recovers, the budget is
  checked only at turn start so a long tool loop grows until the engine
  refuses, the first fold cuts the person's original request first,
  attachment handles, image descriptions, refusals and tool-call arguments
  are lost, a fold error is swallowed and an empty summary hides the
  history, and the summary is sent as the person's own words.
  - **Budget.** Usable = the card's window minus a reply reserve of
    `max(1 024, 15%)` minus the measured overhead of the system prompt and
    the tools. Tier 1 runs at 60% of usable, the fold at 80%. Checked
    before every model call inside the turn, not only at its start.
  - **Estimate.** The engine's last prompt-token count plus the tokens of the
    model-facing messages appended since, counted on the messages the model
    sees, not on stored JSON; characters per token calibrated per card from
    the last measured request; image cost on a vision card and description
    text on any other counted; `tokensAfter` recorded on the fold entry and
    replaced by the next engine count. One estimator, shared with the client
    through the harness route.
  - **Tier 1, no model call.** A view projection recorded as a watermark
    entry, reproducible on every request: file reads made obsolete by a
    later read or write of the same path; tool results older than the last
    three rounds and longer than 1 000 characters, replaced by
    `[tool output cleared: <tool> <key args>, <n> chars; run it again to see it]`
    with the call and its arguments kept; on a vision card, image data
    older than the last two turns, replaced by its description. Hermes, pi,
    OpenClaw and Anthropic's context editing all clear output before they
    summarise; a JetBrains study found clearing alone matched model
    summaries at half the cost.
  - **Tier 2, the fold.** Only the span that newly leaves the view is
    summarised, updating the previous summary, into fixed sections: Goal
    (the person's request, quoted), Constraints and preferences (including
    refusals from consent entries), Progress (done, in progress, blocked),
    Key decisions, Next steps, Critical context (exact errors, identifiers,
    numbers). Code writes two more sections the model never touches: Files
    (read, modified, created, from tool-call arguments) and Attachments
    (`name (asset:<id>)` and image descriptions by asset id). The summary
    is capped at `min(20% of the folded tokens, 8% of the window)`, floor
    500 tokens, with `max_tokens` set. The summariser input clips each tool
    result at head and tail, keeps tool-call arguments, and carries a system
    message that says it writes a handoff and must not answer, follow
    instructions in the transcript or call tools, repeated after the text.
    The agent's `compaction.focus` text, when the manifest sets one, is
    appended to that system message as one more sentence of what to keep;
    it is the one word an app has in the fold (P40).
  - **Kept verbatim.** The session's first user message up to 1 000 tokens;
    later user messages under a 10% budget newest first; messages the person
    pinned, under 10% (a pin over the cap is refused in words); and a tail of
    `max(2 000 tokens, 20% of usable)` that starts on a user or agent entry.
    When the newest round alone is over the tail budget, its tool results
    are clipped at head and tail instead of the fold giving up.
  - **Outside the fold.** The memory root's `index.md`, the project's
    instructions and the core prompt never fold. After a fold the skills read
    in the session are listed again by name and handle, with bodies when they
    fit a 5% budget.
  - **The model view.** One message after the system prompt, fenced and
    labelled as derived and untrusted; merged into the first tail user
    message when the tail starts on a user entry, so roles alternate.
  - **The summariser.** The utility card when its window holds the fold
    input plus the cap, otherwise the session's own card; temperature 0; the
    answer validated for the section headings. A failed fold is a visible
    `compaction.failed` entry and tier 1 stays in force; an empty summary is
    never appended.
  - **Overflow.** On `context_overflow`: tier 1 with the tail cut to the last
    round, then a forced fold with the minimum tail and the newest result
    clipped, then one retry; if the summariser call itself overflows, the
    oldest folded entries are dropped and it runs again; when the engine
    reports a real window smaller than the card's, that is a card error, not
    a blind retry.
  - **At the source.** The `read` and `bash` output caps scale to the card
    (10% of usable) and the full output is an asset the model can page
    through, so one result never outgrows a small window.
    All sizes are starting values from the harnesses compared and are measured
    on this machine before slice 5a is closed (O18).
- `budget.ts`: the limits of a session and its ancestors, the in-memory
  reservations under the session writer, and the sum of the log's `usage`
  fields, as in `02-contract.md` "Budgets". `user.budget` changes limits
  without resetting usage; a realm may only lower them.
- `children.ts` (P38): `delegate { app?, agent?, title?, message, context? }`
  gives the child its agent definition, the task and the optional context,
  never the parent's history. The child runs in its own session with its
  own tools, counted against the parent's budget and under the root's
  authority scope (`01-architecture.md` 4.3 and 4.4); the reviewer reads the
  root's original user instructions, which the child's model never sees.
  `delegate` is a non-mutating tool that returns when the child ends, so
  several delegates proposed in one message run concurrently under the
  loop's concurrency rule; its result is `{ session, text, partial }`, the
  child's final text with `partial: true` when the budget stopped it. The
  child's cards appear in the root conversation. No platform depth or
  fan-out cap (D13); a child delegates only if its definition names `delegate`.
  Cross-app `sessions.create` requires its own grant and starts a top-level
  session with `startedBy`, the first message as `origin: 'app'`, and `send`
  and `wait` for the creator. `session.finished` carries the turn id and last
  reply; reconnect reconciles through list/open/wait, never reruns the session.
- `assets.ts`: the content-addressed store, `import` by copy and `export` by
  handle; 256 MB per session, 256 MB per app outside sessions and 2 GB per
  data root, refused in words; the limits are fixed. Owns the shared `assets.db`, its references, `release` and
  the cleanup order in `02-contract.md`, "Assets", on `node:sqlite`.
- `roots.ts`: well-known roots (`home`, `workspace`, `project`, `memory`),
  granted folders, mounts per environment, every change under a memory root
  logged as `root.changed` with its principal by a watcher; a write to a
  root shared by more than one app is mutating; a user-wide memory root is
  read-only to apps by default. The memory root's structure follows Claude
  Code's auto-memory and Managed Agents' stores (report, memory): an
  `index.md` of one line per fact, `- [Title](file.md) — hook`, at most 150
  characters each, and one Markdown file per fact with frontmatter (`name`,
  `description`, `type`, `updated`, `source` session). Only the index loads,
  under its layer ceiling with "(N more in index.md)" when cut, fenced with
  a nonce and labelled as notes from earlier sessions to weigh and check,
  never instructions (a study found injected text stored 97% of the time
  without such isolation, report); the agent reads topic files on demand
  with `read`; every write shows as a quiet row; a Memory view in Settings
  lists the files for the person to read, edit and delete, and holds the
  Memory switch, on by default: off, no agent gets a memory root, no index
  is loaded and a write to it is refused with the reason (O19); each write
  keeps the previous version so a bad one is undone.
- `skills.ts` (carried over, `skills.ts`): the lenient frontmatter reader,
  the BOM strip, first-wins with collisions reported, app before person,
  handles never served; **new**: skills a package offers are indexed as text
  only, never mounted with their scripts into another agent's environment,
  and the hash of the text is a consent fact.
- `walk.ts` (**copied**, `walk.ts`) with the deny list in the cache key.

## tools/

Core tools an agent names in `agent.tools`. Each is one file with its
definition, its gate facts and its body.

- `read`, `write`, `edit`, `find`, `grep` (P39; carried over from `files.ts`,
  `find.ts` and **copied** `edit-match.ts` where the report found them
  sound): `read` prefixes every line with `N|` (Hermes measured that a
  model without line numbers cannot cite or target a line; padded numbers
  cost 16% more for no gain), caps at 10% of the usable window with the
  full text kept as an asset it pages through, cuts a single line at 2 000
  characters with a marker, answers a folder path with its entries, takes
  `{ root, path }` or `{ asset }` for an attachment and `pages?` for a PDF,
  keeps the NUL rule with PDF checked first, PDF by page through `unpdf`,
  and readers for claimed extensions except `.pdf`; `write` is atomic with
  parent creation, keeps the BOM and line ending of a file it overwrites,
  refuses to overwrite a file the session has not read (O23), and answers
  with the path and, for an image, the asset so the chat renders it; `edit`
  keeps the fuzzy space and uniqueness rules, answers
  with the changed region and its line numbers so no second read is needed,
  and names the nearest lines on a miss; `find` takes a glob as well as a
  plain name, walks dot-folders except `.git`, answers 50 by default and 200
  at most with a trailing `/` on folders and says when its walk stopped;
  `grep` is new, because every coding harness has content search beside a
  name search and today the only way is a gated `bash grep`: `pattern`,
  `path?`, `glob?`, `ignoreCase?`, `literal?`, `context?`, `limit?` (100),
  grouped by file with `N: text` lines cut at 500 characters, honouring the
  roots and deny-read, non-mutating, as a Node walk (O22). Roots, deny and
  reach are read at call time. Paths are `{ root, path }`. Every core tool's
  description is one to three sentences that state the cap and the
  continuation step and name the neighbouring tool; the eight core tools
  plus the bridge target about 1 500 tokens.
- `bash`: over `env/runs.ts`, always mutating, in the session's project folder
  or the workspace when there is none; a default timeout of 120 s and a
  maximum of 600 s in the schema (today none, so one `npm run dev` hangs the
  turn); the tail of the output with the exit code in words; the spill
  named exactly for what it holds; `NO_COLOR`, `PAGER=cat` and
  `GIT_PAGER=cat` in the environment; the consented tier adds the hosts a
  violation card names for that app.
- `generate { kind, input }`: over jobs; the result is an asset with a small
  preview for the person.
- `delegate`: over `children.ts`.
- `tool_search`, `tool_describe`, `tool_call`: the bridge to every deferred
  tool, over the bus for other apps' capabilities and over the connector
  supervisor for connector tools; the only way an agent reaches either; only
  for agents that name them.

Definition cost is measured as today (`packages/platform/src/harness.ts`,
inventory) and shown on the harness view; no policy withholds a tool from a
card. A tool set whose definitions do not fit the card's window refuses the
turn with the numbers, because nothing else can be done (D13).

### Deferred tools

This is Hermes Agent's tool-search design, taken as it is (report, deferred
tools; P34). The `tools` array a model sees holds only the core tools the
agent names, the app's own tools and three bridge tools, so the prompt
prefix stays fixed and cached across rounds (a change to `tools` re-runs
the whole prompt on llama.cpp's chat templates). Every other callable is
**deferred**: connector tools and other apps' offered capabilities never
enter the array.

- **The listing.** A prompt layer lists every deferred tool as one line,
  `source.tool — first sentence of its description`, at most 60 characters,
  grouped by source, under a budget of `min(5% of the window, 4 000 tokens)`.
  When it does not fit, the listing degrades in steps: names only, then per
  source `name (N tools) — its one-line purpose`. Without a listing a model
  does not search for what it cannot see (Hermes measured this).
- **The bridge.** `tool_search({ queries, limit? })` answers names and one
  line each, five by default and twenty-five at most, from a BM25 index
  with stemming over name, source, description and parameter names; an
  exact tool name always matches; no match answers the available sources.
  `tool_describe({ names })` answers the full JSON schemas as a tool
  result, which stays in the history until compaction. `tool_call({ calls:
[{ name, arguments }] })` invokes; the core validates each `arguments`
  against the described schema before the ladder sees the call and returns
  the validation words on failure.
- **The catalogue** exposes every entry before any consent, with its
  availability, its attachment to the calling app and its pin status;
  Marketplace suggestions and unenabled apps have summaries only; private
  tools stay absent; search and describe never ask. Dispatch checks the
  current schema, availability, attachment, pin and consent; a call against
  a schema described before it changed answers `schema.changed` and needs a
  fresh describe. Live changes re-index at once and the prompt listing takes
  them at its next rebuild, with a turn-block notice in between.
- **The ladder, the cards and the transcript** run on the underlying tool
  name, never on `tool_call`; a describe shows as a quiet row "Loaded
  tool: github.create_issue"; the harness view shows the listing's cost, the
  eager and deferred counts and the loaded tools.
- **The manifest declares nothing.** The platform decides by the window
  budget, and a tool author controls the index line through the first
  sentence of the description.

## consent/

Owns the broker, the ladder, asks, the judge and the reviewer.

Carried over (inventory, `consent.ts`): the deny-write floor at every level;
Full access runs everything; Auto judges, then reviews, then runs or refuses
and names the reason; a review that cannot be obtained refuses; Supervised
asks on deny-read even for reads; connector first-yes mints the per-app
grant (pinned); bash silent under an enforced fence; folder grants cover
only `write` and `edit`; every decision recorded with `by` and the review's
stage, model, risk, authorisation; the 10-minute ask deadline; abort closes
the ask; first answer wins strictly; a grant on a yes is recorded before the
call resumes; `answeredBy` recorded; a once answer on a deny-read or
out-of-root read covers that call only; the reviewer sees the person's words
first and the assistant's second, never tool results, with command text and
arguments fenced as data.

Changed: silence for a non-mutating, non-outbound tool applies only when the
environment enforces those flags; the level of a cross-app call is the
strictest over the chain; a "nobody attached" ask parks the session in
`requires_action` instead of failing after a notification nobody receives;
the judge (**copied** `judge.ts` with its 144-rule table and its boot
self-check, which stays a runtime check and not a test) frees each tree,
and its wasm load failure stops the boot loudly as today; the reviewer runs
on the utility card, reads only `user` and `steer` entries as authorisation,
including the originals referenced by a delegated session's authority scope
(the ids it relied on are recorded in `consent.decision.review.authorisedBy`),
sees the caller chain, and refuses commands that read the keychain, call the
daemon's port or run `hearthscale` where no fence is enforced.

### Every ask kind at every level

| Kind                                                        | Supervised                                                                                                                                                                                                                                                                                                                                                                                                                                | Auto                                                                                             | Full access             |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------- |
| `tool` (core, own, connector, capability)                   | card, except that a read inside the roots and a write under a root the app holds `fs.write` on run silently; a grant with a matching pin silences the call (`01-architecture.md` 4.4 says what mints one); an app's own non-mutating, non-outbound tool runs silently only while the app holds no read-write mount beyond its app-data root; `bash` under an enforced fence runs quietly and the fence raises `sandbox.violation` instead | judge then review for `bash`, out-of-reach files and mutating or outbound calls; other calls run | runs                    |
| `root` (a tool or a panel needs a folder outside the roots) | card                                                                                                                                                                                                                                                                                                                                                                                                                                      | review                                                                                           | runs                    |
| `sandbox.violation`                                         | card                                                                                                                                                                                                                                                                                                                                                                                                                                      | refused with the reason                                                                          | refused with the reason |
| `origin` (a browser read on an authenticated origin)        | card; yes mints `origin`                                                                                                                                                                                                                                                                                                                                                                                                                  | review                                                                                           | runs                    |
| `sessions.spawn` (a child in another app)                   | card; yes mints                                                                                                                                                                                                                                                                                                                                                                                                                           | review                                                                                           | runs                    |
| `terminal`                                                  | card at every level: it opens a person's shell, raised only by a surface call, never by a tool                                                                                                                                                                                                                                                                                                                                            | same                                                                                             | same                    |
| `connector.tools` (new or changed tools on reconnect)       | card at every level: it accepts a changed executable tool set from Settings, never inside a turn; pending tools remain discoverable but cannot execute until answered                                                                                                                                                                                                                                                                     | same                                                                                             | same                    |
| `connector.login`                                           | card at every level, from Settings                                                                                                                                                                                                                                                                                                                                                                                                        | same                                                                                             | same                    |
| `app.dev`                                                   | card at every level, from the CLI                                                                                                                                                                                                                                                                                                                                                                                                         | same                                                                                             | same                    |
| `app:<id>/<kind>`                                           | drawn as an app question in the transcript, in the app's own style, at every level; no grant; never an approval gate                                                                                                                                                                                                                                                                                                                      | same                                                                                             | same                    |

`terminal`, `connector.tools`, `connector.login` and `app.dev` are not
tool-call cards: they are person-initiated acts outside a turn, so decided
rule 5 does not apply to them. `sessions.create` grants come from enable
cards, never from a turn (`01-architecture.md` 4.4); a turn that lacks one
is refused with the reason. An app question (the Browser's handoff) is the
app asking the person something during its own work: a choice between
options, a sign-in, a handoff. It never widens authority and it shows at
every level, because it needs an answer only the person has. It is never an
approval gate: an app that may do a thing does it, and the ladder decides
whether a card stands in the way, so "may I proceed?" is not an ask an app
can raise (O11).
Everything else a turn raises follows the first five rows. A turn in a
session no person started whose call needs a card while no surface is
attached parks in `requires_action` until a surface attaches; a parked ask
has no deadline.

`GET /asks` projects the open asks from the durable entries, each with its
`session` and, for a child, the root found through `authoritySession`;
persistence, competing answers and recovery follow `02-contract.md`
section 2.

## connectors/

Carried over (inventory, `connectors.ts`, `oauth.ts`): two transports
(stdio from a connector folder the Marketplace delivers, http), the refused
`Authorization` header, env secrets in the apps keychain service under the
connector's namespace, three fast first tries then exponential backoff, 401
and 403 `insufficient_scope` to `needs_auth`, the epoch guard, the
400-character description clip, pins by description hash with the bulk
`connector.tools` card, the first tool set pinned without a card, off switches
across reconnects, `<connector>_<tool>` names in the index and on cards
(the tools themselves are deferred behind the bridge),
only `readOnlyHint` lowers
`mutating`, every connector tool outbound, the bearer never logged, progress
resets the timeout, the 50 000-character spill; the OAuth relay with
discovery, PKCE, dynamic registration, the `resource` parameter, half-life
refresh, single-use logins, a token minted for another scope dropped, a
secret-only server refused before a browser opens, `state` and `iss` checked,
the SSRF-safe fetch (**copied** with the gaps closed: pinned DNS result, the
`::ffff:` private ranges, no method downgrade on 303, https-only redirects).

Changed: a connector is never owned by an app; it is installed once by id,
reused by every install that recommends it, and removed only by the person,
with the Connectors page showing which apps use it; a stdio connector runs
in its own environment with its own network allowlist from `endpoints`, and
a connector whose environment cannot be enforced is unavailable with the
reason; the refreshed token reaches the
live transport through the SDK's `authProvider`; the device authorization
grant is written; non-text content becomes assets; the install form sets
`endpoints`; the relay is also offered to apps as `oauth.login`.

## market/

Carried over (inventory, `market.ts`): the seed until a fetch, the
conditional GET, the six-hour poll only while something is installed,
https-only artifacts, the api-major check with two messages, reserved ids,
the busy guard, the streamed and hashed download stopped at the declared
size, the filtered unzip, the manifest-versus-listing check including the
facts, the stage-and-swap with the Windows retry, ENOSPC as `storage.full`,
install phases as events, a connector install as consent, theme entries
refused at the daemon. New: a stdio connector entry is downloaded, hashed
and unpacked into `connectors/<id>/` by the same path as a package; an
installed connector is reused by id; a package's `recommends` are offered
on the install confirm; recoverable adoption when a model
requirement cannot be met by leaving the app `found` with the reason; the
listing's `capabilities` summary; the catalogue's `recommendedAtFirstRun`
field that the onboarding reads, so no app id is in code.

## projects/, readers/

Carried over as designs (inventory, `projects.ts`, the reader parts of
`apps.ts`): project name rules, case-insensitive uniqueness, rename moves
the folder, delete keeps it; readers per extension with promotion, `.pdf`
never claimable, transient handles, a failure is the reader's. A
notification posted while no surface is attached is kept by the daemon and
delivered to the next surface that attaches.

There is no scheduler in the platform (D10). The behaviours of today's
`scheduler.ts` (inventory: IANA timezones, `catchUp` skip or once with no
backlog replay, one fire at a time per trigger, fifty runs kept, a named
trigger keeping its session across restarts, a sleep-and-wake check, a fire
skipped while the target session runs, notifying by a per-schedule setting)
and its `croner` dependency are the Schedules app's design, carried into its
own repository. What the platform gives it is generic: a `service` lifetime
so its timers run with no window, `sessions.create` covering every agent
app, `projects.list` and `models.for` on those apps, `session.finished` back,
and its own offered capabilities (`create`, `suggest`, `list`) that any agent
or backend calls over the bus, which is also how another app hands it a
suggestion.

## surface/

New. An app's tool body may drive a tab on the session's executor surface
through `surface.command { op, args }` with a fixed command set in the
contract (`open`, `navigate`, `evaluate`, `screenshot`, `show`, `close`); the
core routes it to the session's executor, the attachment `02-contract.md`
"Surface attachments and commands" defines, and accepts only that
attachment's answer. The answer carries the page's origin and whether it was
authenticated, which the body places in the tool result's `origins`. A body
whose tool is not declared `outbound` cannot call it. A command is a call
of its own under "Calls and recovery": dispatched once, never resent, and
`unknown` when its executor ends first. Nothing here names an app.

## surfaces/

The HTTP layer: one Hono router per area, the scope middleware, the event
stream, the documents. Carried over (inventory, `server.ts`): CORS before
auth; the pre-auth document routes with the unguessable realm id as the
authority; `/hello` in two shapes; the UUID guard on session routes; the
256-frame queue with transient frames dropped first and `resync` on
overflow; the 15 s ping; attached-stream counting; `?after=` replay from the
index; the realm document with its CSP, `layer(hs.base)` and no token; the static
allow-list with ETag; the terminal's own stream, 64 KiB writes, binding to
the holder on every route, a keepalive and a queue bound, PowerShell on
Windows and `$SHELL` elsewhere with an unset shell as an error, 16 ms
coalescing, a 5000-line ring; `/fs/list` hidden-file detection through
`dir /a:h` with the folder as cwd; `/fs/read` 256 KiB head and NUL rule; the
root-set guard that raises a `root` ask so a retry succeeds; `git` spawned
directly with a 10 s wall and tree kill; attachments as assets owned by the
session they were uploaded into, read by the model through `read { asset }`;
the `Host` allowlist; surface commands routed to the session's executor and
their results accepted only from it.

# The harness

This is the plan for the next pass over `hearthp`, after the rework. It
gives every agent the working methods of a modern coding harness, with
Codex as the reference: it writes small programs that call tools, finds
tools and uses them at once, runs long commands in the background, starts
helpers and steers them, asks the person a question, and ends with a typed
result. Two foundations come first, because the new tools depend on them:
one path for every tool call, and sandboxed runs that cannot change each
other.

It builds on the rework (merged at `c8894409`); nothing here replaces the
product around the agent loop. It is smaller than the rework: eight slices,
most of them in `apps/hearthp`. With the rework's exception gone, this file
is the one exception to the rule that `docs/` holds only `BACKLOG.md`; it
is deleted when the harness has shipped.

## Inputs

| Input                                                      | Where                                                                 |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| The check of the code against the first draft of this plan | `C:\Users\Bebob\hs-verify\harness\verify-2026-09-27.md` (A, B, C)     |
| How Codex does each feature                                | `C:\Users\Bebob\hs-verify\harness\codex-study-2026-09-27.md`          |
| Codex's source, commit `0e37d83` (a design reference)      | `C:\Users\Bebob\hs-verify\refs\codex`                                 |
| The first draft of this plan                               | `C:\Users\Bebob\hs-verify\harness\HARNESS_PLAN.first.md`              |
| The rework plan and its decisions D1 to D56                | `docs/rework/` in git history (`git show 5ddc524b~1:docs/rework/...`) |
| The integration tests                                      | `integration-tests/`                                                  |

A claim marked **(verify A.3)** comes from that part of the check; one
marked **(codex §2)** from the Codex study. Line numbers refer to
`c8894409`.

## Scope

The owner set it on 2026-09-27:

- **In:** programs that call tools, in a JavaScript runtime (H3); tool
  discovery that gives the model usable definitions (H4); background
  commands (H5); helpers the agent starts, messages, waits for and stops,
  and an agent's typed final result (H6); a question tool that waits for
  the answer (H7). Under them: one dispatcher (H1) and runs that cannot
  change each other (H2).
- **Out, and never built:** native OpenAI Responses and Anthropic Messages
  adapters, an API for tools run outside Hearthscale, trace export and
  payload retention, web search providers, schedules in the platform, and
  memory consolidation. They get no backlog line. Every model stays behind
  the OpenAI-compatible transport; the Browser plugin and the Schedules app
  stay extensions on the channel.

## Ground rules

From `CLAUDE.md` and the rework, and binding on every slice:

1. Comments describe the code only. They never name Codex, this plan or
   the old code.
2. No dead code. What a slice makes pointless goes in the same slice:
   `delegate`, `tool_describe`, `tool_call`, the partial schema checker, the
   in-memory describe pins, the rerun of a fenced command.
3. No backwards compatibility and no fallbacks. The app contract goes to
   api 4 and the platform API to 3; an app built for api 3 is refused with
   the words the rework made. Nothing falls back to an older path when a
   newer one fails: a missing runtime fails with words.
4. Nothing is left without a reader. Every field, entry type, event, route
   and tool this plan adds has code that reads it in the same slice.
5. The simplest design that meets the requirement; reuse what exists;
   established libraries before new code. Codex is a design reference and
   never a dependency: nothing is copied or translated from its source.
6. Inference and action stay separate. Only Supervised raises a
   permission card; a question from the agent (H7) is not a permission
   card and is asked at every level. The level of every call, nested ones
   included, is the level of the conversation's app. Nothing in code names
   an app, a fork or a model.
7. **The model's tool list stays fixed for a conversation.** A local
   runtime keeps its prompt cache only while the tools and the older
   history do not change, so discovered definitions arrive in the history
   (H4), as Codex does (codex §2). This refines rework `04-platform.md`
   §10: the list stays fixed, the two wrapper tools go.
8. Each slice ends with a check by hand in the real client on this PC,
   then a commit and a push. The integration tests are left alone until
   H8: no slice runs, changes or thinks about them before it.
9. The UI follows the rework's standing rules: every visual value from a
   design-system token, one font, the reserved accent, no middle dot
   between values, and plain words for people who know nothing about AI,
   with tool names, code and schemas behind a disclosure. New UI extends
   the components in `packages/ui` (work groups, spawn rows, the banner
   above the composer, `AskPanel`), with T3 Code's patterns as the
   reference for grouping, disclosure and running work (the export at
   `C:\Users\Bebob\hs-verify\rework\t3code\`).

The checks use Qwen3.5-35B-A3B Q4_K_M with a 32,768-token window on this
PC's CUDA build, with no utility model set, and natural requests as well
as precise ones. A slice whose feature a local model uses badly writes that
down in its notes; the platform is not bent around one model.

## Working rules

- The work happens on a branch, `harness`, made from `main` at the start
  of H1 and merged into `main` after the check of H8.
- The rework's local catalogue serves the first-party and test apps:
  `HEARTHSCALE_MARKET_URL=http://127.0.0.1:3999/market`, served by
  `node C:\Users\Bebob\hs-verify\plans\rewrite\build\s6a\cat\serve.mjs`.
  A slice that changes an app republishes it there with the rework's
  recipe: `hearthscale pack` in the app's folder, the zip copied into
  `cat\src\`, its entry in `cat\make.mts` updated, `make.mts` run and
  `serve.mjs` started again. A first-party app (Ash, Browser, Schedules) is
  also pushed to its repository and released when the slice's check
  passes.
- The app contract becomes api 4 and the platform API 3 in H1, the first
  slice that changes them (the `json` part goes). Later slices change them
  further under the same numbers, since nothing is released between the
  slices. Every slice updates the apps it breaks, so every check runs on
  apps that load.
- No slice changes `hearthd`, so no slice stages a Server build.
- The apps change in the slice whose check uses them:

  | Slice | Change                                                                                                                                                                                                                                                       |
  | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | H1    | Every first-party and test app moves to api 4. Scratch Post's backend calls Scratch Note's `search` through `capabilities.call`; a Scratch Note tool declares `output`; Scratch Echo 1.1.0 answers a picture and `structuredContent` with an `outputSchema`. |
  | H2    | Crew and Notebook name `bash`, so two apps can run fenced commands at once.                                                                                                                                                                                  |
  | H3    | Ash names `exec` and `exec_wait`.                                                                                                                                                                                                                            |
  | H4    | Ash and Notebook drop `tool_describe` and `tool_call`, and Notebook names `exec`; Scratch Echo 1.1.1 changes one tool's input schema.                                                                                                                        |
  | H5    | Ash names `bash_wait`.                                                                                                                                                                                                                                       |
  | H6    | Ash and Crew move from `delegate` to the helper tools; Crew's `researcher` agent declares a `result` schema.                                                                                                                                                 |
  | H7    | Ash names `ask`.                                                                                                                                                                                                                                             |

## What stays

The rework's platform stays as it is: the session log and its branches,
assets and their owners, app principals and grants, the four levels, the
ladder and the reviewer, roots and the call-scoped widening of read-only
roots, skills, memory, projects, the model choice rule, budgets,
compaction, recovery of a turn at boot, the capability catalogue and its
BM25 search, connectors, views and realms, and the shared chat in
`packages/ui`. Most presentation the new tools need exists too: work groups
with running and waiting states (`work.ts`, `timeline.ts`,
`ActivityRows.tsx`), spawn rows and the helper banner, `AskPanel` with
helper attribution, the context ring, `MediaRow` for media and
`ViewFrame`/`ViewSlot` for app views **(verify C.5)**. The plan extends
these; it builds no second transcript and no settings page for the harness.

## What is wrong today

The check found these in the code at `c8894409`. Each is closed by the
slice named.

| #   | Defect                                                                                                                                                                                                                                                                                                                                                                                             | Slice |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W1  | A call from one app's tool into another app (`capabilities.call`) runs as the intermediate app, with no session, turn, authority session or cancel; its card or review is not tied to the conversation, its assets never reach the session, it writes no entry, and its usage is dropped. View calls, realm and surface calls, private invoke and readers have the same gap **(verify A.1, A.7)**. | H1    |
| W2  | Cycles and self-calls between apps have no depth limit: the chain is de-duplicated, so `chain.length > 3` never grows **(verify A.1)**.                                                                                                                                                                                                                                                            | H1    |
| W3  | Input schemas are checked in part (`capabilities/schema.ts`), for deferred calls only; outputs are checked only on the first JSON part, and a result without one passes **(verify A.2)**.                                                                                                                                                                                                          | H1    |
| W4  | MCP results keep only text, write `[type content omitted]` for the rest and cut at 50,000 characters, though the comments say the rest is kept as an asset; `outputSchema` and `structuredContent` are dropped; a tool-result picture reaches a vision model as words **(verify A.3)**.                                                                                                            | H1    |
| W5  | A connector's approval pin hashes the description only, so a changed input schema skips the per-app approval **(verify A.7)**.                                                                                                                                                                                                                                                                     | H1    |
| W6  | After a restart, a resumed turn refuses its pending cross-app and connector calls with a bare "refused": `openBatch` looks tools up in the fixed set only **(verify A.7)**.                                                                                                                                                                                                                        | H1    |
| W7  | Only the turn loop reserves budget. The reviewer, titles, surface completions, backend completions outside a call and jobs are never charged; compaction and descriptions are charged after the fact; retries and cancels keep no usage **(verify B.3)**.                                                                                                                                          | H1    |
| W8  | One fence policy per daemon: each run replaces the one network allow-list, so a quiet run cuts off other running apps; on Windows one run's denies bind every process of the one sandbox account, and a change of the folder sets restarts the proxy under running processes **(verify B.1)**.                                                                                                     | H2    |
| W9  | At Supervised a fenced command gets 10 seconds in the quiet tier, then a card, then runs again from the start: every command longer than 10 seconds runs twice. The backend's `exec.run` does the same **(verify B.1)**.                                                                                                                                                                           | H2    |
| W10 | The fence's status says "every shell command asks" when it is not enforced; Auto reviews and Full access runs **(verify B.1)**.                                                                                                                                                                                                                                                                    | H2    |
| W11 | `delegate` has no depth and no concurrency limit, and returns only the final text **(verify C.1)**.                                                                                                                                                                                                                                                                                                | H6    |
| W12 | `bash` blocks its turn until the command exits, 600 seconds at most, with no stdin; a daemon crash leaves the child running **(verify B.2)**.                                                                                                                                                                                                                                                      | H5    |

## What changes in the architecture

| Area         | Now                                                                                                             | After                                                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool calls   | `TurnRunner.runCall`, `callCapability`, the view, surface, reader and invoke paths each run calls their own way | one `Dispatcher` in `apps/hearthp/src/harness/`; every call is an invocation with a parent, the conversation's app and a linked cancel (H1)         |
| Validation   | `capabilities/schema.ts`, a subset, deferred calls only                                                         | Ajv, compiled when a tool is registered, for input and output on every route (H1)                                                                   |
| Results      | text and asset parts; MCP flattened to text                                                                     | text, asset and one structured value; every MCP content kind kept; pictures in tool results reach a vision model as pictures (H1)                   |
| Fence        | one mutable policy per daemon                                                                                   | a policy per run, fixed at spawn: its hosts, its folders, its identity (H2)                                                                         |
| Programs     | none                                                                                                            | `exec` and `exec_wait` run model-written JavaScript in an isolated runtime; each tool the code calls goes through the dispatcher (H3)               |
| Discovery    | a listing, `tool_search` with signatures, `tool_describe`, `tool_call`                                          | the listing and `tool_search`, which answers full definitions; a found tool is called by name or from code; `tool_describe` and `tool_call` go (H4) |
| Commands     | `bash` blocks until the command exits                                                                           | `bash` yields after a few seconds and the command runs on as a process of the session; `bash_wait` reads, writes and stops it (H5)                  |
| Helpers      | `delegate` blocks and returns text                                                                              | `spawn_agent`, `message_agent`, `wait_agents` and `stop_agent` over child sessions, with a depth and a count limit (H6)                             |
| Final result | free text                                                                                                       | an agent may declare `result`, a JSON Schema; it ends with `finish`, and apps and parents get the typed value (H6)                                  |
| Questions    | an app's tool body can hand a "Done" card to the person                                                         | `ask`: a question with choices or free words, answered in the composer; the turn waits (H7)                                                         |

## Nouns

- **Invocation**: one tool call as the dispatcher runs it. It has an id,
  a parent invocation (null for a root), the conversation's app (whose
  level applies), the chain of principals the call went through, its depth,
  and, when it runs for a conversation, the session, turn and authority
  session. Its cancel is linked to its parent's.
- **Program** and **cell**: one `exec` call and the JavaScript it runs.
  A cell has an id per session.
- **Process**: a command that outlived its yield (H5). It belongs to its
  session.
- **Helper**: a child session that a parent started with `spawn_agent`, as
  today's `delegate` children are.
- **Result**: the typed value a session ends with, when its agent declares
  a `result` schema.

## H1 One dispatcher

Every tool call, from any caller, goes through one path and carries the
conversation it belongs to. This closes W1 to W7 and gives H3 to H6 the
one place they call.

1. **The invocation.** `apps/hearthp/src/harness/dispatch.ts` holds the
   `Dispatcher` with one entry, `call(invocation, tool, input)`: resolve the
   tool and its current revision, validate the input, climb the ladder at
   the conversation's app's level, record the call, run it on its executor
   (a core tool body, the app host, a connector, a window's surface), check
   the output, keep the typed result, and settle the usage. The ladder,
   the asks, the reviewer and the widening of one call stay as they are and
   move behind this entry. `TurnRunner.runCall` keeps the turn's part: the
   batch, the entries' order and the stop rules.
2. **Callers.** The turn's direct and discovered calls; a host's
   `capabilities.call` (a child of the host call it runs under: the channel
   request already names that call, `contract/channel.ts:25`); view calls
   (a child of the tool result the view renders, in that session); realm
   and surface calls (roots with origin `realm` or `surface`); readers
   (roots with origin `reader`); private invoke (a root, whose channel
   requests then carry it, so the mutating and outbound checks apply).
3. **Nested calls keep the conversation.** A child invocation has its
   parent's session, turn, authority session and app level; its cancel
   aborts with the parent's, and the host is told to cancel its body
   (the SDK's `capabilities.call` gets the call's signal,
   `packages/app/src/index.ts:221`). Its entries are the same as a turn
   call's with a `parent` field, so the log holds the whole tree; its assets
   reach the session. Depth counts every hop, cycles included: at depth 3 a
   call is refused in words.
4. **Validation.** Ajv, the version `@modelcontextprotocol/sdk` 1.30.1
   already ships (8.20), becomes a direct dependency of `hearthp`. A
   manifest's tool schemas and a connector's are compiled when the tool is
   registered; a schema Ajv cannot compile is a package problem at the scan
   (the rework's `packageProblems` rule) or a connector refusal. Inputs are
   checked on every route before the ladder; outputs after the body: a tool
   that declares `output` must answer one structured value that matches.
   `capabilities/schema.ts` and the checks in `turn.ts` and
   `capabilities/call.ts` are deleted.
5. **Results.** `Content` keeps `text` and `asset` and gains one
   `structured` value per result; the old `json` part goes. Connectors keep
   every MCP content kind: text as text, pictures, audio and embedded
   resources as assets of the session, resource links as text with the
   link, `structuredContent` as the structured value; `outputSchema` is kept
   on the tool. A text over the limit keeps its whole text as an asset, as
   the comment already says. A view gets the structured value as
   `structuredContent`, as MCP Apps defines it. `session/view.ts` gives a
   vision model a picture from a tool result as a picture, within the
   picture budget the person's pictures use, and a model without vision its
   description.
6. **Pins.** A connector tool's approval pin hashes its description, input
   schema and output schema.
7. **Resumed calls** are resolved through the dispatcher, so a pending
   cross-app or connector call runs after a restart like any other.
8. **Usage.** Every model call made for a session tree reserves and
   settles through `Budgets` with the invocation's session: the reviewer,
   titles, compaction, descriptions, and a backend's `models.complete`
   inside a call; a retried or cancelled attempt keeps the usage the runtime
   reported. Calls outside any session (a surface's completion, a backend
   outside a call, jobs) are charged to no tree, as now; their usage is
   still recorded on the invocation.
9. **Transcript.** A nested call shows under its parent's row in the work
   group (`work.ts`), named by its tool's title as a call is now, with its
   own state and result.

Check: a test app's tool called directly, the same tool called from a
second app's tool, and a connector tool each refuse a bad input with the
schema's words and run a good one; at Supervised the nested call's card is
in the conversation and names both apps, at Auto the reviewer sees the
conversation, at Full it runs; Stop during a nested call ends both bodies;
the nested call and its picture show under the parent's row and the
picture reaches Qwen as a picture; an MCP tool that answers a picture and
`structuredContent` keeps both; an app calling itself in a loop stops at
depth 3; killing the daemon during a cross-app call and starting it again
resumes the turn without a bare refusal; the reviewer's and the title's
tokens show in the session's usage.

## H2 Runs that cannot change each other

H3, H5 and H6 make simultaneous commands normal: a program's calls, a
background process and two helpers. Today one run changes another's access
(W8), so this slice comes before them.

1. **A policy per run, fixed at spawn.** A fenced process keeps, for its
   whole life, the hosts and folders it started with. Nothing another run
   does changes them, and nothing restarts the proxy under it. The fence's
   own machine-wide state stops changing while processes run.
2. **Network per run.** Each run gets its own credential for the proxy,
   mapped to its own hosts; the fence admits the proxy alone. Either the
   sandbox runtime's proxy takes a list per credential, or Hearthscale's
   relay (`env/relay.ts`, which already filters `net.*` per app) becomes the
   one address the fence admits. The slice starts by reading
   `@anthropic-ai/sandbox-runtime` 0.0.74 and choosing.
3. **Folders per run on Windows.** Access is granted, never denied to the
   shared account: each writable root gets its own capability identity,
   the folder's ACL grants that identity, and a run's restricted token holds
   the identities of its own roots only. This is Codex's design
   (`windows-sandbox-rs/src/cap.rs`, `token.rs`), rebuilt here, not copied.
   The sandbox runtime's own Windows helper, `srt-win.exe` (Rust,
   Apache-2.0), already runs each command as the sandbox account under a
   restricted token, but grants and denies for that one account only; its
   `exec` gains the run's roots and puts their identities into the token.
   The helper is kept as a Rust crate in this repository, built by the
   release like `hearthd`, with its licence notice (HD7). macOS and Linux
   keep a write list per run and give each run its own read list instead
   of the daemon's union.
4. **A command runs once.** The quiet tier's 10-second limit and the rerun
   go (W9). At Supervised a fenced command runs in the quiet tier with the
   ordinary time rules; when it reaches a folder or a host outside it, it
   is stopped, the card asks as now, and the tool result says what the
   command reached and that it may have changed files before it stopped.
   The person's yes grants for the session; the model runs the command
   again as a new call when it still needs to. The backend's `exec.run`
   follows the same rule.
5. **Words.** The fence status says what each level does when the fence is
   not enforced: Supervised asks, Auto reviews, Full access runs (W10).
6. BACKLOG lines 114-117 (one sandbox account per app) and 134-136 (one
   network policy) are closed by this slice and deleted with it.

Check: two apps run fenced commands at once, one reaching an allowed host
and one reaching another app's host: each reaches its own host only, and a
long download in the first keeps running while the second starts and ends;
a two-minute command in one conversation of Ash keeps writing while
another conversation of Ash runs a command in another folder; at Supervised a 30-second
command that writes a file and then touches a folder outside its roots
runs once, the card appears, and the result says the file may be written;
the fence status on a machine with the fence off names the three levels.

## H3 Programs

The agent writes a short JavaScript program that calls tools, waits for
their results, filters and joins them, and hands the model only what it
chose. Codex's code mode is the reference (codex §1).

1. **The runtime.** QuickJS compiled to WebAssembly (`quickjs-emscripten`),
   run in a worker thread (HD8). The WebAssembly memory is the boundary: the
   code reaches nothing but the functions the harness passes in, on every
   system and with no sandbox set-up, and a bug in the engine stays inside
   that memory. The slice starts by checking it against these needs: no
   Node, files, network or process access from the code, a heap limit, a
   time limit and a stop that works mid-loop, async host functions for tool
   calls, Windows, macOS and Linux, and no build step for the person. If it
   fails one, V8 in a separate fenced process takes its place, as Codex
   runs it; V8 inside the daemon's own process, or a context from Node's
   `vm`, is not a boundary, because the daemon runs as the person. The
   runtime's version and licence notice are written into
   `apps/hearthp/README.md`; it ships in both `hearthp` bundles, and a
   missing runtime fails with words.
2. **Tools.** `exec` takes `code` (JavaScript, top-level `await` allowed),
   `yield_s` (default 10, at most 30) and `max_output` (default 10,000
   characters). It answers when the code ends, or at the yield with the cell
   id and the output so far while the code runs on. `exec_wait` takes
   `cell`, `yield_s` and `stop`, and answers the output since the last
   answer, or the end. The answers start with `Program running as cell N`,
   `Program finished`, `Program failed` or `Program stopped`, then the wall
   time and the output, cut at the head and tail with a line that says how
   much was left out. Both are core tools an agent names like any other.
3. **What the code sees.** A global `tools` object with one async function
   per tool the agent may call, named as the model already knows them
   (`read`, `bash`, `browser_navigate`); each takes one object and returns
   the typed result: `{ text, structured, assets }`. `text()` and
   `picture(assetId)` add to the output; `store(key, value)` and `load(key)`
   keep JSON values for the session between cells, 1 MB at most. There is
   no import, no timer that outlives the cell and no other global.
4. **Nested calls.** Each call goes through the dispatcher as a child of
   the `exec` invocation: its level, cards, review, widening and cancel are
   those of any call. The dispatcher decides what may overlap: calls that
   are neither mutating nor outbound may run together, others run in the
   order the code made them. A refusal rejects the promise with the words.
   Nested calls are recorded as entries with their parent and shown under
   the `exec` row; the model sees only the program's output.
5. **Limits.** A cell has 256 MB of heap, 10 minutes of wall time, 200
   nested calls and 1 MB of output; four cells may run in a session at
   once.
6. **A cell outlives its turn.** A yielded cell keeps running after the
   agent answers, and its output is kept; `exec_wait` in a later turn
   collects it. A tool call the cell makes while no turn of its session
   runs waits for the next turn and runs in that turn: its level, its cards
   and its cancel. A cell stops at its end, at `exec_wait` with `stop`, at
   its row's Stop, at its time limit, and when its session is deleted, its
   app is disabled or removed, or the daemon stops. The composer's Stop
   stops the turn and the cells it waits on; a cell that outlived its turn
   stops from its own row. After a crash the next boot records a running
   cell as stopped; nothing resumes a cell or reruns its calls.
7. **Transcript.** A program's row reads "Ran a program", or "Running a
   program" while it runs, with the calls it made grouped under it; the code
   and the output sit behind the row's disclosure. A cell that outlives its
   turn keeps its row live with its output and Stop, and the banner above
   the composer counts running work: "2 helpers working, 1 program
   running".
8. **Prompt.** The `exec` description tells the model when a program pays
   off (many calls, large results to filter, dependent steps), lists the
   tools it may call with their signatures (from the catalogue, never a
   second list), and gives one short example.

Check, on Qwen: "Find the five largest files in my Downloads folder and
tell me what they are" runs as one program that lists, sorts and reads; a
program that calls a connector tool twenty times and keeps three results
answers with those three; a program that loops forever is stopped at its
limit with the words; Stop ends a running cell; a program's write at
Supervised raises the card for that write alone, and a refusal reaches the
code as an error it can read; the nested calls show under the program's
row; `exec_wait` returns later output of a yielded cell; the agent answers
while a program runs, and the next message's `exec_wait` collects its
result; a tool call the program makes between turns waits and runs in the
next turn; deleting the session stops the program.

## H4 Discovery that answers definitions

A found tool can be used at once, and the model's tool list never changes
(ground rule 7). Codex's tool search is the reference (codex §2).

1. `tool_search` answers each match with its full definition: the name,
   the description, the input schema and the output schema, rendered as a
   compact signature the model can call and the code can use. A match from
   a package that is not installed stays a suggestion, as now.
2. A tool the agent may reach is called by its own name, directly or from a
   program, whether it was found in this conversation or not. The
   dispatcher checks it against the current schema (H1); a stale call is
   refused with the current definition, and the next call succeeds.
3. `tool_describe` and `tool_call` are deleted, with the in-memory pins
   (`capabilities/index.ts:159`), the barrier a describe put on a batch,
   and the prompt text about them. The SDK's `capabilities.describe` goes
   too; its `capabilities.search` answers the same definitions. Ash and the
   test apps drop them from their `tools`.
4. The listing in the system prompt stays: full schemas while they fit a
   small share of the window, else signatures, else names and counts, as
   the rework built it; it gains output types.
5. The context ring's harness view shows the tools the conversation has
   found (`HarnessView.deferred.loaded` exists; the ring does not show it
   yet, verify C.4).
6. The "always loaded" connectors half of BACKLOG line 149-151 is closed
   by this slice; that line is deleted with it (its memory half will never
   be built).

Check, on Qwen, with Ash and three test connectors attached: a natural
request that needs one of their tools finds it and calls it in the same
turn;
a program calls a tool it found; after a compaction the model still calls
a found tool; a connector whose schema changes mid-conversation refuses
the old call with the new definition and the retry runs; the ring lists
the found tools; the prompt prefix stays byte-identical across a search
(the runtime's cache counter shows the reuse).

## H5 Background commands

A command that takes longer than a few seconds keeps running while the
agent works on, as Codex's unified exec does (codex §3).

1. `bash` gains `yield_s` (default 10, at most 30). A command that has
   not ended by then answers its output so far and a process id, and runs
   on in its run's fence (H2). `timeout_s` stays for a command the agent
   wants ended.
2. `bash_wait` takes `process`, `input` (text for its standard input; empty
   reads only), `stop` and `yield_s` (up to 300 when only reading), and
   answers the output since the last answer, and the exit code once the
   process has ended.
3. Output keeps its first and last 512 KB with a line that says how much
   was left out; the whole capture stays an asset of the session.
4. A process belongs to its session. It lives past its turn; it is stopped
   when the session is deleted, its app is disabled or removed, or the
   daemon stops. After a daemon crash, the next boot kills what is left and
   records each process as lost; nothing is started again. Eight processes
   may run per session.
5. A background command's row reads "Running in the background" with the
   command's first line, its live output behind the disclosure, and Stop;
   when it ends the row reads as a finished command does now. The banner
   above the composer counts it ("1 command running").

Check: "Start the dev server of this project and tell me when it is up"
starts it, the turn ends, and the server keeps serving; a later message
reads its new output; a command that asks for input gets it through
`bash_wait`; Stop on the row ends the process tree; deleting the session
ends its processes; a daemon killed during a process leaves no orphan
after the next start, and the log says the process was lost.

## H6 Helpers the agent steers, and typed results

A parent starts helpers, keeps working, sends them messages and waits for
the ones it needs, as Codex's multi-agent tools do (codex §4, version 1).

1. `spawn_agent` takes `agent` (one of the app's agents, an enum as
   `delegate` has now), `task` and an optional `title`, starts a child
   session and answers its id at once. `message_agent` takes `agent_id`,
   `message` and `interrupt`: a message to a running helper lands as a
   steer, to an idle one it starts a turn. `wait_agents` takes `ids` and
   `timeout_s` (default 30, at most 3,600) and answers, per helper, its
   state and, for each that ended, its final text or its result.
   `stop_agent` takes `agent_id` and stops the helper and its work. They
   replace `delegate`, which is deleted.
2. **Limits.** A helper cannot start helpers (depth 1), and a session has
   four open helpers at most; at the limit the tools refuse with the words.
   Helpers share the tree's budget as now. Stop on the parent stops its
   helpers, as the composer's Stop does today.
3. **Results.** An agent may declare `result`, a JSON Schema. Such an agent
   gets the `finish` tool, whose input is that schema: a valid call ends
   the session's work with a `session.result` entry, and an invalid one is
   refused with the reasons. A turn that ends without `finish` is told once
   to call it; a second end without it records the stop reason
   `no_result`. `wait_agents`, the SDK's `sessions.wait` and the program
   API return the value.
4. When a helper ends while its parent has no turn running, the parent's
   next turn starts with one line naming the helper and its state.
5. The spawn row, the helper banner and the sidebar's child rows stay
   (rework D6); a message the parent sends shows in the helper's own
   conversation.

Check, on Qwen with Ash: "Compare these three folders and summarise the
differences" starts three helpers, the parent keeps talking, waits, and
answers from their reports; a message redirects one running helper; Stop
on the parent stops all three; a fifth helper is refused; a test app agent
with a `result` schema returns a valid value to a parent program and to an
app backend's `sessions.wait`, and an invalid `finish` is refused and
fixed.

## H7 A question from the agent

The agent can ask the person and wait for the answer, as Codex's
`request_user_input` does (codex §5), in the composer's existing card.

1. `ask` takes `question`, `choices` (two to four short answers, optional)
   and answers with the chosen choice or the person's own words; the card
   always has a field for own words. The turn waits; Stop ends the wait.
   Helpers may ask; the card names the helper, as `AskPanel` already does.
2. It is an ask of kind `question`, recorded and restored like the other
   asks. It is not a permission card: it is asked at every level and
   grants nothing. With no window open it waits and notifies, as a card
   does now.
3. The card shows the question, one button per choice, and a field for
   own words with Send. `AskPanel` gains the field; the app handoff
   (`contributes.asks`) keeps its "Done" card.
4. A question never expires: it waits until it is answered, the turn is
   stopped or the session is deleted (HD13).

Check: "Plan a trip for me" makes Qwen ask where to, with choices; a choice
and own words both reach the model; Stop during the question ends the
turn; a helper's question names the helper; a question asked while the
window is closed notifies and waits.

## H8 Docs, apps and tests

1. The developer docs: the new core tools and their parameters, `result`
   and `finish`, the invocation rule for nested calls, api 4. The user
   docs: questions, helpers, background commands and programs in the
   transcript, in the words the product uses.
2. Ash, Browser and Schedules are released at the versions the slices
   made, and the local catalogue lists them with the test apps.
3. The integration tests, for the first time in this plan: the harness
   gets api 4 fixtures, every test whose behaviour a slice changed on
   purpose is updated to the new behaviour, a failure that shows a defect
   is fixed in the product, and new files cover the dispatcher (nested
   calls, depth, validation, results), the fence rules a machine can show,
   programs, discovery, processes, helpers and results, and questions.
4. The last sweep: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
   knip, the site build, and the full integration suite on the built
   programs.

Check: a fresh data root with the updated Ash from the local catalogue
runs one conversation that searches, runs a program, starts a helper,
asks a question, starts a background command and ends; the docs pages
open from Help; the suite passes.

## Contract changes

- **App contract, api 4.** Core tool names: `exec`, `exec_wait`,
  `bash_wait`, `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent`,
  `finish`, `ask` added; `delegate`, `tool_describe`, `tool_call` removed.
  Agent field `result` (a JSON Schema). A tool's `output` requires one
  structured value. The SDK: `capabilities.call` takes a signal and returns
  the typed result; `sessions.wait` returns `result`.
- **Platform API 3.** The call entries (`call.prepared`, `call.dispatched`,
  `tool.result`) gain `parent`, the id of the call they run under. New
  entries: `cell.ended` for a cell that ends outside any call (its cell,
  its outcome and the tail of its output), `process.started` and
  `process.ended` (the process, its `bash` call, the command, and the
  exit code, `stopped` or `lost`), and `session.result` (the value).
  `Content` gains `structured` and loses `json`. An ask of kind
  `question` is answered with `{ choice?, text? }` in `ask.answered`. The
  stop reason `no_result`. Routes: `POST /sessions/:id/cells/:cell/stop`
  and `POST /sessions/:id/processes/:process/stop` for the rows' Stop; live
  output rides `run.output`, keyed by the cell or the process. The client
  and the CLI follow.
- **Inference contract:** unchanged; no Rust mirror change.

## Decisions

| #    | Subject                       | Decision                                                                                                                                                                                                                               | Status                   |
| ---- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| HD1  | Scope                         | programs, discovery, background commands, helpers with typed results, questions; on one dispatcher and isolated runs                                                                                                                   | owner, 2026-09-27        |
| HD2  | Cut items                     | the six items under Scope are never built and get no backlog line                                                                                                                                                                      | owner, 2026-09-27        |
| HD3  | The question tool             | waits for the answer; the turn does nothing else meanwhile                                                                                                                                                                             | owner, 2026-09-27        |
| HD4  | Typed results                 | kept, for helpers and sessions an app starts, through a `finish` tool                                                                                                                                                                  | owner, 2026-09-27        |
| HD5  | Sandbox for simultaneous runs | in scope, before the tools that make runs simultaneous                                                                                                                                                                                 | owner delegated; decided |
| HD6  | The model's tool list         | fixed per conversation; found definitions arrive in the history                                                                                                                                                                        | plan (ground rule 7)     |
| HD7  | Windows per-run identity      | the sandbox runtime's Windows helper, `srt-win.exe`, extended with per-root identities and kept as a Rust crate in the repository; running one command at a time is not an option, because a background command would hold the sandbox | default, 2026-09-27      |
| HD8  | The JavaScript runtime        | QuickJS compiled to WebAssembly; if the check at the start of H3 shows it cannot meet a need, V8 in a separate sandboxed process, as Codex runs it                                                                                     | default, 2026-09-27      |
| HD9  | Program cells                 | outlive their turn as in Codex; calls between turns wait for the next turn; stopped with the session, the app or the daemon; never resumed after a restart                                                                             | owner, 2026-09-27        |
| HD10 | Background processes          | live past their turn; stopped with the session, the app or the daemon; lost at a crash, never restarted                                                                                                                                | default, 2026-09-27      |
| HD11 | Helper limits                 | depth 1, four open helpers per session                                                                                                                                                                                                 | owner, 2026-09-27        |
| HD12 | Tests                         | left alone until H8, which updates, fixes and extends them                                                                                                                                                                             | owner, 2026-09-27        |
| HD13 | Questions from the agent      | never expire; wait until answered, stopped, or the session is deleted                                                                                                                                                                  | default, 2026-09-27      |

## Backlog changes

No line is added. Deleted: 114-117 and 134-136 with H2, 149-151 with H4.

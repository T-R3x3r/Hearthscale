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
most of them in `apps/hearthp`. This file is the one exception to the rule
that `docs/` holds only `BACKLOG.md`; it is deleted when the harness has
shipped (H8).

## Inputs

| Input                                                      | Where                                                                 |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| The check of the code against the first draft of this plan | `C:\Users\Bebob\hs-verify\harness\verify-2026-09-27.md` (A, B, C)     |
| How Codex does each feature                                | `C:\Users\Bebob\hs-verify\harness\codex-study-2026-09-27.md`          |
| The fresh review of this plan                              | `C:\Users\Bebob\hs-verify\harness\review-2026-09-27.md`               |
| Codex's source, commit `0e37d83` (a design reference)      | `C:\Users\Bebob\hs-verify\refs\codex`                                 |
| The sandbox runtime's source, commit `40804af` (v0.0.75)   | `C:\Users\Bebob\hs-verify\refs\sandbox-runtime`                       |
| The first draft of this plan                               | `C:\Users\Bebob\hs-verify\harness\HARNESS_PLAN.first.md`              |
| The rework plan and its decisions D1 to D56                | `docs/rework/` in git history (`git show 5ddc524b~1:docs/rework/...`) |
| T3 Code, the interface reference                           | `C:\Users\Bebob\hs-verify\rework\t3code\`                             |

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
   `delegate`, `tool_describe`, the partial schema checker, the in-memory
   describe pins, the rerun of a fenced command, the shared fence policy.
3. No backwards compatibility and no fallbacks. The app contract goes to
   api 4 and the platform API to 3 (H1); an app built for api 3 is refused
   with the words the rework made, and a data root of platform API 2 is
   refused by the format check, as now. Nothing falls back to an older
   path when a newer one fails: a missing runtime or helper fails with
   words.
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
   history do not change. llama.cpp also builds its tool-call grammar from
   that list, so a model on it cannot call a name outside the list. Found
   definitions therefore arrive in the history, as `tool_search` answers
   (codex §2), and a found tool is called through `tool_call` or from a
   program (H3, H4). This keeps rework `04-platform.md` §10's fixed list;
   only `tool_describe` goes.
8. Each slice ends with a check by hand in the real client on this PC,
   then a commit and a push. The integration tests are left alone until
   H8: no slice runs, changes or thinks about them before it.
9. The UI follows the rework's standing rules: every visual value from a
   design-system token, one font, the reserved accent, no middle dot
   between values, and plain words for people who know nothing about AI,
   with tool names, code and schemas behind a disclosure. New UI extends
   the components in `packages/ui` (the work groups, the spawn row, the
   banner above the composer, `AskPanel`), with T3 Code's patterns as the
   reference for grouping, disclosure and running work. The words are in
   **Words** below.

The checks use Qwen3.5-35B-A3B Q4_K_M with a 32,768-token window on this
PC's CUDA build, with no utility model set (HD14), and natural requests as
well as precise ones. This PC's Server serves one request at a time, so a
parent and its helpers take turns on the model. A slice whose feature a
local model uses badly writes that down in its notes; the platform is not
bent around one model.

## Working rules

- The work happens on a branch, `harness`, made from `main` as pushed
  (`origin/main`, at or after `fa334851`) at the start of H1, and merged
  into `main` after the check of H8.
- H1's check starts from a new data root, because platform API 3 refuses
  the old one: the dev client on
  `C:\Users\Bebob\hs-verify\harness\root\platform` with the local
  catalogue's URL; Qwen set as the chat model in Providers and no utility
  model; Ash, Crew, Notebook, Scratch Post, Scratch Note, Picture and the
  Scratch Echo connector installed from the local catalogue. Later slices
  keep this data root.
- The rework's local catalogue serves the first-party and test apps:
  `HEARTHSCALE_MARKET_URL=http://127.0.0.1:3999/market`, served by
  `node C:\Users\Bebob\hs-verify\plans\rewrite\build\s6a\cat\serve.mjs`. A
  slice that changes an app republishes it there with the rework's recipe:
  `hearthscale pack` in the app's folder, the zip copied into `cat\src\`,
  its entry in `cat\make.mts` updated, `make.mts` run and `serve.mjs`
  started again. Nothing is released from a repository before H8.
- The app contract becomes api 4 and the platform API 3 in H1, the first
  slice that changes them (the `json` part goes). Later slices change them
  further under the same numbers, since nothing is released between the
  slices. Every slice updates the apps it breaks, so every check runs on
  apps that load.
- No slice changes `hearthd`, so no slice stages a Server build. H2 adds a
  Rust crate (`apps/srt-win`), built with its target directory outside
  Dropbox like the other Rust workspaces.
- The apps change in the slice whose check uses them:

  | Slice | Change                                                                                                                                                                                                                                                                                                                                      |
  | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | H1    | Every first-party and test app moves to api 4. Scratch Post's backend calls Scratch Note's `search` through `capabilities.call`; Scratch Note gains `nest`, a tool that calls itself through `capabilities.call`, and one tool that declares `output`; Scratch Echo 1.1.0 answers a picture and `structuredContent` with an `outputSchema`. |
  | H2    | Crew and Notebook name `bash`, so two apps can run fenced commands at once.                                                                                                                                                                                                                                                                 |
  | H3    | Ash names `exec` and `exec_wait`.                                                                                                                                                                                                                                                                                                           |
  | H4    | Ash and Notebook drop `tool_describe`, and Notebook names `exec`; Scratch Echo 1.1.1 changes one tool's input schema.                                                                                                                                                                                                                       |
  | H5    | Ash names `bash_wait`.                                                                                                                                                                                                                                                                                                                      |
  | H6    | Ash and Crew move from `delegate` to the helper tools, and Crew's lead names `exec`; Crew's `researcher` agent declares a `result` schema; Scratch Note gains `ask_researcher`, which starts a Crew researcher session with `sessions.create` and waits with `sessions.wait`.                                                               |
  | H7    | Ash names `ask`.                                                                                                                                                                                                                                                                                                                            |

## What stays

The rework's platform stays as it is: the session log and its branches,
assets and their owners, app principals and grants, the four levels, the
ladder and the reviewer, roots and the call-scoped widening of read-only
roots, skills, memory, projects, the model choice rule, budgets,
compaction, recovery of a turn at boot, the capability catalogue and its
BM25 search, connectors, views and realms, and the shared chat in
`packages/ui`. Most presentation the new tools need exists too: work groups
with running and waiting states (`work.ts`, `timeline.ts`,
`ActivityRows.tsx`), the spawn row and the helper banner, `AskPanel` with
helper attribution, the context ring, `MediaRow` for media and
`ViewFrame`/`ViewSlot` for app views **(verify C.5)**. The plan extends
these; it builds no second transcript and no settings page for the harness.

## What is wrong today

The check found these in the code at `c8894409`. Each is closed by the
slice named.

| #   | Defect                                                                                                                                                                                                                                                                                                                                                       | Slice |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| W1  | A call from one app's tool into another app (`capabilities.call`) runs as the intermediate app, with no session, turn, authority session or cancel; its card or review is not tied to the conversation, its assets never reach the session, and it writes no entry. View calls, realm and surface calls and readers have the same gap **(verify A.1, A.7)**. | H1    |
| W2  | Cycles and self-calls between apps have no depth limit: the chain is de-duplicated, so `chain.length > 3` never grows **(verify A.1)**.                                                                                                                                                                                                                      | H1    |
| W3  | Input schemas are checked in part (`capabilities/schema.ts`), for deferred calls only; outputs are checked only on the first JSON part, and a result without one passes **(verify A.2)**.                                                                                                                                                                    | H1    |
| W4  | MCP results keep only text, write `[type content omitted]` for the rest and cut at 50,000 characters, though the comments say the rest is kept as an asset; `outputSchema` and `structuredContent` are dropped; a tool-result picture reaches a vision model as words **(verify A.3)**.                                                                      | H1    |
| W5  | A connector's approval pin hashes the description only, so a changed input schema skips the per-app approval **(verify A.7)**.                                                                                                                                                                                                                               | H1    |
| W6  | After a restart, a resumed turn refuses its pending cross-app and connector calls with a bare "refused": `openBatch` looks tools up in the fixed set only **(verify A.7)**.                                                                                                                                                                                  | H1    |
| W7  | The model tokens a tool body spends through `models.complete` are dropped when the call crosses apps: `runCapability` drops `answer.usage`, and `deferredTool` never charges it **(verify A.7)**.                                                                                                                                                            | H1    |
| W8  | One fence policy per daemon: each run replaces the one network allow-list, so a quiet run cuts off other running apps; on Windows one run's denies bind every process of the one sandbox account, and a change of the folder sets restarts the proxy under running processes **(verify B.1)**.                                                               | H2    |
| W9  | At Supervised a fenced command gets 10 seconds in the quiet tier, then a card, then runs again from the start: every command longer than 10 seconds runs twice. The backend's `exec.run` does the same **(verify B.1)**.                                                                                                                                     | H2    |
| W10 | The fence's status says "every shell command asks" when it is not enforced; Auto reviews and Full access runs **(verify B.1)**.                                                                                                                                                                                                                              | H2    |
| W11 | `delegate` has no depth and no concurrency limit, and returns only the final text **(verify C.1)**.                                                                                                                                                                                                                                                          | H6    |
| W12 | `bash` blocks its turn until the command exits, 600 seconds at most, with no stdin; a daemon crash leaves the child running **(verify B.2)**.                                                                                                                                                                                                                | H5    |

## What changes in the architecture

| Area         | Now                                                                                                     | After                                                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tool calls   | `TurnRunner.runCall`, `callCapability`, the view, surface and reader paths each run calls their own way | one `Dispatcher` in `apps/hearthp/src/harness/`; every call is an invocation with the call it runs under, the conversation's app and a linked cancel (H1)                |
| Validation   | `capabilities/schema.ts`, a subset, deferred calls only                                                 | Ajv, compiled when a tool is registered, for input and output on every route (H1)                                                                                        |
| Results      | text and asset parts; MCP flattened to text                                                             | text, asset and one structured object; every MCP content kind kept; pictures in tool results reach a vision model as pictures (H1)                                       |
| Fence        | one mutable policy per daemon                                                                           | a policy per run, fixed at spawn: its own proxy credential and hosts, its own folders and Windows identity (H2)                                                          |
| Programs     | none                                                                                                    | `exec` and `exec_wait` run model-written JavaScript in QuickJS compiled to WebAssembly; each tool the code calls goes through the dispatcher (H3)                        |
| Discovery    | a listing, `tool_search` with signatures, `tool_describe`, `tool_call`                                  | the listing and `tool_search`, which answers full definitions with output types; a found tool is called through `tool_call` or from a program; `tool_describe` goes (H4) |
| Commands     | `bash` blocks until the command exits                                                                   | `bash` yields after a few seconds and the command runs on as a process of the session; `bash_wait` reads, writes and stops it (H5)                                       |
| Helpers      | `delegate` blocks and returns text                                                                      | `spawn_agent`, `message_agent`, `wait_agents` and `stop_agent` over child sessions, with a depth and a count limit (H6)                                                  |
| Final result | free text                                                                                               | an agent may declare `result`, an object schema; a session a program or an app started ends with `finish`, and its starter gets the typed value (H6)                     |
| Questions    | an app's tool body can hand a "Done" card to the person                                                 | `ask`: a question with choices, answered in the composer, with the editor as the free-words answer; the turn waits (H7)                                                  |

## Nouns

- **Invocation**: one tool call as the dispatcher runs it. It has an id,
  the call it runs under (none for a root), the conversation's app (whose
  level applies), the chain of principals the call went through, its depth,
  and, when it runs for a conversation, the session, turn and authority
  session. Its cancel is linked to the cancel of the call it runs under.
- **Program** and **cell**: one `exec` call and the JavaScript it runs.
  A cell has an id per session.
- **Process**: a command that outlived its yield (H5). It belongs to its
  session.
- **Helper**: a child session that a parent started with `spawn_agent`.
  It is open until the parent stops it.
- **Result**: the typed value a session ends with, when its agent declares
  a `result` schema and a program or an app started the session.

## H1 One dispatcher

Every tool call, from any caller, goes through one path and carries the
conversation it belongs to. This closes W1 to W7 and gives H3 to H6 the
one place they call.

1. **The invocation.** `apps/hearthp/src/harness/dispatch.ts` holds the
   `Dispatcher` with one entry, `call(invocation, tool, input)`: resolve the
   tool and its current revision, validate the input, climb the ladder at
   the conversation's app's level, record the call, run it on its executor
   (a core tool body, the app host, a connector, a window's surface), check
   the output, keep the typed result, and settle the usage. The ladder, the
   asks, the reviewer and the widening of one call stay as they are and
   move behind this entry. `TurnRunner.runCall` keeps the turn's part: the
   batch, the entries' order and the stop rules.
2. **Callers.** The turn's direct and discovered calls; a host's
   `capabilities.call`, as a call under the host call it runs in (the
   channel request already names that call, `contract/channel.ts:25`);
   view calls, under the tool result the view renders, in that session;
   realm and surface calls, as roots with the new origins `realm` and
   `surface`; readers, under the `read` call that needs them, or as roots
   with the new origin `reader` for a window's file preview. A page's
   private `invoke` stays a root outside the tool flag checks: an invoke
   method declares no flags (`surfaces/apps.ts:158-175`), so its channel
   requests carry the invocation for cancel and records only.
3. **Nested calls keep the conversation.** A call under another has its
   session, turn, authority session and app level; its cancel aborts with
   the outer call's. The SDK's `capabilities.call` takes a signal, and the
   channel gains `capabilities.cancel`, as `models.cancel` and `exec.cancel`
   are now, so a body can cancel a call it made. Its entries are the call
   entries a turn writes, with a new field `under` (the id of the call it
   runs under); they carry no tree `parent`, so they stay out of the
   conversation's tree (`isTreeEntry`, `contract/session.ts:1269`). Its
   assets reach the session. Depth counts every hop, cycles included: at
   depth 3 a call is refused in words.
4. **Validation.** Ajv, the version `@modelcontextprotocol/sdk` 1.30.1
   already ships (8.20), becomes a direct dependency of `hearthp`. A
   manifest's tool schemas and a connector's are compiled when the tool is
   registered; a schema Ajv cannot compile, or an `output` schema that is
   not an object schema (MCP requires one), is a package problem at the
   scan (the rework's `packageProblems` rule) or a connector refusal. Inputs
   are checked on every route before the ladder; outputs after the body: a
   tool that declares `output` must answer one structured object that
   matches. `capabilities/schema.ts` and the checks in `turn.ts` and
   `capabilities/call.ts` are deleted.
5. **Results.** `Content` keeps `text` and `asset` and gains one
   `structured` object per result; the old `json` part goes. Connectors keep
   every MCP content kind: text as text, pictures, audio and embedded
   resources as assets of the session, resource links as text with the
   link, `structuredContent` as the structured object; `outputSchema` is
   kept on the tool. A text over the limit keeps its whole text as an
   asset, as the comment already says. A view gets the structured object as
   `structuredContent`, as MCP Apps defines it. `session/view.ts` gives a
   vision model a picture from a tool result as a picture, within the
   picture budget the person's pictures use, and a model without vision its
   description.
6. **Pins.** A connector tool's approval pin hashes its description, input
   schema and output schema, so a changed schema waits for the per-app
   approval like a changed description.
7. **Recovery.** A pending root call of a resumed turn is resolved through
   the dispatcher, so a cross-app or connector call runs after a restart
   like any other. A call with `under` is never resumed: the boot settles a
   dispatched one as `unknown` and a prepared one as `skipped`, because the
   body or program that made it is gone.
8. **Usage.** The model tokens a tool body spends are kept on its
   `tool.result` and charged to the session tree through `Budgets`, for
   cross-app and nested calls as for direct ones.
9. **Transcript.** A nested call shows under the row of the call it runs
   under, in the work group (`work.ts`), with its own words, state and
   result.

Check: Scratch Note's `search` called by Ash directly and called from
Scratch Post's tool, and a Scratch Echo tool, each refuse a bad input with
the schema's words and run a good one; at Supervised the nested call's
card is in the conversation and names both apps, at Auto the nested call
is reviewed and its row shows the verdict, at Full it runs; Stop during the
nested call ends both bodies; the nested call and its picture show under
the outer row, and the picture reaches Qwen as a picture; Scratch Echo's
picture and `structuredContent` both survive; `nest` stops at depth 3 with
the words; killing the daemon during a cross-app call resumes the turn
without a bare refusal, and a nested call it was running is settled, not
run again; a session with a small token budget stops with the budget row
when a cross-app tool body's model use crosses it.

## H2 Runs that cannot change each other

H3, H5 and H6 make simultaneous commands normal: a program's calls, a
background process and two helpers. Today one run changes another's access
(W8), so this slice comes before them.

1. **A policy per run, fixed at spawn.** A fenced process keeps, for its
   whole life, the hosts and folders it started with. Nothing another run
   does changes them, and nothing restarts a proxy under it.
2. **Network per run.** Hearthscale runs its own proxy in `hearthp`, from
   an established library that decides per request by the credential (such
   as `proxy-chain`). Each run gets its own credential, mapped to its own
   hosts, in its own environment. The sandbox runtime is given the proxy's
   ports through `network.httpProxyPort` and `network.socksProxyPort`
   (`sandbox-config.js:655-668`), so its own single-token proxy is not used;
   on Windows the proxy binds inside the firewall's loopback range. The
   channel's `net.*` relay (`env/relay.ts`) stays as it is.
3. **Folders per run on Windows.** The slice starts with a probe on this
   PC: a command runs as the sandbox account under a restricted token that
   carries the account's logon SID, Everyone and one capability identity
   (Codex's set, `windows-sandbox-rs/src/token.rs`), and fetches over https
   with `git` and `curl`. The sandbox runtime's helper leaves restricting
   SIDs out on purpose, because they broke Windows' TLS in Anthropic's
   tests (`srt-win-src/src/token.rs:25`).
   - If the probe passes, each writable root gets its own capability
     identity, the folder's ACL grants that identity, and a run's token
     holds the identities of its own roots only.
   - If it fails, the one elevated set-up step makes a pool of eight
     sandbox accounts, each with its own firewall filters, as Codex keeps
     two. A run takes a free account for its life and gets grants for its
     own roots on that account alone. A run that finds no free account
     waits, and its row says so.
   - Either way nothing is denied to a shared account any more. The helper
     is the sandbox runtime's `srt-win`, kept as the Rust crate
     `apps/srt-win` (its own Cargo workspace), copied from the runtime's
     source at the version the installed package moves to, with its
     Apache-2.0 notice in `THIRD-PARTY-NOTICES.md`. `fence.ts` builds the
     helper's command line for each run and passes its path as
     `windows.srtWin.path`; the release builds the crate on its Windows leg
     and `tools/release/stage-resources.mjs` stages it; `CLAUDE.md`'s Layout
     and Commands name it (HD7).
   - macOS and Linux keep a write list per run and give each run its own
     read list instead of the daemon's union.
4. **A command runs once.** The quiet tier's 10-second limit and the rerun
   go (W9). The fence finds a violation when the command exits, from its
   error output and the violation log, so a command at Supervised runs in
   the quiet tier to its end; its tool result says what it reached and that
   it may have changed files before that; the card asks as now, and a yes
   grants for the session. The model runs the command again as a new call
   when it still needs to. A background process (H5) keeps the policy it
   started with: a violation shows in its `bash_wait` answers, and at
   Supervised the card appears in its conversation, outside any turn when
   none runs, and its yes grants for the next command. The backend's
   `exec.run` follows the same rule.
5. **Words.** The fence status says what each level does when the fence is
   not enforced: Supervised asks, Auto reviews, Full access runs (W10).
6. The backlog lines "One sandbox account per app on Windows" and "The
   fence's network policy is one per machine" are closed by this slice and
   deleted with it.

Check: the probe's result is written into the slice's notes; two apps run
fenced commands at once, each allowed a different public host: each
reaches its own host only, and a two-minute download in the first keeps
running while the second starts and ends; a two-minute command in one
conversation of Ash keeps writing while another conversation of Ash runs a
command in another folder; `git clone` over https works inside the fence;
at Supervised a 30-second command that writes a file and then touches a
folder outside its roots runs once, the card follows its end, and the
result says the file may be written; the fence status words read as
described.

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
   fails one, the slice stops and the owner decides: V8 in a separate
   fenced Node process cannot run here, because the sandbox account cannot
   run Node from the install tree (backlog "Node under the Windows sandbox
   account"), and V8 in a process of its own comes with `hearthp` in Rust
   (backlog). The runtime ships with the `hearthp` bundle: `build.mjs`
   keeps its package external, the release stages it with the daemon's
   other runtime packages, and its notice goes to `THIRD-PARTY-NOTICES.md`.
2. **Tools.** `exec` takes `code` (JavaScript, top-level `await` allowed),
   `yield_s` (default 10, at most 30) and `max_output` (default 10,000
   characters). It answers when the code ends, or at the yield with the
   cell id and the output so far while the code runs on. `exec_wait` takes
   `cell`, `yield_s` and `stop`, and answers the output since the last
   answer, or the end. The answers start with `Program running as cell N`,
   `Program finished`, `Program failed` or `Program stopped`, then the wall
   time and the output, cut at the head and tail with a line that says how
   much was left out. The yield clock stops while a nested call's card is
   open, as a call's deadline does now (`channel.ts:224`). Both are core
   tools an agent names like any other.
3. **What the code sees.** A global `tools` object with one async function
   per tool the agent may call, named as the model knows them: the core
   tools it names and every app and connector tool it reaches. Code cannot
   call `exec`, `exec_wait`, `ask`, `finish`, `tool_search` or `tool_call`.
   Each function takes one object and returns the typed result:
   `{ text, structured, assets }`. `text()` and `picture(assetId)` add to
   the output; `store(key, value)` and `load(key)` keep JSON values for the
   session between cells, 1 MB at most. There is no import, no timer that
   outlives the cell and no other global.
4. **Nested calls.** Each call goes through the dispatcher under the
   `exec` call: its level, cards, review, widening and cancel are those of
   any call. The dispatcher decides what may overlap: calls that are
   neither mutating nor outbound may run together, others run in the order
   the code made them. A refusal rejects the promise with the words. The
   model sees only the program's output.
5. **Limits.** A cell has 256 MB of heap, 10 minutes of wall time, 200
   nested calls and 1 MB of output; four cells may run in a session at
   once.
6. **A cell outlives its turn** (HD9). A yielded cell keeps running after
   the agent answers, and its output is kept; `exec_wait` in a later turn
   collects it. A tool call the cell makes while no turn of its session
   runs waits for the next turn and runs under it: its entries carry that
   turn, and its level, cards and review are the conversation's. The end of
   that turn does not stop it, and `turn.finished` does not wait for it;
   Stop does stop it. A cell stops at its end, at `exec_wait` with `stop`,
   at its row's Stop, at its time limit, and when its session is deleted,
   its app is disabled or removed, or the daemon stops.
7. **Records.** A cell that yields writes `cell.started`; every cell writes
   `cell.ended` with its outcome (finished, failed, stopped, lost) and the
   tail of its output. The session summary lists the running cells, so the
   banner and the rows come back after a reload. After a crash the next
   boot writes `cell.ended` with `lost` for each running cell; nothing
   resumes a cell or runs its calls again.
8. **Prompt.** The `exec` description is fixed for the conversation: it
   says when a program pays off (many calls, large results to filter,
   dependent steps), names the agent's own tools with their signatures,
   says that found tools are reached as `tools[name]` after the listing or
   `tool_search`, and gives one short example.

Check, on Qwen: "Find the five largest files in my Downloads folder and
tell me what they are" runs as one program that lists, sorts and reads; a
program that calls a Scratch Echo tool twenty times and keeps three results
answers with those three; a program that loops forever is stopped at its
limit with the words; a program's write at Supervised raises the card for
that write alone, the yield waits while the card is open, and a refusal
reaches the code as an error it can read; the nested calls show under the
program's row; the agent answers while a program runs, and the next
message's `exec_wait` collects its result; a tool call the program makes
between turns waits and runs in the next turn; Stop on the row ends a
running cell; deleting the session stops the program; a reload shows the
running program's row and the banner.

## H4 Discovery that answers definitions

A found tool can be used at once, and the model's tool list never changes
(ground rule 7). Codex's tool search is the reference (codex §2).

1. `tool_search` answers each match with its full definition: the name,
   the description, the input schema and the output schema, rendered as a
   compact signature the model can pass to `tool_call` and the code can
   use. A match from a package that is not installed stays a suggestion, as
   now. The SDK's `capabilities.search` answers the same definitions.
2. A found tool is called through `tool_call` or from a program. A direct
   call of its own name stays a bridge call, as the rework built it, for a
   runtime that produces one. The dispatcher checks every call against the
   current schema (H1); a stale call is refused with the current
   definition.
3. `tool_describe` is deleted, with the in-memory pins
   (`capabilities/index.ts:159`), the barrier a describe put on a batch,
   the prompt text about describing, and the SDK's `capabilities.describe`.
   Ash and Notebook drop it from their `tools`.
4. The listing in the system prompt stays: full schemas while they fit a
   small share of the window, else signatures, else names and counts, as
   the rework built it; it gains output types.
5. The context ring's harness view lists the tools the conversation has
   found, read from the `tool_search` answers in its log, so the list
   survives a restart.

Check, on Qwen, with Ash and Scratch Echo attached: a natural request that
needs a Scratch Echo tool finds it and calls it in the same turn; a program
calls a tool it found; at Full access, Scratch Echo 1.1.1's changed schema
refuses the old call with the new definition and the retry runs, and at
Supervised the change first waits for the connector's card; the ring lists
the found tools, also after a restart; the prompt prefix stays
byte-identical across a search (the runtime's cache counter shows the
reuse).

## H5 Background commands

A command that takes longer than a few seconds keeps running while the
agent works on, as Codex's unified exec does (codex §3).

1. `bash` gains `yield_s` (default 10, at most 30). A command that has
   not ended by then answers its output so far and a process id, and runs
   on in its run's fence (H2). `timeout` loses its default and its
   600-second maximum: when given, it ends the command; without it, a
   command runs until it ends or is stopped.
2. `bash_wait` takes `process`, `input` (text for its standard input; empty
   reads only), `stop` and `yield_s` (up to 300 when only reading), and
   answers the output since the last answer, and the exit code once the
   process has ended.
3. Output keeps its first and last 512 KB with a line that says how much
   was left out; the whole capture stays an asset of the session.
4. A process belongs to its session. It lives past its turn; it is stopped
   when the session is deleted, its app is disabled or removed, or the
   daemon stops. Eight processes may run per session.
5. **Records.** `process.started` carries the process, its `bash` call, the
   command, and its operating-system process id and start time;
   `process.ended` its exit code, `stopped` or `lost`. The session summary
   lists the running processes. After a crash the next boot ends every
   process its log shows running, matching the id and the start time, and
   writes `process.ended` with `lost`; nothing is started again.
6. A fenced process cannot listen for other programs (backlog "Listening
   ports for services"), so a development server is not one of this
   slice's uses.

Check: "Run the long build script and tell me when it is done", with a
script that prints progress for two minutes and then asks a question on
its input: it runs on in the background and the turn ends; a later message
reads its new output; `bash_wait` answers its question; Stop on the row
ends the process tree; deleting the session ends its processes; a daemon
killed during a process leaves no orphan after the next start, and the log
says the process was lost.

## H6 Helpers the agent steers, and typed results

A parent starts helpers, keeps working, sends them messages and waits for
the ones it needs, as Codex's multi-agent tools do (codex §4, version 1).

1. `spawn_agent` takes `agent` (one of the app's agents, an enum as
   `delegate` has now), `task` and an optional `title`, starts a child
   session and answers its id at once. `message_agent` takes `agent_id`,
   `message` and `interrupt`: without `interrupt`, a message to a running
   helper lands as a steer and a message to an idle one starts its turn;
   with it, the helper's running turn stops and a new one starts with the
   message. `wait_agents` takes `ids` and `timeout_s` (default 30, at most
   3,600) and answers, per helper, its state and, for each that ended, its
   final text or its result. `stop_agent` takes `agent_id`, stops the
   helper's work and closes it; a closed helper takes no more messages.
   They replace `delegate`, which is deleted. A program may call them.
2. **Limits.** A helper cannot start helpers (depth 1), and a session has
   four open helpers at most; a helper is open until `stop_agent` closes it
   or its session is deleted. At the limit the tools refuse with the words.
   Helpers share the tree's budget as now. Stop on the parent stops its
   helpers' running turns, as the composer's Stop does today.
3. **Results.** An agent may declare `result`, an object schema. A session
   of that agent started by `spawn_agent` or by an app's `sessions.create`
   gets the `finish` tool, whose input is that schema: a valid call writes
   `session.result` and ends the turn, and an invalid one is refused with
   the reasons. A turn of such a session that ends without `finish` is told
   once to call it; a second end without it records the stop reason
   `no_result`. A later message starts a new turn, and a new `finish`
   replaces the result. A person's own conversation with that agent has no
   `finish`. `wait_agents`, the SDK's `sessions.wait` and the program API
   return the value.
4. When a helper ends while its parent has no turn running, the parent's
   next turn starts with one line naming the helper and its state.
5. The spawn row, the helper banner and the sidebar's child rows stay
   (rework D6), with the words below; a message the parent sends shows in
   the helper's own conversation.

Check, on Qwen with Ash: "Compare these three folders and summarise the
differences" starts three helpers, which take turns on the model with the
parent; the parent waits and answers from their reports; a message
redirects one running helper, and one with `interrupt` restarts another;
Stop on the parent stops their running turns; a fifth open helper is
refused, and one more starts after `stop_agent` closes one; Crew's lead
runs a program that starts the researcher and gets its typed result;
Scratch Note's `ask_researcher` gets the same value through
`sessions.wait`; an invalid `finish` is refused and fixed.

## H7 A question from the agent

The agent can ask the person and wait for the answer, as Codex's
`request_user_input` does (codex §5), in the composer's existing card.

1. `ask` takes `question` and `choices` (two to four short answers,
   optional), and answers with the chosen choice or the person's own words.
   The turn waits; Stop ends the wait. Helpers may ask; the card names the
   helper, as `AskPanel` already does.
2. It is an ask of kind `question`, recorded and restored like the other
   asks. It is not a permission card: it is asked at every level and
   grants nothing. With no window open it waits and notifies, as a card
   does now.
3. The card follows rework `02-chat.md` §7.3: the question, one button per
   choice with number keys, and the editor as the free-words answer; Send
   answers.
4. A question never expires: it waits until it is answered, the turn is
   stopped or the session is deleted (HD13).
5. In a session tree an app's backend started, nobody is there to answer:
   `ask` answers at once that nobody can answer now, and the agent decides
   or ends (HD15).

Check: "Plan a trip for me" makes Qwen ask where to, with choices; a choice
and own words typed in the editor both reach the model; Stop during the
question ends the turn; a helper's question names the helper; a question
asked while the window is closed notifies and waits; a session that
Scratch Note's backend starts gets the immediate answer.

## H8 Docs, apps, tests and the end

1. The developer docs: `developers/apps/agent.md`, `tools.md`,
   `capabilities.md`, `sessions.md`, `manifest.md`, `permissions.md` and
   `views.md`, `developers/extensions/plugins.md`, and
   `developers/reference/bridge.md` and `client.md`: the new core tools and
   their parameters, `result` and `finish`, the invocation rule for nested
   calls, structured results, api 4. The user docs:
   `app/use/conversations.md`, `composer.md` and `coding.md`: questions,
   helpers, background commands and programs in the transcript, in the
   words the product uses.
2. Ash, Browser and Schedules are released from their repositories at the
   versions the slices made; the local catalogue lists them with the test
   apps.
3. The integration tests, for the first time in this plan: the harness
   gets api 4 fixtures, every test whose behaviour a slice changed on
   purpose is updated to the new behaviour, a failure that shows a defect
   is fixed in the product, and new files cover the dispatcher (nested
   calls, depth, validation, results), the fence rules a machine can show,
   programs, discovery, processes, helpers and results, and questions.
4. The packaged client: `pnpm --filter @hearthscale/desktop package`,
   installed on this PC, runs a program and a background command, with the
   runtime and the Windows helper staged from the release resources.
5. The last sweep: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
   knip, the site build, `cargo check` of `apps/srt-win`, and the full
   integration suite on the built programs.
6. This file and its exception notes in `CLAUDE.md` and `AGENTS.md`
   (Where you are, Layout) are deleted.

Check: a fresh data root with the updated Ash from the local catalogue
runs one conversation that searches, runs a program, starts a helper,
asks a question, starts a background command and ends; the docs pages
open from Help; the installed client does the same; the suite passes.

## Words

`packages/ui/src/chat/tool-words.ts` gains these rows (rework `02-chat.md`
§3.1); the subject rules are the rework's.

| Tool                   | Running                             | Done                   | Subject                                                      |
| ---------------------- | ----------------------------------- | ---------------------- | ------------------------------------------------------------ |
| `exec`                 | Running a program                   | Ran a program          | none; the calls it made are grouped under the row            |
| `exec_wait`            | no row of its own                   |                        | it updates the program's row                                 |
| `bash` that yields     | Running in the background           | Ran                    | the program name                                             |
| `bash_wait`            | no row of its own                   |                        | it updates the command's row; input sent shows in its output |
| `spawn_agent`          | Starting a helper                   | Started a helper       | the helper's title                                           |
| `message_agent`        | Messaging a helper                  | Messaged a helper      | the helper's title                                           |
| `wait_agents`          | Waiting for helpers                 | Helpers answered       | the helpers' titles                                          |
| `stop_agent`           | Stopping a helper                   | Stopped a helper       | the helper's title                                           |
| `finish`               | Finishing                           | Finished with a result | none                                                         |
| `ask`                  | Asking you                          | Asked you              | the question, cut to 60 characters                           |
| `tool_call`, from code | the target tool's own verb and mark |                        |                                                              |

- The spawn row counts the helpers a turn started: "Started 2 helpers",
  then "2 helpers finished"; its member rows are the rework's (§10).
- The banner above the composer counts all running work of the
  conversation: "2 helpers working, 1 program running, 1 command running",
  one part per kind that runs. **View** opens the first running helper, or
  scrolls to the first running program or command. **Stop** stops
  everything it counts.
- The question card's title is "Question"; a helper's names the helper, as
  a helper's card does now.

## Contract changes

- **App contract, api 4.** Core tools: `exec`, `exec_wait`, `bash_wait`,
  `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent`, `finish`,
  `ask` added; `delegate` and `tool_describe` removed; `bash` gains
  `yield_s`, and `timeout` loses its default and maximum. Agent field
  `result`, an object schema. A tool's `output` is an object schema, and
  its body answers one structured object. The SDK: `capabilities.call`
  takes a signal and returns `{ text, structured, assets }`;
  `capabilities.describe` is removed; `capabilities.search` answers full
  definitions; `sessions.wait` returns `result`. The channel gains
  `capabilities.cancel`.
- **Platform API 3.** The call entries (`call.prepared`, `call.dispatched`,
  `tool.result`) gain `under`; a nested call's entries carry no tree
  `parent`; `tool.result` carries the usage its body spent. New entries:
  `cell.started`, `cell.ended`, `process.started` (with the process id and
  start time), `process.ended` and `session.result`. `Content` gains
  `structured` (an object) and loses `json`. `Origin` gains `surface` and
  `reader`. An ask of kind `question` is answered with `{ choice?, text? }`
  in `ask.answered`. The stop reason `no_result`. The session summary lists
  its running cells and processes. Routes:
  `POST /sessions/:id/cells/:cell/stop` and
  `POST /sessions/:id/processes/:process/stop` for the rows' Stop; live
  output rides `run.output`, keyed by the cell or the process. The client
  and the CLI follow.
- **Inference contract:** unchanged; no Rust mirror change.

## Decisions

| #    | Subject                       | Decision                                                                                                                                                                | Status                   |
| ---- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| HD1  | Scope                         | programs, discovery, background commands, helpers with typed results, questions; on one dispatcher and isolated runs                                                    | owner, 2026-09-27        |
| HD2  | Cut items                     | the six items under Scope are never built and get no backlog line                                                                                                       | owner, 2026-09-27        |
| HD3  | The question tool             | waits for the answer; the turn does nothing else meanwhile                                                                                                              | owner, 2026-09-27        |
| HD4  | Typed results                 | kept, through a `finish` tool, for sessions a program or an app starts                                                                                                  | owner, 2026-09-27        |
| HD5  | Sandbox for simultaneous runs | in scope, before the tools that make runs simultaneous                                                                                                                  | owner delegated; decided |
| HD6  | The model's tool list         | fixed per conversation; found definitions arrive as `tool_search` answers; found tools are called through `tool_call` or from code                                      | plan (ground rule 7)     |
| HD7  | Windows per-run identity      | the sandbox runtime's helper, kept as `apps/srt-win`; per-root identities if the https probe passes, else a pool of eight sandbox accounts; never one command at a time | owner, 2026-09-27; probe |
| HD8  | The JavaScript runtime        | QuickJS compiled to WebAssembly; if it fails a need, H3 stops for the owner                                                                                             | owner, 2026-09-27        |
| HD9  | Program cells                 | outlive their turn as in Codex; calls between turns wait for the next turn; stopped with the session, the app or the daemon; never resumed after a restart              | owner, 2026-09-27        |
| HD10 | Background processes          | live past their turn; stopped with the session, the app or the daemon; lost at a crash, never restarted                                                                 | default, 2026-09-27      |
| HD11 | Helper limits                 | depth 1, four open helpers per session; `stop_agent` closes one                                                                                                         | owner, 2026-09-27        |
| HD12 | Tests                         | left alone until H8, which updates, fixes and extends them                                                                                                              | owner, 2026-09-27        |
| HD13 | Questions from the agent      | never expire; wait until answered, stopped, or the session is deleted                                                                                                   | default, 2026-09-27      |
| HD14 | The model for the checks      | Qwen3.5-35B-A3B Q4_K_M, 32,768 tokens, this PC's CUDA build, no utility model                                                                                           | owner, 2026-09-26        |
| HD15 | A question with nobody there  | in a session tree an app's backend started, `ask` answers at once that nobody can answer now                                                                            | default, 2026-09-27      |

## Backlog changes

No line is added. Deleted with H2: "One sandbox account per app on
Windows" and "The fence's network policy is one per machine".

# The session store

Status: **findings recorded 2026-08-31; nothing decided, nothing built.**

This document is evidence, not canon. It records what the current session
store does, where it stops working, and what shape the study recommends
instead. It amends nothing. [`13-extension-platform.md`](13-extension-platform.md),
[`10-inference-plane.md`](10-inference-plane.md) and every other numbered
decision stand exactly as written until a master plan absorbs this and dates
what it decides.

It exists because the backend harness is about to be reoriented, and that work
needs these numbers in front of it rather than behind it.

## The question

Does every plugin get its own store for the sessions that run under it?

The question arrived with a fair observation: the store on this machine is
small only because the app is barely used. Sixteen sessions, 41,296 bytes.
Ten plugins and a year of real use are a different problem.

## What was read

- **T3 Code** (`github.com/pingdotgg/t3code`, MIT), the whole server
  persistence and orchestration layer, its 32 migrations, and 2,916 commits of
  history. A real user database on this machine measures 638 MB.
- **VS Code** extension and chat storage on this machine.
- **Claude Code** transcripts on this machine.
- **Obsidian's** plugin model, as described in
  [`13-extension-platform.md`](13-extension-platform.md).
- Hearthscale's own `packages/harness`, `apps/desktop` and the numbered
  decisions.

Numbers below marked *measured* were produced on this machine. Numbers marked
*projected* are arithmetic from a measured unit cost, not from a measured
corpus. The distinction matters: no large Hearthscale corpus exists yet.

## Finding 1 — the host owns a session; the plugin is a column

Every comparable product keeps conversation state owned by the host and names
the extension in a field on it. None gives the extension its own transcript
store.

- **VS Code.** `workspaceStorage\<hash>\chatSessions\` is a *sibling* of
  `GitHub.copilot-chat\` and `ms-python.python\`. A third-party participant's
  chat lives in the host's transcript, tagged
  `"agent":{"extensionId":{"value":"stripe.vscode-stripe"}}`.
- **T3 Code.** Five agent drivers run over one `state.sqlite` with 15 tables
  and zero per-provider tables. The provider is one to three columns. Their
  own driver registry says a sixth driver is "add it to this array", with no
  migration.
- **Obsidian.** The vault's notes are the app's. The plugin owns `data.json`.
- **Copilot** then shards its *own* folder by the host's chat session id
  (`debug-logs\<sessionId>\`).

The principle underneath: a conversation must stay readable after its plugin
is disabled, uninstalled or renamed. If the plugin owns the file, removing the
plugin either destroys the user's history or orphans it, cross-plugin search
becomes a fan-out over N stores, and the sessions capability
([`13-extension-platform.md`](13-extension-platform.md) decision 4, one agent
continuing another's session) has no store to write into.

Canon already says this in two places, and the study found nothing that
contradicts either: sessions carry a harness id, and per-session plugin memory
works by the plugin sharding **its own** storage by session id — "No new store
needed".

**So the answer to the question is no.** One store for the device; `harness`
is an indexed column; a plugin owns only its own data folder and reaches
transcripts as a client of the session API.

## Finding 2 — the file store crosses its limit in weeks, not years

`GET /session` opens and parses every session file, returns every transcript,
and the shell refetches all of it after every finished turn.

*Measured:* one file open, read and parse costs **0.70 ms**.

| What breaks | At | At two sessions a day |
| --- | --- | --- |
| The list costs more than one frame (16 ms) | **23 sessions** | about 12 days |
| The list costs more than 100 ms | 143 sessions | about 10 weeks |
| `c.json` throws at V8's 536,870,888-character limit — HTTP 500, empty sidebar | 355 file-heavy sessions | about 6 months |
| The renderer holds 142 MB, rebuilt every turn | 730 agentic sessions | about a year |
| The sidebar DOM (a row is built for every session, open group or not) | about 5,000 sessions | about 7 years |
| Directory listing | never — 20,000 entries list in 19 ms | — |

All rows except the first two are *projected*.

The 512 MiB failure is the dangerous one, because it is silent and total: boot
retries, gives up, and shows no sessions at all.

A second cost adds no latency but a great deal of disk. The server rewrites
the whole session file on every completed tool call. *Measured:* 270
whole-file writes and 134 MB written to persist a 990 KB session — 136 times
too much, about 98 GB a year at agentic use.

## Finding 3 — the shape the study recommends

One device database: **`hearth.db`**, in the harness data root beside
`grants.json`. The `sessions/` folder is deleted, not migrated. Plugin data
stays where it already is, under `shared/plugins/<id>/data/`.

**No new dependency.** `node:sqlite` is present in the shipped binary and was
run against it: Electron 43.4.0, Node 24.18.1, SQLite 3.53.1, `STRICT` tables,
no experimental warning.

Two tables, two indexes.

```sql
-- A 2,000-byte message row cannot pair inside a 4096-byte leaf page, which
-- makes the file 2.06x the transcript bytes. 16384 gives 1.10x.
PRAGMA page_size = 16384;    -- before the first table
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE session (
  id TEXT PRIMARY KEY, harness TEXT NOT NULL, title TEXT NOT NULL,
  model TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  compaction_summary TEXT, compaction_tail_start INTEGER) STRICT;

CREATE INDEX session_by_harness ON session(harness, updated_at DESC);

-- A rowid table, never WITHOUT ROWID: that b-tree spills a 2,000-byte
-- payload to overflow and measures 2.275x the JSON bytes.
CREATE TABLE message (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL,
  tool_calls TEXT, tool_call_id TEXT) STRICT;

CREATE UNIQUE INDEX message_by_session ON message(session_id, ord);
```

`harness` is deliberately not a foreign key. A session outlives its plugin.

**The list path.** The sidebar runs one prepared statement against `session`
alone and never opens `message`. *Measured* against a 169 MB database holding
930 sessions and 93,000 messages: 0.679 ms for all 930 rows, 0.485 ms for the
730 rows of one harness, 0.091 ms to read one full 219 KB transcript. The list
payload falls from 7.18 MB to about 186 KB. The same list over files measures
156 ms at 200 sessions and 830 ms at 730.

Write amplification falls with it. *Measured* on a 30-turn agentic session:
425,984 bytes written to the database against 56,385,090 bytes to the JSON
store — 1.15x instead of 152x.

**The API.** Six routes and the stream. One breaks on purpose.

- `GET /session[?harness=<id>]` returns summaries, newest first. **Breaking:
  no transcripts.** The filter is served by `session_by_harness`.
- `GET /session/:id` returns the full session. It exists today and has no
  caller; it gets its first one.
- `POST /session/:id/message` keeps its 202, and adds **409** when the
  session's harness is not installed.
- `POST /session`, `POST /session/:id/abort`, `DELETE /session/:id` and
  `GET /event` are unchanged from outside.

**What a plugin reaches.** Its own `data/` folder, and the session API as a
client. Nothing hands a plugin a database handle, a file path or a table name.
Finding 5 explains why that is not yet a boundary.

**Lifecycle.**

- *Plugin disabled.* Rows stay. The session lists, opens and deletes normally.
  `POST message` returns 409.
- *Plugin uninstalled.* There is no uninstall code path today and no watcher;
  the plugin host scans once at start. Uninstall is therefore disable by
  folder deletion, and after a restart the sessions appear in a group marked
  unavailable. The user deletes them through the route that already exists.
  A bulk `DELETE /session?harness=<id>` is one statement on the same index
  whenever settings grows the button.
- *Harness id changed.* A rename is a new plugin, and the old sessions group
  as unavailable. No rejoin and no migration — that is ground rule 3 said out
  loud.
- *Session deleted.* One cascade, plus a sweep of the pictures it produced.
- *Duplicate harness id.* Rejected at load. See open question 4.

## Finding 4 — defects found on the way, independent of the store

These are live in the code today. None of them is a storage question, and all
of them were confirmed by running or reading the real thing.

1. **A capability escalation on disable.** `harnessFor` in
   `packages/harness/src/server.ts` ends `?? harnesses[0]`. A session whose
   plugin is disabled silently resumes under the chat harness, which carries
   `read`, `write`, `bash` and `create_image`, with no mark in the transcript.
   A zero-tool plugin session gains shell access because the user disabled a
   plugin.
2. **Path traversal on `:id`.** Probed directly against this repo's hono
   4.13.2: `GET /session/..%2F..%2Fgrants` decodes the parameter to
   `../../grants`, and the store joins it into a path. That reads, and through
   `DELETE /session/:id` removes, any `.json` file on the machine. The bearer
   token is the only gate, and every plugin holds it.
3. **Three uncapped paths into a 16,384-token context.** MCP results are
   joined whole with no cap. `read` cannot apply its byte cap to an over-long
   first line, because the guard requires progress before the check, so a
   single-line file returns whole — 100 times the declared 50 KB cap. `bash`
   returns *no content at all* for the same input, because the tail clipper
   moves its start index past the only line. Plugin tools declare no size
   contract.
4. **Pictures outlive their session.** *Measured:* 2 PNGs, 1,128,669 bytes, 27
   times the transcript bytes on this machine, and one already an orphan. At
   five pictures a day this leaks about 1.03 GB a year.
5. **The runtime discards its own conversion cache.** The chat view builds
   `convertMessage` inline, so its identity changes on every render and
   assistant-ui throws the whole per-message cache away. The comment beside it
   claims the opposite.

## Finding 5 — what no storage layout fixes

A `harness` column and a per-plugin `data/` folder both look like isolation.
Neither is. There is no trust boundary between plugins today.

- One bearer token covers the whole server. Of 19 routes, none carries a
  caller identity.
- The plugin API hands each plugin the shell's own client with a free path and
  a free method. Plugin renderer code runs in the shell's realm, so it can
  read the raw token off `window.hearthscale` even if that client were scoped.
- `GET /fs/read` reads any path on the machine, up to 262,144 bytes. Every
  session file on this machine fits inside that with room to spare.
- `GET /event` broadcasts every event of every session to every listener, so
  confidentiality leaks live, not only at rest.
- The harness half needs no token at all. It is a plain `require` into the
  Electron main process with full `node:fs`.
- Worst: any token holder can answer **another** harness's parked consent card
  and attach a folder to that answer, which writes a durable write grant.
  [`08-product-vision.md`](08-product-vision.md) makes the consent card the
  containment. One shared token voids it.

Canon never promised a sandbox — [`13-extension-platform.md`](13-extension-platform.md)
says "No plugin sandbox in v1" — so the build is not behind the plan. The
consent model is. No storage layout touches it, and the enable card never
tells the user that a plugin reads every conversation.

## The trigger, as a rule

Stated so it is not re-argued from taste:

> **SQLite is right when the UI needs a cross-session list that cannot be
> produced by opening every session file inside one frame.**

One file open, read and parse costs 0.70 ms. One frame is 16 ms. So the file
store crosses at 16 / 0.70 = **23 sessions**. This machine holds 16.

Two honest qualifications. Remove the refresh after every turn and the list is
paid once at boot instead, which moves the trigger to about 1,400 sessions for
a one-second boot — still inside this trial, so the answer arrives later
rather than changing. And the counter-condition: files stay right for as long
as no surface needs a list keyed by owner. The sidebar needs one on the first
screen, so that condition is already false.

The trigger for a *plugin-owned* store is different, has not fired, and
probably never will: it fires only when a plugin must hold transcripts the
host cannot read.

## What T3 Code does, and what not to copy

T3 solved a real version of this problem and the study read the whole of it.
Their thread wire is about 13 KiB against a CI budget that fails the build
above 15,500 bytes. The public claim of "hundreds of megabytes down to under
40 KB" does not appear anywhere in their repository; "hundreds of megabytes"
was their **server heap**, not the wire, and the reduction was nine changes by
six authors over three weeks, not one commit.

Worth taking:

- A list schema that structurally cannot carry a body.
- Bounding a payload once, at ingestion, rather than on the way out. They
  shipped the read-side projection first and then concluded that one invariant
  at write time was the better shape.
- Denormalised list counters, so a sidebar row needs no join.

Worth refusing:

- **Event sourcing.** It is the cause of their 638 MB, not the cure: the
  projection table duplicates every event payload, deletes are soft, and no
  VACUUM runs on the product path.
- Keyset turn pagination, bounded hydration caps, superseded-row dropping and
  cursor resume. All answer a scale four orders of magnitude above ours.
- Transport compression while the only transport is loopback. It becomes
  relevant when the session API is wrapped for iroh.
- Their CI byte ratchet, which this branch cannot have.

## Open questions for the master plan

1. **Does ground rule 3 get a written exception for the schema?** The
   recommendation is an idempotent, additive schema, so a new column never
   deletes history. That is a real relaxation of "no migration code". Refusing
   it means adding search later costs the user's history, and the last safe
   moment to decide is the first install by someone outside the project.
2. **Is cross-plugin session reading wanted?** The sessions capability
   deliberately lets an agent spawn and continue *other* sessions. Any scoping
   rule must say whether "other" means other sessions of the same plugin, or
   any session at all. This decides whether per-plugin tokens exist.
3. **Does the enable card disclose "reads every conversation"?** It is one
   line, and it makes an unconditional capability visible.
4. **One harness per plugin, or namespaced ids?** The proposal is that a
   harness id must be the plugin id or start with `<pluginId>/`, which allows
   more than one harness per plugin and makes collisions unrepresentable. The
   simpler alternative forbids multi-harness plugins.
5. **Does a session outlive its plugin forever?** The proposal is yes:
   read-only, marked unavailable, deletable one at a time. The alternative
   offers deletion of the whole group at uninstall. This is a product choice
   between the user's history and a clean disk.
6. **Does the plugin's promised "small JSON store" stay JSON?** Sessions
   moving to SQLite does not oblige plugin data to follow. Two storage shapes
   are acceptable, but as a decision rather than an accident.

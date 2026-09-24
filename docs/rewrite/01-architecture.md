# Architecture

## 1. Process model

| Process            | Count                            | Owns                                                                                                                                                                                                                                                     | Started by                                                                                                 |
| ------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **`hearthp`**      | 1 per data root                  | The loopback listener, principals and grants, the session log, the loop, core tools, consent, environments, the app supervisor, the connector supervisor, the catalogue, models and jobs, the market, the static server for app UI and the design system | The desktop as a child process when no daemon answers the discovery file; a terminal (`hearthscale serve`) |
| **App host**       | 0..1 per running app             | One app's backend inside its environment                                                                                                                                                                                                                 | `hearthp`, lazily, on first need                                                                           |
| **Connector host** | 0..1 per enabled stdio connector | One MCP server inside its own environment                                                                                                                                                                                                                | `hearthp`                                                                                                  |
| **Sandboxed run**  | transient                        | One command from the `bash` tool or `exec.run`                                                                                                                                                                                                           | The environment provider                                                                                   |
| **iroh worker**    | 1                                | The QUIC endpoint on its own thread, dial mode only until remote surfaces ship                                                                                                                                                                           | `hearthp`                                                                                                  |
| **`hearthd`**      | 1, possibly on another machine   | Engines, models, plans, jobs                                                                                                                                                                                                                             | Out of scope, reached over the inference contract                                                          |
| **Desktop**        | 0..n                             | Windows, realms, the chat, cards, panels, the executor of surface commands (a tab an app's tool drives)                                                                                                                                                  | The person                                                                                                 |

The desktop is a client. It never hosts the platform in-process. In
development `pnpm --filter @hearthscale/desktop dev` starts `hearthp` from
the workspace as a child, exactly as the packaged client does from
`resources/hearthp`, and attaches through the discovery file. `hearthp` under
the desktop runs on the Electron binary with `ELECTRON_RUN_AS_NODE=1` (P20).

`hearthp` outlives windows. It exits on `hearthscale stop`, on the desktop's
quit when the desktop started it and no other surface is attached, or on a
signal; every exit drains running turns with the two-phase close carried over
from today (`boot.ts:489-515`, inventory).

## 2. Packages

```
apps/
  hearthp/          The daemon and the `hearthscale` CLI: one bundle, one entry,
                    `serve` runs the daemon and every other command is a client of it
                    except `sandbox`, `fsck`, `logs`, `pack` and `publish`, which run alone.
    src/
      main.ts       Command parsing.
      boot/         Data root, lock, discovery file, secret store, local log, close.
      authority/    Principals, scopes, tokens, grants, levels, the authority log.
      identity/     The iroh worker and dialer, the account link. (Listener and
                    pairing: slice 9, after the merge.)
      env/          Environment provider interface, the `process` provider, mounts,
                    the per-app network proxy and socket relay, sandboxed runs.
      apps/         Catalogue of installed apps, scan, consent facts, review,
                    supervisor, host RPC, the host runtime served to backends.
      capabilities/ The capability index (installed and Marketplace), find, call,
                    install suggestions, views.
      models/       Provider registry, cards per kind, `complete`, jobs, the
                    hearthd, Ollama, LM Studio and OpenAI-compatible adapters.
      surface/      Surface commands: an app's tool body drives a tab on the
                    session's executor surface through a fixed command set.
      session/      Log store, index, sequence, state, turn runtime, prompt
                    composition, compaction, budgets, child sessions, assets, skills.
      tools/        Core tools: read, write, edit, find, grep, bash, generate, delegate,
                    tool_search, tool_describe, tool_call.
      consent/      The broker, the ladder, asks, the judge, the reviewer.
      connectors/   MCP supervisor, OAuth relay, pins, per-app grants.
      market/       Registry fetch, install of packages and connectors, updates.
      projects/     Project records and folders.
      readers/      Format claims and promotion.
      surfaces/     The HTTP API (one router per area), the event stream, realm,
                    and view documents, the fs, vcs and terminal routes.
    host/           app-host.cjs and iroh-endpoint.cjs: plain
                    CommonJS entries that run outside the bundle.
packages/
  contract/         Unchanged hearthd half. Rewritten platform half:
                    manifest.ts, session.ts, events.ts, channel.ts, bridge.ts, market.ts.
  app/              @hearthscale/app: the types a backend and a realm import,
                    app.schema.json generated from the parser.
  client/           @hearthscale/client: a typed client of the session API for
                    the desktop, the CLI and any surface. Replaces api.ts.
  ui/               Gains <Chat> (transcript plus composer), the card components
                    the shell draws, and the view frame.
```

There is no `bundled/` folder and no app id in code (D9). Browser and
Schedules become Marketplace packages in their own repositories like Ash;
`apps/hearthp/data/` holds only the registry seed.

`packages/agent` and `packages/app-sdk` are deleted; their content lives in
`apps/hearthp/src/session`, `apps/hearthp/src/tools` and `packages/app`. There is
no platform library package: its only consumer was the desktop's in-process
start, which the headless daemon replaces. The desktop imports `@hearthscale/client`,
`@hearthscale/contract`, `@napi-rs/keyring` (to read the bootstrap token) and
nothing else from the platform.

## 3. Layers

Each layer depends only on the ones below it. The slices in
`07-order-of-work.md` do not build the layers bottom-up; they build the
smallest working product first and add a layer the moment something needs it.

| Layer                             | Modules                                                               | Contents                                                                                                                                                                                                                                                            |
| --------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **L0 Inference plane**            | `hearthd` (finished)                                                  | OpenAI-shaped completion routes, render jobs, audio routes, plans, engines.                                                                                                                                                                                         |
| **L1 Authority**                  | `boot`, `authority`, `identity`                                       | The headless process, principals with scopes, the call context with origin and caller chain, grants, levels, the authority log.                                                                                                                                     |
| **L2 Environments and resources** | `env`, `session/assets`, `session/roots`                              | Environments and what they enforce, roots as mounts, the per-app network policy and socket relay, content-addressed assets, secrets.                                                                                                                                |
| **L3 Model API**                  | `models`                                                              | `complete` on the app's card, streaming and cancellable, per app principal; `jobs.*` for every non-text kind.                                                                                                                                                       |
| **L4 Session runtime**            | `session`, `tools`, `consent`, `connectors`, `projects`, `readers`    | Agent definitions from the manifest, sessions as a state machine, the typed log with sequence resume, `requires_action`, interrupt and steer, child sessions and sessions one app starts in another, compaction, skills, budgets, the reviewer on the utility card. |
| **L5 Catalogue and bus**          | `capabilities`, `market`, `apps`                                      | The capability index, the `tool_search`, `tool_describe` and `tool_call` bridge, routed calls with the caller chain, install suggestions, structured results, views.                                                                                                |
| **L6 Surfaces**                   | `surfaces`, `surface`, desktop, CLI, `packages/client`, `packages/ui` | The API and event stream, `<Chat>`, the desktop shell, later remote surfaces and the system-input helper.                                                                                                                                                           |

## 4. Principals and authority

### 4.1 Principals and tokens

Every call into the core carries a principal. The principal comes from the
channel, never from a request body:

| Channel                                                                                   | Principal                                                      | Scope     |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------- |
| Loopback HTTP with an attachment token                                                    | `surface:<id>` (one id per window or CLI attachment)           | `surface` |
| Loopback HTTP with a realm token for app X                                                | `app:X`, origin `realm`                                        | `realm`   |
| Loopback HTTP with a view token for app X hosted by app H                                 | `view:H/X`                                                     | `view`    |
| The app host's fork channel                                                               | `app:X`                                                        | `app`     |
| In-process work for an app (a child session, a session another app started, the reviewer) | `app:X` with the origin that started it                        | `app`     |
| The iroh listener (slice 9), with an attachment token bound to the paired peer            | `surface:<id>` (one id per attachment, with its peer recorded) | `surface` |

`core` is never the principal of a tool call, a capability call or a grant
**(critique)**; it appears only as the author of entries the core writes.

The bootstrap token lives in the keychain under
`hearthscale-platform (<dataRoot>)`; app secrets use
`hearthscale-apps (<dataRoot>)`. After the `/hello` proof, `POST /surfaces`
exchanges the bootstrap token for a core-minted `surface:<id>` and its
attachment token, one per desktop window and one per CLI command. Ordinary
routes accept only attachment tokens. A remote attachment (slice 9) makes
the same exchange proving its paired peer; every attachment has the same
`surface` authority.

An attachment is live while its event stream is open, and for a grace of
10 s after the stream closes, so a dropped connection or the daemon's own
`resync` close reopens with the same token and keeps its id. After the
grace, `DELETE /surfaces/:id` or a daemon restart, the attachment has ended,
the authority log records `surface.detached`, and its token answers
`unauthorized`. Tokens live in memory for one boot. A new window or a new
boot gets a new id (`02-contract.md`, section 4, says how a client registers
again).

`POST /tokens` mints a realm or view token bound to the calling attachment
and to the guest's `webContents` id, held by the desktop's main process and
the daemon and never placed in an app document. The attachment ending,
unpairing, and the app's disable or removal revoke the tokens it holds.

What the bootstrap token means on the host machine: any process of the
person's OS user that can read it holds the person's authority. The plan does not pretend otherwise. Two things keep that
boundary honest: the fence probe proves that a fenced run cannot read the
keychain or reach the daemon's port before the fence is reported as enforced,
and where no fence is enforced the judge and the reviewer refuse any command
that reads the keychain, calls the daemon's port or runs `hearthscale`
(`too_destructive`). At Full access on a machine with no enforced fence
neither barrier exists: the model then holds the person's own authority,
which is what the level control says in words ("Runs everything without
asking"), and Settings shows the fence as absent beside it. Full access
stays available on such a machine (O12).

### 4.2 Scopes and where authority is created

A route declares the scopes that may call it. The invariant, in one sentence:
**authority is created on the machine that hosts the platform, by the person;
the wire, a realm, a view and an app can narrow, refuse, revoke and answer,
never widen.** Concretely:

- Every write that creates or widens durable reach is a surface act: adding
  a grant, setting a level, enabling, dev-linking, installing or removing an
  app, attaching, installing or signing in a connector, creating or editing
  a skill, a prompt layer or a provider, attaching a root to a
  session, raising a budget, opening a terminal, minting a token, promoting a
  reader, linking the account, shutting down. An app, a realm or a view
  never makes one; a realm may only narrow its own app (disable, revoke,
  delete, lower a budget, abort).
- **Every paired surface is the person.** Pairing is a gesture on the host
  machine and is the only act that creates a surface's authority; from then
  on the surface's calls and answers carry the person's full authority
  wherever the daemon runs, and unpairing on the host machine revokes
  everything the peer held (O5, O7). A yes from a surface mints what the
  card offered. An answer never names a subject: the card carries the
  options the core computed, and the answer picks one.
- An app principal may never call any surface route. A realm may create and
  drive its own app's sessions, read its own app's assets and grants, call
  its own backend, call models and jobs on its own app's cards, and call
  another app's capability with its own app as the caller. A view may call
  only the supported MCP Apps bridge methods, including `tools/call` and
  `resources/read`; it has no realm or session API.
- A capability call started by a surface (not by an agent) has the chain
  `[surface, provider]` and runs at the provider's level.

### 4.3 The call context

Every tool call, capability call, session write and job carries a
`CallContext`:

```
{ principal, origin: 'user' | 'steer' | 'agent' | 'app' | 'realm' | 'view',
  chain: PrincipalRef[],        // outermost first, at most three deep
  session?, turn?, call?, authoritySession? }
```

Origin rules:

- A message posted with an attachment token is `user`; a queued message during a
  turn is `steer`. Both are the person's words. Only `user` and `steer`
  entries count as authorisation for the reviewer.
- A message posted with a realm token is `realm`, never `user`, unless the
  desktop's main process attests that the post followed a user activation
  inside that realm (`navigator.userActivation` checked in the preload,
  forwarded over IPC); then it is `user`. A view never posts messages; its
  `ui/message` lands in the composer.
- Text an app posts through the channel is `app`, including the first
  message of a session that one app starts in another (Schedules starting
  an Ash conversation). It reaches the model as a user-role message whose
  text is fenced as app content and is not authorisation; a card such a
  session raises parks it in `requires_action` until a surface answers.
- Every nested call adds the provider to the chain. Each hop needs its own
  grant from the previous principal. The level in force is the strictest over
  the chain. The subject of a session write is always the principal that
  makes the call, never the outermost caller.

A card shows the chain in words: "Ash → Mail: send".

The core sets a child's `authoritySession` to the root session and records
`spawnedBy` with `parentLeaf`. The reviewer reads the original `user`/`steer`
entries on that branch and applicable later ancestor steers, even after
compaction or a branch change. The child's model receives only its task and
optional context. App/agent text never becomes authorisation; callers cannot
set these links. A top-level `sessions.create` has its own authority scope.

### 4.4 Grants

`Grant = { principal, right, subject, label, createdAt, pin?, session? }`.
A grant with `session` belongs to that session's delegation tree: existing
and future descendants may use it during delegated work, and it ends when
that scope is deleted or explicitly revoked. Rights are a closed union:

`fs.read`, `fs.write`, `net.host`, `origin`, `connector`, `capability`
(subject `app:<id>/<name>`), `sessions.spawn` (a child session in another
app), `sessions.create` (a top-level conversation in another app, subject
`app:<id>`; what Schedules holds on Ash), `terminal`, `panel.place`,
`reader`. A `sessions.create` grant is minted by the enable card of an app
whose manifest lists `sessions.create` in `uses`: the card says "may start
conversations in your other apps", the grant's subject is `*` (every app
with an agent, now or later), and Settings lets the person narrow it to
named apps. No manifest names a target, and the grant is never raised
inside a turn (D12).

An `fs.write` grant implies `fs.read`. Grants belong to one principal and are
compared by principal, right and subject. A `capability` or `connector` grant
carries a `pin`, the hash of the tool's name, description, schemas and flags;
a change leaves the grant pending until a person confirms it, as connector
pins do today. Holding a grant with a matching pin silences the Supervised
card for that tool. What mints the grant differs by tool: for a
non-mutating, non-outbound capability the first surface yes mints it; for a
**mutating or outbound** capability only the card's "always" option mints
it, so by default Supervised asks per call (O10); for a connector the first
surface yes mints the per-app grant over the pinned tool set, because the
person installed and attached that server (carried over). A grant is minted
only by a surface call or by a surface yes on a card; Auto and Full access
never mint (carried over, `apps.ts:1972-1998`).

Children share permission scope by reference: grants and revocations apply
to every descendant on its next check. Declared tools, environment limits
and the strictest app level still apply. A cross-app `sessions.spawn` card
names the target and shared reach; that reach covers only delegated work,
not the target's other sessions, secrets, private tools or app-data: an
inherited grant applies to the core tools and bus hops the core runs under
the child's call context and never becomes a mount in the target app's
host. A grant with `session` is held by the root session's principal and
matched for every descendant by right, subject and pin.

Child cards appear in the root conversation with the child and chain named.
Once covers one call; session covers the tree; always retains the principal,
subject and pin shown. A matching shared grant closes redundant child cards
before resuming their calls. It never suppresses Auto review.

A file grant whose subject contains or equals the data root, a deny-read
path, or a path that resolves through a link or junction outside itself is
refused with the reason. Removing an app drops its grants, secrets and
tokens; its data folder is a leftover the person removes. A dev-link cannot
use the id of an installed app.

The authority log gains a reader, `GET /authority?after=` and
`hearthscale authority`, because a write-only log answers nothing.

### 4.5 Levels

`manual` (Supervised), `auto` (Auto), `skip` (Full access), global with a
per-app override, as today. Auto and Full access never raise a card. The
ladder and the table of every ask kind at every level are in `03-hearthp.md`,
"Consent". Nothing an app declares lowers scrutiny: `mutating` and
`outbound` are enforced for the duration of the call (a tool declared
`outbound: false` cannot use `net.*` while it runs; a tool declared
`mutating: false` cannot write a mount or run `exec`), and silence for a
non-mutating, non-outbound tool applies only when the environment reports
those enforcements **(critique)**.

## 5. Environments

An environment is where an app's code runs. Every call site goes through one
provider interface:

```
interface EnvironmentProvider {
  kind: 'process' | 'vm'
  enforces(): { files: boolean, network: boolean, listen: boolean, children: boolean, reason?: string }
  start(app, spec): Promise<Environment>        // spec: mounts, network allowlist, lifetime
  stop(env, reason): Promise<void>
  run(env, argv, opts): SandboxedRun            // streamed stdio, wall, abort
  channel(env): JsonChannel                     // the app channel
}
```

The daemon computes `enforces()` per kind once per boot and shows it on
`/hello`, in Settings and on every app's card. **An app is available only if
every enforcement its manifest relies on is reported true**: a manifest with
a non-empty `network` list needs `network`; a backend at all needs `files`
and `children`; a `service` lifetime adds nothing of its own. Nothing in this
rewrite needs `listen`, and no provider reports it true until ports ship. Otherwise
the app is unavailable with the reason, its backend does not start, and a
transcript-only app keeps chatting. There is no "not enforced" running state
(D5).

The `process` provider forks `host/app-host.cjs` under Node's permission
model for files with one `--allow-fs-read` per mount and `--allow-fs-write`
for the app-data root and every read-write mount, no child-process, addon or
worker flags, wrapped by the sandbox fence (bubblewrap, seatbelt, or the
Windows sandbox account when the probe shows the Node binary is reachable from
it). The fence, not Node, is what makes `network` and `children` true. The
flags of a tool call are enforced where the core can see the call: `net.*`,
`exec.run` and session writes are refused inside a body whose declaration
lacks the flag; a direct write to a read-write mount inside a `process` host
cannot be stopped per call, so at Supervised an app's own non-mutating tool
runs silently only while the app holds no read-write mount beyond its
app-data root (`03-hearthp.md`, the consent table). All outbound traffic from
a backend goes through the core: HTTP through
`net.fetch`, TCP and TLS through `net.connect` handles, both checked against
the manifest's `network` list and executed by the core's per-app relay. Child
processes exist only through `exec.run`, a sandboxed run that refuses when
`children` is not enforced. Native addons do not load. A grant that becomes a
new mount restarts the host, because Node's flags are fixed at fork; the app
is told through `dispose` with the reason `mounts.changed`. A revoke stops the
host at once.

The `vm` provider is not built. Its seams exist from the slice that first
needs each:

1. The environment kind in the manifest, the catalogue and the store listing.
2. The provider interface above, with exactly these operations.
3. Handles instead of host paths on a JSON-only channel.
4. Grants as mounts, refused where they would reach the data root.
5. Per-app network policy from the manifest, enforced by the core.
6. Model calls and secrets never inside the app.
7. Outputs as assets, large files by import and export.
8. The supervisor's lifecycle written once: lazy start, warm keep, idle
   eviction, crash quarantine, service lifetime.
9. Enforcement as a reported fact.

## 6. The event log and the stream

A session's log is an append-only JSONL file; each line is an `Entry` with a
global `seq`, an `id`, an `at`, a `type` in the form `{domain}.{action}`, and
a `parent` for tree entries. The SSE stream `/events?after=<seq>` replays from
the index and then follows the bus; transient frames (`text.delta`,
`run.output`, `job.progress`) never enter the log. `resync` closes the stream
when the cursor is ahead of the writer or the queue overflowed, exactly as
today (`server.ts:2275-2344`, inventory), and the client then re-reads state.
A client that opens the stream first reads `hello.seq` and passes it as
`after`, which closes the lost-events gap at boot **(critique)**. A realm's
stream is filtered to its app; the desktop's main process holds one stream
per window with `after` and the resync rule.

The session's status and its `stopReason` are derived from the log, never
stored beside it: `idle`, `running`, `requires_action`, `terminated`.
Turn, call and ask state is durable and notifications are delivery hints;
the executor binding of a session lives in memory. Dispatch is fsynced
before execution. A dispatched action whose executor is gone settles with
an unknown outcome and is never replayed. Recovery is specified in
`02-contract.md`, section 2.

## 7. Protocol shapes

Three transports, one vocabulary:

| Who                 | Transport                                                                                                                 | Shape                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Surfaces and realms | HTTP + SSE on loopback                                                                                                    | Resources, JSON bodies, `Bearer` token, SSE `data:` frames, one error shape `{ error, message }` |
| Apps                | The fork IPC channel today, vsock later                                                                                   | `{hs:'req', id, method, params}` / `{hs:'res', id, ok, value                                     | error}`both ways, plus`{hs:'event', name, data}` from core to app; every value JSON, every file a handle, every large blob an asset id |
| Views               | `postMessage` through a shell-owned MCP Apps host and sandboxed iframe; each view instance is bound to its owning surface | Official MCP Apps JSON-RPC and SDK (`02-contract.md`, section 6)                                 |

Rule D holds: data, not code, crosses every seam. No stream object, no
callback, no host path. Rule N holds: every contributed id is namespaced by
app id on the wire (`app:<id>/<name>`); `_` is forbidden in app ids and
connector ids, so the model-visible `<id>_<name>` splits at the first `_`
and a tool may keep `_` in its own name.

## 8. On disk

`<data>/` for the platform data root, per OS as today (`paths.ts`, inventory):

```
hearthp.json           discovery: { pid, port, instanceId, api }
hearthp.lock           the exclusive SQLite lock
format.json            { api: 2 }; an empty folder is initialised, a folder with
                       files and no matching format.json is refused with the reason
authority.jsonl        the authority log
grants.json  levels.json  projects.json
apps.json              consent state per app
apps/<id>/             installed packages
app-data/<id>/         the app's writable root (store.json, its own files)
roots/<app>/<scope>/   core-created roots: memory per project or user-wide
sessions/<uuidv7>/     session.jsonl
assets/<sha256[0:2]>/<sha256>   content-addressed asset bytes
assets.db              authoritative asset metadata and ownership references, shared by all apps
index.db  seq          the derived index and the sequence
providers.json  connectors.json  connector-grants.json  market.json
connectors/<id>/       a stdio connector's own folder
skills/  prompt/       the person's skills and prompt layers
logs/YYYY-MM/YYYY-MM-DD.log
```

`~/Hearthscale/<App name>/` stays the workspace of an app with projects. The
vision cache, per-session key-value stores and per-session `files/` folders
do not exist: descriptions are assets attached to the image entry, session
memory is a root, session files are assets.

`assets.db` is authoritative and shared by every app and window; `index.db`
is the one database that is rebuilt. The two tables of `assets.db` hold
metadata and references, never file bytes (`02-contract.md`, "Assets").

On a headless Linux with no Secret Service the daemon refuses to start and
names the reason; there is no plaintext token file.

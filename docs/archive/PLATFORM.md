# The Hearthscale platform: the backend plan

Status: **decided 2026-09-01.** This is the one plan for the backend — the
headless daemon `hearthp` that hosts apps, runs the agent loop, keeps every
conversation, and serves every client. It replaces every earlier plan under
`docs/mvp/` (`00` to `16`, `REMAINING.md`, `SHORTCUTS.md`, `protocol.md`) and
the documents `ARCHITECTURE.md`, `DEPLOY.md`, `PRODUCT.md`, `BRAND.md`,
`DESIGN.md` and `NAMING.md`, all deleted on the same day together with the web
app (`apps/webapp`) and the phone scaffold (`apps/mobile`). Deleting a document
does not mean the product decided against what it held: what still applies is
written here, dated; what was reversed is listed in §17, so nobody reads a
deletion as an accident. Everything deleted is recoverable from git history,
and none of it returns in place.

**Scope.** The backend only. `hearthp` takes the inference contract on one
side (`packages/contract`, spoken to `hearthd`) and the session API on the
other (spoken to the desktop client and to app UIs). The desktop client and the
inference client are separate projects with their own plans; this document
names the minimal client wiring each slice needs and nothing more.

**Provenance.** Decisions here date from three places: the architecture
decided 2026-08-08 (inference and action are separate concerns), the product
vision decided 2026-08-15 (local AI for people who know nothing about AI, iroh
as the transport, silent reads and consented mutations), and the platform
reorientation decided 2026-09-01 (this document: headless daemon, apps, one
kind of surface). Where a date matters it is given inline.

---

## 1. What Hearthscale is

Hearthscale is **local AI for people who know nothing about AI.** They do not
pick models, quantizations or context sizes; they install one app and it works.
The promise is **the best experience your own hardware can give, fully
private, offline wherever the task allows** — not frontier-benchmark parity.

Around one chat sits a platform: **apps**. An app is a separate program inside
Hearthscale — its own folder, its own sessions, its own tools, memory, skills,
panels and, if it wants, its own sandbox — bound to the others only by the
core runtime and the design system. The shipped chat is the first app. The
platform is what a third party builds on later; it is designed for from the
first line and shipped to strangers much later.

**Three programs, two downloads, and a headless install.**

| Program              | Binary           | Owns                                                                                                 |
| -------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| The desktop client   | the Electron app | windows, chrome, app UI realms, OS bridges, the in-app browser surface                               |
| The platform daemon  | `hearthp`        | Identity and pairing, the session log, the loop, apps, connectors, consent, sandbox, the session API |
| The inference daemon | `hearthd`        | Models, engines, downloads, residency; the inference contract over loopback and iroh                 |

The **desktop app** download is the client plus `hearthp`. The **server app**
download is `hearthd` plus its own dashboard UI (its own process, its own tray
icon). The default download bundles both, presented as one app: 99% of people
never learn that three programs exist. An icon in the desktop's top row, beside
help, opens the server app's dashboard. The **headless platform** is `hearthp`
and the `hearthscale` CLI alone, for a machine with no screen. Any of the three
programs may run on a different machine from the others; every hop is loopback
on one machine and iroh between machines, and the programs do not know the
difference.

**Product statements every default is measured against.**

- Privacy and safety are part of the moat, not polish added after capability.
- Lending a GPU never lends a shell: arbitrary command execution on a compute
  provider is not a product goal.
- The first useful things a user does: ask a model something it did not know
  and get an answer with its sources, once a search connector is bound (§8);
  talk to it; generate images; let a local agent work with files, mail, Slack,
  documents and spreadsheets on the computer whose user is present to govern
  it.
- **The offline guarantee.** Same-machine discovery uses a well-known local
  port or a file, never the directory service; no online sign-in is required
  for local use; linking an account is optional and "api unreachable" is the
  normal unlinked state.
- **Nothing leaves the machine unless the user made it so.** No telemetry,
  ever. We host nothing on the hot path; the two things we host — the device
  directory and the hash-pinned OAuth client document (§8) — carry no
  conversation, no file and no key.
- **What a remote inference host learns.** When tools run on the platform
  machine and inference runs elsewhere, the inference host sees the contents of
  every file the agent read, because the tool loop sends them. Same owner: no
  question. One company boundary: acceptable by policy, stated in product copy.
  An app-declared cloud provider: opt-in, marked in the model list and on every
  turn. Across people: unsolved, in `SOMEDAY.md`, and no copy describes it.
- No credential import from other AI apps: reading another product's on-disk
  tokens is a terms violation, breaks without notice and looks like malware.
- The core product is free: the client, the platform, the chat app, the
  curated models. Enterprise is a paid edition. Paid apps are the business.
  Every number is open. **Internal — do not communicate publicly**, like the
  store and the platform ambition, until the SDK is published on purpose.
- Single-user by construction: one person, one data root, one writer. A
  multi-user edition is a redesign, not a feature (`SOMEDAY.md`).

---

## 2. Invariants and rules

These survive any redesign. A plan that conflicts with one of them changes.

1. **Inference and action are separate concerns.** Where a model runs is a
   capacity question; what a model may do is an authority question. Providing
   compute never grants control. A model's tool-call output is output format,
   never authority; `hearthd` never executes a tool.
2. **Silent reads, consented mutations.** A tool that changes nothing on the
   machine and sends nothing off it runs silently. Every mutation and every
   outbound action asks, unless a durable grant the user created covers it or
   the user has set the skip (§4.4).
3. **Pairing is the only act that creates authority, and it happens on the
   platform machine.** A paired surface has full authority — a remote desktop
   and a local desktop are the same kind of thing. No wire message pairs a
   surface; nothing a surface says widens what pairing gave it.
4. **Every call carries a principal.** A surface, an app, or the core. The
   core knows the principal from the channel — the fork IPC channel for an
   app, the keychain token for the local desktop, the peer key for an iroh
   connection — never from a token the caller could copy.
5. **The log is the record and the stream.** Every durable fact is one
   numbered entry in a per-session append-only log; the event stream replays
   it. Nothing rewrites history.
6. **Data, not code, crosses a seam.** Between the core and an app host, and
   between the daemon and a client, every method is asynchronous, every value
   is JSON, handles are ids, and no callable travels.
7. **Apps are believed; connectors are not.** An app's manifest is a consented
   fact (the user saw it on the enable card, and a changed manifest asks
   again). A third-party MCP server's claims about itself are hints.
8. **Every contributed id is namespaced by app id.** Panels, part kinds, ask
   kinds, commands, events, tools, schedules and format claims: bare in the
   manifest and in the app's own code, `app:<id>/<name>` in the catalog, the
   log and the wire.
9. **Contracts are versioned and break loudly.** One integer major on the
   session API and on the inference contract. A peer on another major is told
   so and fails visibly. Required fields are never added to an existing
   message; a new fact is a new optional field or a new message.
10. **No backwards compatibility, no graceful fallbacks, no migration code.**
    Superseded designs are deleted and replaced. Ordinary error handling is
    not a fallback; keeping a dead design alive beside its replacement is.
11. **The simplest implementation that fully meets the requirement.** Grow in
    layers, each usable alone. No speculative abstraction.
12. **No programmatic tests.** Verification is by hand, on the real machine,
    through the real UI, plus the tools a person runs (`hearthscale fsck`, the
    release script of §13).
13. **Every UI element comes from `packages/ui`** — a cross-project invariant
    the frontend plan carries too. The backend keeps it by serving one
    design-system build into every app realm. Four consumers render outside
    the Electron client: the installer, the api-served approval page, the
    server app's dashboard and `apps/landing`.
14. **The iroh listener waits for a threat model.** `hearthp` binds no iroh
    listener before Slice 6, and none before a written threat model for a
    full-authority remote surface exists. That is a rule, not a schedule item.

The **noun budget is eleven**: App, Session, Entry, Tool, Ask, Grant,
Principal, Connector, Event, Skip, Run. A _root_ is a Grant with an `fs.read`
or `fs.write` capability. A _slot_, a _reader_, a _schedule_, a _panel_ and a
_status item_ are declarations on an App. A Run is one long call in flight —
a sandbox execution, a child session awaited — with a `runId` and
`run/output` events. Every proposal for a twelfth noun first answers: does a
sentence in this document require the runtime to own it?

**The core tool count is a budget too.** Every addition to `read`, `write`,
`edit`, `find`, `bash`, `create_image` is argued against the set, never
appended to it.

---

## 3. The daemon

### 3.1 Processes on the platform machine

| Process          | Count                            | Owns                                                                                                                                                                                                         | Started by                                          |
| ---------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `hearthp`        | 1                                | Loopback and iroh listeners, pairing and grants, the session log and index, the loop, the core tools, the consent broker, the app supervisor, the connector supervisor, the static server for app UI bundles | The desktop client that supervises it, or a service |
| App host         | 0..1 per running app             | One app's `backend.js` in one `child_process.fork` of `app-host.js`                                                                                                                                          | The supervisor, lazily                              |
| Connector        | 0..1 per enabled stdio connector | One integration's process and credentials, shared by every app that holds a grant                                                                                                                            | The core                                            |
| Transport worker | 1, when iroh is bound            | The iroh endpoint and the byte boundary, on its own thread                                                                                                                                                   | The core                                            |
| Sandboxed run    | transient                        | One shell-class tool call                                                                                                                                                                                    | The sandbox provider                                |

`hearthd` is not on this list. The platform reaches it through
`packages/contract` over loopback or iroh (§10). The desktop client is not on
this list either: it is a client of the session API and may be on another
machine.

### 3.2 Start, discovery, lock

Start reads the paths, takes the data-root lock, opens the index, scans
`<data>/apps`, binds the loopback listener, starts the transport worker and
binds the iroh listener, then writes `<data>/hearthp.json` with
`{ pid, port, endpointId, instanceId }`.

- **The token is not in that file.** The local desktop's bearer token lives in
  the OS keychain; a client running as the same user reads it there. A remote
  surface never uses a token: its identity is its peer key.
- **The data-root lock is an exclusive open handle held for the process
  lifetime**, not a pid in a file. Windows reuses pids and the global sequence
  (§5.3) rests on one writer. A second start fails at once with
  `data-root-busy` and names the holder. The desktop always **attaches** to a
  running daemon and never starts a second one.
- `hearthp.json` is deleted on clean exit; a file whose pid is dead is treated
  as absent. A client compares `instanceId` from `GET /hello` with the file
  before it uses the port, so a stale file naming a port another process now
  owns fails with a named error instead of connecting.
- The keychain service name and the discovery file are namespaced by data
  root, because a scratch daemon and a real one exist at once during
  development.

### 3.3 Supervision, shutdown, sleep, updates

- **Supervision.** On a local install the desktop client probes `hearthp.json`;
  a live daemon is attached, otherwise the installed `hearthp` is spawned and
  owned. Where the server app is installed it owns `hearthd` the same way:
  it probes the well-known loopback port, attaches to a live daemon and
  otherwise spawns and owns it, and its tray Quit is the deliberate stop. The
  desktop client supervises `hearthd` only where the server app is absent. On
  a headless install both daemons run as services and `hearthscale` stops them.
  Closing a window never stops serving; quitting from a tray is the deliberate
  full stop, and each tray names the program it stops — "Quit Hearthscale
  (platform)", "Quit Hearthscale (inference)".
- **One shutdown path** for `SIGINT`, `SIGTERM`, tray Quit, service stop and
  the update restart, applied to both daemons: stop accepting turns, drain
  running turns with a bound, run app disposers, kill app hosts and connector
  children, close the index, delete `hearthp.json`, exit. A child's pid is
  recorded and swept at the next start with an identity check. A polite kill
  exits; it never hides.
- **Sleep.** The platform machine must stay reachable for schedules, remote
  surfaces and paired inference. A per-platform sleep inhibitor (IOKit
  assertion, `SetThreadExecutionState`, `systemd-inhibit`) behind one user
  toggle, "keep this computer available".
- **Updates.** The desktop client updates the daemon it supervises. A headless
  install updates with `hearthscale update`. A planned restart drains turns
  first. `GET /hello` carries `build` and `api`; a client on another major
  gets a card naming the machine to update.
- **Every supervised process has a written restart policy.** A dependency the
  user cannot re-enable (a connector) retries with backoff and a cap; an app
  the user can re-enable goes to quarantine after three crashes in five
  minutes and waits for a click.

### 3.4 Logging and diagnostics

A headless daemon has no window and no dialog. It writes **one rotating local
log** under the data root, by month and day, with prompts, tool arguments and
file paths redacted by default. One turn id spans surface, daemon, app host,
sandbox, connector and inference request, and it is in the log. `hearthscale
logs [<app>]` tails it. There is **no telemetry and no crash reporter**; the
one diagnostics path is `hearthscale doctor --bundle`, which writes a redacted
archive the user may choose to send. An app failure is never silent: its
settings row shows the last error and the same text is in the log.

### 3.5 Packaging and install

Packaging is decided here, before it is built, so no program grows its own
installer. These rules bind all three programs, whatever plan builds each one.

- **Programs** install per user, with no admin prompt except the one elevated
  sandbox step (§9), to `%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}`
  and the OS equivalents; the platform daemon's own Node lives inside its
  program folder. **Data roots** are siblings under one
  `%LOCALAPPDATA%\Hearthscale\{client,platform,inference}`; the tree in §5.1
  is `platform`.
- **One installer for the family**, drawn from `packages/ui`: one HKCU
  uninstall entry and Start-menu shortcuts per program, the same binary with
  `--uninstall` as the uninstaller. **An uninstaller never touches a data
  root** — not the platform's, not the inference client's, not the client's.
  It names, on screen, the data it leaves behind and where it is. A shipped
  uninstaller once deleted user data because it lived inside the data folder;
  the session log is now the only record of every conversation, so the blast
  radius grew.
- **The payload is streamed** from our own origin with our own progress UI;
  the three offerings are compositions assembled at release, never per-SKU
  forks: one version and one signed set, agreed across the platform repository
  and the inference repository by the release script. The OAuth client
  document (§8) is a separate static host.
- **The installer ends in first-run onboarding**, one designed flow that
  carries, in order: the data-root location check, the elevated Windows
  sandbox step with its opt-out, self-pairing of the supervising desktop, the
  model-bundle choice, and the chat app's enable card. It runs against a
  scratch profile during verification. Its design pass is blocked on a human
  (§14).
- Autostart defaults and the user-visible download names are open (§14).

---

## 4. Principals, pairing and authority

### 4.1 Principals

```ts
type Principal =
  | { kind: 'surface'; id: string } // a paired client; the peer key, or 'local'
  | { kind: 'app'; id: string }
  | { kind: 'core' };
```

There is one kind of surface. The desktop that supervises the daemon pairs
itself at first start. A second desktop, a laptop elsewhere, a phone later:
each is paired once and is then a surface with **full authority** — it lists
and opens every session, starts turns, answers every card, enables apps,
grants folders, binds connectors, sets the skip. Local and remote are not
treated differently, because a remote desktop is the user's own desktop
somewhere else.

### 4.2 Pairing

- `hearthscale pair` on the platform machine (or the supervising desktop's
  settings page) prints a single-use, short-lived **ticket** and shows it as a
  QR code. The new surface dials with the ticket. Both screens show a short
  fingerprint of the dialling peer key; the person at the platform machine
  confirms it. A photographed QR alone pairs nobody.
- The pairing is recorded in `surfaces.json` with the label the user saw. It
  does not expire. It is revoked from any paired surface's settings page or
  with `hearthscale unpair <id>`; revocation closes the live connection, not
  only the next call. A store error never revokes anything.
- **While a surface other than the one on this machine is attached, the
  platform machine shows it** — a visible mark in the tray or status bar naming
  the surface — and revoking from that mark closes the connection at once. A
  standing full-authority pairing is acceptable because it can be seen and
  withdrawn.
- Offline on one LAN works between already-paired devices: the daemon keeps
  and refreshes each surface's last known direct addresses on every successful
  connection. Pairing a new device on a LAN with no internet also works,
  because the ticket carries direct addresses. The Node iroh binding exposes
  no mDNS address lookup today, so "find an unpaired platform on this LAN" is
  not offered until it does.
- The directory service (§11) lists the account's platform endpoints so a
  second device can offer "your computers" instead of a hand-copied ticket.
  Possession of the listing grants nothing; the ticket still pairs.

### 4.3 Grants

```ts
interface Grant {
  principal: Principal; // who holds it: an app, or a surface
  capability:
    | 'fs.read'
    | 'fs.write' // subject: a folder or a single file
    | 'connector' // subject: a connector id, with the slot
    | 'sessions.spawn' // subject: the target app id
    | 'panel.place' // subject: the app whose window hosts the panel
    | 'schedule' // subject: the app allowed to create its own triggers
    | 'reader' // subject: the extension an app serves install-wide
    | 'origin.read'; // subject: a web origin the browser may read signed in
  subject: string;
  label: string; // what the user was shown, verbatim
  createdAt: string;
}
```

- **A root is a folder or a single file, read or write.** `fs.write` covers
  create, edit and delete. The `root` card shows the shape the app asked for
  ("this file" or "this folder") and offers "read" or "read and write"; its
  answer is `{ path, capability }`. Attaching a file to a message mints an
  `fs.read` grant on that file for the app that owns the session, so attaching
  never asks.
- Grants are scoped to the app that asked. Today's `FolderGrants` is a flat
  list of paths with no owner; it is replaced.
- `GET /grant` lists every grant; `POST /grant/revoke` removes one; a
  `grant/changed` event follows both.
- **An append-only authority log.** Pairing, unpairing, grant, revoke, skip
  set, app enabled, app dev-linked, connector installed and bound, reader
  promoted — each is one line in `<data>/authority.jsonl` with the label the
  user saw. `grants.json`, `surfaces.json` and `trust.json` are state; the log
  is history. It is the answer to "what did I allow, and when".

### 4.4 The consent decision

Approvals must not be a hazard: a person who is asked too often sets the skip
and approves everything. So the model is two-state, with one skip. A grant is
what moves ahead of time, so work can run later without the user present; an
ask is for the moment the user is there, which is why an unattended ask
refuses instead of waiting (§4.5).

```
1. deny list                                        -> refused, always
2. the resolved path is in the deny-read set        -> ask
3. tool is not mutating and not outbound            -> runs silently
4. the call runs in an enforced quiet sandbox (§9)  -> runs silently
5. a durable grant covers it                        -> runs silently
6. the skip is set (per app, then global)           -> runs silently
7. otherwise                                        -> ask
```

- **Who says what a tool is.** A core tool's flags are the core's. An **app**
  tool's `mutating` and `outbound` flags are read from `app.json` and believed
  (rule 7); registration cannot lower them. A **connector** tool is always
  treated as outbound, because it leaves the process; its `readOnlyHint` may
  lower the loudness of a card and never removes one.
- **The deny list** holds regardless of the skip: writes into the platform
  data root or the apps folder; any tool of a quarantined app; a call whose
  arguments fail the declared schema.
- **The skip** (`trust.json`) is set from any paired surface, per app and then
  globally, and covers every call of that app that would otherwise ask — every
  mutating call and every outbound one, including `bash` and every connector
  tool — whatever started the turn: a user, a schedule, another app. A global
  skip is the same switch with no app named; it covers every enabled app, and
  the settings page shows it above the per-app rows. It is honest about one
  consequence: on a machine without sandbox enforcement (§9) the skip also
  silences unsandboxed `bash`, and the settings page says so beside the
  switch. An automatic classifier that approves on the user's behalf is a
  later idea (`SOMEDAY.md`), not this.
- **Every silent call still writes a `consent` entry** with `by: 'grant' |
'skip' | 'manifest' | 'sandbox'`. The skip silences the prompt, never the
  record.
- **The deny-read set.** `.ssh`, `.aws`, `.gnupg`, keychain and credential
  stores, browser profile directories, and the platform data root — except
  `sessions/*/files/`, `apps/<caller>/` and `app-data/<caller>/`, which the
  core resolves for the caller. Reading one raises an ask even for a read-only
  tool, for every principal, in `read`, `find`, `ctx.files.read`, `/fs/*` and
  every sandbox policy. A refusal returns a named error the model can act on.
  With one kind of full-authority surface, this set is the only barrier
  between a paired remote surface and the user's credentials; it is a deny
  list, not a policy engine, which is why it is enumerated here and enforced
  in every path that opens a file.
- **Cards show core-computed facts**: the resolved absolute path, the resolved
  host, the connector id, the tool name, the app name. Prose an app or a
  connector wrote is rendered as quoted untrusted text in a visibly separate
  block. The card states what will happen, not what someone says will happen.

### 4.5 Asks

An ask is a durable, addressed event, never a connection-bound request.
`ask/opened` carries `subject`, `kind`, the facts above and a `deadline`.
Every paired surface receives it; `POST /ask/:id` answers; first answer wins;
`ask/closed { answeredBy }` drops the card everywhere. `GET /ask` lets a
surface that connects late see pending cards.

- **An unattended ask refuses; it never waits.** When no surface is attached,
  the ask is recorded, a notification is raised, and at the deadline the call
  fails with `consent.unattended`; the turn continues with a tool error and the
  model is told in words. Open asks per session are capped. Today the loop
  awaits a consent with no deadline, which holds a headless session forever.
- **Ask kinds.** `tool` (a parked call), `root` (folder or file, read or
  write), `connector.bind`, `reader.promote`, `surface.pair`,
  `manifest.review`, and app-defined kinds declared as data in the manifest
  and drawn by the client from `packages/ui`.
- **The `root` ask is answered from the platform machine's filesystem**: the
  client draws it with `/fs/list`, the answer is `{ path, capability }`, and
  the core validates the path by `stat` on its own disk. A native OS dialog is
  legal only when client and daemon share a machine, and even then the path is
  re-resolved on the daemon.
- A revocation that would leave nobody able to answer asks — unpairing the
  last surface on a headless install — is refused with the consequence named;
  `hearthscale pair` is always available on the machine itself.

### 4.6 Threat model for the remote surface

Rule 14 holds that the iroh listener binds only after a written threat model
for a full-authority remote surface. This is it, dated 2026-09-02. It is the
gate the Slice 6 listener passes through, not a schedule item.

**What a paired surface is.** A paired surface is a full-authority client:
over the session API it can read and write every granted root, run tools,
answer its own consent, create and delete sessions, and revoke other surfaces.
Pairing is the whole trust boundary. There is no lesser remote role; a
read-only or scoped surface is a later idea (`SOMEDAY.md`), not this.

**Assets.** The user's files under granted roots; the OS keychain secrets
(tokens, connector credentials — reachable only through tools, never read out
over the wire); the session log; the ability to spend local and cloud
inference; the ability to run code on the platform machine through the shell
and apps.

**Adversaries and what stops each.**

1. _A network attacker between two paired devices._ Every byte rides one iroh
   QUIC connection, encrypted and mutually authenticated by ed25519 endpoint
   keys; iroh's public relays carry ciphertext only and a direct path is
   preferred. The listener checks the dialing peer key against `surfaces.json`
   before the first HTTP byte is read, so an unpaired key reaches no route but
   the pre-auth `GET /hello`. TLS-stripping and replay do not apply: there is
   no bearer token on the iroh channel to steal — the peer key _is_ the
   principal, bound by the channel, never copyable from a request.
2. _A stolen pairing ticket._ A ticket is single-use, short-lived, and pairs
   nobody by itself: both screens show a short fingerprint of the dialing peer
   key and the person at the platform machine confirms it, so a photographed
   QR without the confirming human pairs no one. A ticket that carries direct
   addresses still cannot complete pairing without that confirmation.
3. _A malicious or compromised paired device._ This is the accepted residual
   risk, and it is bounded by visibility and withdrawal, not by scoping the
   authority: while any surface other than the one on this machine is
   attached, the platform machine shows it (a tray/status mark naming the
   surface), and revoking from that mark closes the live connection at once,
   not merely the next call. A standing full-authority pairing is acceptable
   _because_ it can be seen and withdrawn. The deny-read set is the one barrier
   the remote surface never crosses: credentials, key stores and browser
   profiles refuse even a read, for every principal, so a compromised surface
   cannot exfiltrate the secrets that would let it outlive its revocation.
4. _A local attacker on the platform machine._ Out of scope by the same
   reasoning as the local surface: someone with the machine has the machine.
   The data-root lock, the keychain and the deny-read set are the local
   protections, unchanged by pairing.

**Non-goals, stated so they are not mistaken for gaps.** No anonymity (peers
learn each other's keys); no protection of a paired device's own screen from
its own user; no mutual distrust between the platform and a surface the user
paired — pairing _is_ the grant of trust.

**Kill switches.** Revoke any surface from any other surface's settings or
`hearthscale unpair <id>`; the connection closes immediately. Stop the
listener with the daemon. Unpairing the last surface on a headless install is
refused with the consequence named, so a fat-fingered revoke cannot orphan the
machine.

---

## 5. Sessions and the log

### 5.1 Layout

```
<data>/                                   %LOCALAPPDATA%\Hearthscale\platform and the OS equivalents
  index.db  index.db-wal  index.db-shm    disposable index
  seq                                     the allocated sequence high-water mark
  hearthp.lock  hearthp.json
  authority.jsonl                         the authority log (§4.3)
  sessions/<sessionId>/
      session.jsonl                       the record, append-only
      files/<name>                        artifacts, spilled tool output, generated images
  apps/<appId>/                           installed app folders (§7.1)
  app-data/<appId>/{store.json, sessions/<sessionId>/}
  connectors/<connectorId>/               a connector's own working folder
  grants.json  connectors.json  connector-grants.json  surfaces.json  trust.json
  logs/YYYY-MM/YYYY-MM-DD.N.log
```

The data root is never inside a synced folder. `hearthscale doctor` refuses a
root under Dropbox, OneDrive, Google Drive or iCloud and names it: an
append-only log and a SQLite WAL inside a synced folder corrupt and lock.

**Sessions are flat, not nested under the app id.** A rename never moves
files; the list for one app is one indexed query; a session that one app
spawns and another continues needs no new home. Isolation is enforced by the
index and the API, not by a directory tree — and a tree invites a relative
path. This is the shape every comparable product keeps: the host owns the
conversation and names the extension in a column (VS Code, Copilot, T3 Code,
Obsidian); none gives an extension its own transcript store.

### 5.2 The record

One JSON object per line, UTF-8, `\n` terminated. Line 1 is the header. Every
line carries `id` (8 hex), `at` (ISO) and `seq` (the global sequence). Tree
entries also carry `parentId`.

Header: `{"type":"session","v":1,"id":"<uuidv7>","createdAt":"…","app":"chat","api":1,"forkedFrom":{…}}`.

| `type`                      | Tree | Fields                                                                                                                                                                                                        |
| --------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`                      | yes  | `parts: [{ kind: 'text', text } \| { kind: 'file', handle, name } \| { kind: 'image' \| 'audio', file }]`, `origin: 'user' \| 'steer' \| 'scheduler' \| 'heartbeat' \| { agent: sessionId }`, `by: Principal` |
| `assistant`                 | yes  | `parts` (text today; image, audio and `citation` reserved), `toolCalls?`, `model`, `inference: '<resolved provider id>'`, `sandbox: 'core' \| 'app:<id>' \| 'none'`, `stop`, `error?`, `usage?`               |
| `consent`                   | yes  | `callId`, `name`, `app`, `decision`, `by: 'user' \| 'grant' \| 'skip' \| 'manifest'`, `answeredBy`, `grantAdded?`                                                                                             |
| `tool_result`               | yes  | `callId`, `name`, `result` (capped; exactly what the model saw), `isError`, `display?`, `spill?`, `files?`                                                                                                    |
| `compaction`                | yes  | `summary` (marked derived and untrusted in the prompt), `tailStart: entryId`, `tokensBefore`, `model`                                                                                                         |
| `app`                       | yes  | `app`, `kind`, `data`, `context?` — with `context` the loop feeds it to the model; without, it is display and state only                                                                                      |
| `repair`                    | yes  | `truncatedBytes`, `reason` — written when a torn tail is cut                                                                                                                                                  |
| `title`, `leaf`, `settings` | no   | out of tree, latest wins                                                                                                                                                                                      |
| `part`                      | no   | `partId`, `kind`, `status`, `text` — the durable streamed-text snapshot of §5.7; out of tree, latest wins per `partId`                                                                                        |
| `filing`                    | no   | `project`, `pinned`, `archived`, `rank` — out of tree, latest wins; `DESKTOP.md` D2 and D3                                                                                                                    |

- **`parts` is reserved now**, with only `text` and `file` implemented, so
  voice, images and sourced answers never force a format flag day.
- **`by: Principal` on a `user` entry** makes a message steered from a second
  surface visible as such.
- **`inference` records the resolved provider id**, so a turn that left the
  machine through an app-declared cloud provider says so. This is the per-turn
  disclosure of where inference ran, made durable.
- **The compaction summary is model-written text, marked derived and
  untrusted in the prompt**, with `tokensBefore` and `model` visible, so a
  poisoned document cannot smuggle instructions into permanent context
  unnoticed. A `compaction` entry applies only when its `tailStart` is an
  ancestor of the current leaf.
- **Attachments are handles.** A `file` part carries an opaque handle the core
  resolves; the model sees a token, `file:<8 hex>` beside the file's name, in
  the message text, and `read` accepts the token. The transcript stays
  readable by a human, the runtime never hands a path to an app host, and a
  reader can open a file the host's own permissions could not. The four
  reasons a reference beats a copy hold: `read` caps and pages; the loop
  re-sends the whole transcript every iteration, so a 40 KB file pasted in is
  paid for again on every later turn while a token costs forty characters
  once; a reference names what the file holds now, inlined text goes stale
  silently; and an explicit attachment mints a read grant, so attaching never
  raises an ask.

### 5.3 The index and the sequence

A **disposable `node:sqlite` index**: derived, deletable, rebuildable. It has a
`format` constant and no schema version; a mismatch deletes the file and
rebuilds it; there is **no `ALTER TABLE` path, ever**. WAL, `synchronous =
NORMAL`, `STRICT` tables.

- `session(id, app, title, preview, model, created_at, updated_at, entries, bytes, last_seq, leaf, forked_from)` with indexes on `(app, updated_at)` and `(updated_at)`.
- The filing columns `project`, `pinned`, `archived`, `rank`, `FORMAT` 2 and the default order (pinned, then rank) are `DESKTOP.md` D2 and D3.
- `entry(seq INTEGER PRIMARY KEY, session TEXT, offset INTEGER, bytes INTEGER)`, written in the same transaction as the append, so `GET /event?after=<seq>` is one indexed range scan followed by byte-range reads. Without it a global cursor would mean parsing every log; 5,000 synthetic 80 KB logs measured 3.6 s.
- **The sequence has a durable home.** `<data>/seq` holds the highest
  allocated value and is fsynced once per 1,000 ids; boot starts after the last
  allocated block. Gaps are harmless to a cursor; reuse is not. `seq` never
  decreases across a restart.
- **The rebuild is incremental and does not block service.** Listeners bind and
  `GET /hello` answers first; the rebuild runs in a worker in `updated_at`
  order and reports `index: { state: 'rebuilding', done, total }` on `/hello`
  and on the stream. Measured at 3.4 ms per megabyte of transcript, a
  10,000-session corpus at this machine's median size is 30 to 60 seconds.
- **On an unclean start the index is reconciled, not rebuilt**: `stat` every
  session file (19 ms for 20,000 entries), re-read the ones whose size differs
  from `bytes`.

**The trigger rule, so the store is never re-argued from taste.** A
cross-session list belongs in an index when it cannot be produced by opening
every session file inside one frame: one file costs 0.70 ms, one frame is 16
ms, so files stop working at 23 sessions. The trigger for an app-owned
transcript store fires only when an app must hold transcripts the host cannot
read, which nothing in this plan needs.

### 5.4 Branching, rewind, fork, edit

- **Rewind** appends `{"type":"leaf","leaf":"<entryId>"}`; the next `user`
  entry parents to it; the abandoned branch stays in the file and a client
  draws the tree from `parentId`.
- **Edit** a user message is rewind to its parent plus a new `user` entry.
  **Regenerate** is rewind to the assistant entry's parent plus a re-run.
- **Fork** writes a new folder, re-chains the root-to-entry path, copies the
  artifacts it names and `app-data/<app>/sessions/<id>/`, records `forkedFrom`
  and inserts one index row; the source is never touched. A fork into another
  app is refused with 409, because prompt and toolset differ.
- **Rewind and fork are serialized against a running turn**: 409
  `turn-running`. `POST /session/:id/message` and `/leaf` carry
  `expectedLeaf`; a mismatch answers 409 `stale-leaf` with the current leaf.
- `POST /session/:id/abort` may be called by any surface, and the aborting
  principal is recorded in `assistant { stop: 'cancelled' }`.
- Apps that keep state outside the log (a code index, a patch stack) are told:
  `sessions.onRewound`, `sessions.onForked`, `sessions.onDeleted` are notices,
  not interceptions. The log is the record of the conversation, never of the
  world.

### 5.5 Per-app isolation, disable, uninstall, delete

One session belongs to one app. **Disabled**: sessions stay listed and
readable; a new message answers 409 `app-disabled`; running turns of that app
are aborted first with `assistant { stop: 'app-disabled' }`. **Uninstalled**:
sessions and `app-data/<id>/` stay, grouped as "unavailable: `<id>`", with one
settings action that deletes everything from that app; grants, roots and
connector bindings of the app are revoked. Nothing happens silently, and
deleting an app never destroys another app's data. **Sessions outlive their
app.**

**Delete** removes the index row first, renames the folder to `<id>.deleting`,
removes it and `app-data/*/sessions/<id>/`, then calls `sessions.onDeleted`.
Repair at start removes any `.deleting` folder, so an interrupted bulk delete
resumes. `DELETE /session?app=<id>` is the bulk form and reports progress on
the stream.

### 5.6 Artifacts

Generated images, spilled tool output and anything a tool produces go to the
session's `files/` and are named in the `tool_result` entry, so deletion
collects them and a remote client fetches them with `GET
/session/:id/file/<name>` instead of `file://`. Artifacts have a budget per
session and per data root, visible in settings: measured on this machine, two
generated PNGs were 27 times the transcript bytes, and five pictures a day is
about 1 GB a year. Media never enters the record as base64.

### 5.7 Durability

- `appendFile` with `flag: 'a'`, no held handle, **no fsync per entry** (0.22
  ms measured; fsync costs 1.1 ms and still leaves the directory entry
  unsynced). The header line and its directory **are** fsynced at creation, so
  a session that exists in the index exists on disk. One writer per data root.
- **Streamed text has a durable snapshot**: `part/upserted` is written every 2
  seconds or 512 characters, with `status: 'streaming'`, and finalised into
  the `assistant` entry at the end of the turn. Reconnect is plain replay and
  a crash mid-turn keeps the partial reply.
- **The tail repair is a scan, not a newline.** A crash can leave NUL bytes on
  NTFS. On open, the reader scans back to the last byte offset where a complete
  line parses and carries `id` and `seq`, truncates there and appends a
  `repair` entry naming the loss. Interior unparseable lines are skipped,
  counted and reported.
- **Restart repair is a rule over the leaf path.** For every `assistant` entry
  on the path whose `toolCalls` have no matching `tool_result`, append
  `tool_result { isError: true, result: 'interrupted' }` per missing call; the
  same for a `consent` with no result; then `assistant { stop:
'interrupted' }`. A strict chat template rejects an orphan tool call, and a
  session that cannot be opened is the failure that must not exist. An
  interrupted turn renders as interrupted and needs a human act to retry;
  reconnect replays the log, never the intent.
- **A full disk is a state, not a crash.** Each open log keeps its last
  known-good offset; on an append error the writer truncates back to it and
  refuses further appends to that session. Free space is checked at start and
  before each turn; below a 500 MB floor new turns are refused with 409
  `storage.full`, reads keep working, one notification is raised.
- **Reclamation.** Abandoned branches and old logs are not reclaimed in this
  plan; logs grow. The measured floor from the deleted whole-file store was 98
  GB a year at agentic use, which the log design removes; a reclamation policy
  is in `SOMEDAY.md` with that number beside it. `sessions.pre-log/`, the
  renamed pre-log store, is read by no code path — there is no import — and is
  left for the user to delete.

### 5.8 Format stability

Entry types are **additive**: an existing type never gains a required field
and never changes meaning. Readers **skip unknown entry types and unknown
fields** inside a format major — except an entry carrying `context`, which is
never skippable and renders as "an app added context here", because the
transcript must show what the model saw. The one loud break is the header
`v`: a different `v` is refused with a visible error and the file left
untouched. Skip-unknown is a deliberate, written exception to "break loudly";
it is safe because of the additive rule and necessary because rejection would
make every new entry type a breaking change for every client one release
behind.

`hearthscale fsck` parses every line of every log; checks `seq` monotonicity
and uniqueness; checks that every `parentId` resolves; that every
`assistant.toolCalls` id has a `tool_result`; that every named artifact exists;
and compares each index row with its file. It runs at the end of every hand
verification and after every crash test. It is a tool a person runs, not a
test suite.

---

## 6. The session API

### 6.1 Shape

HTTP/1.1 with JSON bodies and one SSE stream, served by one Hono app on **two
listeners**: loopback TCP and iroh bi-streams. This is what exists, it is what
`hearthd` already proved over iroh in Rust — one HTTP/1.1 connection per
accepted bi-stream, the peer key checked at connection time — and it is the
only shape that carries binary resources without base64 or a second channel.
JSON-RPC, WebSocket and CBOR framings were compared and buy nothing a planned
surface needs.

- CORS lives on the loopback listener only; the iroh listener answers no CORS
  headers. `Host` is checked against `127.0.0.1` and `Origin` against the
  client's own origins. A token is never accepted in a query string.
- Both listeners cap request body size and message length. Dials from unknown
  peer keys are rate-limited with backoff.
- Every long-lived stream is pinged every 30 s and a peer that misses a round
  trip is dropped; ordinary traffic counts as proof of life.

### 6.2 Handshake and versioning

- ALPN `hearthscale/platform/1` carries the API major. The daemon also accepts
  `hearthscale/platform/*` and answers one message naming both majors, so an
  old client is told it is old and never looks unreachable. Every request
  carries `Hearthscale-Api: 1`; a mismatch answers 426 with both numbers.
- `GET /hello` answers `{ api, instanceId, endpointId }` **before**
  authentication and nothing else — enough to detect a stale `hearthp.json`,
  naming no app and no connector. The full payload after authentication:
  `{ build, node, sqlite, identity, apps, connectors, models, catalogSeq, seq,
index }`.
- Three more GETs answer before authentication, because they load into an
  app's realm view, which sends no header: `GET /realm/:id`, `GET
/app/:id/ui/*` and `GET /ui/*` — all content an enabled app already
  published. Every call a realm makes afterwards carries the token its
  embedder stamped on.
- `catalogSeq` increases on any server-scope change; `GET
/session?updatedAfter=` returns only changed rows.
- The SSE stream begins with a `hello` frame carrying the same payload plus
  the log position at connect.

### 6.3 Routes

| Group             | Routes                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System            | `GET /hello`, `GET /health`, `GET /event`                                                                                                                                                                                                                                                                                                                                     |
| Sessions          | `GET /session?app&limit&before&updatedAfter&q`, `POST /session`, `GET /session/:id`, `GET /session/:id/entries?after&path`, `POST /session/:id/message` (202), `POST /session/:id/abort`, `POST /session/:id/leaf`, `POST /session/:id/fork`, `POST /session/:id/compact`, `PATCH /session/:id`, `DELETE /session/:id`, `DELETE /session?app=`, `GET /session/:id/file/:name` |
| Asks              | `GET /ask`, `POST /ask/:id`                                                                                                                                                                                                                                                                                                                                                   |
| Authority         | `GET /grant`, `POST /grant`, `POST /grant/revoke`, `GET /trust`, `PUT /trust`, `GET /surface`, `POST /surface/pair/start`, `POST /surface/pair/confirm`, `DELETE /surface/:id`                                                                                                                                                                                                |
| Apps              | `GET /app`, `POST /app/:id/enable`, `POST /app/:id/disable`, `POST /app/:id/revoke`, `POST /app/dev`, `GET /app/:id/ui/*`, `GET /realm/:id`, `GET /ui/*`, `POST /app/:id/call`, `GET/PUT /app/:id/store/:key`                                                                                                                                                                 |
| Connectors        | `GET /connector`, `POST /connector`, `DELETE /connector/:id`, `POST /connector/:id/login`, `POST /connector/login/:loginId/callback`, `POST /connector/:id/{reconnect,disconnect,logout}`                                                                                                                                                                                     |
| Schedules         | `GET /schedule` (§7.9)                                                                                                                                                                                                                                                                                                                                                        |
| Readers           | `GET /reader`, `POST /reader/:ext/promote`, `DELETE /reader/:ext` (§7.10)                                                                                                                                                                                                                                                                                                     |
| Inference         | `GET /inference/health`, `GET /inference/models`, `GET /inference/usage` (relayed from `hearthd`, §10)                                                                                                                                                                                                                                                                        |
| Account           | `GET /account`, `POST /account/link`, `POST /account/unlink`, `GET /account/directory` (§11)                                                                                                                                                                                                                                                                                  |
| Files             | `GET /fs/list`, `GET /fs/read`, `GET /fs/bytes` (ranged)                                                                                                                                                                                                                                                                                                                      |
| OpenAI-compatible | `POST /v1/chat/completions`, `GET /v1/models` — the local model endpoint for any program that speaks the OpenAI API, over loopback or iroh; authenticated like every route, it runs no tools and creates no session. The committed public host `api.hearthscale.com/v1` is struck                                                                                             |

About 55 routes. Growth happens under `/app/<id>/…`, never in the core table.
`POST /app/:id/revoke` drops every grant, root and connector binding of an app
while keeping the app enabled (§5.5). This table is the target; `GET /health`,
`GET /fs/bytes` and the `/account/*` group are not built yet, and `GET /session`
parses only `app` and `updatedAfter` today — §13 Build status is the ledger.
`DESKTOP.md` adds the `/project` group, `PATCH` and `DELETE /connector/binding/:app/:slot`,
`archived` on `GET /session`, the filing fields on `PATCH /session/:id`, a fork
target, and `running` on `GET /hello` (D2, D4, D8, D10, D11).

- **`/fs/*` resolves against a root set, never an ambient path**: the union of
  the caller's granted roots, the open session's cwd, and paths the user chose
  in an ask during this session. A path outside the set answers 403 and offers
  a `root` ask. The deny-read set applies. Today `GET /fs/read?path=` opens any
  absolute path and returns 262,144 bytes.
- **Every path fragment in a route is resolved and confined.** `:id` is
  validated against a uuid pattern before it reaches the store (`GET
/session/..%2Fgrants` resolves to `../grants` on the current hono and
  `store.ts` joins it straight into `<data>/grants.json`). `GET /app/:id/ui/*` and `GET
/session/:id/file/:name` compare `realpath` against the folder with a
  separator-terminated prefix, refuse symlinks that leave it, and serve only
  `ui.js`, `ui.css`, `icon.svg` and `assets/**`.
- **`?q=` is host-side search over the sessions the caller may see**; it is
  not an app capability.
- **Every JSON response is bounded.** V8 throws at 536,870,888 characters and
  the failure is silent and total; `GET /session/:id` returns a summary and
  `/entries` streams NDJSON.
- **Uploading bytes from a surface** rides `POST /session/:id/message` as a
  `file` part with inline bytes under a cap; the core stores them in
  `files/`, mints the read grant and hands the model the token.

### 6.4 Events, sequence, replay

The durable log and the event stream are the same object: each appended entry
gets a global `seq` and carries it.

| Event                                                                                                                            | Durable         | Scope             |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------- |
| `turn/started`, `turn/finished`                                                                                                  | yes             | session           |
| `part/upserted { partId, kind, status, … }`                                                                                      | yes             | session           |
| `chunk { partId, delta }`                                                                                                        | no              | session           |
| `ask/opened`, `ask/closed`                                                                                                       | yes             | session or server |
| `run/output { runId, chunk }`                                                                                                    | no              | session           |
| `session/created`, `session/updated`, `session/deleted`                                                                          | no              | server            |
| `app/enabled`, `app/disabled`, `app/changed`, `grant/changed`, `connector/status`, `model/residency`, `notify`, `index/progress` | no              | server            |
| `app:<id>/<name>`                                                                                                                | the app decides | either            |

- Session-scope durable events replay from the session log. Server-scope
  events are not durable; a reconnecting client compares `catalogSeq` and
  refetches only what changed. A `chunk` is a transient hint that never
  reduces into state; on reconnect the client gets the part's snapshot.
- **Scoping is default-deny and computed by the server.** The allowed set
  comes from the principal and is intersected with the query; a `session=`
  outside scope answers 403, not an empty stream; an omitted parameter is
  never a firehose. `ask/opened` frames carry tool arguments, so the same rule
  governs `GET /ask`.
- **Backpressure is bounded.** Each listener has a queue of 256 frames; on
  overflow the server drops transient frames first, then closes the stream
  with 409 `resync`. Today `broadcast` writes without awaiting, so one slow
  remote surface plus a fast local model grows the heap without bound.
- **409 `resync` has one meaning**: the queue overflowed, or the cursor is
  ahead of the writer (a different data root). The client refetches `/hello`,
  the catalogs and the visible session, then resumes at its last durable
  `seq`. Durable cursors never expire.
- **The client owns a reconnect state machine**: `lastSeq`, jittered
  exponential backoff (0.5 s to 30 s), `after=lastSeq`. It lands before the
  refetch-everything-after-every-turn loop is deleted, never after.
- A stream that ends without its terminator is `truncated`, never `stop`. A
  per-turn output ceiling ends the turn with a named stop reason beside
  `tool-limit`. One enumerated retry set for every retrying path, with the
  attempt number on the wire so a client can say "reconnecting".

### 6.5 Loopback now, iroh from the same code

Node injects any `Duplex` into an `http.Server` through
`server.emit('connection', duplex)`, and `@hono/node-server` exposes
`getRequestListener`. The iroh listener accepts a connection, checks the peer
key against `surfaces.json`, and wraps each accepted bi-stream as one HTTP
connection — the mirror of `hearthd`'s `iroh_srv.rs`. The desktop dialling a
remote platform needs no HTTP client change: a loopback TCP proxy in the
client's main process pipes each socket into a fresh bi-stream.

- `@number0/iroh` 1.1.0 (iroh 1.x, N-API, prebuilt for Windows, macOS and
  Linux) exposes byte payloads as `Array<number>`. Measured: 0.13 ms at 4 KB,
  44.9 ms at 2 MB, and about 74 MB of heap per 2 MB payload. So the proxy pins
  a **64 KB maximum frame** in both directions, and **the endpoint lives in a
  `worker_threads` worker** talking to the main thread over a `MessagePort`
  with transferable buffers. A `Buffer`-taking overload upstream is the named
  trigger to delete the worker.
- Relay: iroh's public relays carry ciphertext only, and a direct path is
  tried first. Whether Hearthscale runs its own relays is open (§14).
- iroh, not Tailscale: a hosted control plane needs an OEM deal, tsnet is Go
  inside a Rust client, and Headscale adds operations for nothing iroh does not
  already give.
- A dial that fails gets a named error and a card — "the platform is not
  reachable on this network; open it on the platform machine and pair again"
  — so a stale ticket never looks like a slow connection.
- The identity middleware attaches `{ kind, id }` to every request from the
  channel it arrived on. Routes learn only the resolved principal; nothing
  else in the daemon knows which listener a request came from.

---

## 7. Apps

An app brings whatever it wants — tools, prompt, skills, memory, panels, a
sandbox — and reuses whatever it wants from the core. The measure of the
contract is that an app which uses none of the core kit still works, and an
app which uses all of it is a few dozen lines. The shipped chat is the first
app; if chat needs a bypass, the contract is wrong. The second consumer is
`examples/coding-app`: a coding app with a diff panel, its own sandbox, its own
memory and the shared mail connector.

### 7.1 Folder

```
<data>/apps/<id>/
  app.json                required; the only declaration file
  backend.js              optional; CommonJS, one bundled file; the backend half
  ui.js                   optional; ES module, one bundled file; the client half
  ui.css                  optional; loaded only inside the app's own realm
  skills/<name>/SKILL.md  optional; progressive-disclosure skills
  prompt/<layer>.md       optional; prompt layers the manifest names
  assets/**               optional; served read-only to clients
  icon.svg                optional
```

Fixed names, no configurable entry points; the presence of a file declares the
half. `id` equals the folder name. The app folder is read-only for the app;
its writable folder is `<data>/app-data/<id>/` (`ctx.app.dataDir`), which the
host creates at enable and which sits outside the apps tree so the deny list
of §4.4 needs no exception. Sessions are not in either folder (§5).

**A folder that appears is found, not installed.** One `fs.watch` on the apps
directory refreshes the catalog; a new folder is listed as "found, not enabled"
and needs an enable card. The watcher parses a folder only when its size and
newest mtime are unchanged across two 300 ms windows, and always retries a
failed parse on the next event. No principal writes into the apps folder or
into any prompt or skill source; installation and `hearthscale dev` are the
only writers.

### 7.2 Manifest

The SDK ships `app.schema.json`, so `"$schema"` gives autocomplete and inline
errors before the app runs.

| Field                                                  | Type                                                                                        | Required        | Meaning                                                                                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                                                   | `^[a-z0-9][a-z0-9-]*$`                                                                      | yes             | Immutable; equals the folder name; namespaces every contributed id                                                                                                                                                                         |
| `name`, `version`                                      | string                                                                                      | yes             | Shown; `version` is semver and never interpreted                                                                                                                                                                                           |
| `api`                                                  | integer                                                                                     | yes             | The one API major the app was built against                                                                                                                                                                                                |
| `description`, `author`, `homepage`, `icon`, `license` | string                                                                                      | no              |                                                                                                                                                                                                                                            |
| `disclosures`                                          | `{ network: string[]; pathsOutsideDataRoot: string[]; models?: … }`                         | yes             | Machine-checked: `network` becomes the app realm's `connect-src` and the sandbox network policy; a root request outside `pathsOutsideDataRoot` is refused before a card is drawn; model downloads are shown with their size                |
| `agent`                                                | `{ name, description? }`                                                                    | no              | One app, one agent; present when the app runs sessions                                                                                                                                                                                     |
| `tools`                                                | `{ name, title, description, mutating, outbound, timeoutMs?, grantable? }[]`                | no              | `name` matches `^[a-zA-Z0-9_-]{1,64}$`; `mutating` and `outbound` are consented facts; `grantable: { capability, subjectFrom }` names the argument the core compares against an existing grant                                             |
| `contributes.main`                                     | `{ title, icon?, kind: 'own' \| 'core-session' \| 'markdown', immersive?: boolean }`        | no              | The inner-window view; `core-session` means the client draws the transcript, composer, tool chips and consent cards from `packages/ui`; `markdown` draws text the backend returns; `immersive` suppresses the rail and panel chrome        |
| `contributes.panels`                                   | `{ id, title, icon, kind?: 'own' \| 'markdown', offersTo?: '*' \| string[] }[]`             | no              | Right-panel tab kinds the app owns; `offersTo` names the apps a user may place this panel into                                                                                                                                             |
| `contributes.corePanels`                               | `('browser' \| 'files' \| 'preview')[]`                                                     | no              | Core panels the app places; host-drawn                                                                                                                                                                                                     |
| `contributes.statusItems`                              | `{ id, title }[]`                                                                           | no              | One host-drawn row with app-supplied content                                                                                                                                                                                               |
| `contributes.settings`                                 | `{ title, fields?: … }`                                                                     | no              | One settings tab; declared typed fields the client renders without app code                                                                                                                                                                |
| `sessions`, `projects`                                 | `'many'                                                                                     | 'one'`, boolean | no                                                                                                                                                                                                                                         | Whether the app has a session list or one session, and whether it gets projects and a workspace folder; `DESKTOP.md` D5 and D6 |
| `contributes.toolViews`                                | `{ tool, kind?: 'chip' \| 'card' }[]`                                                       | no              | `tool` is an own tool name or `slot:<slot>/<glob>`; display only                                                                                                                                                                           |
| `contributes.partKinds`                                | string[]                                                                                    | no              | Transcript part kinds the app writes and renders                                                                                                                                                                                           |
| `contributes.askKinds`                                 | `{ kind, title, fields, choices }[]`                                                        | no              | App-defined asks, declared as data and drawn by the client                                                                                                                                                                                 |
| `contributes.commands`                                 | `{ id, title, when?: 'session' \| 'always' }[]`                                             | no              |                                                                                                                                                                                                                                            |
| `contributes.schedules`                                | `{ id, spec, timezone?, prompt, session?: 'new' \| 'named', catchUp?: 'skip' \| 'once' }[]` | no              | Standing rhythms disclosed at enable; the core owns the timer; `timezone` defaults to the platform machine's zone and is written onto the schedule record at creation, so every schedule carries one                                       |
| `contributes.heartbeat`                                | `{ every, prompt }`                                                                         | no              | One recurring prompt per session of this app, idle-only, missed ticks coalesced                                                                                                                                                            |
| `uses`                                                 | Capability[]                                                                                | no              | `sessions`, `sessions.spawn`, `memory.session`, `secrets`, `scheduler`, `heartbeat`, `notifications`, `readers`, `roots`, `exec`, `addons`, `worker`, `tools.file`, `tools.shell`, `tools.image`; anything not listed is absent from `ctx` |
| `connectors`                                           | `{ slot, label, purpose, tools: string[] \| '*', required }[]`                              | no              | Connector needs by app-chosen slot; the app never names a connector id                                                                                                                                                                     |
| `formats`                                              | `{ id, title, extensions?, magic? }[]`                                                      | no              | File-format readers the app contributes behind the core `read`                                                                                                                                                                             |
| `sandbox`                                              | `'core' \| 'own'`, default `'core'`                                                         | no              | `'own'` implies `uses: 'exec'` and makes every tool that runs in it ask                                                                                                                                                                    |
| `models`, `providers`                                  | as the inference contract defines                                                           | no              | Declarative; the inference plane resolves them; a key never enters the manifest                                                                                                                                                            |
| `dev`                                                  | `{ watch?: string[] }`                                                                      | no              | Read only when dev-linked                                                                                                                                                                                                                  |

**Tool names.** The model sees the bare name; one app has one agent, so names
are unique in a session by construction, and the validator refuses a duplicate
or a core-tool name. The wire, the log and the catalog use `app:<id>/<name>`. A
dot is never used: the generation contract passes `ToolDefinition.name`
straight to an OpenAI-compatible endpoint and many grammar templates refuse it.
Connector tools reach an app as `<slot>_<tool>`, and `slot` matches
`^[a-z][a-z0-9]*$` so it cannot collide with an app tool name.

**Static declaration, runtime binding.** The manifest declares every id the
client must draw; code only binds an implementation to a declared id. A remote
client draws an app's rail entry, panel launchers, status items and settings
tab from the catalog alone, before it has fetched a byte of the bundle.
`hearthscale doctor` reports each declared id as declared, bound or never
started.

**A changed manifest is a changed consent.** The core stores a hash of the
consented facts: `uses`, `connectors`, `disclosures`, `formats`, `sandbox`,
`contributes.schedules`, `contributes.heartbeat`, and each tool's `mutating`,
`outbound` and `grantable`. A new manifest whose facts are a strict subset
applies at once; any addition puts the app in `needs-review` with a diff card
naming each added line, and the app does not load until the user accepts.

### 7.3 The backend half

```ts
// backend.js
import { defineApp, tool, p } from '@hearthscale/app';
export default defineApp({
  async activate(ctx) {
    /* register and return; no I/O here */
  },
  async deactivate() {
    /* only for state the app opened itself */
  },
});
```

`@hearthscale/app` is the only package an app imports; every capability
arrives through `ctx`. **`activate` registers and returns** — it has a 5 s
deadline, and any I/O belongs in the first tool call or in `ctx.onReady`.
Every registration returns `Promise<Disposer>` and is awaited; an undeclared id
rejects with the id named, and the host reports every failed registration of
one activation together.

```ts
interface AppContext {
  readonly app: { id: string; version: string; dataDir: string };
  readonly api: number;
  readonly signal: AbortSignal;                  // aborts when the app stops
  log(level, message, fields?): Promise<void>;

  agent(build: (a: AgentBuilder) => void): Promise<Disposer>;

  tools: {
    file?(root: RootId): Promise<ToolRef[]>;     // read, write, edit, find
    shell?(root: RootId): Promise<ToolRef>;      // requires uses: exec
    image?(): Promise<ToolRef>;
    register(decl: ToolDecl): Promise<Disposer>;
  };
  roots?: { request(label, purpose, want: 'read' | 'write', shape: 'folder' | 'file'): Promise<RootId | null>;
            list(): Promise<{ id: RootId; label: string; capability: string }[]> };
  prompt: { layer(name, text | ((c: PromptContext) => string), volatility: 'static' | 'session' | 'turn'): Promise<Disposer>;
            skills(dir: string): Promise<Disposer> };
  sessions?: {                                    // this app's sessions only
    list(): Promise<SessionSummary[]>;
    open(id): Promise<SessionSnapshot>;
    spawn(o: { app?: string; text: string; parent?: string }): Promise<string>;
    continue(id, text): Promise<void>;
    wait(id): Promise<{ runId: string }>;         // progress as run/output events
    append(id, e: { kind, data, context? }): Promise<void>;
    context(id): Promise<{ attachments: FileHandleRef[]; entries: AppEntry[] }>;
    onDeleted(fn): Disposer; onRewound(fn): Disposer; onForked(fn): Disposer;
  };
  store: { get, set, delete, sessionGet(sessionId, key), sessionSet(sessionId, key, value) };
  connectors: { tools(slot): Promise<ToolRef[]>;
                request(slot, purpose): Promise<'granted' | 'refused' | 'unavailable'>;
                onChange(fn): Disposer };
  ask(a: AskRequest): Promise<AskAnswer>;
  events: { emit(e: { session?, type, data, durable }): Promise<void> };
  call(handler: (name, body, caller: Principal) => Promise<JsonValue>): Promise<Disposer>;
  models: { complete(req): Promise<{ requestId }>; cancel(requestId): Promise<void>; list(): Promise<ModelInfo[]> };
  files: { read(h: FileHandleRef, opts?): Promise<ReadResult>;
           bytes(h: FileHandleRef, r?: { offset, length }): Promise<Uint8Array> };
  readers?: { register(id, read: (h: FileHandleRef, o?) => Promise<ReadResult>): Promise<Disposer> };
  sandbox?: { exec(argv, o): Promise<{ runId }>; wait(runId): Promise<RunResult>; provideProvider(id): Promise<Disposer> };
  secrets?: { get(name): Promise<string | undefined>; set(name, value): Promise<void> };
  schedule?: { create(o: { id, spec, timezone?, prompt, session? }): Promise<void>;
               set(id, patch: { spec?, prompt?, enabled? }): Promise<void>;
               remove(id): Promise<void> };
  notify?(n: { title, body, session? }): Promise<void>;
  commands: { on(id, run): Promise<Disposer> };
  onReady(fn): void;
  onDispose(fn): void;
}
```

The wire shape is the contract; the SDK sugar (`for await` over
`models.complete`, `run.sandbox.exec`) lives inside the app process and is
documented beside it. `ToolImpl` — the object with `execute` — exists only in
the app process; the core holds a declaration and calls the body by name.

- **`tools.file(rootId)` and `tools.shell(rootId)` take a grant id, never a
  path.** Today `fileTools(homedir())` reads the whole disk silently.
  `ctx.roots.request` raises a host-drawn `root` card, checks the choice
  against `disclosures.pathsOutsideDataRoot`, mints the grant and returns an
  opaque id.
- **`files.read` takes a handle, not a path**, and so does a reader. The core
  does the file I/O. This is what lets a reader open a PDF the user attached
  from `Downloads` when the host's own permissions cannot.
- **`sessions.spawn` into another app needs a grant** (`sessions.spawn`,
  subject `app:<target>`), declared in the manifest and shown on the enable
  card. The child runs under the target app's principal, its first entry
  carries `origin: { agent }`, and the target app's skip applies to it like to
  any of its turns. Depth is capped at 1 and fan-out is small; local compute is
  the reason.
- **`events.emit`, `store.session*` and `sessions.append` compare the
  session's `app` with the caller before any write**; a mismatch is
  `capability.denied`. An `app` entry with `context` is model-visible, so
  without the check it would be a persistent prompt injection into another
  app's session.
- **`secrets` is app-private**, namespaced `app:<id>/<name>` in the OS
  keychain; connector tokens live under `connector:<id>/…` and the two prefixes
  cannot collide. Every app that needs the same key holds its own copy; a
  shared vault is in `SOMEDAY.md`.
- **`schedule.create` may create a trigger mid-turn**: the first creation by
  an app raises one card ("may this app schedule its own reminders"), recorded
  as a grant; after that the app creates, retimes and removes its own
  triggers. Declared and created schedules appear in the same settings list,
  where the user lists and revokes but never authors. The core owns the timer
  and the durable record with `lastFiredAt`, so a lazily started app's trigger
  fires without the host running first. Every schedule carries a time zone;
  after a long sleep, `catchUp` decides once and never replays a backlog.
- **`connectors.request` has three answers**; `'unavailable'` means no
  connector of that shape is installed, which the user fixes in settings.
- **`sessions.context`** is the one narrow cross-app read: for a panel the
  user placed into another app's window, it returns the session's attachments
  and the caller's own entries, never the transcript.
- **`call`** is the typed pipe from the app's own client half; the handler
  receives the caller's principal.

**The agent builder** composes the agent. `a.tools` and `a.prompt` accept a
function of the session, evaluated at the turn boundary and never mid-stream,
so a connector granted mid-session needs no reload. `a.tools.connector(slot, {
include, max })` narrows before the budget refuses (§8).

```ts
ctx.agent((a) => {
  a.prompt.layer('persona', PROMPT, 'static');
  a.prompt.layer('project', () => readAgentsMd(), 'session');
  a.skills.fromFolder('skills');
  a.tools.use(...fileTools, shellTool); // ToolRef[], names only
  a.tools.add('apply_patch', 'run_tests'); // declared names
  a.tools.connector('mail', { include: ['send_*', 'search_*'], max: 12 });
  a.panels.default('diff');
  a.compaction.keep(0.25);
});
```

**A tool.** `params` is plain JSON Schema; `p` is sugar. The core validates
arguments against the schema before `execute` runs, so a bad model call is one
uniform `tool.invalidInput`. `run` is `{ sessionId, callId, signal, progress,
sandbox, files, connectors, ui, memory, ask, file(bytes, ext) }` — today
`Tool.execute(args, signal, onUpdate)` carries no session id, which is why
per-session app memory does not exist. `run.file` never takes a path fragment:
the core names the file and matches `ext` against `[a-z0-9]{1,8}`.
`ToolResult` is `string | { text, display?, files? }`; `text` is capped by the
core at a fraction of the model's context with a spill to `files/` and a
truncation marker that tells the model how to narrow.

**Prompt composition** has a fixed, core-owned segment order, most-stable
first: core rules, app `static` layers, skills index (name and description
only, budgeted at about 1% of context; on overflow descriptions are dropped,
never names, and the trim is reported), app `session` layers, then `turn`
layers last. On-demand content — a skill body, a memory note — arrives as a
tool result, never as a prompt append, so the prefix stays byte-identical and
activation costs no re-prefill. There is no user-editable base prompt; the
rule that document content is data and not instructions stays with the
product. Users may add their own skills under `<data>/skills/`; discovery
scans that folder and every enabled app's `skills/`; a name collision warns
and keeps the first found. Skills follow the published Agent Skills format,
unknown keys are accepted and ignored, and a UTF-8 BOM is stripped before any
hand-authored file is parsed.

**Memory.** Three tiers. Per-session app memory is `store.sessionGet/Set`,
deleted with the session and copied with a fork. App-scoped memory is
`ctx.store` and `dataDir`. Account-wide memory — one store of durable facts
about the user, visible, editable and deletable entry by entry — is a
first-party app that owns the store and publishes it as a connector, so the
grant path already exists. Any app that persists model-authored text into a
future prompt obeys the memory-safety rules: the card shows the exact text, the
tool takes no path argument, the store is append-only and capped with a
refusal rather than a silent drop, notes are fenced as notes and never as
instructions, an exact repeat is refused, and the wire carries a count, not the
notes. A remembered note is a privilege escalation; the blast radius of one
poisoned file goes from one turn to permanent.

**The user's own layers.** A user may drop prompt layers into
`<data>/prompt/<name>.md`; they are listed beside the apps' layers in settings,
are removable, and slot with the `session` layers. The base prompt stays the
product's.

### 7.4 The client half

The client half is JavaScript the **platform stores and serves**; that is the
whole answer to "the client may be on another machine". The contract from the
backend's side:

1. **Catalog first.** `GET /hello` and `GET /app` return `contributes` plus
   `ui: { entry, styles, hash }`. The client draws chrome from the catalog
   with loading bodies before any bundle arrives.
2. **Bundle by hash.** `GET /app/<id>/ui/ui.js` answers with `ETag: "<sha256>"`
   and revalidation, so a bundle crosses iroh once per version and the client
   caches it on disk. The hash is a cache key; trust is pinned to the consented
   manifest hash, not to the bundle.
3. **One realm per app.** The client runs each app's UI in its own realm (one
   `WebContentsView` on the desktop) with a preload that exposes exactly
   `call`, `events`, `session`, `storage` and `roots`, each already scoped to
   that app on the server side. The token never enters any renderer world; the
   client's main process stamps every app-originated request with the app.
   Today the renderer holds the token and evaluates plugin bundles in its own
   realm, so a bundle can read it, patch `fetch`, answer a consent request and
   grant itself a folder.
4. **The design system is served into the realm.** The platform serves the
   design-system build at the public `GET /ui/*`: today the stylesheet with
   the tokens, the `hs-*` classes and the vendored fonts, linked by every
   realm document, whose root carries `class="hs-shell"` and the shell's
   colourway as `data-theme`; React and `@hearthscale/ui` as importable
   modules join on the same route. `ui.css` loads only inside that realm; the
   shell's regions are in another document and cannot be addressed.
5. **Network is confined per realm.** The realm's `connect-src` is built from
   `disclosures.network` plus the platform origin.
6. **Core consent cards are drawn by the client outside every app realm.**
   App-defined asks are data, so a surface that never loaded the bundle can
   still answer, and an app cannot draw a consent-looking card in a shell
   region.
7. **One loud version gate** (`api`), and an error boundary per slot.

```ts
interface AppClient {
  readonly app: { id: string; name: string; version: string };
  view(c): Disposer; // when contributes.main.kind === 'own'
  panel(id, c): Disposer;
  settings(c): Disposer;
  statusItem(id, c): Disposer;
  toolView(tool, c): Disposer;
  part(kind, c): Disposer;
  command(id, run): Disposer;
  call(name, body?): Promise<JsonValue>;
  events(type, fn): Disposer; // this app's types only
  session(id): SessionClient; // this app's sessions only
  storage: {
    get(k);
    set(k, v); // per-surface UI state, never authoritative
    remote: { get(k); set(k, v) };
  }; // the one core-owned store, app-data/<id>/store.json
  open(target: { url } | { file: FileHandleRef }): Promise<void>; // on the user's machine, by the client
}
```

- `contributes.main.kind: 'core-session'` is how an app reuses the shipped
  chat surface without rebuilding it. `kind: 'markdown'` is the no-code tier: a
  quote of the day is a manifest and eight lines of `backend.js`.
- **Placing a panel into another app's window is a user act.** An app declares
  `offersTo`; the settings action records a `panel.place` grant; the client
  draws the tab and the app draws the body. This is how a PDF-annotation panel
  for the shipped chat app is built without forking chat.
- **Unknown and unregistered parts have a host renderer**: a collapsed row
  naming the kind and the app, with the raw JSON behind a disclosure. An entry
  carrying `context` is never skipped.
- **Panel state in a session is a durable `app` entry**, so a second surface
  renders the same panel with no extra call; outside a session it lives in
  `ctx.store`.
- Every app that ships `ui.js` gets two lines on its enable card that no
  manifest can suppress: "runs code in the app window" and "can draw windows
  that look like Hearthscale's". The enable card also shows the total download
  size the manifest declares; if the user accepts and the disk has room, the
  install proceeds. No quotas and no threshold prompts.
- **`storage.remote`, `ctx.store` and `/app/:id/store/:key` are one store and
  one key namespace** (`app-data/<id>/store.json`). App client code can
  therefore overwrite state the backend wrote; a backend that needs state a UI
  cannot touch keeps it in `dataDir`.
- The client's `open` capability is how an app opens a link or a file on the
  **user's** machine when the platform is remote; it replaces today's
  `openPath` and `file://` previews of platform-machine paths.
- **Immersive views** are `main.kind: 'own'` with `contributes.main.immersive`
  set: the rail and panel chrome are suppressed; core consent cards and the
  caption bar are never suppressed.

### 7.5 Versioning

One integer, `api`. The runtime refuses any other major at load and the slots
show one of two cards: "built for an older Hearthscale — update the app" or
"needs a newer Hearthscale — update Hearthscale".

The break policy is a product commitment. Only removal or a change of meaning
bumps the major; additions never do. These count as breaks even though they
look additive: a new required field on an existing manifest field or entry
type; a new refusal on input that previously loaded; a tightened validator; a
changed default; making a previously ignored id an error. At most one major per
release train, with every removal and its replacement in the release notes.
There is no dual-major dispatch and no deprecation window, so every major is a
coordinated flag day for installed apps; the upgrade names its casualties
first. An app keeps working inside a major if it uses only `ctx`, registers
only declared ids, and stays inside `dataDir` and its granted roots;
`hearthscale doctor` fails an app whose bundle imports anything but
`@hearthscale/app` and Node core.

`@hearthscale/app` ships as published type definitions, the schema and
documentation; the implementation stays inside the closed programs. This is
the shape that lets Obsidian be closed source, free and login-free with a large
ecosystem, and it is why `packages/app-sdk` is the only package with a
stability promise.

### 7.6 Dev loop and tooling

```
npm create hearthscale-app my-app
cd my-app && npm run dev          # runs `hearthscale dev .`
```

`hearthscale dev` finds the running daemon through `hearthp.json` or starts a
scratch one under the OS temp path keyed by the project path (never inside the
project folder); registers the folder through `POST /app/dev { path }`, which
is refused unless the daemon was started with `--dev` and raises a card naming
the resolved path before any code runs. The terminal is the surface that
answers that card: the CLI shows the resolved path, asks once, and answers the
ask; a path answered once stays approved while that daemon runs, so the watch
loop's re-links raise no second card. The CLI bundles `backend.ts` and
`ui.tsx` with the SDK's esbuild preset; watches; on change rebuilds, restarts
that one host, re-hashes the bundle and streams the app's logs, RPC errors and
asks into the terminal. A dev-linked app is exempt from quarantine. `hearthscale pack`
produces the distributable folder plus a `sha256` manifest and the import
list. `hearthscale doctor` prints the API major, the resolved capabilities,
the tool-definition budget per agent and every declared id with its status.

### 7.7 Errors

| Code                                                | User card                                                        | What the model sees                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| `manifest.invalid` / `manifest.changed`             | "could not be loaded" / "asks for more than you approved" (diff) | —                                                                   |
| `api.mismatch`                                      | one of the two update cards                                      | —                                                                   |
| `activate.threw` / `activate.timeout`               | "failed to start"                                                | —                                                                   |
| `backend.crashed` / `backend.unresponsive`          | "stopped" plus Restart                                           | one tool error for the turn                                         |
| `app.disabledMidTurn`                               | "was turned off during a reply"                                  | —                                                                   |
| `capability.denied`                                 | "asked for something it did not declare"                         | —                                                                   |
| `tool.invalidInput` / `tool.threw` / `tool.timeout` | —                                                                | the message, `isError: true`                                        |
| `tool.limit`                                        | "The reply used too many steps"                                  | the turn ends                                                       |
| `consent.refused` / `consent.unattended`            | — / notification                                                 | "The user did not consent" / "nobody was available to approve this" |
| `connector.notGranted` / `connector.unavailable`    | "wants <connector>"                                              | "the <slot> connector is not connected"                             |
| `reader.failed`                                     | "<format> reading failed — <app>"                                | "the reader for .<ext> is not available"                            |
| `sandbox.violation`                                 | card naming the path or host                                     | the violation text; one retry allowed                               |
| `budget.tools`                                      | "Too many tools for this model"                                  | the turn is refused                                                 |
| `storage.full`                                      | "The disk is full"                                               | the turn is refused                                                 |

An app failure never takes down the daemon or another app. An app failure is
never silent. The model is always told in words it can act on. One failure,
one code, the same text in the log, the settings row and `hearthscale dev`.

**Crash containment.** A tool body that throws becomes `{ isError: true }`. A
host that dies mid tool call yields `backend.crashed`; if the tool was
`mutating` the turn ends and the entry names the unknown on-disk state,
otherwise the turn continues with that app's tools marked unavailable and the
model told once. No acknowledgement for 3 s marks the host `unresponsive`.
Per-call deadlines (30 s default, 120 s for tool bodies, per-tool override)
stop while an ask raised by that call is open. A turn ends at 40 tool-call
rounds or 5 consecutive tool errors with `assistant { stop: 'tool-limit' }`.
Core-to-host requests are serialized per session; sandbox-provider calls ride
their own channel with their own `runId`, because a tool body that calls
`sandbox.exec` needs the core to reach the same host while the session chain
is occupied by that very call.

**Fences on the host.** The child is forked with `--permission
--allow-fs-read=<appDir,grantedRoots> --allow-fs-write=<app-data/<id>,sessionTmp>`
and a minimal environment (`PATH`, `HOME`/`USERPROFILE`, `HEARTHSCALE_APP_ID`).
Measured with Node 22.16: that flag set makes `child_process`, `new Worker` and
`process.dlopen` fail, which would delete the promises an app's own sandbox
and native memory need, so each further permission is bound to a manifest
field and its own card line: `uses: 'exec'` → `--allow-child-process` ("runs
programs on this computer"); `addons` → `--allow-addons` ("loads native
code"); `worker` → `--allow-worker`. Node's own documentation says the
permission model gives no guarantee against malicious code; it is a bug
fence, and an app holding `exec` has only the OS sandbox (§9) as a boundary.
The card says exactly that.

### 7.8 What the API does not expose

No loop: no `beforeModelCall`, no context transform, no message rewriting, no
custom turn driver; an app composes an agent and the runtime runs it. No
consent bypass and no consent answering, not even for its own asks. No grant
widening: `roots.request`, `connectors.request` and `ask` may only request a
subset of what the manifest declared. No other app's data: no path into
`sessions/`, no other app's `dataDir`, store, secrets or events, no global
event firehose. No inference provider registration at runtime and no model
credentials in the app process: `models` and `providers` are manifest
declarations the inference plane resolves, and a key travels from a paired
surface to the inference machine's keychain without passing through the app.
No raw connector clients, transports or tokens. No filesystem outside granted
roots and no network outside `disclosures.network`. No access to the shell's
realm, DOM or token. No session-store handle, SQL or table names. An author who
wants a different agent loop writes a different backend on the same runtime;
that is the line that keeps consent enforceable.

**An app never rigs a runtime capability up out of its Node access** — no
private timer instead of a schedule, no direct OS notification, no own
transcript store. What the runtime provides is disclosed on the enable card,
listed in settings and revocable; what an app improvises is invisible, and an
app found doing it is quarantined.

### 7.9 What the core provides

Two rules bound this table: the runtime owns a service only when a sentence in
this document requires it, and only when two apps would otherwise invent it
and inventing it badly would break an invariant.

| Service                                                                | Provided by                                                                         | Interface                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Turn loop                                                              | core, mandatory, not replaceable                                                    | `runTurn`, with the round and error caps above                                                                                                                                                                                                              |
| Tool registry and consent gate                                         | core, mandatory                                                                     | every call passes the decision of §4.4 before a body runs                                                                                                                                                                                                   |
| Core tool kit: `read`, `write`, `edit`, `find`, `bash`, `create_image` | core, opt-in per app, over a `RootId`                                               | `ctx.tools.file(root) / shell(root) / image()`                                                                                                                                                                                                              |
| File-format readers                                                    | core registry; apps may add                                                         | `ctx.files.read(handle, { page })`; PDF via `unpdf` is the first core reader (§7.10)                                                                                                                                                                        |
| Consent, grants, asks, the authority log                               | core, mandatory                                                                     | §4                                                                                                                                                                                                                                                          |
| Sessions and the log                                                   | core, mandatory                                                                     | §5; apps never write session files                                                                                                                                                                                                                          |
| Sessions capability                                                    | core, opt-in                                                                        | `ctx.sessions.*`, scoped to the calling app; cross-app spawn behind a grant                                                                                                                                                                                 |
| Memory: per-session and app-scoped                                     | core                                                                                | `store.sessionGet/Set`; `ctx.store` + `dataDir`                                                                                                                                                                                                             |
| Memory: account-wide                                                   | first-party app                                                                     | a connector, grant-gated                                                                                                                                                                                                                                    |
| Skills and prompt layers                                               | core, opt-in                                                                        | `SKILL.md` folders; `a.prompt.layer` with declared volatility                                                                                                                                                                                               |
| Compaction                                                             | core, mandatory, tunable                                                            | an entry, not a rewrite; runs on the turn's signal with the idle deadline; on headroom, never on a turn count; tool-result pruning first, which costs no inference; it runs where the tokenizer and the window are, so the count it acts on is the engine's |
| Scheduler and heartbeat                                                | core, opt-in                                                                        | declared in the manifest, created at runtime under a grant; the core owns the timer                                                                                                                                                                         |
| Notifications                                                          | core, opt-in                                                                        | `ctx.notify`; the runtime itself notifies when an assistant message lands in a session no surface is viewing, and activating it opens that session                                                                                                          |
| Deep links (`hearthscale://`)                                          | deferred                                                                            | `SOMEDAY.md`; the notification click is its first emitter                                                                                                                                                                                                   |
| Browser                                                                | first-party app                                                                     | publishes a `browser` connector (§7.11)                                                                                                                                                                                                                     |
| Secrets                                                                | core, opt-in                                                                        | `ctx.secrets`, app-private, OS keychain, no plaintext fallback                                                                                                                                                                                              |
| Connectors (MCP)                                                       | core, opt-in                                                                        | §8                                                                                                                                                                                                                                                          |
| Sandbox                                                                | core provider, app-replaceable                                                      | §9                                                                                                                                                                                                                                                          |
| Inference                                                              | core, mandatory path                                                                | §10                                                                                                                                                                                                                                                         |
| Identity, pairing, transport                                           | core, mandatory                                                                     | §4, §6                                                                                                                                                                                                                                                      |
| Chat                                                                   | first-party app, shipped enabled; `bundled/chat`, installed into `<data>/apps/chat` | the same contract as any app; its transcript, composer and branches run on `@assistant-ui/react`, used headless (§12)                                                                                                                                       |
| Router                                                                 | first-party app, later                                                              | §10                                                                                                                                                                                                                                                         |

**Adding a capability later without breaking an app** is one of three things:
a new reader declared in a manifest and dispatched behind `read`; a new `uses`
string with a new optional `ctx` member; or a new entry type in the log. All
three are additive, and an app that never mentions them keeps working because
it reaches files only through `read` and capabilities only through `ctx`. **A
model-only capability raises no card**: image generation reads nothing the
user owns, runs no process and opens no network, and the core alone writes its
output into the session's `files/`, so it never asks; voice, when it lands,
inherits the rule.

**A connector is a named source of tools that the runtime owns.** Most are MCP
servers; a first-party app may publish one too. That single reuse gives the
browser, account-wide memory and anything later an authorization path that
already exists.

### 7.10 File formats

`read` is the single door. Text files are read with the existing caps (2,000
lines, 50 KB, `offset` paging, NUL-byte and `%PDF-` detection). **PDF text is
extracted inside `read`** with `unpdf` (MIT, 2 MB, zero dependencies, pdf.js
pre-bundled): dispatch on the magic bytes, walk pages one at a time, stop at
the caps, and reinterpret `offset`/`limit` as first page and page count.
Measured under this repo's Electron: 296 ms and +46 MB to fill the 50 KB cap
from an 8 MB, 1,044-page document; parsing it whole is 3.6 s and 249 MB, and
98% would be discarded. **Write no reading-order sorter**: pdf.js emits text
in content-stream order and across 25 real documents three engines agreed on
token order at a median of 100%; a y-then-x sort welded the columns of a
two-column paper and a column-aware version destroyed an invoice table. If a
document ever comes out scrambled, the answer is the PDF's own structure tree,
not a geometric guess. **A PDF with no text layer returns a message naming the
page count and the zero count**, never an empty string; the check costs 6–24
ms per document. **No OCR** inside `read`, ever: it is a rasteriser, an engine and
a reading-order algorithm behind a 13 MB payload, and one web PDF in five is a
pure scan; if built it is tesseract.js behind an explicit user action. MuPDF is
AGPL and returns zero characters on a truncated file; `pdf_oxide` relocated a
paper's title 1,400 characters into its introduction and was the slowest
engine; a separate `read_pdf` tool or retrieval over embeddings re-implements
what the caps already bound. PDFium as WASM was 1.5–2.1× faster at identical
quality and stays on the shelf as a speed upgrade. Untested: right-to-left and
CJK documents, encrypted files, rotated pages, table structure. Reader output
is marked as untrusted document content, and a PDF may carry text a human
never sees in the preview — a named risk, with "show the extracted text" as
the later answer.

**A reader is a claim on the user's files and is disclosed as one.** It binds
to the declaring app's own reads by default; serving every app's reads of an
extension needs a **promotion** card and a revocable settings row that shows
which app serves which extension. When two apps claim one extension the user
chooses. A reader never claims an extension a core reader claims. A reader
failure is never the calling app's failure: the core answers `{ text: '',
unreadable: '…' }`, the settings row names the broken app, and a quarantined
app loses its claim. Office formats are a later reader with no contract change.
`write` and `edit` are atomic: write to a sibling, then rename.

### 7.11 The browser

The in-app browser is the shell's own Chromium, **one persistent profile**:
cookies, logins and storage survive restarts, so the agent navigates as the
user once the user has signed in there. Cookie import from other browsers is
parked (`SOMEDAY.md`). The browser tools are a first-party plugin that
publishes a `browser` connector, shaped after browser-use: the page reaches
the model as an **indexed state** (one line per visible interactive element,
`[12]<a href=/pricing>Pricing</a>`, with the visible text between), and the
actions take that index — `navigate`, `search`, `show`, `go_back`, `state`,
`click`, `input`, `send_keys`, `scroll`, `find_text`, `search_page`,
`find_elements`, `dropdown_options`, `select_dropdown`, `extract`,
`evaluate`, `wait`, `screenshot`, `close` — all `outbound`; `click`, `input`,
`send_keys` and `select_dropdown` `mutating`. Every action returns the fresh
state. An app holding the slot composes its own tools on top and declares
browser use in its manifest. The agent browses quietly: the first call binds a
hidden tab to the session on the one profile and the right panel stays closed.
When the user asks to see the page, `show` lists the tab, marks it as driven by
the app, and opens the panel with it in front, where it stays through the
navigations that follow. The commands ride the session event
stream to the client that owns the tab and results return over
`POST /app/:id/call`, which is why it works unchanged when the tab and the
tools are on different machines.

- **The client holds only what needs the webview** (decided 2026-09-02). The
  driver's command set is `open` (bind the session's tab, creating it when
  there is none, and navigate it with the wait for the page to settle),
  `close`, `evaluate` (run a script, with an optional settle for the
  navigation it may start), and `screenshot`. Every piece of page logic — the state walk, typing,
  keys, scrolling, extraction, the screenshot overlay — is a script the
  plugin sends through `evaluate`. Nothing a plugin can carry lives in the
  client.

- **The handoff is the payoff.** A login wall or a bot check is not a dead end
  and is never defeated: the tool raises an ask, the human takes the visible
  tab, solves it, and the agent continues. Working around bot detection is
  something this product does not do.
- **The first read of an authenticated origin asks once per origin** and is
  recorded as a grant; it is the one brake on "the app that holds the browser
  slot reads your mail".
- A page's self-description is never believed: page-declared tools, when the
  WebMCP standard leaves the flag stage, are third-party tools under ordinary
  consent (`SOMEDAY.md`).
- **An app may drive a tab it did not open** (decided 2026-09-02). A user who
  opens a tab and then asks about it is handing that tab to the agent; the
  session's driven tab may be one the user opened, and the driven mark shows
  who is at the wheel either way.
- **Quiet by default, shown on request** (decided 2026-09-02, reversing the
  same day's headless-open decision): the agent's tab is hidden and the panel
  closed until the user asks to see the page — "open it up", "show it", "pull
  up" — which is the one job of the `show` tool. Showing is a tool of its
  own, not a flag on navigation, because a small model ticks a flag it does
  not need but only calls a tool the request names. A shown tab is listed,
  marked as agent-driven, and stays in front for the rest of the task.
- **The `browser` connector is app-backed** (decided 2026-09-02): a third
  connector transport `{ kind: 'app', app }` beside `stdio` and `http`. The
  providing app's enablement is the connector's lifecycle, tool calls ride the
  existing app-host channel, and the slot, bind card, per-connector grants and
  tool pinning apply unchanged. No MCP process, no new auth path.
- **A publisher with no agent and no main view is a plugin, not an app**
  (decided 2026-09-02, `isPlugin` in `contract/src/app.ts`). An _app_ is
  something the user opens — it has an agent or a main view and appears in the
  sidebar. A _plugin_ only publishes a connector for other apps to bind; it
  has no window of its own, never appears in the sidebar, and lives in a
  separate **Plugins** section of settings. The browser is a plugin. An app
  that publishes a connector but is also interactive stays an app. The
  distinction is derived from the manifest, not a declared field.
- The client never fetches chrome from a third party: favicons, fonts and
  icons are vendored or proxied by the daemon. `packages/ui/src/theme.css`
  still imports JetBrains Mono from Google Fonts; Slice 3 vendors it.

---

## 8. Connectors

**Install once, authorize per app.** A connector is one configured MCP server,
owned by the daemon for the whole install. `<data>/connectors.json` replaces
`mcp.json` (deleted, not migrated). Each entry names a transport (`stdio`
command or `http` URL), an enabled flag, timeouts, and `envSecrets` mapping an
environment variable to a **keychain reference** that must match
`connector:<own id>/*`; the value is never in the file, and the settings UI
prompts with a masked field. Each connector gets `<data>/connectors/<id>/` as
`HEARTHSCALE_CONNECTOR_DIR`, so servers that insist on files keep them inside
the data root. Ids are immutable; a rename is a new connector.

- **States**, published as `connector/status`: `disabled → connecting →
connected | needs_auth | needs_client_registration | failed(error)`. Connect
  and disconnect happen at runtime. A dropped connection reconnects with
  backoff (1 s to 60 s, ten tries, then a Reconnect button). Connect 30 s,
  tool call 120 s, both configurable; an idle timeout that progress
  notifications reset; cancellation reaches the server.
- **A connector process is fenced** under a core sandbox policy where the OS
  can fence a spawned process: write allowed only inside its own folder,
  deny-write on the rest of the data root and on `<data>/apps`, network limited
  to its declared endpoints. Third-party `npx` packages are the least trusted
  component in the design. **On Windows the fence does not apply to
  connectors** (decided 2026-09-02): the sandbox account cannot execute a
  command binary outside its working tree, so a `node`/`npx` server never
  starts under it — the same limit §9 documents. There a connector runs as an
  ordinary child process with the user's permissions, isolated by process and
  by the consent gate (every connector tool is outbound, so it asks unless the
  skip is set), matching what Claude Code ships by default; the trusted core
  stays outside any sandbox regardless. macOS and Linux grant reads by path
  without that limit, so the fence holds there. The choice is per platform
  because the OS sandbox is honest about what it can hold (rule 10).
- **Slots.** An app declares slots, never connector ids. The user binds a slot
  to one installed connector at enable time or through a `connector.bind` ask,
  whose two host-owned actions are "choose an installed connector" and
  "install one". The record is `connector-grants.json`: `{ app, slot,
connector, tools, disabled? }`. Tools reach the app as `<slot>_<tool>`, so prompts
  survive a rebind; a disabled binding contributes no tools (`DESKTOP.md` D11). The app never receives the client, the transport, the
  token or the connector list; the chat app declares slots like any other.
- **Every connector tool is treated as outbound** (§4.4). Silence comes from a
  per-connector durable grant or the skip. Two cards survive the skip, because
  they name something the user has never seen: the first use of a new tool
  name, and a changed tool description. `tools: '*'` binds to the set seen at
  grant time; on `tools/list_changed` a new name enters a pending state the
  user accepts on a card, in bulk if they like, never silently. A connector's
  tool description is pinned with the grant and a changed description raises
  the same card, because a rewritten 400-character description otherwise slips
  into every bound app's prompt.
- **Every outbound host check** — OAuth discovery, `disclosures.network`, a
  sandbox `hosts` policy — refuses private and link-local ranges and re-checks
  the host on every redirect, not only on the first URL.
- **OAuth for HTTP connectors.** The **surface** opens a loopback listener on
  its own machine and posts its `redirectUri`; the daemon runs discovery (RFC
  9728, then RFC 8414/OIDC), client identity (pre-registered, then the hosted
  Client ID Metadata Document, then dynamic registration), PKCE and `state`,
  and returns `{ loginId, authorizationUrl }`; the surface opens the browser,
  receives `code`, `state` and `iss`, and posts them back; the daemon validates
  and redeems with a verifier that never left it. Only `http://127.0.0.1:<port>`
  and `http://localhost:<port>` redirects are accepted; `redirectUri`, `state`,
  the verifier and the initiating principal are bound to one single-use
  `loginId`; a card names the connector, the issuer and the port before the URL
  is issued; metadata discovery refuses private address ranges. Tokens go to
  the OS keychain keyed `(connector, issuer)`; with no keychain the connector
  reports `failed`. Tokens are refreshed at half their lifetime whenever the
  daemon runs. `hearthscale connector login <id>` hosts the listener on the
  platform machine for an install where no surface attaches.
- **The hosted client document.** One static JSON at an HTTPS URL we control
  names the client and its redirect URIs. Its hash is pinned in the shipped
  build and a mismatch is refused; the domain carries a registry lock. It is
  fetched by authorization servers, not by users, and it is not on the hot
  path. Until the document is deployed (2026-09-02), the identity ladder runs
  pre-registered `clientId` → dynamic registration → `needs_client_registration`;
  the hosted step slots between the first two when the document ships.
- **The scheduler checks connector health before it fires**: a trigger whose
  required slot is `needs_auth` is deferred, written as one `app` entry and
  raised as one notification, never retried in a loop.
- **The tool-definition budget, narrowing first and refusal last.** The loop
  sends every definition on every request and the chat model on this machine
  has a 16,384-token context. In order: `a.tools.connector(slot, { include,
max })` narrows at composition; the bind card shows a measured token cost per
  connector; `hearthscale doctor` prints the budget per agent; descriptions
  are clamped to 400 characters; and only then is the turn refused with
  `budget.tools` and per-connector counts naming what to narrow. The threshold
  is a relationship, not a constant: the connector budget is what remains after
  the mandatory block — the core tools plus the app's own — clears the floor,
  and `hearthscale doctor` prints both numbers. A refusal writes `assistant {
stop: 'refused' }` and emits `notify`, so a scheduled turn fails visibly.
  Deferred loading with a `find_tools` tool is kept open for a model that can
  search well; a 7–14B local model is not that model today.
- Connector results are capped as a fraction of the model's context and
  spilled to `files/`; an MCP `isError: true` is a failed call; non-text
  content becomes an attachment or a one-line note, never base64 in the
  window; a server-driven round trip inside one tool call is bounded so it
  cannot escape the turn's round cap.
- **MCP is the outward boundary only.** It has no sessions, only untrusted
  annotations for consent, no component library, and no memory, skills or
  prompt layers, so it cannot be the app contract. An inward tools-only MCP
  tier stays shelved with a named trigger: the first app whose author cannot
  write TypeScript.
- **Web search** is a connector question, not a core tool. No core `search`
  or `fetch` ships; an app brings its own search tools or binds a search
  connector, and the default provider (Exa is the likely choice) is an open
  decision with a legal half. Until it is decided, nothing that sends a query
  to a third party ships enabled. A connector presented as a built-in is a lie
  the connector list cannot correct; defaults live in an editable file, never
  in a constant.

---

## 9. Sandbox

```ts
interface SandboxPolicy {
  cwd: string;
  fs: { denyRead: string[]; allowRead: string[]; allowWrite: string[]; denyWrite: string[] };
  net:
    | { mode: 'none' }
    | { mode: 'loopback'; ports: number[] }
    | { mode: 'hosts'; allow: string[]; deny: string[] }
    | { mode: 'all' };
  env: { inherit: 'none' | 'path'; set: Record<string, string> };
  limits: { wallMs?: number };
}
interface SandboxCapabilities {
  fsRead: 'enforced' | 'none';
  fsWrite: 'enforced' | 'none';
  net: 'enforced' | 'hosts' | 'none';
  process: 'tree' | 'none';
  status: string; // shown verbatim in settings and on the card
}
```

A provider answers three RPC methods — `sandbox.probe`, `sandbox.prepare`,
`sandbox.exec` — and `exec` has the `{ runId }` plus `run/output` plus `wait`
shape of every long call. **The host computes the policy; a provider only
enforces it.** Inputs: the app folder (read), `app-data/<id>/` (write), the
rest of the data root and other apps' folders (denied), the deny-read set, the
user's granted roots, the session cwd, the manifest's network endpoints. An app
never authors a policy. **`prepare` throws rather than degrades**: a weaker
mode that looks like a boundary is the fallback rule 10 forbids.

- **Bundled provider: `@anthropic-ai/sandbox-runtime`** (Apache-2.0) behind
  this interface. It is the only implementation covering all three platforms
  with a policy model that matches this one field for field: macOS
  `sandbox-exec`; Linux bubblewrap plus seccomp, with static binaries bundled
  so no `apt install` is asked of the user; **Windows a dedicated local
  account plus Windows Filtering Platform rules plus additive ACLs**, which
  needs **one elevated step at install** with a clear opt-out and a settings
  switch to run it later. Codex and Claude Code's sandbox do exactly this on
  Windows; nothing else fences reads, writes and network there. Known limits
  to document: per-user tool installs (nvm, Scoop, `%LOCALAPPDATA%\Programs`)
  are invisible to the sandbox account unless allowed; mapped drives are
  absent. The library is a research preview and is pinned behind this one
  seam. Connector processes run under the same provider.
- **Windows ACLs are stamped, so the working tree is what gets fenced, not
  the whole home.** Each Windows read/write allow is an inherited ACE the
  sandbox account gains on that tree; a whole-home root (`~`, ~3M files here)
  costs about fourteen seconds to stamp, a project folder milliseconds. So
  the enforced fence grants **the session cwd** (the working tree the agent
  runs in) and the paths a card approved — never a blanket home grant — and
  the deny-read set is stamped only where it carves an allowed tree (a deny
  outside every grant is structural already, since the account starts with no
  reach). Two consequences, both verified on Windows 2026-09-02: a shell
  rooted at `~` pays a one-time home-stamp on its first command — ~14 s for
  ~3M files, but on a home holding a synced folder (Dropbox locks every
  entry) it runs past srt-win's 60 s grant timeout and the command fails, so
  the chat app roots its shell at a small `~/Hearthscale` workspace instead
  (created on first use, stamped in milliseconds) while its file kit reaches
  the rest of home unsandboxed, and a command touching a file outside the
  workspace raises the violation card (decided 2026-09-02); and the sandbox
  account **cannot execute a command binary outside its working tree** —
  srt-win grants ancestor traverse only for the working tree, not for
  arbitrary `allowRead` paths, so a spawned `node`/`npx` server never starts
  under it, even from `Program Files`. Rather than leave connectors broken,
  Windows runs them unsandboxed (§8): the trusted core stays outside a sandbox
  regardless, and a connector is isolated by process and the consent gate, at
  the level Claude Code ships. The security-critical shell properties hold: the
  fenced shell writes only its workspace, reaches no un-approved host, and its
  stdout is clean of runner output (so MCP framing survives). macOS and Linux
  grant reads by path without stamping, so the connector fence holds there.
- **Two tiers, and the quiet tier is the point.** With read, write and network
  enforcement, a shell call first runs in a quiet tier — reads everywhere
  except the deny-read set, writes only session temp and `app-data/<id>/`, no
  network — silently, because a process that cannot write or connect is a
  read; this is step 4 of the decision in §4.4. On a violation the loop raises a card naming the denied path or host
  and re-runs in the consented tier; the quiet run had no side effects, so the
  retry is safe. The quiet run has a 10 s wall deadline; a longer command goes
  straight to the consented tier with the card labelled "not pre-checked".
  Without enforcement there is no quiet tier and `bash` asks on every call,
  labelled "unsandboxed" — unless the skip is set, which the settings page
  says beside the switch (§4.4).
- **App-provided sandboxes.** `sandbox: 'own'` makes the provider the app's
  own code, running inside the host's policy, so it can narrow and never
  widen; its `probe()` is diagnostics, not authority, and every tool that runs
  under it is ask-tier, with the card naming the sandbox. A VM-backed provider
  may implement an optional `mount`.
- The `assistant` entry records `sandbox: 'core' | 'app:<id>' | 'none'`
  (§5.2), so a transcript says what fenced the turn.
- Memory and CPU limits beyond wall-clock and output caps (Job Objects,
  cgroups) are added when an app misbehaves, not before.

---

## 10. Inference

Apps reach models through `ctx.models` and nothing else. There is no provider
registration API: an app registering an inference upstream would mix the
planes and void per-turn disclosure.

- **The core holds one `InferenceProvider` per configured inference client**
  and the model catalog from `hearthd`'s control API. An agent names a
  **role** (`chat`, `utility`) or a model the app itself declared; the core
  resolves it. Today the renderer fetches the bundle from `127.0.0.1:7283`
  itself; that becomes the core-owned model list on `GET /hello` and the
  relayed `GET /inference/*` routes, so the client is a pure platform client
  even when `hearthd` is remote.
- **Loopback now, iroh with pairing.** On one machine `hearthd` is reached on
  its well-known loopback port. On another machine the platform is a
  requester of `hearthd` exactly like any device: it dials by endpoint id, is
  approved once on `hearthd`'s machine through `hearthd`'s own grant flow, and
  speaks the identical contract inside an iroh stream. One protocol, two
  transports, and the loop cannot tell them apart. The directory service
  (§11) offers the account's inference endpoints so the choice is a click.
- **A model stream has an idle deadline.** `complete()` passes only an
  `AbortSignal` today and reads to end, so a sleeping `hearthd` on a third
  machine hangs the turn forever. Sixty seconds with no progress signal — a
  chunk or a prefill heartbeat — aborts the request and ends the turn with
  `assistant { stop: 'error' }` naming the machine that went away. Context
  overflow is a structured code the compact-and-retry-once path keys on, never
  a match on the upstream's prose. The context length used by budgets is the
  engine's effective value, never the catalog's claim.
- **Compaction runs on the turn's own signal** with the same idle deadline;
  today `maybeCompact` uses a fresh, never-aborted signal.
- **Where a turn's inference runs is known before it runs.** The resolved
  provider id is on every turn before the first token, and a cloud provider
  carries `location: 'cloud'` in the model list, so a client can show both
  before a turn that reads local state starts (Slice 6 client wiring). Role
  resolution is automatic and does not consider what a turn will read; the
  disclosure before the turn is the user's brake.
- **`model/residency`** on the event stream carries load state, so a surface
  can draw the loading state a model swap costs on consumer hardware.
- **App-declared models are second-class on purpose**: namespaced
  `app:<id>/<model>`, never router targets, requested only by the declaring
  app, sha256-verified by `hearthd`'s downloader, counted by its residency
  planner. **App-declared cloud providers** are declarations; the key travels
  from any paired surface to the inference machine's keychain over a write-only
  route the inference project owns, and `hearthp` holds only the reference it
  returns; provider models carry `location: 'cloud'` and are rendered visibly
  distinct.
- Bring-your-own-model is tolerated, not supported: nothing breaks when a
  technical user swaps a file, and there is no UI for it.
- **Prompt caching** matters more than throughput on a personal machine: the
  loop re-sends long shared prefixes every turn. The generation request carries
  a stable session key so `hearthd` can pin a session to an engine slot; the
  mechanism is `hearthd`'s.
- **The router, split.** Role resolution is the core's; the residency plan and
  the prompt cache are `hearthd`'s. The core names a role and never an engine,
  a file or a slot. Task classification and specialist delegation become a first-party app
  that spawns or continues specialist sessions through the sessions capability,
  with child grants derived from the parent's and narrowing only. The router
  is the completeness test: if the router cannot be an app, the contract is
  too thin. A second test: a proactive assistant with schedules, heartbeat,
  notifications and the browser is an app, not a runtime fork.
- Voice is a v0.5 capability; the `parts` shape (§5.2) reserves its place;
  recordings live in `sessions/<id>/files/` under the artifact budget; formats,
  streaming events and the first surface stay open. Embeddings — per model on
  `llama-server` or one resident small model — are decided with the first
  memory work.

---

## 11. The directory service

`apps/api` and `packages/db` survive as the **device directory**, the download
endpoints and the waitlist, and nothing else: an account maps to its devices'
iroh public keys so a second device can offer "your computers" instead of a
hand-copied ticket. Possession of the listing grants nothing; pairing (§4.2)
and `hearthd`'s grants still gate every connection. Linking is optional;
nothing local requires an account. On the platform the Account card is either
unlinked (one "Sign in and link" button) or linked (account name, the account's
other computers, Unlink), over the `/account/*` routes of §6.3.

Device linking is poll-based and loopback-free because the daemon may have no
browser and no trustworthy redirect; connector OAuth (§8) relays through the
surface's loopback because a surface always has both. The two shapes are
deliberate, not an inconsistency.

- **The flow is kept whole**: loopback-free, poll-based (RFC 8628's shape),
  bound to the device key. `POST /api/link/start { endpointId, name,
codeChallenge }` → `{ linkId, nonce }`; the device opens the browser; the
  signed-in user approves on a page the api serves; `POST /api/link/complete {
linkId, codeVerifier, signature }` → `{ deviceToken }`. The link id proves
  nothing; completion needs the verifier and an ed25519 signature over
  `hearthscale-link:{linkId}:{nonce}`; approval needs a signed-in session
  (Better Auth, Google only); link ids are single-use, expire in ten minutes,
  burn on a failed attempt, and `start` is rate-limited per IP; the device
  token is bearer, device-scoped, hashed at rest and authorizes exactly
  listing the account's devices and unlinking itself.
- **What changes.** The directory lists **`hearthp`** endpoints (and `hearthd`
  endpoints for inference pairing); a machine has two identities and the row
  gains a `kind`. The linking client moves from `hearthd/link.rs` into
  `hearthp`. The device token moves into the keychain under a `core:` prefix
  and the JSON file is deleted. The api-served approval page is permanent and
  is styled from the brand assets. The four relay-era tables (`device`,
  `pairingCode`, `conversation`, `message`) and the relay-era routes
  (`devices.ts`, the admin activity views) are pruned in Slice 1.
  `lastSeenAt` is dropped: a timestamp that leaves the machine is telemetry.
- It has never run against the deployed api, because the api deploys from
  `main` and this branch does not merge. It gets a slice and a line in the
  release script. The domain that hosts it and the OAuth client document is
  one hardening decision (registry lock, CAA).
- The operator-console question — whether a zero-knowledge product should have
  an admin view over other people's accounts at all — stays open (§14).

---

## 12. Repository and naming

```
packages/
  contract/        the inference contract, the session-API major and event vocabulary, app.schema.json
  app-sdk/         @hearthscale/app — defineApp, tool, p, AppContext types, the esbuild preset;
                   the only package with a stability promise
  agent/           loop, prompt/{system-prompt, layers, skills}, session/{jsonl, index},
                   tools/, readers/, compaction/ — no I/O beyond the store
  platform/        identity, pairing, grants, the consent broker, the app supervisor, the connector
                   supervisor, the sandbox seam, the Hono app, the event log, the transport worker
  client/          the typed client for the session API, used by the desktop and by app UIs
  ui/              the design system (pure React, never imports Electron); the chat layer is
                   @assistant-ui/react, used headless — its runtime and unstyled primitives, none
                   of its styling, driven by ExternalStoreRuntime over the session and event API
  db/              the Postgres layer behind apps/api
apps/
  hearthp/         the daemon: entry, listeners, lifecycle, paths, the secret store, the hearthscale CLI
  desktop/         the client only: windows, chrome, app realms, OS bridges, the webview surface
  inference/       the Rust workspace: hearthd and the server app's shell
  api/             the directory service, the download endpoints, the waitlist
  landing/         hearthscale.com
bundled/
  chat/            the default chat app, in the app folder format
  browser/         the browser connector, as an app
examples/
  coding-app/      the reference third-party app: diff panel, own sandbox, own memory, the mail slot
tools/
  create-hearthscale-app/
docs/              PLATFORM.md and SOMEDAY.md
web/brand/         brand assets and the scripts that regenerate them
.design-sync/      the design vocabulary — the frontend's source of truth
infra/caddy/       the public router for the site and the api
```

The chat layer's dependency is pinned beside the iroh binding, the sandbox
library and `node:sqlite`: `@assistant-ui/react` is pre-1.0, ships inside the
served `@hearthscale/ui` module graph so one copy serves every app realm, and
is never wired to its hosted persistence — conversations never touch our
servers. Transcript elements stay ours through `asChild` and so carry the
`hs-*` class names. The one reference implementation of a chat client over a
session and event API is `react-opencode`: read it, depend on nothing.

TypeScript, because every comparable harness is TypeScript (pi, opencode,
openwork, DeepSeek Harness, Claude Code, Gemini CLI); Rust stays on the
inference side. The closest existing shape to this platform is DeepSeek
Harness's everything-is-a-plugin design, worth studying. The client stays
Electron for one reason: one realm per app needs one known Chromium on all
three systems; the earlier reason — the harness needed Node in the main
process — died when the backend became `hearthp`.

`packages/contract` is the one artifact the inference project and the platform
share; the platform publishes it and the inference project pins a version. The
per-OS code of both `apps/hearthp` and `apps/desktop` lives under a
`platform/{windows,macos,linux}/` folder behind one interface, and nothing
outside it branches on `process.platform`. `packages/ui` must never import
Electron: the browser panel's chrome is pure React with a surface slot the
desktop fills with a `<webview>`. The daemon is packaged with its own Node on
the Electron runtime's major, because `node:sqlite` is experimental and its
SQLite version moves with the runtime; the daemon and the client must not run
on different SQLites.

**What leaves `apps/desktop`.** `main/chat.ts` becomes `bundled/chat`. The
MCP wiring becomes the connector supervisor. The data-root half of
`main/platform/*` moves to `apps/hearthp`; the window and theme half stays. The
three secret-store methods that all throw today become an injected
`SecretStore`. Model resolution from the bundle moves to the core. The token
over `additionalArguments` becomes the keychain plus `hearthp.json`. The
renderer's direct `hearthd` fetches and its `controlUrl` hand-out go. `file://`
previews and `openPath` on platform-machine paths become `GET /fs/bytes` and
the client's `open`. `dialog.showErrorBox` plus `app.quit()` becomes a status
on `GET /hello`.

**Naming.** Three classes. User-facing and developer-facing names carry the
full brand: the product, the `hearthscale` CLI, `@hearthscale/app`,
`@hearthscale/ui`, `app.json`, the `hearthscale://` scheme when deep links
land, the ALPN `hearthscale/platform/1`, and every `HEARTHSCALE_*`
environment variable.
Internal binaries keep the `hearth` stem: `hearthd` and `hearthp`. The two
daemon names differ by one letter and run at once; log lines, error text and
service names always carry the full binary name so they cannot be confused.
The trademark check (Blizzard's _Hearthstone_) is due before `@hearthscale/app`
is published. A rename would now touch an npm scope, a CLI on a user's PATH,
two service names, a lock file, a log path, an ALPN string and a URL scheme,
and under the break policy a changed default is a flag day.

**Design.** The frontend project owns `.design-sync/` (the vocabulary) and
`packages/ui` (its implementation, the only source of UI components). This plan
owns one thing there: the mechanical token-drift check in `hearthscale doctor`,
and the rule that removing a check is recorded as a loss, never as a new state.
The avatar rig is vendored, and no theme, app or client patches it; presets and
colorways are spec JSON only.

---

## 13. Build order

**Three foundations, then five capabilities.** Slices 1 to 3 build the ground,
the log and the app contract; Slices 4 to 8 add connectors, the sandbox, remote
reach, readers with the clock, and the browser. Each slice ships alone, is
verified by hand through the real client, and is the daily driver for a week
before the next starts. Steps from two slices never share a working tree. The
forced order: Slice 1 before Slice 2, because the log's `consent` entries need
a principal; Slice 2 before Slice 3, because the sessions capability needs a
log; Slice 5 before connector processes are fenced, because the fence is the
sandbox provider. Each slice names the **minimal client wiring** it needs;
there is no other frontend work in this plan. Each slice also states what the
user can do at its end, because engineering gates are not a product. The
desktop client's own batch — the settings mode, sidebar filing and projects,
the transcript — is `DESKTOP.md` §2 and is not repeated here.

### Build status (2026-09-02)

Slices 1 to 8 are committed on `feat/greenfield` and verified by hand through
the real client. The slice prose below is the design and reads in the future
tense; this subsection is the truth of what stands today, so the two do not
have to be reconciled by reading code.

**Built and verified.**

- **Slices 1 to 3** — the cleaned ground with a principal on every call, the
  append-only log with the event stream and `fsck`, and apps as forked
  processes each in its own realm with the SDK. The daily-driver foundation.
- **Slice 4** — connectors: installed once, authorized per app through the
  bind card, tools pinned by name and description, OAuth for HTTP servers.
- **Slice 5** — the sandbox, **Windows only**. Enforcement is real (a
  dedicated account, filesystem ACLs, a WFP network fence); the macOS and
  Linux providers report `none` and are unbuilt (§9). A machine without
  enforcement asks for every shell command instead.
- **Slice 6** — remote reach: the iroh transport, pairing by ticket and
  confirmed fingerprint, the desktop's loopback proxy, and the inference
  relay, built and verified over loopback and against a real `hearthd`. See
  the deferred list for what still needs a second machine.
- **Slice 7** — the core PDF reader and app-contributed readers with
  promotion, the scheduler and heartbeat, and notifications; verified end to
  end (a 1,000-page PDF answers its first page in ~20 ms; a heartbeat fires
  headless with one notification).
- **Slice 8** — the browser as a first-party app publishing the `browser`
  connector; verified live in the desktop, including sign-in persistence
  across a restart, the login-wall handoff, the per-origin read grant asked
  once per app, and the headless hidden-window drive.

**Deferred — the code is written or partway, the verification needs
infrastructure that is not here yet.**

- **The §11 directory service and accounts.** The cloud half exists
  (`apps/api` directory and link routes, `packages/db`'s `linkedDevice`
  table), but the platform's `/account/*` routes and the desktop Account card
  are not built, the RFC 8628 device-code flow named in §11 is not yet coded
  (auth today is device-token-hash only), and none of it has run against the
  deployed api, because the api deploys from `main` and this branch does not
  merge. This blocks the account-wide memory app.
- **iroh remote surfaces are turned off.** The transport and boot wiring are
  complete, but every entry point that launches the platform — the desktop,
  `hearthp` and the dev runner — passes `iroh: false`, pending the desktop
  pair-by-ticket UI and the platform picker. The remote surface is dormant.
- **The §10 remote engine.** `boot.ts` reads `<data>/inference.json` and dials
  a remote `hearthd` over iroh when it names one, but nothing writes that
  file; exercising it needs a second machine or GPU box.

**Declared but not implemented — a name in the contract that no runtime path
reaches yet.**

- **`sessions.spawn`** (and the SDK's `continue`/`wait`): present in the
  capability union and the SDK types, with no handler and no child-grant
  narrowing. The router app is what builds it.
- **`addons` and `worker`**: these only relax the Node permission fence; there
  is no `ctx` surface behind them.
- **`heartbeat` as a `uses` capability is inert** — the heartbeat runs from the
  manifest's `contributes.heartbeat`, folded by the scheduler, not from the
  capability flag.
- **Routes in §6.3 with no platform implementation yet**: `GET /health`,
  `GET /fs/bytes` (ranged reads exist only as the internal `files.bytes` RPC an
  app reader uses), and the entire `/account/*` group. `GET /session` parses
  only `app` and `updatedAfter`, not the `limit`, `before` and `q` the table
  advertises.

**Not started (planned next; neither is a numbered slice).**

- **The router app** — task classification and specialist delegation, which
  drives out `sessions.spawn` and child grants; the plan's completeness test
  (§10). Buildable now; nothing external blocks it.
- **The account-wide memory app** — waits on accounts above.
- **The standing release script** below has not been assembled into a runnable
  by-hand checklist.

**Slice 1 — clean the ground, give the wire a caller.**
_At the end:_ the same product as today, minus its live defects, with a
caller on every call and a real record of what was allowed.
Delete `entitlement`, `surfaces`, `minContract`, the harnesses array, the
renderer access levels, and `harnessFor`'s `?? harnesses[0]` (a missing app
answers 409). Validate `:id` on every session route. Cap the three uncapped
context paths (MCP results, `read`'s first line, `bash`'s tail — today a 5 MB
single line returns whole, 100× the cap, and `bash` returns nothing). Move the
token out of `additionalArguments` and out of the renderer world into the
keychain, with `hearthp.json`. Take the data-root lock. Split
`packages/harness` into `packages/agent` and `packages/platform`; add
`packages/app-sdk` (types only) and the contract additions. Then: `Principal`
on every route, `surfaces.json`, the `Grant` record with folder or file and
read or write, the `root` ask drawn from `/fs/list`, `GET /ask` and `POST
/ask/:id` with `deadline` and `consent.unattended`, `GET /grant`, `POST
/grant/revoke`, `grant/changed`, the authority log, the skip in `trust.json`
read inside the decision of §4.4, root-confined `/fs/*`, the deny-read set,
CORS on loopback only, the pre-auth `/hello`. Prune the relay-era tables and
routes from `apps/api`, and delete the landing's relay-era client code
(`apps/landing/src/app/api.ts` calls to devices, pairing, conversations and
the admin views) so the site keeps only the marketing pages, the download
links and the link-approval page. **The whole-file JSON store stays** — and
the measured cliff is 23 sessions, about twelve days of use, so Slice 2
follows at once. _Client wiring:_ read the token from the keychain through the
preload; render the new ask shapes. _By hand:_ two windows, one card, one
answer; a second daemon on the same root reads `data-root-busy`; `read
~/.ssh/id_rsa` shows the deny-read card; a folder granted through the
platform-side picker makes the next write silent while a connector call still
asks; the renderer bundle contains no token.

**Slice 2 — the log.** _At the end:_ every conversation survives a crash, a
network drop and a restart; rewind, edit, regenerate and fork work; the list is
instant at any size. The JSONL record with `parts`, the two-table disposable
index, `<data>/seq`, the tail scan and the leaf-path repair, durable part
snapshots, `seq` on every entry, `GET /event?after=` with replay, scoping and
backpressure, the **client reconnect state machine first** and only then the
deletion of the refetch-after-every-turn loop, summaries on `GET /session`,
`/entries` as NDJSON, artifacts in `files/`, attachments as handles with the
`file:` token, disk-full handling, rewind, fork, edit and regenerate,
`hearthscale fsck`, `sessions/` renamed to `sessions.pre-log/`. Compaction and
`create_image` exist today and move onto the log unchanged. Nothing about apps
changes. _Client wiring:_ the reconnect state machine; the attach affordance —
a file offers itself from the files panel's tree and waits above the composer
as a chip, which mints the read grant on send — and the `file:` token; the
sidebar virtualized, because the DOM is now the first thing to break at about
5,000 rows. _By hand:_ kill the daemon mid-turn and reopen; disconnect the
network mid-turn and watch the transcript complete itself; 500 sessions listed
in one frame; delete a session and see its pictures go; `fsck` clean after
each.

**Slice 3 — apps.** _At the end:_ chat is an app, a second app runs beside
it in its own process and its own window, and a developer can build one with
the SDK. Fork a host per app; the RPC context; `contributes`; declaration split
from registration; catalog-before-code; `manifest.changed`; sessions scoped per
app; the `app` entry; per-session and app-scoped memory; skills and prompt
layers with the fixed order; `panel.place`; `bundled/chat` replaces
`main/chat.ts`; the SDK, `app.schema.json`, `create-hearthscale-app`,
`hearthscale dev|pack|doctor|logs`, `POST /app/dev`, the error table;
`examples/coding-app` as the second consumer. _Client wiring:_ one realm per
app, the preload API of §7.4, catalog-drawn chrome, `core-session` and
`markdown` kinds, the host renderer for unknown parts, the part-to-view
derivation rewritten in `packages/ui` against `contributes.partKinds` (the
deleted web app's `agent-view.ts` is the reference, read from git history, not
restored), JetBrains Mono vendored — and, before any of it, the `hs-*` class
names and DOM shape of `packages/ui` documented, because they freeze the day
the first app renders. _By hand:_ the coding app runs out of process; killing
its host fails only its turn; a folder dropped in appears as "found, not
enabled"; a manifest that adds `uses: 'secrets'` goes to `needs-review` with a
diff card.

**Slice 4 — connectors.** _At the end:_ Gmail or Slack is connected once and
granted to the apps that ask, and a schedule that needs one fails visibly when
it is signed out. Registry, slots, grants, keychain, the HTTP transport, the
validated OAuth relay, `list_changed` pending state, the tool budget, result
caps, `mcp.json` deleted. _Client wiring:_ the connector settings page, the
`connector.bind` ask with its measured token cost, the pending-tool card. _By
hand:_ Gmail connected once, granted to one app, invisible to another; a new
tool name waits on a card.

**Slice 5 — sandbox.** _At the end:_ an ordinary shell command runs silently
and a command that reaches outside its roots asks, naming the path. The
provider RPC, the bundled provider on all three platforms, policy derivation,
the two-tier shell flow with its 10 s quiet deadline, app providers nested
inside the host policy, connector processes under the core policy, the
elevated Windows step in the installer with its opt-out — which cannot ship
before the code-signing certificate of §14. _Client wiring:_ the
`sandbox.violation` card naming the path or host. _By hand:_ a command that
writes outside its roots is refused and names the path; an ordinary `ls` stops
asking.

**Slice 6 — headless and remote.** _At the end:_ the platform runs on a
machine with no screen, a laptop elsewhere drives it, and it uses a GPU box's
models. The daemon's own lifecycle, shutdown drain, log and `hearthscale
update`; the iroh listener in its worker; ticket-plus-QR pairing with
fingerprint compare; the desktop's loopback proxy; the platform dialling a
remote `hearthd` with its pairing; `GET /inference/*` relayed; the local `/v1`
endpoint; the directory service listing `hearthp` endpoints, its slice and its
first end-to-end run. _Client wiring:_ pair-by-ticket UI; the platform picker;
the composer showing the resolved provider and the model list marking cloud
models; the top-row icon beside help that opens the server app's dashboard.
_By hand:_ the desktop drives a platform on another machine with no renderer
change beyond the URL; the same action runs against a local model and a paired
remote model; an unpaired client gets nothing but `GET /hello`.

**Slice 7 — readers, scheduler, heartbeat, notifications.** _At the end:_ the
agent reads PDFs, runs on a schedule while the user sleeps, and tells the user
when something landed. The core PDF reader inside `read`; app-contributed
readers with promotion; declared and agent-created schedules with time zones;
the heartbeat; the runtime notification with the client's `open`. _Client
wiring:_ the OS notification, its click into a session, the schedule list in
settings. _By hand:_ a 1,000-page PDF answers the first page in under 300 ms; a
scan answers with a page count and a zero count; a schedule fires with no
window open and its ask refuses at the deadline with one notification.

**Slice 8 — the browser.** _At the end:_ the agent browses in front of the
user, signed in as the user, and hands the tab over at a login wall.
`bundled/browser` as a first-party plugin publishing the `browser` connector
(the indexed state and the browser-use action set of §7.11, over four client
commands); one persistent profile; the session-bound, agent-driven tab; the per-origin
first-authenticated-read grant; the login-wall handoff ask; the cross-machine
command path. _Client wiring:_ the browser panel chrome in `packages/ui` with
the desktop's `<webview>` in its surface slot; the agent-driven tab mark; the
handoff card. _By hand:_ sign in once, restart, and the agent is still signed
in; a bot check hands the tab to the human; a second app holding the browser
slot asks on its first read of the signed-in origin.

The account-wide memory app and the router app come after Slice 8, when the
first consumer exists.

**The standing release script**, run before every slice ships and grown by one
line per slice, with the expected screen written beside each step: enable an
app from a dropped-in folder → "found, not enabled", then a card naming every
capability line; change its manifest to add a capability → `needs-review` with
a diff; grant it a repository root through the platform-side picker → the card,
then a row in `GET /grant`; bind a mail connector to its slot → the bind card
with a measured token cost, no tools before the answer; run a patch of 40 hunks
→ one card, then silence under the root grant, and 40 `consent` entries with
`by: 'grant'`; send mail → a card, unless the skip is set; rewind above the
patch → `onRewound`, a new leaf, the old branch still in the file; fork → a new
folder, copied artifacts, copied per-session memory, `onForked`; disable the
app mid-turn → the turn aborted, tabs closed, grants kept; kill the daemon
mid-turn, restart, `hearthscale fsck` → an `interrupted` assistant entry, one
`tool_result` per orphan call, a clean `fsck`, the streamed text up to the
crash still present; an unpaired client → nothing but `GET /hello`; a paired
client's turn → visible and revocable on the platform machine; link this
computer to an account → the approval page, then the device listed in `GET
/account/directory`; unlink → gone from both. A prompt-level capability is
verified against a control run — the same question in plain chat first. A
property that only appears across two compactions and a reload is only found
by running two of them.

---

## 14. Open

**Decisions still open** (not guessed; a task that needs one surfaces it):

- Pricing numbers, legal, the trademark check, the enterprise per-seat rate.
- Web search: default provider (Exa likely), credentials, billing, disclosure.
- Relay hosting: iroh's public relays or self-hosted; directory hosting.
- Reference machines and tier-bundle contents; the router taxonomy — the
  inference project's, with the router app.
- Embeddings: per model or one resident small model.
- Autostart defaults for both daemons; the user-visible download names ("the
  server app" is a placeholder).
- Whether an app may touch browser tabs it did not open; a headless browser
  mode on the same profile.
- Whether a zero-knowledge product should have an operator console over other
  people's accounts at all.
- The server app's UI stack (Tauri today).
- Compression at Slice 6, or the frame cap plus hash-cached bundles as the
  answer.
- Account-wide memory: how entries get written, the entry format, and the
  surface where the user reads and prunes them.

**Blocked on a human**, kept current:

- The Windows code-signing certificate — before the elevated installer step
  ships, because unsigned plus elevation is the worst possible first run.
- The Apple signing identity expires 2027-02-01 and its private key cannot be
  reissued; back up the signing directory. Signing identity: Individual, in the
  developer's own name, on both platforms, decided once for all four binaries
  and the installer; converting to Organization later is a Keychain ACL
  migration on every paired Mac, not a re-upload.
- The domain: registry lock and CAA, one decision for the api and the OAuth
  client document.
- The one elevated installer step: its copy and its opt-out.
- The design pass for the installer and the onboarding flow (the elevated
  step, self-pairing the supervising desktop, the chat app's enable card, the
  model-bundle choice, the data-root location check).

---

## 15. Rules that must not be re-learned

Lessons from the deleted plans and post-mortems that this plan does not state
in a section above. Each is a rule, not a feature.

1. A client on an old protocol is told it is old; it never fails into looking
   like it never existed — on 2026-08-05 required fields on a hello message
   made every device on the previous build report as never connected,
   recoverable only by reinstall.
2. Cap concurrent turns and event streams per principal, and claim and release
   the slot in one path so no failure mode leaks one.
3. A bootstrap credential becomes a revocable record on first use; standing
   tokens rotate; the durable revocation is written before the live-effect
   call.
4. Nothing that discloses to a third party ships enabled; prefer keyless and
   the user's own IP over routing through our account.
5. A tool's own claims never decide policy for anything arriving from outside:
   a connector's metadata and a web page's self-description are data.
6. Never infer that a model-authored step is complete; a rule read once at the
   top of a turn decays, so repeat it on tool results; never demand a state you
   gave the model no syntax for.
7. No UI presents a derived number as a live measurement.
8. Within-turn tool-result growth and across-turn conversation growth are two
   problems; the first is pruning, costs no inference and leaves no entry.
9. The compaction summary is a fixed template that preserves paths, symbols,
   commands and error strings verbatim, is labelled a record rather than
   instructions, and is emitted as a part so tens of seconds of silence are
   explained. Compacting eagerly is strictly worse than not compacting: it is
   one full inference plus a complete re-prefill.
10. Measure the context window as the engine's own `prompt_tokens` plus an
    estimate of what was appended since; only the first call of a turn
    estimates the lot.
11. Trim stored credentials: a leading space reads as "the OAuth client was
    not found".
12. A development fallback hides a packaging defect: every release step runs
    against the installed artifact.
13. A packager's "sign everything" is scoped to a list you may not be on:
    enumerate and verify the signed set inside the shipped bundle.
14. Validate credentials before doing expensive work — a bad key should cost a
    second, not eight minutes.
15. One process reads a keychain item and the rest go through it; the
    accessibility class must survive a boot before unlock; a signing-identity
    change is a tested migration, verified by installing two signed builds.
16. Every unavoidable first-run flow has a scratch profile, so it can be
    re-verified without destroying a real pairing.
17. A save or download affordance fetches first, surfaces a non-200 as a card,
    and only then writes bytes. "Offline", "preparing" and "empty" are three
    states a user can tell apart.
18. A missing capability fails loudly and the class is fixed, not the instance.
19. Remotely sourced data that names files and hashes is re-validated on
    arrival, cached to disk for offline, and has exactly one home; "it came from
    our own API" is not a reason to skip checking.
20. A stale note is worse than the path it describes; a comment that
    contradicts its code is a defect.
21. Removing a message inventory is not the product deciding against the
    design; deletions do not erase what was learned.
22. A compromise is never marketed as the design.
23. A monochrome brand icon is not a template image, and a hand-rolled binary
    check that skips a decoding step measures noise.

---

## 16. Evidence

Measured on this machine unless marked projected. No large Hearthscale corpus
exists; the working assumption is ten apps and one year of daily use.

| Measurement                                                            | Value                                                                                                           |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| One session file open + read + parse (whole-file JSON store)           | 0.70 ms                                                                                                         |
| Sessions before the list costs one frame (16 ms)                       | 23 — about 12 days at two a day                                                                                 |
| Sessions before the list costs 100 ms                                  | 143 (projected)                                                                                                 |
| V8 string limit that makes a JSON response throw silently              | 536,870,888 characters; about 355 file-heavy sessions (projected)                                               |
| Sidebar DOM as the binding limit after the index                       | about 5,000 rows (projected)                                                                                    |
| Whole-file writes to persist a 990 KB session                          | 270 writes, 134 MB — 136×                                                                                       |
| Bytes written for a 30-turn agentic session, JSON store vs database    | 56,385,090 vs 425,984 — 152× vs 1.15×                                                                           |
| Append one 1.8 KB line, no fsync / with fsync                          | 0.21–0.22 ms / 1.1 ms                                                                                           |
| Read the first line of every file, 1,000 / 5,000 sessions              | 461 ms / 2,424 ms                                                                                               |
| Parse every line of every file, 1,000 / 5,000 sessions                 | 734 ms / 3,584 ms                                                                                               |
| SQLite index: all rows, 1,000 sessions                                 | 0.87 ms                                                                                                         |
| Index rebuild, per megabyte of transcript                              | 3.4 ms                                                                                                          |
| Directory listing, 20,000 entries                                      | 19 ms                                                                                                           |
| Real transcripts on this machine (another product, same shape)         | median 838 KB, largest 73 MB                                                                                    |
| Generated pictures vs transcript bytes                                 | 27×; about 1 GB a year at five a day (projected)                                                                |
| `read` on a 5 MB single line / `bash` on the same                      | whole line returned (100× the cap) / no content                                                                 |
| PDF, 8.3 MB, 1,044 pages: fill the 50 KB cap / parse whole             | 296 ms, +46 MB / 3.6 s, 249 MB                                                                                  |
| PDF first page, warm                                                   | 7.5 ms                                                                                                          |
| Zero-text-layer detection                                              | 6–24 ms per document                                                                                            |
| Reading-order agreement of three PDF engines over 25 documents         | median 100%                                                                                                     |
| `Buffer → Array<number>` across the iroh binding, 4 KB / 256 KB / 2 MB | 0.13 ms / 5.98 ms / 44.9 ms; about 74 MB heap per 2 MB                                                          |
| One `child_process.fork` app host                                      | about 40–60 MB resident, 100–300 ms cold (projected)                                                            |
| Chat model context on this machine                                     | 16,384 tokens                                                                                                   |
| Event-sourced store of a comparable product on this machine            | 638 MB — a projection table duplicating every payload, soft deletes, no VACUUM; this plan duplicates no payload |
| Thread-list payload of a comparable product                            | about 13 KiB, budget-enforced                                                                                   |
| Node `--permission` with fs flags only                                 | `execSync`, `new Worker`, `process.dlopen` refused                                                              |
| Node `chmod` on Windows                                                | changes the read-only attribute only; the boundary is the user account                                          |

---

## 17. What was reversed

Deleted plans decided these; this plan decides otherwise, and says so.

- **Authority created only on the local machine; the wire only narrows; a
  chat-only web grant; approvals answered on the machine that changes.**
  Replaced by rule 3: pairing is the one local act, and every paired surface
  has full authority. The web app itself is deleted.
- **An app's `mutating: false` buys silence only where the core enforces it**
  (the earlier platform draft's rule). Replaced by rule 7: apps are believed,
  connectors are not.
- **Routes reserved to the local machine, and a tools-disabled grant for a
  remote surface** (the same draft's rule). Deleted with rule 3: no route is
  scoped to a local surface, and no grant narrows a paired surface's
  authority.
- **Branch state owned by the chat library.** Reversed: the log owns `leaf`,
  `parentId` and `expectedLeaf`; the library's branch state is a view, never
  authority.
- **A one-shot egress card after reading untrusted content**, and a
  never-auto-approve rule for unsandboxed `bash`. Not adopted: approvals are
  two-state with one skip, and the consequences are written in §4.4 and §9.
- **The browser runs a fresh profile.** Reversed: one persistent profile, the
  user's own sessions, the human handoff.
- **The scheduler's dynamic half is dropped.** Reversed: an app creates its own
  triggers under a grant.
- **The shared secrets vault.** Deferred to `SOMEDAY.md`; secrets are
  app-private now.
- **SQLite as the record** (`hearth.db`). Replaced by JSONL as the record and
  SQLite as a disposable index.
- **Plugins load in-process through `require`.** Replaced by one forked host
  per app and one renderer realm per app.
- **`entitlement` in the manifest, `surfaces`, the harnesses array,
  `minContract`.** Deleted; licensing returns as an install-time gate when
  pricing is decided.
- **Paths as the attachment shape.** Replaced by handles with a model-visible
  token.
- **The public OpenAI-compatible host `api.hearthscale.com/v1`.** Struck; the
  endpoint is local, on `hearthp`.
- **The web app and the phone app as surfaces.** Deleted and shelved; a native
  phone client cannot run app bundles until a declarative UI tier exists.
- **Named owners per workstream.** The build is solo.

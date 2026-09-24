# Order of work

The rewrite happens on one branch, `rewrite/platform`, merged to `main` when
slice 8 is verified. `main` stays the working product until then. The
branch's first commit is the deletion in `06-deletions.md`, section 1, so
nothing old is reachable while the new tree grows. Each slice ends in
something a person runs and checks in the real client, the CLI or the
daemon's own output, with only what exists at that point; a slice builds a
seam, a field or a method in the slice that first uses it. No slice starts
before the previous one's check passed. Scratch data roots are deleted
between slices; the branch migrates nothing. Until the shim exists in slice
8, `hearthscale …` in a check means `pnpm --filter hearthp cli …`. A pure
module the ledger copies is copied in the slice that first calls it.

Effort is not estimated. The sizes that exist: the old platform, agent and
SDK are about 22 000 lines; the desktop's client code that changes is about
6 000 lines; Browser and Schedules are about 3 200 lines; Ash is 172.

## Slice 0 — the deletion and the skeleton

Delete everything in the ledger's section 1, including the `bundled/`
folder with its workspace member, lint, ignore, release, staging and
instruction-file entries. Create `apps/hearthp` with `main.ts` and `boot/`,
and the contract files as a workspace that typechecks, holding only the
types that `boot`, the api's scan, `pack` and the kept `market.ts` need:
`manifest.ts` in full with `isPlugin` (the api scan and `pack` call it) and
its `zod` parser, `session.ts` with the discovery shape and
`ConnectorConfig`, nothing else. Move the api's scan and `packages/ui`'s
market files onto `manifest.ts` and the kept `market.ts`: the scan reads
`environment.network` and drops the backend-or-ui rule in this slice. Delete
`seed-demo.ts`, so `pnpm typecheck` passes with the desktop's renderer and
main's `typecheck` scripts removed until slice 1. `ConnectorConfig` moves
without its `app` transport. `hearthscale serve` binding its port and
serving the tokenless `/hello`, `logs`, and `pack` for one package folder
and `plugins/*`. Update `pnpm-workspace.yaml`, the root scripts,
`tools/seed-registry.mjs` and the layout in `CLAUDE.md` and `AGENTS.md`.

**Check:** `pnpm typecheck` and `pnpm lint` pass on the branch;
`hearthscale serve` starts, writes `format.json`, the discovery file and the
lock, refuses a second start with the holder's pid, refuses a folder with
files and no format with the reason, and drains on Ctrl-C; `hearthscale pack`
prints the new consent facts for a scratch manifest; `hearthscale logs`
follows the daemon's log.

## Slice 1 — Ash chats headless

`authority/` (the bootstrap token, `POST /surfaces` and `DELETE
/surfaces/:id` with one attachment per window and per CLI command, the
scope middleware, the authority log with its `AuthorityEntry` shape:
`AuthorityEntry` of `02-contract.md` section 2, and its reader), `models/` with the hearthd chat adapter
only, the chat role, `PUT /models/roles/:kind` and `/models/complete` for a
surface, `session/store` with the index's open-turn row, `state.ts`,
`turn.ts` with no tools but with `user.interrupt`, steers, `turn.started`
and `turn.finished` as entries, `prompt.ts` writing `session.definition` at
creation and the revision on every `turn.started`, `/leaf`, `apps/` with `AppRecord` as the
catalogue only (scan of `<data>/apps`, consent facts, the enable card, no
host yet), `surfaces/` with `/hello?nonce=` and its proof, `/events`,
`/sessions…`, `/models`, `/apps`, `/authority`; `packages/client` created
here for those routes, with the register-again procedure of
`02-contract.md` section 4; `apps/hearthp/build.mjs` bundling the daemon to
`apps/desktop/resources/hearthp` and `link-resources.mjs` linking it (the
`hearthp/` link replaces the `platform/host` link); the desktop main
attaches to the child daemon, spawns it from that folder with `--dev` from
the dev script, shows the crash bar, and does not import the platform;
`api.ts` deleted with the parts that leave the navigation until their slice
(`05-desktop-cli-docs.md`, section 1), the renderer's client over main's IPC
transport; `store/jsonl.ts` and `store/seq.ts` copied; `<Chat>` in `packages/ui` with the
composer, on the new entries, with tool words from the manifest; the
enable card in the shell; `hearthscale doctor`, `stop`, `authority`,
`model role`, `chat`; Ash as a manifest with a prompt, copied into
`<data>/apps/ash` by hand (dev-link and the market come later).

**Check:** the desktop starts the daemon, attaches, shows Ash's enable card
with its facts, and after the yes Ash answers a message in the real window
with streamed text; a steer typed mid-turn lands as a follow-up round and an
interrupt ends the turn with the text kept; editing an earlier message
makes a branch that a reload shows; killing the daemon's pid from
`hearthp.json` mid-turn shows the interrupted reply on reload and the crash
bar's Restart brings every window back on its own new attachment, with one
`unauthorized` line per old token in the daemon's log; `hearthscale stop`
ends the daemon and shows the bar; `hearthscale doctor` prints the daemon
and its live attachments from `/hello`; `hearthscale model role chat`
lists the cards, `model role chat <card>` sets the role and `hearthscale
chat` answers on it; `hearthscale authority` prints two windows and a CLI
command registering with distinct ids and `commands` flags, the bootstrap
token's minting and the enable; a window whose stream is cut by
`hearthscale serve --port` being restarted behind it within the grace keeps
its id.

## Slice 2a — tools, consent, recovery

`tools/` read, write, edit, find, grep, bash over `env/runs.ts` and
`env/fence.ts` (the sandbox-runtime wrapper and its probe; the provider
interface and the app host come in slice 3), with `walk.ts`, `edit-match.ts`,
the judge and `deny-read.ts` copied; `POST /sandbox/setup` and `hearthscale
sandbox`; `session/roots.ts` with `home` and `workspace` and the enable
card's root mint; asset publication, the `assets.db` registry and session
references (uploads and `read { asset }` come in 2b); `grants.ts` and the
`/grants` routes; `consent/` broker, ladder, judge, reviewer, asks
and the `/asks` routes, the level control and `/levels`, with the utility
role added to `models/` for the reviewer and titles; the cards in the
shell's region with `GET /asks` at boot, on the new `AskKind` union (the
`schedule` card goes); the durable `call.*` and `ask.*` entries with the
recovery of `02-contract.md` section 2; `/sessions/:id/harness` with each
layer's text and the prefix hash, the harness view, the context meter and
the model picker on the client; the Permissions page on the client; hearthd
reporting the per-request window and the slot count (O26), rebuilt and
staged; Ash release 2 naming the file and shell tools and its roots.

**Check:** Ash reads a file and cites a line by its number, finds files by a
glob, greps the workspace for a string and gets grouped hits, edits a file
and sees the changed region in the tool result, refuses to overwrite a file
it has not read, runs a command in the fence that times out at its declared
limit with the exit shown, and a Supervised card names the path outside its
roots; three reads in one message run concurrently, their three
`call.dispatched` lines precede the first `tool.result` in `session.jsonl`,
and their results land in call order; an attempt at the same call three
times in a row is refused with the reason; killing the llama.cpp child
while a tool runs retries the next request after the backoff and
continues; `hearthscale sandbox status` prints both probe tries as failed; the harness view shows the same prefix hash and the
same layer text on two turns of one session while the turn block on the
newest message carries the date; an "always" answer on a `root` card adds
the grant and Permissions lists it; Auto refuses a high-risk command with the review's reason and never
asks; Full access runs it; after a restart an open card keeps its id and
answers once across two windows; a model change through the picker
rebuilds the prompt and the window calculation before the next turn, and
the harness view shows the new window as hearthd's per-request number; a
dispatched call with a lost reply, made by killing the daemon's process
while a `bash` sleeps, shows "Interrupted; outcome unknown" after the
restart and is not rerun; a saved result projects once after a crash, made
by killing the process, cutting `session.jsonl` after the `tool.result`
line, deleting `index.db` and restarting.

## Slice 2b — assets, roots, the right panel

Composer uploads into the session, `read { asset }` and `pages`, images in
the chat; `/fs`, `/vcs` and `/terminals` routes and the right panel on the
client; `hearthscale fsck` on the api-2 log, index, assets and roots.

**Check:** an attached PDF is read by page; a written image renders in the
chat; a terminal opens in a granted folder and a second window gets
`terminal.bound` in words; the diff panel shows a repo under a granted root;
an attachment removed from the composer before sending is released when its
session is deleted, seen as the file under `assets/xx/<hash>` (the hash from
`certutil -hashfile`) going at the next boot; asset references survive an
`index.db` rebuild, and bytes shared by two sessions survive until the
second is deleted; a crash
between file publication and registry commit, made by stopping the daemon
and dropping a hashed file into `assets/xx/` with no row, leaves only that
file for `fsck` to report and cleanup to remove at the next boot.

## Slice 3 — apps and environments

`env/` provider, `process.ts`, `relay.ts` with `net.fetch`, `net.connect`
and `net.startTls` on Node's bundled CA store, one local log line per relay
handle (id, destination, local port, upgrade); `apps/` review, supervisor,
host RPC, `host/app-host.cjs`, `packages/app` created here with its types,
secrets and `notify`; realm tokens bound to the window's attachment and the
guest's `webContents` id, the realm bridge, `realms.ts` on shell-owned
`WebContentsView`s placed, clipped and hidden under cards, with the Chromium
sandbox on and the `will-attach-webview` admission for realms deleted;
`contributes.panels` and `panel.place`; `/apps/:id/invoke`,
`/apps/:id/store/:key`, the R-scoped routes including `/terminals`; the App
settings page on the client with environment enforcement and without the
Publishes section; `hearthscale dev`; app update and dev-link revisions.

**Check:** a "Hello Hearthscale" package with one own tool dev-links and
activates; a manifest-only agent app passes `hearthscale pack`; the tool
calls `net.fetch` on a host in its allowlist and is refused on one outside
it with the host named; `net.connect` opens a TLS stream to an allowlisted
host, `net.startTls` upgrades a plain connection to `smtp.gmail.com:587` on
the same socket as the log line shows, an allowlisted host whose certificate
does not match its name (`wrong.host.badssl.com`) closes with the reason,
and EOF or host death releases the handle; a backend that calls
`child_process` fails under the permission model; `exec.run` runs `echo` in
the fence and a violation card names a path outside the app's mounts, while
at Auto the same violation is refused with the reason; a manifest with a
non-empty `network` shows "unavailable" on this machine before
`hearthscale sandbox setup` has run; three crashes quarantine the app and Settings shows the
Enable control; a realm calls its own backend through `invoke` and reads its
store; a realm opens over the chat and a card still draws above it with the
realm's input paused; killing the app host's pid while its tool sleeps
ends the call as unknown and the restarted host cannot answer it; a
dev-link of the package with a bumped version ends the app's running turn
with `app_update` and the next turn runs on the new revision; a dev-link prompt edit rebuilds the prefix
without a version bump and without ending a running turn; an app's asset
outside any session survives a restart and an index rebuild.

## Slice 4 — models and jobs

`models/` with every adapter carried over, cards and roles per kind,
`complete` over the channel and the R-scoped route with `format`, `jobs.ts`,
`generate`, image descriptions as `asset.described`, provider-published
sizes and windows (O8), `/models/pull`, `/providers` CRUD; `identity/` (the
iroh dialer and the account link) for paired Servers; the Providers page and
onboarding's `/models/device`; Ash release 3 naming `generate`.

**Check:** the Providers page lists this device's cards per kind and lets the
person set the chat, utility, image, speech and transcription roles; a
backend gets a streamed completion through `models.complete` and cancels it
mid-stream; a backend asks for JSON against a schema and gets it on a
llama.cpp card, and the request on a card whose runtime refuses shows the
runtime's reason; a realm submits an image job and its `job.progress` frames
arrive on its stream; `generate` makes an image in Ash's chat; a paired
Server's cards appear after the approval flow, dialled by endpoint id
against this machine's own Server; Ollama and LM Studio appear when they
run, with the window each publishes; a chat model without vision gets a
description of an attached image and "describe again" ignores the cache.

## Slice 5a — compaction

`compaction.ts`, pins, `/compact`, the fold and failed-fold cards, the O18
measurements; the person-run engine stand-in for the failure checks, an
OpenAI-compatible provider record pointing at `tools/mock-engine.mjs`,
which answers what its flag says (an empty reply, a context overflow, or a
normal completion).

**Check:** on an 8k card, a long tool loop clears old tool output at the
first tier without a model call and the placeholder shows in the chat; the
fold runs mid-turn at its threshold, the card opens to a summary with its
sections, the Files and Attachments sections list the paths and handles the
session touched, and the person's first message is quoted in it; a 50 KB
read on the same card is clipped and paged instead of ending the turn; a
pinned message survives a fold; an overflow from the stand-in recovers with
one retry; a fold on a utility card too small for the input falls to the
session's card; a summariser that answers nothing shows a failed-fold card
and hides nothing.

## Slice 5b — budgets, children, agents

`budget.ts`, `children.ts` with `delegate`, `agents` and the `agent`
parameter, `authoritySession` and the tree grants of `01-architecture.md`
4.4; the subagent strip; Ash release 4 naming `delegate`.

**Check:** `delegate` proposed twice in one message starts two children
that run at the same time with only their task text, the parent's turn
continues when both have answered, each child's final text shows as the
`delegate` result row, a child stopped by its budget comes back marked
partial, and a child's card shows in the parent's conversation naming the
child; a session hits a three-round budget and shows `budget.reached`, and
the harness view shows its spent and reserved usage; two children of one
parent reserve from one allowance and the second waits for the first's
reservation; a restart and a fold do not refill spent usage; a child of a
child works until the parent's budget runs out; a scratch mail app with a
`triage` agent and a drafting agent runs triage, which delegates to drafting
with its own prompt and tools; a child inherits the root's grants, a
session grant answered on one child's card covers its sibling's pending
card, a once answer covers one call, and a revocation in Permissions stops
the next child call; the reviewer's decision names the root's user entries
it relied on, visible in the session's `consent.decision` entry.

## Slice 5c — sessions across apps, services, projects, memory, readers

`sessions.create` in another app under the grant the enable card mints for
`uses: sessions.create`, narrowable in Settings; fork; `projects/` with the
`project` root; memory roots per project and user-wide with the Memory page
and its switch; `AGENTS.md` as a fenced layer (O25); `lifetime: service` in
the supervisor with the services list in Settings; `readers/`, their routes
and pages; `/skills` and the Skills page (`capabilities.skills` joins the
catalogue in 6a).

**Check:** a scratch service app with `uses: sessions.create` gets the grant
on its enable card, starts an Ash conversation from a timer with every
window closed and `hearthscale serve` running on its own, the first message
shows as app-originated, Ash's card parks the session and the tray's
notification names it until a window opens, the service app receives
`session.finished`, a restart of the service reconciles the run through
`sessions.list` without starting it again, and after the person narrows the
grant in Settings to another app the next start in Ash is refused with the
reason; a fork copies an image and its description; Ash writes a memory in
one session and reads it in a new session of the same project, the entry
shows as untrusted data in the harness view, and the Memory switch off
leaves the next session without a memory root; a user-wide root attached by
the person is read-only to Ash; a project's `AGENTS.md` shows as a fenced
layer in the harness view; a project rename moves its folder; an `.eml`
reader claims its extension and a promoted reader serves every app; a
skill folder the person adds appears in the skills index.

## Slice 6a — connectors, the catalogue, the bus, the market

`connectors/` with per-connector environments, connector folders delivered
by the Marketplace and reused by id, attach and detach per app, the device
grant, `oauth.login` and the OAuth loopback in main; `capabilities/` index
on `stemmer` BM25 over tools, views and `capabilities.skills`, find, call,
suggestions; `market/` on api 2 with the
regenerated seed, connector installs, the install confirm's toggles for
`recommends`, and `recommendedAtFirstRun` read by the onboarding; the api's
`capabilities` summary and connector branch and `pack` over `connectors/*`;
Ash release 5 naming the bridge, installed from the local catalogue; the
Connectors page and the Marketplace view on the client.

**Check:** an http connector signs in through the relay and its tools reach
Ash as listing lines before any grant, Ash finds one with `tool_search`,
loads it with `tool_describe` without a card, calls it, and the card names
the real tool; the same tool called from a scratch app the connector is not
attached to is refused with the reason at Full access too, and its listing
line says "not attached"; an exact name query hits without a search; on a
small card with a connector of sixty tools the listing degrades to names and
then to per-source counts within its budget, and the `tools` array stays
unchanged between rounds; a stdio connector from a repository's
`connectors/` folder installs, runs in its own environment with the
`endpoints` it declares, and on a machine where the fence cannot run it
shows "unavailable" with the reason; a new tool on reconnect raises the bulk
card from Settings while remaining discoverable with its pending status and
blocked from execution until accepted; a changed schema answers
`schema.changed` until described again; a scratch app's install confirm
offers the two scratch packages it recommends with a toggle each, and a
second app that recommends an installed connector reuses it; the Connectors page shows which apps each is
attached to and marks the unused; with a scratch "mail" app installed that
offers `search` and `send`, Ash finds `search`, calls it after the
Supervised card, and the typed result shows, while its private tool is
absent from every search; `send` asks per call at Supervised and "always"
mints the pinned grant; at Auto `send` goes through the review; with the
mail app listed but not installed, Ash's call answers "not installed" and a
suggestion chip appears at Full access too, and accepting it installs and
shows the enable card; the onboarding offers the entries the local catalogue
marks for first run; the docs page's "Ask in…" button names Ash, lists both
when a second chat app is installed, and disappears when none is.

## Slice 6b — surface commands and Browser

`surface/` with the command set, the executor binding and the desktop's
executor for any app; the Browser plugin rewritten in its own repository on
`surface.command`.

**Check:** the Browser plugin drives a tab from Ash, only the window that
sent the message receives the commands, a handoff makes the page visible,
and an authenticated origin raises the `origin` card once; closing that
window mid-command ends the call as "Interrupted; outcome unknown" and the
next command from a new turn runs in the other window; a turn started by
a scratch service app with no window open parks its command in
`requires_action` until a window reads the session.

## Slice 6c — Schedules

The Schedules app rewritten in its own repository on the bus,
`sessions.create`, `projects.list`, `models.for` and the service lifetime.

**Check:** Ash asks Schedules over the bus for a picture every second day,
the Schedules page shows it, the fired schedule starts an Ash session that
generates the picture through the scratch picture app, and the run shows in
the Schedules page; a scratch app hands Schedules a suggestion by calling
its `suggest` capability and the suggestion waits in the Schedules page; a
missed `session.finished` after a restart is reconciled without a second
run.

## Slice 7 — views

`/views/:app/:view` resources, view tokens bound to the instance, the pinned
`@modelcontextprotocol/ext-apps` SDK with the host's request handlers on the
capability router, the trusted host with sandboxed iframes on the SDK's
proxy origin in the shell renderer, the view-host page from `packages/ui`
in a shell-owned `WebContentsView` over an `own` realm's slot with the
`composer.draft` bridge event; the mail app's `message-list` view; `<Chat>`
inside an `own` realm; `dev` and `pack` copy `views/`.

**Check:** the mail app's view renders inline in Ash's chat after a `search`
call and in the sidebar as a panel; a `ui/message` from the view lands in
the composer and is not sent, in the shell and inside an `own` realm; a
view's `tools/call` to a mutating capability needs a click inside the view
and raises the card at Supervised; a view cannot list its app's sessions and
its frame has no `allow-same-origin`; an app with `main.kind: 'own'`
renders the standard chat inside its realm and its cards are drawn by the
shell above it; scroll, resize, zoom and tab switches keep views clipped
below consent cards; reopening a session restores a view without rerunning
its tool; a plain result needs no iframe and an unavailable view leaves its
content readable.

## Slice 8 — release, docs, merge

`stage-resources.mjs`, `package.json`, `release.yml`, `stamp-version.mjs`
as in `05-desktop-cli-docs.md`; `hearthscale publish`; the developer and
app pages rewritten and the "check" pages corrected; the root and desktop
READMEs; `app.schema.json` generated from the `zod` parser and served;
`seed-demo.ts` on the client; the verify workflow on the new `pack` with
`connectors/`; `docs/BACKLOG.md` updated line by line with the dispositions
in `08-decisions.md`; `docs/rewrite/` deleted; `CLAUDE.md` and `AGENTS.md`
restored to "BACKLOG.md only".

**Check:** a local Windows package installs, starts the daemon as a child,
offers Ash from the onboarding, installs it from the Marketplace and chats;
the updater's drain count reads the daemon; `try-release` passes; every Help
link resolves; the merge to `main`.

## Slice 9 — after the merge, in this order

1. Remote surfaces: the iroh listener and pairing with the confirm as a
   gesture in the desktop, `hearthscale pair` and `unpair`, attachments
   registered by a paired peer, the second desktop driving sessions and
   answering with the person's full authority, once a second machine exists
   to verify on.
2. Native binaries: the `binaries` field in the slice that runs them, after
   the verified-source pipeline builds per-target artifacts.
3. Listening ports for services, with `listen` enforced by the environment.
4. The `vm` environment provider, after the device tests in the VM report.
5. The system-input helper, after Windows signing.
6. Paid apps and plugins bundled with them, with the entitlement work.

## What each slice must not do

- Add a field, a route or a method nothing calls in that slice.
- Keep an old shape beside a new one "until the client catches up": the
  client and the daemon change in the same slice.
- Write a comment that refers to this plan, the old code or the change. A
  reader of the file alone must understand it.

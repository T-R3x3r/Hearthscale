# Order of work

The rewrite happens on one branch, `rewrite/platform`, merged to `main` when
slice 8 is verified. `main` stays the working product until then. The
branch's first commit is the deletion in `06-deletions.md`, section 1, so
nothing old is reachable while the new tree grows. Each slice ends in
something a person runs and checks in the real client, the CLI or the
daemon's own output, with only what exists at that point; a slice builds a
seam in the slice that first uses it. No slice starts before the previous
one's check passed.

Effort is not estimated. The sizes that exist: the old platform, agent and
SDK are about 22 000 lines; the desktop's client code that changes is about
6 000 lines; Browser and Schedules are about 3 200 lines; Ash is 172.

## Slice 0 — the deletion and the skeleton

Delete the packages in the ledger's section 1. Create `apps/hearthp` with
`main.ts` and `boot/`; `packages/app`, `packages/client` and the contract
files as workspaces that typecheck, holding only the types that `boot`, the
api's scan and `pack` need: `manifest.ts` in full (the api scan and `pack`
call it), `session.ts` with the discovery shape, nothing else. Move the api's
scan and `packages/ui`'s market files onto `manifest.ts` and the kept
`market.ts`, and delete `seed-demo.ts`, so `pnpm typecheck` passes with the
desktop's renderer and main temporarily excluded from the typecheck (they
return in slice 1). Copy the pure modules listed in the ledger into their new
homes. Update `pnpm-workspace.yaml`, the root scripts and `CLAUDE.md`'s layout.

**Check:** `pnpm typecheck` and `pnpm lint` pass on the branch;
`hearthscale serve` starts, writes `format.json`, the discovery file and the
lock, refuses a second start with the holder's pid, refuses a folder with
files and no format with the reason, and drains on Ctrl-C; `hearthscale pack`
prints the new consent facts for a scratch manifest.

## Slice 1 — Ash chats headless

`authority/` (the surface token, the scope middleware with `surface` and
`local`, the authority log and its reader), `models/` with the hearthd chat
adapter only and the chat role, `session/store`, `state.ts`, `turn.ts` with
no tools, `prompt.ts`, `apps/` as the catalogue only (scan of `<data>/apps`,
consent facts, the enable card, no host yet), `surfaces/` with `/hello`,
`/events`, `/sessions…`, `/models`, `/apps`, `/asks`, the HMAC proof;
`packages/client` for those routes; the desktop main attaches to the child
daemon and no longer imports the platform; `<Chat>` in `packages/ui` with
the composer, on the new entries, and the enable card in the shell; Ash as a
manifest with a prompt, copied into `<data>/apps/ash` by hand (dev-link and
the market come later).

**Check:** the desktop starts the daemon, attaches, shows Ash's enable card
with its facts, and after the yes Ash answers a message in the real window
with streamed text; a restart of the daemon mid-turn shows the interrupted
reply on reload; `hearthscale doctor` prints the daemon; `hearthscale authority`
prints the token minting and the enable; `hearthscale chat` answers on the
chat role.

## Slice 2 — tools, consent, assets, roots

`tools/` read, write, edit, find, bash over `env/runs.ts` and `env/fence.ts`
(the sandbox-runtime wrapper and its probe; the provider interface and the
app host come in slice 3); `consent/` broker, ladder, judge, reviewer, asks,
with the utility role added to `models/` for the reviewer and titles; the
cards in the shell's region with `GET /asks` at boot; `session/assets.ts`
and attachments; `session/roots.ts` with `home` and `workspace`; `/fs`,
`/vcs` and `/terminals` routes and the right panel on the client; the
Permissions page on the client; Ash release 2 naming the file and shell
tools and its roots.

**Check:** Ash reads and edits a file in the workspace, runs a command in the
fence, and a Supervised card names the path outside its roots; a yes adds the
grant and Permissions lists it; Auto refuses a high-risk command with the
review's reason and never asks; Full access runs it; an attached PDF is read
by page; a written image renders in the chat; a terminal opens in a granted
folder and a second window gets `terminal.bound` in words; the diff panel
shows a repo under a granted root.

## Slice 3 — apps and environments

`env/` provider, `process.ts`, the fence's extended proof, `relay.ts`
with `net.fetch` and `net.connect`; `apps/` review, supervisor, host RPC,
`host/app-host.cjs`, `packages/app` types; realm and
view tokens, the realm bridge and `realms.ts` rework, `/apps/:id/invoke`,
`/apps/:id/store/:key`, the R-scoped routes; the App settings page on the
client with environment enforcement; `hearthscale dev`; the api scan on
api 2 with the `capabilities` summary and the delisting notice.

**Check:** a "Hello Hearthscale" package with one own tool dev-links,
activates, and Ash cannot see its private tool; the tool calls `net.fetch` on
a host in its allowlist and is refused on one outside it with the host named;
`net.connect` opens a TLS stream to an allowlisted host; a backend that calls
`child_process` fails under the permission model; `exec.run` runs `echo` in
the fence and a violation card names a path outside the app's mounts, while
at Auto the same violation is refused with the reason; a manifest with a
non-empty `network` shows "unavailable" on a machine where the probe reports
`network: false`; three crashes quarantine the app and Settings shows the
Enable control; a realm calls its own backend through `invoke` and reads its
store; the api's local harness scans the package and prints the facts.

## Slice 4 — models and jobs

`models/` with every adapter carried over, cards and roles per kind,
`complete` over the channel and the R-scoped route with the per-app budget,
`jobs.ts`, `generate`, image descriptions as `asset.described`; `identity/`
(the iroh dialer and the account link) for paired Servers; the Providers
page and onboarding's `/models/device`; Ash release 3 naming `generate`.

**Check:** the Providers page lists this device's cards per kind and lets the
person set the chat, utility, image, speech and transcription roles; a
backend gets a streamed completion through `models.complete` and cancels it
mid-stream; a realm submits an image job and its `job.progress` frames arrive
on its stream; `generate` makes an image in Ash's chat; a paired Server's
cards appear after the approval flow, dialled by endpoint id against this
machine's own Server; Ollama and LM Studio appear when they run; a Codex card
runs a completion with every approval refused; a chat model without vision
gets a description of an attached image and "describe again" ignores the
cache.

## Slice 5 — compaction, budgets, children, sessions across apps, projects, memory, services, readers

`compaction.ts`, `budget.ts`, `children.ts` with `delegate` and
`sessions.create` in another app under its grant, fork, `projects/` with
the `project` root, memory roots per project and user-wide,
`lifetime: service` in the supervisor, `readers/`, their routes and pages;
Ash release 4 naming `delegate`.

**Check:** compaction folds at the threshold and the summary is visible; a
session hits a three-round budget and shows `budget.reached`; `delegate`
spawns a child whose card is answered from the parent; a scratch service app
with a `sessions.create` grant on Ash starts an Ash conversation from a
timer with its window closed, the first message shows as app-originated,
Ash's card parks the session until the window opens, and the service app
receives `session.finished`; a fork copies an image and its description;
Ash writes a memory in one session and reads it in a new session of the
same project, and the entry shows as untrusted data in the harness view; a
user-wide root attached by the person is read-only to Ash; a project rename
moves its folder; an `.eml` reader claims its extension and a promoted
reader serves every app.

## Slice 6 — connectors, the catalogue, the bus, Browser

`connectors/` with per-connector environments, connector folders delivered
by the Marketplace and reused by id, the device grant, `oauth.login`; `capabilities/` index, find, call, suggestions;
`market/` on api 2 with the regenerated seed and install suggestions; the
Browser plugin rewritten in its own repository with offered capabilities,
`executor: 'surface'` tools and the single executor; the Schedules app
rewritten in its own repository on the bus, `sessions.create` and the
service lifetime; Ash
release 5 naming `find_capability` and `call`, installed from the local
catalogue; the Connectors page and the Marketplace view on the client.

**Check:** an http connector signs in through the relay and its tools reach
Ash after the first-use card; a stdio connector runs in its own environment
with the `endpoints` set in the install form, and on a machine where the
fence cannot run it the connector shows "unavailable" with the reason; a new
tool on reconnect raises the bulk card from Settings; with a scratch "mail"
app installed that offers `search` and `send`, Ash finds `search`, calls it
after the Supervised card, and the typed result shows; `send` asks per call
at Supervised and "always" mints the pinned grant; at Auto `send` goes
through the review; with the mail app listed but not installed, Ash's call
answers "not installed" and a suggestion chip appears at Full access too,
and accepting it installs and shows the enable card; the Browser app's tools
drive a tab from Ash with one executor, a handoff makes the page visible,
and an authenticated origin raises the `origin` card once; Ash installs from
the local catalogue; Ash asks Schedules over the bus for a picture every
second day, the Schedules page shows it, the fired schedule starts an Ash
session that generates the picture through the scratch picture app, and the
run shows in the Schedules page.

## Slice 7 — views

`/views/:app/:view` documents and tokens, the view bridge in the realm
preload, the shell-owned guest placement inline and in the sidebar, the
Chromium sandbox on every guest, input paused under cards; the mail app's
`message-list` view; `<Chat>` inside an `own` realm.

**Check:** the mail app's view renders inline in Ash's chat after a `search`
call and in the sidebar as a panel; a `ui/message` from the view lands in the
composer and is not sent; a view's `ui/call` to a mutating capability needs a
click inside the view and raises the card at Supervised; a view cannot list
its app's sessions; an app with `main.kind: 'own'` renders the standard chat
inside its realm and its cards are drawn by the shell above it.

## Slice 8 — release, docs, merge

`build.mjs`, `link-resources.mjs`, `stage-resources.mjs`, `package.json`,
`release.yml`, `stamp-version.mjs` as in `05-desktop-cli-docs.md`; the
sixteen developer pages rewritten and the "check" pages corrected;
`app.schema.json` generated and served; `seed-demo.ts` on the client; the
verify workflow on the new `pack`; `docs/BACKLOG.md` updated line by line
with the dispositions in `08-decisions.md`, section "Backlog"; `docs/rewrite/`
deleted; `CLAUDE.md` and `AGENTS.md` restored to "BACKLOG.md only".

**Check:** a local Windows package installs, starts the daemon as a child,
chats with Ash, and the updater's drain count reads the daemon; `try-release`
passes; every Help link resolves; the merge to `main`.

## Slice 9 — after the merge, in this order

1. Remote surfaces: the iroh listener and pairing with the confirm as a
   gesture in the desktop, `surface:<peer>` principals, the second desktop
   driving sessions and answering without minting, once a second machine
   exists to verify on.
2. Native binaries: the `binaries` field in the slice that runs them, after
   the verified-source pipeline builds per-target artifacts.
3. Listening ports for services, with `listen` enforced by the environment.
4. The `vm` environment provider, after the device tests in the VM report.
5. The system-input helper, after Windows signing.

## What each slice must not do

- Add a field, a route or a method nothing calls in that slice.
- Keep an old shape beside a new one "until the client catches up": the
  client and the daemon change in the same slice.
- Write a comment that refers to this plan, the old code or the change. A
  reader of the file alone must understand it.

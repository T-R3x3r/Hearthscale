# Apps, plugins, connectors and views

## 1. One package kind

An **app** is a folder with `app.json` (`02-contract.md`, section 1) and,
optionally, `backend.js`, `ui.js` and `ui.css`, `views/*.js`, `prompt/*.md`,
`skills/*/SKILL.md`, `assets/` and icons. The store shows three kinds of
entry; the first two are derived from the manifest, never declared:

| Entry         | Derived from                                                                              | Price                                                                               |
| ------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **App**       | has `contributes.main`                                                                    | free or paid                                                                        |
| **Plugin**    | no `contributes.main`                                                                     | free; a plugin bundled with a paid app waits on the entitlement work (D11, backlog) |
| **Connector** | a Marketplace connector entry (an MCP server the person installs), never inside a package | always free                                                                         |

One repository may hold all three side by side, listed separately and
installable separately (D11). A plugin can ship skills to other agents and
offer views and panels, which is what the Claude and ChatGPT plugin bundles
ship (report); the MCP servers those bundles carry are connectors here, so
any app reuses them. A plugin's panel may render the core's terminal
through the bridge once the person grants it the `terminal` right on a
folder; the shell process is always the core's, because it runs as the
person outside every environment. The four core panels stay in the desktop
because they are finished UI, and a plugin can offer its own beside them.

## 2. What an agent app is now

An agent app is a manifest. Its backend is optional. The manifest names the
prompt files, the skills folders, the core tools and own tools the agent
gets, the roots the enable card discloses, the model requirement by kind,
the budget, and the capabilities the app offers. The core owns the loop, the
chat, the cards, compaction, memory roots, delegation, the renderer prompt
text, the well-known roots and every tool the manifest names.

The smallest agent app is five required fields plus an `agent` block:

```jsonc
{
  "id": "hello",
  "name": "Hello",
  "version": "1.0.0",
  "api": 2,
  "description": "Says hello.",
  "agent": {
    "name": "Hello",
    "model": { "kind": "chat" },
    "prompt": ["prompt/hello.md"],
    "tools": ["read"],
    "roots": ["workspace"],
  },
  "contributes": { "main": { "kind": "chat", "title": "Hello" } },
}
```

With one own tool it adds a `tools` entry and a `backend.js` that exports
`tools: { greet(input) { … } }`.

**Ash** becomes `app.json` plus `prompt/*.md`. It names the `tool_search`,
`tool_describe` and `tool_call` bridge, `generate`, `delegate` and the file and shell tools; `home` and
`workspace` as roots; `browser` and `schedules` in `recommends`. Its own
`delegate` tool (replaced by the core's), its fence and artifact prompt
text, its root selection by label and its `create_image` are gone
(inventory, and the owner's request); an image is `generate` on the `image`
role, and when no card holds that role `tool_search` offers an installed
image app or suggests one from the Marketplace. Ash names `delegate` for
every card; whether a small model delegates well is Ash's concern, not the
platform's (D13). Ash's manifest grows with the slices: `agent.tools` names
only tools that exist at each slice, and Ash gets a release per slice that
adds one (`07-order-of-work.md`).

**Browser** becomes a Marketplace plugin in its own repository, listed in
Ash's `recommends` so it is offered on Ash's install. Its tools are ordinary
own tools declared `outbound`, whose bodies drive a tab through
`surface.command`: the core sends each command to **one** executor surface
per session (today every attached surface executes every command,
inventory); the surface answers with the result and the page's origin; the
handoff makes the hidden page visible (inventory defect). The executor is
the attachment `02-contract.md` "Surface attachments and commands" names;
an undispatched command waits in `requires_action` for one, and a dispatched
command whose executor ended settles with an unknown outcome and is not
retried. Its tools are offered
capabilities, so Ash reaches them through the bus with the `origin` right
minted per authenticated origin. Nothing in the daemon or the desktop names
it; the desktop executes the contract's command set for any app.

**Schedules** becomes a Marketplace app in its own repository with nothing
special about it (D10): a `service` lifetime for its timers, offered
capabilities `create`, `suggest` and `list` that any agent calls over the
bus, `uses: sessions.create` so it may start conversations in any agent
app (one grant, narrowable in Settings), `projects.list` and `models.for`
on those apps to file and model the sessions it starts, a page over the
realm bridge, and its own `app-data` for schedules, runs and pending
suggestions. An app that wants to hand it a suggestion calls its `suggest`
capability, found through the catalogue, so it works with any app that
offers one.

The chain the product promises then needs nothing more from the core. Ash
is told "generate a picture with Picture every second day": Ash calls
`schedules/create` over the bus (a capability call, consented like any
other); Schedules stores it, or stores a suggestion that waits in its own
UI until the person approves it; when the timer fires, Schedules calls
`sessions.create { app: 'ash', message }` under its grant; Ash's turn runs
with the message as `origin: 'app'`, calls `picture/generate` over the bus
under Ash's own grants, and the image lands in that Ash session; Schedules
receives `session.finished`, records the run and notifies the person
according to the schedule's setting. It persists the session id for each
run and reconciles its created sessions with `sessions.list/open/wait` after
restart; a missed finish notification never starts that run again.
Every hop is a capability call or a
session right that the person granted once, and every link shows its chain
on the card.

Nothing ships inside the platform as an app (D9). What a new install gets by
default is what the catalogue marks `recommendedAtFirstRun`, offered in the
onboarding and installed from the Marketplace like everything else; no app
id is in code.

## 3. Capabilities and the bus

An app's `capabilities` are what other apps may use. The core indexes them
across installed apps and Marketplace listings. From a session:

1. The agent sees the offered capability in its listing, or calls
   `tool_search("send an email")` and gets names and one line each; a
   Marketplace entry that is not installed is marked suggested, carries no
   schema and no long description, and every text is untrusted data.
   `tool_describe` gives the schema of an installed tool it picks. Discovery
   needs no use grant and raises no consent card; unavailable and pending-pin
   tools remain discoverable with their status, and private tools stay absent.
2. If the app is not installed, the agent may `tool_call` the suggested
   entry; the core answers "not installed" and emits a `suggestion` the shell
   draws as a chip beside the turn, at every level. Accepting the chip is a
   surface act that installs and shows the enable card. The turn continues
   without the app.
3. `tool_call` goes through the ladder with the chain
   `[caller, provider]` at the stricter level (`03-hearthp.md`, the consent
   table). The provider's host executes `tool.execute` with a `CallContext`
   that names the chain; a nested call adds a hop and needs its own grant.
4. The result is `Content[]`, validated against the declared output schema,
   plus an optional view reference; asset ids that cross are referenced for
   the caller.
5. The result lands in the caller's transcript as a `tool.result` entry with
   `view` set, and the chat renders the provider's view inline (section 5)
   or, without a view, the content.

The reverse holds by symmetry: any agent app that names the bridge may use Ash's
capabilities if Ash offers any. Tool names on the wire are `app:<id>/<name>`;
the model sees `<id>_<name>`; `_` is forbidden in app and connector ids so
the name splits at the first `_`, and a collision with a core tool name
refuses the manifest.

## 4. Connectors

A connector is an MCP server with per-app grants and pinned tools
(`03-hearthp.md`, "connectors/"), installed once from the Marketplace or by
hand and shared by every app that the person attaches it to. Attaching is
the person's act: a toggle on the app's install confirm for a connector it
`recommends`, or the Connectors page later; an installed connector is
reused. Every agent that names the bridge can find and describe every
connector's tools, attached or not; a call runs only for an app the
connector is attached to, at every level. An app's own tools are never a connector; they are capabilities
(**critique**: two consent paths to one body). The first use asks once per
app at Supervised and pins the tool set. A connector's tools reach an agent
as index lines named `<connector>_<tool>`, found and called through the
same bridge as other apps' capabilities, so a connector with sixty
tools costs a small model sixty short lines, not sixty schemas
(`03-hearthp.md`, "Deferred tools").

## 5. Views: another app's UI inside a chat or a sidebar

A view renders a tool's output interactively, declared in `capabilities.views`
and referenced by the tool's `view` field: a message list, chart or editor
inside another app's chat or sidebar. Ordinary text, assets and result cards
need no iframe; durable `Content[]` stays readable without the view. The
protocol and resource adapter are official MCP Apps (`02-contract.md` 6).

Whole app realms are shell-owned `WebContentsView`s with Chromium sandboxing,
context isolation and no Node. Views use the SDK's sandboxed iframe in a
trusted host: the shell renderer for shell chat; a shell-owned
`WebContentsView` over the slot for an `own` app realm, loading a view-host
page served from `packages/ui` with its own preload, in which a `ui/message`
reaches the realm's `<Chat>` composer as a `composer.draft` bridge event.
The app realm never owns the broker or receives the token. Both hosts use
`ViewFrame` in `packages/ui`; a realm is never an Electron `<webview>`.

Main binds the instance to its surface, provider, host app, session and result
entry. The SDK checks message source, origin and frame lifecycle; main checks
registered WebContents and instance on IPC. Documents supply neither
principal nor token. Teardown, navigation, app disable/update and owner
detach revoke the instance.

`ViewFrame` reports bounds and clipping on resize, scroll, zoom, tab and
sidebar changes. Main clips native containers to the visible slot, hides
offscreen ones while keeping layout space, and returns focus to the host on
close. Size requests respect the slot, the viewport and the declared `sizes`. Consent
cards occupy a shell region no guest overlaps; guests lose input while a
card is open.

`<Chat>` in `packages/ui` is the transcript plus the composer, fed by a
`ChatSource` interface that the desktop fills from the client and a realm
fills from its bridge (P18), so an app with `contributes.main.kind: 'own'`
renders the standard chat inside its realm and views render the same way in
every host. `<Chat>` fills the box it is given and owns nothing outside it,
so an `own` app lays out around it as it likes: a design app draws a narrow
chat column on the left and its canvas on the right, both inside its main
view, and the chat in that column is the same transcript and composer the
shell draws for a `chat` app. The cards stay the shell's.

## 6. Environments, services and native binaries

An app with a backend or views declares `environment.kind`; an app without
them has no environment. `process` is built in this rewrite; `vm` is the
later kind behind the same provider seam (`01-architecture.md`, section 5).
The store shows the kind as one word and, per machine, whether it is
available. An app whose environment cannot enforce what its manifest relies
on shows "unavailable" with the reason, and its backend does not start; a
chat-only app keeps chatting.

A `lifetime: service` app (slice 5c) keeps its host running with no window.
It stops only on disable, on crash quarantine and at shutdown; there is no
idle policy for a service, because a service with timers that the platform
stops is not a service. Settings shows every running service with its
switch. This is the seam Schedules' timers, a mail client's IMAP IDLE and a
long render need (P13). Listening ports are not in this rewrite: nothing in
scope needs an inbound socket, and the fence cannot enforce `listen` today,
so `ports` waits in the backlog with the VM.

Native binaries are not in this rewrite. When the verified-source pipeline
builds per-target artifacts (P14), the manifest gains a `binaries` field in
the same slice that runs them; until then a manifest that names one is
refused as an unknown field by the strict parser. `exec.run` resolves
`argv[0]` on the fence's PATH, so a tool the person installed (ffmpeg, git)
is reachable inside the fence, and the docs say so.

## 7. The five example apps against this contract

| App                                                             | Manifest needs                                                                                                                                                                                                                                                       | Channel and routes                                                                                                                                                                                                                                                                       | Status at the merge                                                                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ash**                                                         | agent block, roots `home` and `workspace`, the bridge, `generate`, `delegate`                                                                                                                                                                                        | none beyond the core tools                                                                                                                                                                                                                                                               | complete                                                                                                                                                      |
| **Mail client**                                                 | `network` with the IMAP and SMTP hosts, `lifetime: service`, `tools` search, save_draft, send with the last two mutating, `capabilities.tools` and a `message-list` view, `uses` secrets, oauth, sessions; a `triage` agent under `agents` beside the drafting agent | `net.connect` for streams and `net.startTls` when its protocol upgrades the same socket; all IMAP/SMTP parsing stays in the app; `oauth.login` for XOAUTH2, `sessions.create` on new mail, `store` for the local index, `notify`; the view uses standard `tools/call` on an offered tool | buildable after slice 6 (sockets from slice 3, the service lifetime and `agents` from slice 5, `oauth.login` from slice 6), complete after slice 7 (its view) |
| **Photo editor**                                                | `models.image required`, own window, roots                                                                                                                                                                                                                           | `roots.request` from the realm, `assets.import` of a 300 MB file by handle, `GET /roots/:handle/file` with `Range`, `jobs.submit { image }` from the realm, `fs.export` to save                                                                                                          | complete after slice 4 for generation; inpainting waits on hearthd's render route serving an init image and a mask                                            |
| **Plugin with skills, plus a connector in the same repository** | `capabilities.skills`; a `connectors/pdf-tools/` folder beside it with `connector.json` and a JavaScript entry; `recommends: ["pdf-tools"]`                                                                                                                          | none                                                                                                                                                                                                                                                                                     | complete after slice 6; `npx` and `uvx` entries are refused by the scan and the docs say why                                                                  |
| **Video editor**                                                | `lifetime: service`, roots, `exec`                                                                                                                                                                                                                                   | `exec.run` on a PATH ffmpeg with `exec.output` progress, `assets.import` for renders, `jobs.submit { transcription }`                                                                                                                                                                    | complete after slice 5 for a PATH ffmpeg; a shipped ffmpeg waits on the binaries slice after the merge                                                        |

## 8. System-wide inputs, designed now, built later

A **system input** is autocomplete or dictation anywhere on the computer,
executed by a core-owned signed native helper, never by the app (report).
Designed now, in prose only; nothing enters the contract until the helper
slice:

- The helper is its own principal, `helper:input`, with a closed scope: it
  can post `input.context` events and accept `input.proposal` answers, and
  nothing else.
- An app declares `capabilities.inputs` (later) and holds an `input` right
  with a subject in `{ context.read, text.propose, audio.capture }`, minted
  only by an enable card that names the OS permission the helper
  holds and shows a visible indicator while an input is active. There is no
  `text.insert`: the helper inserts only a proposal the person accepted with
  a key press the helper itself captured **(critique)**.
- Context is sent only while the person has invoked the input, never from
  password fields, Secure Input, terminals, Hearthscale's own cards or a
  denylist the person edits.
- Proposals go through `models.complete` on the person's card; the helper
  never holds a credential and the inference Server never gains OS rights.

## 9. What an app cannot be

The developer docs state the line (D7): anything that runs in a browser engine
plus a sandboxed service, with files by grant, network by allowlist, models
and jobs through the core, and views inside a host, is an app. Five classes
are not, and the docs page names them (O3): a public server of any kind,
since nothing listens for the internet; kernel-level device access such as
drivers, raw USB or a VPN; hosting third-party native plugin code in its own
process; screen-wide input capture and overlays before the system-input
helper exists; and real-time audio or video with hardware latency
guarantees.

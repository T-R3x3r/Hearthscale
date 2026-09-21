# 12 — The installer and onboarding, one designed surface

## State against the code — 2026-09-21

Built: the installer's four cards (2026-09-15) and the client's pages
(2026-09-17), with the per-app sequences of 2026-09-09 that the Deferred row
still lists. Open: the Server download's list in Simon's hand (the placeholder
wording is the installer's one card), and the scratch-profile walkthrough on
three platforms. The placeholder list's "Install Ash" step and README's "the
daemon's tier pull stands" are reversed by the sections of 2026-09-15 and
2026-09-17. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Planned 2026-09-05, revised 2026-09-06 when the last question was answered.
Branch `feat/greenfield`, HEAD `0002c8d`; nothing but documents has changed
since. This is a plan. It contains no implementation code.

---

## The ask

> yea onboarding is wanted and needed, this can be a new plan at the very end
> that i heavily design by hand too. i already mentioned i may want to have ash
> install from the app store as one step in the onboarding so this should be
> supported but no concrete plan is needed for onboarding then, just make it the
> last plan and i will do it when we get to it. just make sure the groundwork is
> laid where needed

> i will design the onboarding flow by hand, together with the installer (kind of
> want to combine the to, when we get to it) but i think i want people to create
> an account, but there should be a skip button. it should say the benefit of
> having an account which is easy remote compute setup

> default but the app i meant was ash/chat ! that should be the app we ship by
> default but is also the example app we open source, maybe we dont even ship it
> by default but in the onboarding we make people download it from the app store
> to make sure this is understood, thats the best solution tbh

> ohh I want to combine them, I want a fully custom installer too, which fits our
> design, so not just an NSIS installer default but a fully styled installer than
> while downloading walks through onboarding, I'll design this when we get to it

**This plan is deliberately thin, and that is the decision.** Before 2026-09-05
no plan owned first-run onboarding: plan 01 handed the bundle step to plan 10,
plan 10 said plainly that it does not invent an owner, and plan 03 and plan 05
each waited on an onboarding that did not exist. Onboarding is now plan 12, the
last plan, and on 2026-09-06 the installer joined it: the two are one designed
surface with two hosts. This plan still does **not** design the flow. Simon
draws the steps, their order and their words by hand. What this plan does is
name the steps that are already known — the client's list, and the Server
download's two — say which other plan must leave each one reachable and
consented, fix where the boundary between the two hosts falls, and state the
constraints his design cannot break.

---

## Where we stand

Sources: `docs/archive/PLATFORM.md` §3.5, §14 and §15; `_research/codebase-canon-digest.md`
§§ on §3.5 and §14; `_research/codebase-desktop-shell.md`;
`_research/ext-sandbox-mac-linux.md` §4.4; `_research/ext-custom-installers.md`;
and the launch plans 01, 03, 04, 05, 07 and 10. Every file and line below was
re-read in the repository at HEAD `0002c8d`.

**The client has no first-run flow.** Nothing under `apps/desktop` draws a
welcome, a step list, a skip or a progress screen. An installed build opens on an
empty chat, and every first-run act is a control a user has to find.

**The one onboarding surface in the repository belongs to the inference shell.**
`apps/inference/shell/ui/src/App.tsx:143-230` replaces the dashboard with an
`Onboarding` screen — "Setting up your local AI", one progress row per model,
`{done}/{total} models ready` — whenever `!host.engineReady || downloads.length > 0`.
It is the visible half of the unconsented 7.4 GB first-run download plan 01
records as defects 9 and 10 and deletes in slice 5, after which a fresh install
has its engines, an empty library and a page that says so. That screen is not the
client's onboarding and does not become it.

**The steps exist as controls, scattered.** The sandbox step is
`apps/desktop/src/renderer/src/shell/settings/pages/Permissions.tsx:60-104`: a
status line, a **Set up (administrator)** button behind
`window.hearthscale.sandboxSetup()`, and "A restart of Hearthscale applies it."
The permission level is plan 05's composer picker (05-9) and its settings
controls (05-1). The account is plan 03's profile mark and menu (03-5). The
marketplace is plan 07's surface (07-7) over its install path (07-6) and its seed
(07-3). The bundle choice is plan 01 slice 13 over slice 1's hardware survey.

**One piece of shipped code already assumes onboarding exists.**
`packages/platform/src/boot.ts:281-288` enables the chat app on first boot, with
the comment "The chat app ships enabled: its enable card belongs to onboarding,
and installing the product is the consent that covers it." Ash is not a bundled
app (Q69), so both the block and its reasoning are false.

**Canon promises a flow that nothing builds.**
`docs/archive/PLATFORM.md:271-276` fixes five ordered first-run steps;
`docs/archive/PLATFORM.md:2201-2203` keeps their design pass "blocked on a
human"; §15 rule 16 (`:2250`) requires that every unavoidable first-run flow has
a scratch profile; §15 rule 17 (`:2252`) requires that "offline", "preparing"
and "empty" are three states a user can tell apart.

**There is no installer at HEAD.** `apps/desktop/package.json` names no
`electron-builder` configuration; plan 10 slice 4 builds the NSIS package that
becomes the payload.

**A styled installer's technology has a working precedent in the tree.**
`apps/inference/shell` is a Tauri 2 application — `Cargo.toml:11` and `:17` — that
renders `apps/inference/shell/ui`, whose `package.json:12` depends on
`@hearthscale/ui` at `workspace:*`; its bundler is idle at `tauri.conf.json:26`
(`bundle.active: false`) only because nothing packages it yet.
`_research/ext-custom-installers.md` §5.1 measures that UI's whole build — React
and the design system included — at **213 KB**, and §3.5 establishes the fact
that makes the design safe: running the NSIS package with `/S` is the identical
command `electron-updater` issues for every update, on the same file, for the
life of the product.

---

## What we copy, and from whom

| Source                                                               | Access                                         | What we take                                                                                                                                                                                                                                                                                                                                                                                                            | Verified or inferred                                                  |
| -------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Firefox's stub installer** (`firefox-source-docs.mozilla.org`)     | Mozilla's own source documentation             | The proof that a real product draws its setup with the web platform: the stub's GUI is HTML and CSS rendered by an embedded browser control, one page per step, while the full package downloads. It is the shape of our Windows half, and `_research/ext-custom-installers.md` §2 finds the same pattern under Steam, Spotify and JetBrains Toolbox — a small signed program with its own UI fetches the real payload. | Verified from the stub installer GUI documentation.                   |
| **Raycast** (`https://manual.raycast.com/quickstart`)                | Published manual                               | The shape of the whole flow: seven short steps a user can leave at any point, one of which is **"Install an Extension"** — browse the store, install one, and the store is understood as the way software arrives. And the rule that the flow is replayable: a `Show Onboarding` command re-opens it for anyone who skipped a step. This is Simon's Ash step, already proven by somebody else.                          | Verified from the quickstart page and the settings manual.            |
| **Arc** (published reviews and the Browser Company's own onboarding) | Documents only                                 | One thing, and we reject it: Arc's first window is a **mandatory** sign-up, and the loudest published complaint about Arc is exactly that — "even Google lets you use Chrome without signing up". It is the reason Simon's account step carries a Skip button and one benefit sentence rather than a wall.                                                                                                              | Verified from published reviews and onboarding walkthroughs. No code. |
| **Obsidian** (`https://obsidian.md/help/community-plugins`)          | Published help                                 | Two rules. Third-party software arrives behind an explicit act, and the warning is one plain sentence — "Community plugins run third-party code on your behalf that could potentially do harm." And the product is fully usable with no account at all. Our equivalent sentence is Ash's enable card, which already lists the disclosed facts.                                                                          | Verified from the community-plugins help page.                        |
| **LM Studio**                                                        | Published docs and `_research/ext-lmstudio.md` | The first window is the thing the product is for, not a form: no account, no sign-in, and one recommended model sized to the machine that the user presses to download. It is the model our survey-plus-bundle step already copies, and `_research/ext-lmstudio.md:753` is the same rule stated for settings — an advanced knob "does not belong in a first launch".                                                    | Verified from the docs and the research digest.                       |
| **T3 Code** (`C:\Users\Bebob\AppData\Local\t3code-src`)              | The owner's own tree                           | **No code, and one negative finding.** T3's "onboarding" modules (`apps/web/src/connection/onboarding.ts`, `apps/web/src/cloud/connectOnboarding.ts`) are connection pairing, not a welcome flow: the product Simon benchmarks against has no first-run tour at all. It is evidence that the flow must earn its place step by step.                                                                                     | Verified by reading both files.                                       |

**Not copied.** No product tour, no coach marks, no tooltips over a live UI, no
video, and no installer chrome we did not draw — not NSIS `nsDialogs`, not a WiX
managed bootstrapper in WPF, not Velopack's splash image
(`_research/ext-custom-installers.md` §§1 and 4). Every source above teaches the
same thing: a first run is a short series of real acts against the real product,
and everything else is a settings page.

---

## Design

### One flow, two hosts

**Decided 2026-09-06.** The installer is a designed surface of ours and it is the
**first half of this flow**. On Windows the download button hands the user a
small signed bootstrapper of roughly five megabytes; it opens our own window
within about a second, downloads the NSIS package while the user reads and
answers the first steps, verifies its `sha512` against `latest.yml`, runs it with
`/S`, launches the installed client, holds its window until the client's first
window is up, and exits. The client's first window continues the same flow, in
the same design, with the steps that need a running platform.

**Decided 2026-09-06 (Q122): that bootstrapper is a Tauri program** — four to
eight megabytes, rendering `packages/ui` unchanged, chosen over the four other
shapes `_research/ext-custom-installers.md` §1 prices. Its one risk is the
single-file build, so plan 10's installer slice opens on the `+crt-static`
experiment of §5.3; if that experiment fails, the second choice is already named
and priced — Firefox's shape, an NSIS script hosting a browser control (§1,
shape 3). The step surface is identical under either shape, and so is this flow.

**Decided 2026-09-06 (Q127): Hearthscale Server keeps the Tauri 2 shell at
`apps/inference/shell`** — one shell that is both the dashboard window and the
tray (`src/main.rs:1-3`, the tray built at `:65`), and it moves nowhere. The
bootstrapper is therefore the second user of a toolchain the release already
builds and signs, not a lone crate — one Rust GUI toolchain serves both windows,
on top of the size and the rendering that decided Q122.

**What that shell gains, so the two product windows match.** Plan 01 owns the
work; this flow depends on the result. Two things are new — a custom title bar
with the lockup (`packages/ui/src/Logo.tsx:99`) and our own caption buttons
(`packages/ui/src/shell-icons.tsx:296-346`), which under Tauri is
`decorations: false` and a drag region where the client uses
`titleBarStyle: 'hidden'` and a caption overlay
(`apps/desktop/src/main/index.ts:191-194`); and the client's glass frame from
`packages/ui/src/theme.css:123`. The third it already has: the machine-shared
appearance it reads from the daemon before it draws
(`apps/inference/shell/ui/src/main.tsx:16-25`). The installer's window is drawn
to the same three, so a Windows first minute has one look from the bootstrapper
through the client to the server's dashboard.

**Where the boundary falls.** Four steps cannot run before the platform runs: the
account, the model bundle, Ash's marketplace install and Ash's enable card. Every
other known step may live in either host, and Simon's design pass decides which.
The installer additionally owns the one step the client cannot draw — where the
program installs, and the data root under it, over plan 10's install layout.
**One client step list, two entry points, no copy that branches on the host.**

**Decided 2026-09-06 (Q131): the Hearthscale Server download runs the same
bootstrapper, over its own two-step list.** Windows has two downloads — the
client, and Hearthscale Server, `hearthd` with the dashboard and the engine set
and no client (plan 10 slice 13) — and one product installed twice on one
machine must not have two looks. The window, the design and the mechanics exist
once, and Q127 puts the Tauri toolchain of both in the same signed release, so
what this costs is a second step list and a second bundling target that slice 13
already builds. It is a second list and not the same one: the server has no
account step, no app to install, no permission level and no client to launch,
and the bootstrapper exits into the dashboard window rather than into a chat.
C7's "no chrome we did not draw" therefore binds both downloads, and no
bundler's own installer panels ship on either.

**Nothing is handed over, and that is the design's most important property.** C2
already requires every step to read live state rather than remember a press, so
the boundary needs no file, no step index and no recovery code: the client's flow
opens at the first step whose live state is not yet true, and it reads the sandbox
step as done because `sandboxSetup()` is idempotent and its status is readable
through `GET /hello`. The bootstrapper starts the installed client with no
arguments. The client opens the flow because its own "first run seen" fact is
unset, and it opens at the first step whose live state is not yet true.

**One consequence, accepted rather than engineered away.** A user who declines the
elevated sandbox step inside the installer meets it once more in the client,
because live state cannot tell "declined" from "not yet done". The step is
therefore worded as an offer rather than a re-ask. The alternative grows the
single "first run seen" fact into a record of what the user refused, which is
exactly the state C2 exists to prevent.

**Decided 2026-09-06 (Q123): macOS and Linux keep their convention** — the DMG's
drag to Applications, the single AppImage — and draw the whole flow inside the
client, because a macOS downloader `.app` doubles the Developer ID signing and
notarisation surface and Linux has no install step to decorate at all
(`_research/ext-custom-installers.md` §§6 and 7). Windows is therefore the only
platform with two entry points, and the installer's own step has no counterpart
on the other two, where the convention fixes both the install location and the
data root under it.

### The client's steps that are known, and who lays the groundwork

Simon's design pass decides the order, the words, the host of each step and which
of these survive. What this plan fixes is that each one is **already reachable,
already consented and already re-enterable** when the flow is built, so the flow
is an arrangement of existing acts rather than a second implementation of them.

**1. The hardware survey and the model bundle. — plan 01.** Slice 1 builds the
survey that reports per-engine compatibility; slice 13 fills `catalog.json`'s
tiers and is the slice whose goal is "what a first run actually downloads".
_Groundwork plan 01 must leave:_ a fresh install downloads nothing until a person
presses (slice 5), the download is resumable, cancellable and disk-checked, a
failure resets the row and says why, and the same choice is available afterwards
in the dashboard. Onboarding offers the surveyed tier; it never picks one
silently. **Decided 2026-09-06 (Q129): the step calls one route, and plan 01 owns
it** — `POST /inference/models/pull` on the platform, which relays to `hearthd`'s
`POST /local/models/pull` and carries progress on the `model/residency` frame.
08-8's **Download** button calls the same route, so a bundle pulled inside the
flow and a model pulled from a settings offer are one path, with one progress
line and one failure wording. The step is client-side: it needs a running
platform, and through it a running `hearthd`.

**2. The sandbox step. — plans 05 and 10.** Plan 10 slice 7 signs the payload and
the bootstrapper, which is what allows the elevated step to exist at all (Q84
answered yes), and the control itself is the Permissions page's **Set up
(administrator)** button. _Groundwork:_ `sandboxSetup()` stays idempotent and its
status stays readable through `GET /hello`, so either host can show the step as
already done. It is the one step whose natural home is the installer, where a
user expects to be asked for administrator rights. The step is **Windows-only**:
`_research/ext-sandbox-mac-linux.md:434-442` establishes that no macOS or Linux
install exists and that the control must be **absent** there, not
present-and-disabled. On Linux its nearest counterpart is a documented AppArmor
command, which is plan 05's and plan 10's question, not the flow's.

**3. The permission level's first appearance. — plan 05.** Q41 sets the level on
a fresh install to `Manual`. **Decided 2026-09-06 (Q119): the flow mentions the
level in one sentence beside the sandbox step, and sets nothing.** The two answer
the same user question — what runs without asking — and the level is properly met
in the composer picker (05-9), where the work is. _Groundwork:_ the level stays a
single dial the flow can read and describe without writing.

**4. The account step. — plan 03.** "Create an account", a **Skip** button, and
one benefit sentence: easy remote compute setup. _Groundwork:_ plan 03 must state
in one sentence, where the ask is quoted, that `hearthp` and `hearthd` on one
machine find each other with **no account and no sign-in** — the account exists
for a **remote** engine. That is what makes the Skip honest: skipping costs the
user nothing they can use today, and the skip must not read as a warning. The
same act stays available for ever behind the profile mark (03-5), and the browser
half is 03-2b's sign-in and approval pages. This answers Q28, which plan 03
raised as settings-only, in the other direction: onboarding **does** offer it,
and it is skippable without a penalty.

**5. The marketplace install of Ash. — plans 07 and 04.** This is the step with a
product argument behind it: Ash is an app like any other, and installing it from
the marketplace is how a person learns that. _Groundwork plan 07 must leave:_ the
seed catalogue carries the GitHub connector **and Ash as its first app entry**
(Q69), the Marketplace surface and the one-click install path work on a first run
with no prior state, and `installBundledApps` installs **only the browser and the
`schedules` plugin** — the sentence 07-11 writes and this step quotes unchanged.
Q109 settles what does not join that list: Ash's own plugins — the artifacts
plugin — are published by Ash's account as their own registry entries, and Ash's
manifest `recommends` them, so one press offers Ash and its plugins in the same
step (07-11's `recommends` attachment). **Decided 2026-09-06 (Q126): there is no
pull-request plugin at launch**, so no step of this flow installs or introduces
one; GitHub is the `github` MCP connector alone, which a user enables from
Connectors afterwards. _Groundwork plan 04 must leave:_ Ash lives in its own
open-source repository and release, not in `bundled/`, and the app id is data
that no client surface hardcodes.

**6. Ash's enable card. — plans 04 and 07.** **Decided 2026-09-06 (Q120): the
step ends on the enable card**, drawn inside the flow exactly as it is drawn
outside it. It is where an app's disclosed facts are listed, and the whole reason
for the step is that Ash is an app like any other. _Groundwork:_ 04-1 deletes the
block that enables `chat` on first boot (`packages/platform/src/boot.ts:281-288`)
with its comment, in phase 1. Nothing may auto-enable an app the user installed by
hand; that would be the product consenting on the user's behalf.

### The Server download's two steps

**1. Where it installs.** The program folder and the `inference` data root under
it, over plan 10's install layout — the same step, the same words and the same
control the client installer draws, and the only one of these two that runs
before anything is installed. _Groundwork plan 10 must leave (10-13):_ the
bundle keeps an NSIS target, which the bootstrapper runs silently exactly as it
runs the client's payload (`_research/ext-custom-installers.md` §§3.5 and 5.3),
and the uninstall entry names the `inference` data root it leaves behind.

**2. What the machine lends, and what can reach it.** One line, and it sets
nothing: this computer serves its engines, and a computer that knocks runs
nothing on it until a person approves the knock in the dashboard this installs.
_Groundwork:_ plan 03 owns the approval and the popup the Server shell draws to
ask it, and plan 01 owns the dashboard's model library — so both what this
machine will hold and who may use it are settled in the window the bootstrapper
exits into, never in a step of its own.

Two steps, and no third. Every other act on a compute-only machine belongs to
the dashboard, which is on screen a second later; a step list that duplicated it
would be C1's fast path competing with the surface it is a fast path to.

### Explain the product before installing Ash — 2026-09-15

The desktop sequence supersedes the placeholder client list in slice 1:

1. **Make it Hearthscale.** The overview, with the gold mark picture and four benefits.
2. **Your AI, wherever you need it.** Explain Hearthscale Server on this machine
   or another, iroh connection handling without port forwarding or VPN software,
   and end-to-end encryption even through a relay. Server access still needs approval.
3. **Connect your computers.** Explain account-based device discovery, then offer
   sign-in. Local use needs no account; this step is optional.
4. **Privacy and security.** Explain local data, model inputs sent to a chosen
   remote provider, app access and approval controls. Show the live command
   sandbox report on every platform and its existing setup action where available.
   Do not describe the sandbox as covering all app, connector or terminal code.
5. **Getting your models ready.** Include only when a recommended tier model is
   missing, downloading, failed or unavailable, or the catalogue cannot be read.
   Use the actual tier membership, download progress and retry actions. Decide
   inclusion when the flow opens and retain the page through completion so the
   active page and navigation do not shift. The user may skip local downloads.
6. **Make it yours with apps.** Explain apps and connectors, introduce Ash, then
   install the Marketplace entry with id `ash` and its disclosed recommendations.
   Its existing enable card still controls permissions; nothing auto-enables.

The installer continues to wait for its chosen downloads before handing over.
The conditional desktop page also covers downloads skipped or interrupted there.
The first page keeps its design; explanation pages use the shared walkthrough rows.

Offline automatic LAN discovery is the requested product behavior, but must not
be promised in the desktop copy yet. The Server and Rust CLI register mDNS; the
platform's JavaScript dialer does not, waits for `endpoint.online()`, and the desktop
does not list nearby Servers. Plan 03's **Offline discovery of nearby Servers**
owns completing and verifying that path. The iroh encryption and relay wording
is grounded in https://docs.iroh.computer/concepts/relays and
https://docs.iroh.computer/deployment/security-privacy.

**Verification, 2026-09-15:** walked the five visible pages in the Windows
development client with its recommended models present, account linked and Ash
enabled. The model page is omitted, the live sandbox status appears, and the
final page says Ash is ready. Typecheck and scoped lint pass. A fresh profile's
unfinished-download page, progress through completion, sign-in and Ash install
through this sequence still need manual verification.

### The pages as designed with Simon — 2026-09-17

Pages two to six above were redrawn page by page in the running client and
approved on 2026-09-17. What changed:

1. **Make it Hearthscale.** Unchanged.
2. **Encrypted, anywhere.** A picture band: two glass tiles, the mark in white
   for the Server and in gold for the client, a lock on the line between them,
   over a slowly drifting Paper mesh in the shell window's own wash colours.
   The line under the title carries the iroh sentence, with `iroh` an
   underlined link to the iroh site. Two rows: Hearthscale Server (the
   standalone installer turns any computer into a Server) and Hearthscale
   (this app has a Server built in). Approval moved to the next page.
3. **Link your computers.** No picture. Two rows: discovery of Servers over
   the network or anywhere, and Servers serving only approved devices. Then
   one full-width glass row: the person glyph and **Sign in or create an
   account**, which settles to the account's name from the directory with a
   check and **Signed in** once linked. "Optional" is fine print under the
   row, not a bullet.
4. **Privacy and security.** Three rows: inputs stay on this computer and/or
   your own servers; third-party apps run behind permissions and approvals;
   commands run in Anthropic's sandbox, linked to its repository. Then the
   same glass row for the sandbox: **Enable the sandbox (Needs administrator
   rights)** on Windows while it is not enforced, settling to **Enabled**
   with a check. Off Windows the fine print carries the platform's status
   line. The settings card is no longer drawn here.
5. **Getting your models ready.** Unchanged.
6. **Make it yours.** A picture band of staggered glass tiles carrying the
   shell's glyphs as stand-ins for app icons, over the same mesh. The line
   under the title: "A toolbox you can make into whatever you want." Three
   rows: Apps, Plugins, Connectors (files, browser and MCP servers). **Ash is
   not installed from the first run**: the Marketplace is where apps install
   (C1), so the page holds no install, and its press reads **Finish** and
   closes the flow.

The walkthrough gained what these pages needed: an `open` row layout with
more air and plain titles, row and card text as nodes so a word can be a
link, no plate around a live card in either host, the installer's glass
press recipe (film, lift, glimmer, and the settled `data-ticked` variant)
moved into the ui theme, a 400 pixel cap on the line under the title, and a
lower title on a card with no picture. The shared `MeshBackdrop` and `Tile`
in `packages/ui/src/picture.tsx` draw both pictures.

### The constraints the design cannot break

**C1. Onboarding is a fast path, never the only path.** Every step of either
list has a settings or a dashboard surface that does the same thing, and keeps
it. A user who skips the whole flow can reach every act by hand, and a user who
runs it changes nothing they could not change again.

**C2. The flow reads live state and stores one fact.** Each step asks the product
what is true — the sandbox status, the level, the account, the installed apps —
rather than remembering that the user pressed something. The only thing written
is that the first run has been seen. There is no step index and therefore no
state to migrate; the flow is resumable after a crash, a restart or a quit
without a line of recovery code, and the installer-to-client boundary costs
nothing.

**C3. The flow consents to nothing.** The three consent moments inside it — the
elevated sandbox step, the model download and Ash's enable card — are the same
cards with the same words as outside it. `docs/archive/PLATFORM.md` §4.4's
ladder does not gain an onboarding rung.

**C4. Both hosts draw from `packages/ui`.** The installer is one of the four
consumers that render outside the Electron client
(`docs/archive/PLATFORM.md:144-146`) — a list Q127 leaves whole, because the
server's dashboard is another of them — and
it renders the shipped design-system build rather than an imitation of it:
213 KB, measured (`_research/ext-custom-installers.md` §5.1). No second design
vocabulary exists anywhere in the product's first minute.

**C5. It is verified against a scratch profile**, per §15 rule 16, on every
platform that ships (Windows, macOS and Linux, decided 2026-09-05). Windows is verified on the
real machine; the client half is verified on a Linux guest as far as a guest can
run it; macOS is verified by Simon on his own machine.

**C6. A first run with no network shows what it cannot reach, and invents
nothing.** **Decided 2026-09-06 (Q107).** Ash is fetched and so is a model
bundle, and a machine with no connection can complete neither. The Marketplace's
Install refuses with one line — "Hearthscale needs a connection to install this"
— the onboarding step says the same and offers **Try again**, and the product
opens with no app installed, which every settings page must already read
correctly. Nothing is bundled "just in case": a hidden copy of Ash inside the
installer would restore the bundled app Q69 removes. §15 rule 17 is the bar —
offline, preparing and empty are three distinguishable states — and the case is
rare in practice, because the user has just downloaded the installer.

**C7. The installer never becomes a second product.** It shows the flow, installs
the payload, starts the program it installed — the client from the client
download, the dashboard from the Server download — and exits. It holds no
settings, no account state, no second copy of anything the installed program
owns, and it runs once per machine per download. Every update afterwards is
`electron-updater` fetching the same package from the same `latest.yml` and
running it with the same flags, untouched by any of this
(`_research/ext-custom-installers.md` §3.5); the Server download's update is the
current installer run over the old one, as plan 10 documents it. No panel we did
not draw appears in either download.

---

## Build order

Two slices. Nothing here can be started by an agent alone, and an agent that
starts slice 2 without slice 1 builds a flow nobody designed.

**1. The design pass, both lists. — [needs Simon]**
_Goal:_ the flow exists on paper, in Simon's own hand: the client's step list
with the installer host and the client host marked against it, and the Server
download's two steps beside it.
_Changes:_ this file's Design section is replaced by his two step lists, the
order, the host of each client step, the copy of every step and the Skip button's
words. No code. Nothing is written back into `docs/archive/PLATFORM.md` or
`docs/archive/DESKTOP.md`: this plan decides by title, and under Q121 both
documents are archived.
_Why it is a slice:_ `AGENTS.md:22` — a decision that is in no plan is not
decided — and the pass has been blocked on a human since the older document
named it. It is the last work in this plan that a person must do; nothing else
here waits on an answer.
_Verified:_ every step names the route or control it calls and the plan that
ships it; no step needs a surface no plan builds; every step marked as the
installer's works without a running platform, and the four platform-dependent
steps of "One flow, two hosts" are all on the client side of the boundary; the
account step's benefit sentence and its Skip are on the page; the same words read
correctly on macOS and Linux, where the client draws every step; the Server list
is two steps and names neither an account, an app nor a permission level.

_2026-09-09:_ **A placeholder list, so slice 2 could be built. Simon replaces
it.** This is not the design pass. The order, the copy and the host of each step
below are a stand-in, written so that the flow exists as something to redraw
over; the Design section above is untouched and every constraint it states binds
this list unchanged.

_The client's list — one list, two entry points._

**1. Where it installs.** The installer host, Windows only. Two lines over plan
10's install layout, the program folder `%LOCALAPPDATA%\Programs\Hearthscale`
and the data root `%LOCALAPPDATA%\Hearthscale`, shown while the payload
downloads, and no chooser: 10-6's note that the `/D=` chooser waits on this
design pass keeps waiting. macOS and Linux have no such step.

_2026-09-15:_ replaced. The installer's first card is the install folder, with
the system folder dialog behind a press, and its forward press is what starts
the run; after the package it draws "This computer", the receipt of the survey
— device, tier, the tier's models and the pack the device earns — with
**Skip the models** under "You can pick any model later in the Server
settings." Plan 10, 2026-09-15.

**2. Command sandbox.** The client, Windows only — absent elsewhere, not
disabled. The Permissions page's own status line and its **Set up
(administrator)** control, worded as an offer, with one sentence beside them
saying that the permission level starts at Manual and is changed in the
composer's picker (Q119). The sentence sets nothing.

**3. Account.** The client. "Create an account" and **Skip**, under the benefit
sentence "An account makes it easy to set up remote compute on another
computer." The Skip is silent: no warning, no badge, no second ask. The act is
the one behind the profile mark (03-5).

**4. Models.** The client. The surveyed tier from `catalog.json` (01-13), each
row taken by the same **Download** the dashboard and the app's Model row draw,
through `POST /inference/models/pull` with progress on the `model/residency`
frame. Nothing is picked silently. With no network, C6's line and **Try again**.

**5. Install Ash.** The client. One press installs the catalogue's first app
entry and what it `recommends` (07-11) through the Marketplace's own install
path — with C6's line and **Try again** where there is no connection — and the
step ends on that app's enable card, drawn exactly as it is drawn outside the
flow (Q120). Nothing auto-enables.

_The Hearthscale Server download's two steps,_ both already drawn by the
bootstrapper (10-13). **1. Where it installs:** the same two lines as the
client's step 1, over `%LOCALAPPDATA%\Hearthscale Server` and
`%LOCALAPPDATA%\Hearthscale\inference`. **2. What the machine lends:** "This
computer lends its models and its compute, reachable only by a device approved
in the window this download installs."

**2. The flow, built in both hosts. — [blocked: 12-1, Simon's design pass]**
_Goal:_ a Windows download opens our own window in about a second and never shows
chrome we did not draw, and the installed client's first window continues the
same flow to a first reply through Ash, installed from the marketplace by the
user's own press.
_Changes:_ one step surface built from `packages/ui`, rendered by both hosts —
the installer's React app beside plan 10's Tauri bootstrapper crate, in the shape
`apps/inference/shell/ui` already uses (Vite, `@hearthscale/ui`, one HTML entry),
and the client's own first window; the same surface fed the Server download's
two-step list, which the same bootstrapper draws over 10-13's bundle; one "first
run seen" fact in the client's own state (C2); one settings row on the General
page that re-opens the flow (Q118).
_Where it sits:_ phase 13, after 01-13, 03-5, 05-9, 07-6, 07-7, 07-11 and plan
10's Windows packaging, installer-host and Server-download slices — every
surface it strings together — and before 11-12, the release gate. 11-10 waits on
this slice: `/docs/install/` describes the first run and its onboarding for each
of the three platforms, and takes the words of every step from the two lists
built here.
_Verified:_ on Windows, on a scratch profile, from the signed bootstrapper as a
user downloads it: run the whole flow with a network and reach a first reply
through Ash, with no NSIS or MUI2 panel visible at any moment; kill the machine's
network and confirm C6's three states are distinguishable; press Skip on the
account step and confirm no warning, no badge and no second ask; decline the
sandbox step in the installer and confirm the client offers it once, worded as an
offer; quit halfway and relaunch, and confirm the flow resumes with the completed
steps already reading as done; re-open it from settings after finishing and
confirm every step reads its live state rather than replaying. Then, on a second
scratch profile, quit the flow at its first step and reach every act it offers by
hand — the elevated control on the Permissions page, the level in the composer
picker, the account behind the profile mark, Ash in the Marketplace, and the
surveyed tier in the dashboard (C1). Put the enable card the flow draws beside
the one the Marketplace draws outside it, and the sandbox and download cards
likewise, and confirm each is the same card with the same words (C3). A fresh
profile enables no app by itself — the rail is empty until the user installs Ash
in the flow. On Linux, the same scratch-profile run from the AppImage inside the
Hyper-V Ubuntu 24.04 guest, as far as a guest allows. On macOS the same run is
Simon's, from the DMG on his own machine, and he reports what differs; nothing
here waits for it. Then the Server download on the same Windows machine: its two steps in
the same window as the client's, the dashboard on screen when the bootstrapper
exits, and no bundler panel at any moment.

_2026-09-09:_ **Built against the placeholder list above, and against nothing
else.** What the flow is made of, and the seven things this slice settled.

**One,** the two hosts share the step surface the crate already owns: the
installer's steps are `product::STEPS` in `apps/installer/src/main.rs`, one
renderer draws them for both builds, and the client's step 1 is the two install
lines added there. The installer's mechanics are untouched.

**Two,** the client's flow is `shell/onboarding/Onboarding.tsx`, one component
tree drawn over the shell's body in the window plate the settings mode draws in,
opened and closed from `Shell.tsx` exactly as that mode is. Its steps are built
from live state at every render, so a step answered anywhere else in the product
reads as done here.

**Three,** the one fact is `onboarding.json` in the machine-shared client
directory, `{ "seen": true }`, read by the preload at boot and written only by
**Finish**. Closing the flow before its end writes nothing, so a quit halfway
reopens it; the General page's **Show onboarding** row (Q118) opens it again and
writes nothing of its own.

**Four,** C3 is met by extraction rather than by copying: `SandboxCard` and
`EnableCard` are lifted out of the Permissions page and the app's page, and the
flow renders those same components. The Marketplace's offline line is exported
from that page and used unchanged in both steps that need it.

**Five,** the client could not read what a download would add, so the platform
relays the engine's own library at `GET /inference/device`. The merged catalogue
`GET /inference/models` answers only what can be run now; the engine's document
carries every curated row in every state, and the download the step presses is
the same `POST /inference/models/pull`.

**Six,** the tier's _membership_ is not on the wire. `GET /control/models`
carries the tier's name and its byte total, and the ids the tier holds stay
inside the daemon (`state.rs`'s `tier_rows`). The models step therefore names the
tier and its total and lists every curated row this machine's engines can pull —
on a mid-tier machine with an image engine, one row more than the tier. Making
it exact is a field on the engine's catalogue document, which plan 01 owns.

**Seven.** The daemon downloads the tier by itself when the library is empty
(`hearthd/src/daemon.rs`), which 01-13 decided and its Verify line states — "a
scratch profile first run reaches a first reply without a manual step". The
groundwork sentence above, "a fresh install downloads nothing until a person
presses (slice 5)", reads slice 5 as more than it says: what slice 5 deleted was
the unconditional download, "until slice 13's tiers exist". **Resolved
2026-09-09: the daemon's pull stands, and the models step shows it** — the step
reads live state, draws the tier's progress where the daemon has already started
it and offers **Download** for a row that is absent, and the design pass may
change either.

_2026-09-15:_ reversed. The daemon starts nothing by itself. On Windows the
installer's receipt asks, with a skip; elsewhere the models step asks, as this
step's own text says. What was asked for it finishes: a pull or a pack cut off
part way resumes on the next boot. `GET /control/models` now carries
`tierModels`, so a surface can list the tier's rows rather than every curated
one.

_2026-09-09, later:_ **Simon looked at the built flow and directed a change.**
His decision, and what it changed.

**One, onboarding is a popup, not a takeover.** The flow no longer replaces the
shell body. It is a centred card of roughly 800 px over a dimmed backdrop, drawn
over the shell: an optional picture band at the top — full width, a dark plate
with the image inside — a close mark at the top right, a large centred title, a
one-line subtitle under it, the card's content, and a foot with **Back** at the
left (absent on the first card), the page dots in the middle and **Next** at the
right, which reads **Done** on the last card. Escape and a click on the backdrop
close it. The shell's body stays mounted underneath; only an app's realm comes
down while a card is open, because a realm is an operating-system view above the
page.

**Two, it is one general mechanism and not a first-run special case.** A
_sequence_ is a list of cards. The client's first run is one sequence. **An app
declares its own sequence in its manifest** — for a newly installed app, a new
version or a new feature. It is shown once after the app is first enabled, again
whenever the sequence's `version` rises, and on demand from the app's own
settings page. Every card can carry a picture, text, rows, and a live act such as
a download button.

**Three, the installer keeps drawing its steps and takes the same component**, so
both hosts and every app draw one shape (C4).

_What changed._ `Walkthrough` in `packages/ui` is that one shape, with the
`hs-walk*` class family, in `CLASSES.md` and `.design-sync/config.json` beside
the other components. `packages/contract`'s app manifest gains
`onboarding: { version, cards }`, where a card's `image` is a file inside the
app's own folder served by the route that already serves its icon, a row's `icon`
is a name from the mark list a tool declaration already draws from, and
`download` is a catalogue row pulled through `POST /inference/models/pull` and
drawn with the same row and progress a settings offer draws;
`packages/app-sdk/app.schema.json` follows it, and `examples/coding-app` carries a
two-card sequence with a picture of its own, so the capability has a real
consumer. `<shared>/onboarding.json` becomes one record keyed by sequence —
`{ "client": true, "<appId>": <version> }` — written only when a sequence is
finished with **Done**; the preload's `firstRunSeen` and `markFirstRunSeen` are
deleted. `shell/onboarding/Onboarding.tsx` is the host of both sequences, the
General page's row and a **Show introduction** row on an app's own page re-open
them, and the installer's `product::STEPS` becomes a list of cards its renderer
feeds to the same component while the mechanics, untouched, advance the index.
C2 is unchanged: every card still reads live state, and closing a sequence early
writes nothing.

---

## Open questions for Simon

**None.** Every question this plan carried is decided and dated 2026-09-06: the
bootstrapper is a Tauri program (Q122), macOS and Linux keep their convention and
draw the whole flow in the client (Q123), Hearthscale Server keeps the Tauri 2
shell at `apps/inference/shell` (Q127), and the Server download runs the same
bootstrapper over its own two-step list (Q131). What stands between this plan and
a build is not a question but a design pass, and that pass is slice 1: the steps
of both lists, their order, their host and their words, drawn by hand. Everything
a step needs is owned by another plan and listed against it above.

---

## What the older documents say that this plan supersedes

**Q121, executed 2026-09-06.** `PLATFORM.md` and `DESKTOP.md` are archived under
`docs/archive/`, the canon rule in `AGENTS.md` (`:22` and `:210-217`) and
`CLAUDE.md` (`:56-62`) names `docs/launch/` as the plan of record, and
`docs/SOMEDAY.md` stays live because the plans still fire and amend its entries.
This list is therefore a **record of what was retired**, not a to-do list, and no
slice above carries an editing chore.

### `docs/archive/PLATFORM.md`

| Section                                      | What becomes false                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| §3.5, line 271-276                           | _"The installer ends in first-run onboarding, one designed flow that carries, in order: the data-root location check, the elevated Windows sandbox step with its opt-out, self-pairing of the supervising desktop, the model-bundle choice, and the chat app's enable card."_ The first clause **stands**, and this plan is its owner. Four of the five steps change. **Self-pairing leaves**: on one machine `hearthp` and `hearthd` find each other with no account and no sign-in. **The chat app's enable card becomes the marketplace install of Ash and Ash's enable card**, because Ash is not bundled. **The account step joins**, skippable, with one benefit sentence. **The elevated Windows sandbox step is Windows-only** and has no counterpart on macOS or Linux, which now ship at launch. **A second list joins** under Q131: the Hearthscale Server download's two steps, drawn by the same bootstrapper. Slice 1 writes both step lists in this plan. |
| §3.5, line 266, and §2 rule 13, line 144-146 | Not superseded — **restored**. _"The payload is streamed from our own origin with our own progress UI"_ and the installer's place among the four consumers that render outside the Electron client are both true again under the 2026-09-06 decision, and plan 10 restores them in the same words (its `§3.5, lines 258-260` and `§3.5, lines 266-268` rows, and `10-distribution-updates-performance.md:419-422`, restated at `:569-572`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| §14, line 2201-2203                          | _"The design pass for the installer and the onboarding flow (the elevated step, self-pairing the supervising desktop, the chat app's enable card, the model-bundle choice, the data-root location check)"_ — the pass has an owner and a date: plan 12 slice 1, covering both halves. Its contents were already wrong for the same four reasons.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| §13                                          | Build status: first-run onboarding moves from "no owner" to a named surface with its two slices.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### `docs/archive/DESKTOP.md`

Nothing. It is an older document that the launch plans supersede as a whole, and
this plan allocates no decision number.

### `docs/SOMEDAY.md`

Nothing. There is no onboarding entry to strike; the one adjacent line
(`docs/SOMEDAY.md:154-155`, importing non-credential data from other AI apps) stays
deferred and gains its trigger below.

---

## Deferred

- **A product tour.** Coach marks, tooltips over a live UI, a video, a sample
  conversation. Every source in "What we copy" ships steps, not a tour.
  _Trigger:_ a first-run drop-off Simon can see — a user who finishes the flow
  and sends no message.
- **A downloader `.app` on macOS.** It would draw the first steps before the
  client exists, the way the Windows bootstrapper does, and it would double the
  Developer ID signing, notarisation and stapling surface
  (`_research/ext-custom-installers.md` §6) for an install that is one drag.
  _Trigger:_ a macOS install the client's first window cannot explain.
- **Importing non-credential data from another AI app** — chat exports, memory
  files, MCP configs. `docs/SOMEDAY.md:154-155` keeps it unplanned; onboarding is
  where it would appear. _Trigger:_ a documented, supported export from a product
  a real user is leaving. Credentials are never imported.
- **Restoring a profile from another machine.** It needs the export and import of
  a data root that `docs/SOMEDAY.md:60-65` already defers, and it belongs to the
  account, not to a first run. _Trigger:_ that export existing.
- **Any measurement of the flow.** No step completion is counted, sent or stored.
  §11 drops even `lastSeenAt` as telemetry; a funnel would be the first telemetry
  in the product. _Trigger:_ none. This one does not come back.
- **A per-app first-run flow.** An installed app cannot run steps of its own; its
  enable card is its whole introduction. _Trigger:_ a shipped app whose enable
  card cannot state what it needs — at which point the card is what is wrong.

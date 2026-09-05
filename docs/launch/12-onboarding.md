# 12 — Onboarding and the first run

Planned 2026-09-05. Branch `feat/greenfield`, HEAD `60e9f49`. This is a plan. It
contains no implementation code. Simon reads and amends it before any build
starts.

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

**This plan is deliberately thin, and that is the decision.** Before 2026-09-05
no plan owned first-run onboarding: plan 01 handed the bundle step to plan 10,
plan 10 said plainly that it does not invent an owner, and plan 03 and plan 05
each waited on an onboarding that did not exist. Onboarding is now plan 12, the
last plan. It does **not** design the flow. Simon draws the steps, their order
and their words by hand, together with the installer. What this plan does is name
the steps that are already known, say which other plan must leave each one
reachable and consented, and state the constraints his design cannot break.

---

## Where we stand

Sources: `docs/PLATFORM.md` §3.5, §14 and §15; `_research/codebase-canon-digest.md`
§§ on §3.5 and §14; `_research/codebase-desktop-shell.md`;
`_research/ext-sandbox-mac-linux.md` §4.4; and the launch plans 01, 03, 04, 05,
07 and 10. Every file and line below was re-read in the repository at HEAD
`60e9f49`.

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
controls (05-2). The account is plan 03's profile mark and menu (03-5). The
marketplace is plan 07's surface (07-7) over its install path (07-6) and its seed
(07-3). The bundle choice is plan 01 slice 13 over slice 1's hardware survey.

**One piece of shipped code already assumes onboarding exists.**
`packages/platform/src/boot.ts:280-287` enables the chat app on first boot, with
the comment "The chat app ships enabled: its enable card belongs to onboarding,
and installing the product is the consent that covers it." Ash is no longer a
bundled app (Q69), so both the block and its reasoning stop being true.

**Canon promises a flow that nothing builds.** `PLATFORM.md:271-276` fixes five
ordered first-run steps; `PLATFORM.md:2201-2203` keeps their design pass "blocked
on a human"; §15 rule 16 (`:2250`) requires that every unavoidable first-run flow
has a scratch profile; §15 rule 17 (`:2251`) requires that "offline", "preparing"
and "empty" are three states a user can tell apart.

**There is no installer at HEAD.** `apps/desktop/package.json` names no
`electron-builder` configuration; plan 10 slice 4 builds the first one, and plan
10 already decides that first-run onboarding runs in the client, not in the
installer.

---

## What we copy, and from whom

| Source | Access | What we take | Verified or inferred |
| --- | --- | --- | --- |
| **Raycast** (`https://manual.raycast.com/quickstart`) | Published manual | The shape of the whole flow: seven short steps a user can leave at any point, one of which is **"Install an Extension"** — browse the store, install one, and the store is understood as the way software arrives. And the rule that the flow is replayable: a `Show Onboarding` command re-opens it for anyone who skipped a step. This is Simon's Ash step, already proven by somebody else. | Verified from the quickstart page and the settings manual. |
| **Arc** (published reviews and the Browser Company's own onboarding) | Documents only | One thing, and we reject it: Arc's first window is a **mandatory** sign-up, and the loudest published complaint about Arc is exactly that — "even Google lets you use Chrome without signing up". It is the reason Simon's account step carries a Skip button and one benefit sentence rather than a wall. | Verified from published reviews and onboarding walkthroughs. No code. |
| **Obsidian** (`https://obsidian.md/help/community-plugins`) | Published help | Two rules. Third-party software arrives behind an explicit act, and the warning is one plain sentence — "Community plugins run third-party code on your behalf that could potentially do harm." And the product is fully usable with no account at all. Our equivalent sentence is Ash's enable card, which already lists the disclosed facts. | Verified from the community-plugins help page. |
| **LM Studio** | Published docs and `_research/ext-lmstudio.md` | The first window is the thing the product is for, not a form: no account, no sign-in, and one recommended model sized to the machine that the user presses to download. It is the model our survey-plus-bundle step already copies, and `_research/ext-lmstudio.md:753` is the same rule stated for settings — an advanced knob "does not belong in a first launch". | Verified from the docs and the research digest. |
| **T3 Code** (`C:\Users\Bebob\AppData\Local\t3code-src`) | The owner's own tree | **No code, and one negative finding.** T3's "onboarding" modules (`apps/web/src/connection/onboarding.ts`, `apps/web/src/cloud/connectOnboarding.ts`) are connection pairing, not a welcome flow: the product Simon benchmarks against has no first-run tour at all. It is evidence that the flow must earn its place step by step, not that a tour is expected. | Verified by reading both files. |

**Not copied.** No product tour, no coach marks, no tooltips over a live UI, no
video. Every source above teaches the same thing: a first run is a short series
of real acts against the real product, and everything else is a settings page.

---

## Design

### The steps that are known, and who lays the groundwork

Simon's design pass decides the order, the words and which of these survive. What
this plan fixes is that each one is **already reachable, already consented and
already re-enterable** when the flow is built, so the flow is an arrangement of
existing acts rather than a second implementation of them.

**1. The hardware survey and the model bundle. — plan 01.** Slice 1 builds the
survey that reports per-engine compatibility; slice 13 fills `catalog.json`'s
tiers and is the slice whose goal is "what a first run actually downloads".
*Groundwork plan 01 must leave:* a fresh install downloads nothing until a person
presses (slice 5), the download is resumable, cancellable and disk-checked, a
failure resets the row and says why, and the same choice is available afterwards
in the dashboard. Onboarding offers the surveyed tier; it never picks one
silently.

**2. The sandbox step. — plans 05 and 10.** Plan 10 slice 6 signs the installer,
which is what allows the elevated step to exist at all (Q84 answered yes), and
the control itself is the Permissions page's **Set up (administrator)** button.
*Groundwork:* `sandboxSetup()` stays idempotent and its status stays readable
through `GET /hello`, so the flow can show the step as already done. The step is
**Windows-only**: `_research/ext-sandbox-mac-linux.md:434-442` establishes that no
macOS or Linux install exists and that the control must be **absent** there, not
present-and-disabled. On Linux its nearest counterpart is a documented AppArmor
command, which is plan 05's and plan 10's question, not the flow's.

**3. The permission level's first appearance. — plan 05.** Q41 sets the level on
a fresh install to `Manual`, and plan 05 states that onboarding decides whether a
first run mentions the level at all. *Groundwork:* the level is a single dial the
flow can read and describe but does not need to write, and the composer picker
(05-9) is where a user meets it in normal use. If the flow mentions the level, it
is one sentence next to the sandbox step, because the two answer the same
question — what runs without asking.

**4. The account step. — plan 03.** "Create an account", a **Skip** button, and
one benefit sentence: easy remote compute setup. *Groundwork:* plan 03 must state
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
the marketplace is how a person learns that. *Groundwork plan 07 must leave:* the
seed catalogue carries the GitHub connector **and Ash as its first app entry**
(Q69), the Marketplace surface and the one-click install path work on a first run
with no prior state, and `installBundledApps` installs only the schedules plugin
and the browser — the sentence 07-11 writes and this step quotes unchanged, with
Q109 the only thing that could add `bundled/github` to it. *Groundwork plan 04 must leave:* Ash lives in its own
open-source repository and release, not in `bundled/`, and the app id is data
that no client surface hardcodes.

**6. Ash's enable card. — plans 04 and 07.** The card is the consent for Ash's
disclosed facts and it already exists for every other app.
*Groundwork:* `packages/platform/src/boot.ts:280-287` — the block that enables
`chat` on first boot, and its comment — is deleted by whichever of plans 04 and
07 lands first after Ash leaves `bundled/`. Nothing may auto-enable an app the
user installed by hand; that would be the product consenting on the user's
behalf.

### The constraints the design cannot break

**C1. Onboarding is a fast path, never the only path.** Every step above has a
settings surface that does the same thing, and keeps it. A user who skips the
whole flow can reach every act by hand, and a user who runs it changes nothing
they could not change again.

**C2. The flow reads live state and stores one fact.** Each step asks the product
what is true — the sandbox status, the level, the account, the installed apps —
rather than remembering that the user pressed something. The only thing written
is that the first run has been seen. There is no step index and therefore no
state to migrate, and the flow is resumable after a crash, a restart or a quit
without a line of recovery code.

**C3. The flow consents to nothing.** The three consent moments inside it — the
elevated sandbox step, the model download and Ash's enable card — are the same
cards with the same words as outside it. `PLATFORM.md` §4.4's ladder does not
gain an onboarding rung.

**C4. It is a client surface, drawn from `packages/ui`.** §2 rule 13 lists the
consumers that render outside the Electron client, and plan 10 strikes the
installer from that list. The flow is not a fourth rendering surface.

**C5. It is verified against a scratch profile**, per §15 rule 16, on every
platform that ships (N1: Windows, macOS and Linux).

**C6. A first run with no network is not designed here.** Ash is fetched, and so
is a model bundle. What the flow shows when neither can be reached is **open
question 1** — the plans must not invent a fallback, and shipping a hidden copy
of Ash "just in case" would restore the bundled app Q69 removes. §15 rule 17
bounds whatever Simon decides: "offline", "preparing" and "empty" are three
states a user can tell apart.

**C7. "Combined with the installer" has one shape that keeps canon true.** Plan
10 makes the installer NSIS chrome with no pages of its own, and §2 rule 13
strikes it from the `packages/ui` consumers. The reading that satisfies both and
still gives Simon one continuous experience is: the installer shows no pages, its
last action launches the client, and the client's first window is the flow.
**Open question 2** confirms it, because the other reading reverses two decisions
in plan 10.

---

## Build order

Both slices are Simon's. Nothing here can be started by an agent alone, and an
agent that starts slice 2 without slice 1 builds a flow nobody designed.

**1. The design pass. — [needs Simon]**
*Goal:* the flow exists on paper, in Simon's own hand, with the installer beside
it.
*Changes:* this file's Design section is replaced by his step list, the order,
the copy of every step and the Skip button's words. No code, and nothing written
back into an older document — this plan decides by title, and Q121 decides what
becomes of `PLATFORM.md` at all.
*Why it is a slice:* `AGENTS.md` — a decision that is in neither plan is not
decided — and §14 has kept this pass blocked on a human since it was written.
*Verified:* every step names the route or control it calls and the plan that
ships it; no step needs a surface no plan builds; the account step's benefit
sentence and its Skip are on the page; the no-network answer from open question 1
is written into the step it affects.

**2. The flow, built. — [needs Simon: slice 1]**
*Goal:* an installed Hearthscale's first window is the flow, and its last step
leaves the user in a chat with Ash, installed from the marketplace by their own
press.
*Changes:* one client surface built from `packages/ui`; one "first run seen" fact
in the client's own state (C2); one settings row that re-opens the flow (open
question 3); `packages/platform/src/boot.ts:280-287` deleted with its comment, if
plan 04 or 07 has not already deleted it.
*Where it sits:* phase 13, after 01-13, 03-5, 05-9, 07-6, 07-7 and 10-4 — every
surface it strings together — and before 11-12, the release gate.
*Verified:* on a scratch profile, from a signed installed build: run the whole
flow with a network and reach a first reply through Ash; run it again on a second
scratch profile with the network off and confirm the answer to open question 1 is
what is on screen; press Skip on the account step and confirm no warning, no
badge and no second ask; quit halfway and relaunch, and confirm the flow resumes
with the completed steps already reading as done; re-open it from settings after
finishing and confirm every step reads its live state rather than replaying.

---

## Open questions for Simon

1. **What does a first run with no network show?** Ash is fetched from the
   marketplace and the model bundle is downloaded, so a machine with no network
   can complete neither. This plan does not invent a fallback, and a hidden copy
   of Ash inside the installer would restore the bundled app Q69 removes.
   *Recommended:* the flow says what it cannot reach, offers **Try again** and
   **Continue**, and the product opens with no app installed — which plan 08 must
   already make read correctly, since every settings page has to be honest with
   zero apps. §15 rule 17 is the bar: offline, preparing and empty are three
   distinguishable states.
   *Otherwise:* Ash ships inside the installer after all, and the marketplace
   step becomes a demonstration of something that already happened.
   *Blocks:* slice 1's Ash step and slice 2's second verification.

2. **Is the installer literally one surface with onboarding, or does it hand
   over?** Simon wants the two combined. Plan 10 makes the installer NSIS chrome
   with no pages of its own, and §2 rule 13 strikes it from the `packages/ui`
   consumers.
   *Recommended:* hand-over. The installer shows nothing of its own, its last
   action launches the client, and the client's first window is the flow — one
   continuous experience with one rendering surface.
   *Otherwise:* the installer becomes a `packages/ui` consumer, which reverses
   plan 10's packaging decision and §2 rule 13, and puts a second renderer in
   front of every user before the product has started.
   *Blocks:* slice 1, and plan 10 slice 4's uninstall and install copy.

3. **Can the flow be re-opened, and from where?** Raycast keeps a `Show
   Onboarding` command for exactly the user who skipped a step.
   *Recommended:* yes — one row on the General settings page. C2 makes it free:
   every step reads live state, so a re-opened flow shows the completed steps as
   done and offers only what is left.
   *Otherwise:* the flow runs once per data root, and a user who skipped the
   account step finds it only if they press the profile mark.
   *Blocks:* slice 2, and one row on plan 08's General page.

4. **Does onboarding mention the permission level, and may it set one?** Q41 puts
   a fresh install at `Manual`. Plan 05 leaves it to onboarding whether a first
   run mentions the level at all.
   *Recommended:* mention it in one sentence beside the sandbox step, and set
   nothing. The level is met properly in the composer, where the work is.
   *Otherwise:* the flow hands out `Auto approve` before the user has seen a
   single card, which is the argument Q41 already declined.
   *Blocks:* slice 1's step list, and the copy of plan 05's sandbox row.

5. **Does the Ash step end on the enable card, or does the install stand as
   consent?** Today `boot.ts:280-287` enables `chat` on the ground that installing
   the product is the consent. Once Ash is installed by hand from the
   marketplace, that reasoning no longer holds.
   *Recommended:* the enable card, drawn inside the flow, exactly as it is drawn
   outside it. It is where the disclosed facts are listed, and Simon's whole
   reason for the step is that Ash is an app like any other.
   *Otherwise:* the flow enables an app on the user's behalf, and the first thing
   the product teaches about apps is that consent is optional.
   *Blocks:* slice 1's step list, slice 2's deletion in `boot.ts`.

---

## What the older documents say that this plan supersedes

### `docs/PLATFORM.md`

| Section | What becomes false |
| --- | --- |
| §3.5, line 271-276 | *"The installer ends in first-run onboarding, one designed flow that carries, in order: the data-root location check, the elevated Windows sandbox step with its opt-out, self-pairing of the supervising desktop, the model-bundle choice, and the chat app's enable card."* Four of the five change. **Self-pairing leaves**: on one machine `hearthp` and `hearthd` find each other with no account and no sign-in. **The chat app's enable card becomes the marketplace install of Ash and Ash's enable card**, because Ash is not bundled. **The account step joins**, skippable, with one benefit sentence. **The elevated Windows sandbox step is Windows-only** and has no counterpart on macOS or Linux, which now ship at launch. Slice 1 writes the flow's step list in this plan. |
| §3.5, same bullet | *"The installer ends in…"* — the flow runs in the client. The installer's last action launches it and the installer draws no page of its own (open question 2). |
| §14, line 2201-2203 | *"The design pass for the installer and the onboarding flow (the elevated step, self-pairing the supervising desktop, the chat app's enable card, the model-bundle choice, the data-root location check)"* — the pass has an owner and a date: plan 12 slice 1. Its contents were already wrong for the same four reasons. |
| §13 | Build status: first-run onboarding moves from "no owner" to a named surface with its two slices. |

### `docs/DESKTOP.md`

Nothing. It is an older document that the launch plans supersede as a whole, and
this plan allocates no decision number.

### `docs/SOMEDAY.md`

Nothing. There is no onboarding entry to strike; the one adjacent line
(`SOMEDAY.md:154-155`, importing non-credential data from other AI apps) stays
deferred and gains its trigger below.

---

## Deferred

- **A product tour.** Coach marks, tooltips over a live UI, a video, a sample
  conversation. Every source in "What we copy" ships steps, not a tour.
  *Trigger:* a first-run drop-off Simon can see — a user who finishes the flow
  and sends no message.
- **Importing non-credential data from another AI app** — chat exports, memory
  files, MCP configs. `SOMEDAY.md:154-155` keeps it unplanned; onboarding is
  where it would appear. *Trigger:* a documented, supported export from a product
  a real user is leaving, and a legal reading of it. Credentials are never
  imported.
- **Restoring a profile from another machine.** It needs the export and import of
  a data root that `SOMEDAY.md:60-65` already defers, and it belongs to the
  account, not to a first run. *Trigger:* that export existing.
- **Any measurement of the flow.** No step completion is counted, sent or stored.
  §11 drops even `lastSeenAt` as telemetry; a funnel would be the first telemetry
  in the product. *Trigger:* none. This one does not come back.
- **A per-app first-run flow.** An installed app cannot run steps of its own; its
  enable card is its whole introduction. *Trigger:* a shipped app whose enable
  card cannot state what it needs — at which point the card is what is wrong.
- **The installer as a `packages/ui` surface.** Only if open question 2 is
  answered the other way, and then it is plan 10's work, not this plan's.

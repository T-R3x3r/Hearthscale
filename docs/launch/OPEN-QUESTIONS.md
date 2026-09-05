# Hearthscale — the open questions (2026-09-05)

Every question the twelve launch plans could not answer, numbered once across
the whole set. Questions that two or more plans ask in different words are
merged, and the merge names the plans that share them. Each entry gives the
question, why it matters, the recommended default, what changes if it is decided
otherwise, and the slice it blocks.

**121 questions, of which 25 are still open.** Q01 to Q102 were put to Simon on
2026-09-05 and each now carries its answer on a **Decided** line; six of them
carry a **Pending** line instead, because he asked for an explanation before
deciding and the recommended answer is applied provisionally in the meantime.
Q103 to Q121 are new: they come from the revision pass that wrote his answers
into the plans, merged where more than one plan asks the same thing. Build
phases are the ones in [`README.md`](README.md).

---

## Still open (2026-09-05)

### The six answers that wait on an explanation

Each is applied provisionally, so only one slice in the whole plan waits: 01-12.

| # | Question | Owner | Blocks |
| --- | --- | --- | --- |
| **Q08** | Do we delete app-declared models and providers, and what becomes of `ctx.models`? | 01 | 01-12 |
| **Q16** | How far does the picker reverse "they do not pick models", and who answers a token count? | 02 | Nothing; applied provisionally |
| **Q17** | Does a private, per-turn inward MCP server fire the shelved inward-MCP tier of §8? | 02 | Nothing; applied provisionally |
| **Q31** | Does the app keep the id `chat`, or become a new app with the id `ash`? | 04 | Nothing; applied provisionally |
| **Q38** | Depth 1 and fan-out 4? | 04 | Nothing; applied provisionally |
| **Q94** | Is `https://hearthscale.com/app.schema.json` served? | 11 | Nothing; applied provisionally |

### The nineteen new questions

Answer these before the phase named under **Blocks**. Q106, Q107, Q108, Q111
and Q116 reach phase 1, so they are the ones to answer first; Q103 is next, at
phase 4.

### Q103. Which Mac and which Linux machine is everything verified on, and is the Apple membership current? *(01, 05, 09, 10, and read by 06 and 11)*

**Why it matters.** macOS arm64 and Linux x64 ship at launch, and a GitHub
Actions runner builds, signs, notarises and staples both without anyone owning
the hardware — but rule 4 makes verification by hand on the real machine the
only kind there is. Nothing on a runner can watch the Metal engine load a model,
watch a Seatbelt fence refuse a read of the Keychain, watch an AppImage start on
a stock desktop, or watch a token file come out `0600`. Apple's licence permits
macOS virtualisation only on Apple hardware, so no VM and no runner substitutes
for a Mac, and Squirrel.Mac verifies signatures, which makes signing a
prerequisite of the updater rather than a polish item. `PLATFORM.md` §14 records
an Apple signing identity expiring 2027-02-01 whose private key cannot be
reissued.

**Recommended.** Any Apple-silicon Mac on the current macOS, borrowed for a
week, which covers the whole macOS checklist in one evening once it is in the
room; Ubuntu 24.04 LTS as the single reference Linux desktop, in the Hyper-V
guest Windows 11 Pro already provides, with other distributions listed as
"should work, not verified"; and a check of the Apple membership — back up the
signing directory, and enrol again as an Individual if it has lapsed, because
enrolment is not instant and the Developer ID certificate must exist before the
first macOS release run.

**The Linux half is only about a desktop session.** The bubblewrap fence is a
kernel-namespace property, so 05-4 verifies it under WSL2 in phase 4 and needs
no machine here. What a desktop is needed for is the AppImage's first run, the
freedesktop icon set and the engine loading on real hardware — 10-10, 09-14 and
01-14, all in phase 12.

**Otherwise.** A platform with no machine to verify on ships unverified, which
this project does not do — so it does not ship, and the download page, the FAQ
and `/docs/install/` claim two platforms rather than three after every plan has
been written against three.

**Blocks.** 05-5 (phase 4, the Mac alone), 09-14, 01-14, 10-9, 10-10
(phase 12), and the two non-Windows rows of 01-13's tier check.

### Q104. Confirm that no voice capability ships at launch. *(01, and read by 04 and 08)*

**Why it matters.** Q04 answered "dictation only" and Q12 answered "hold off
entirely, neither engine". Read together they mean the first release has **no
microphone button, no dictation key and no transcription route** — a consequence
neither answer states on its own, and one that reaches the composer in two other
categories.

**Recommended.** Yes, ship no voice. Half a voice feature is a button that asks
a route nothing serves, and choosing an engine without the listening test would
be a quality claim nobody has measured.

**Otherwise.** The listening test happens first — twenty recordings from Simon's
own microphone: quiet room, background music, technical vocabulary, an accent,
one at arm's length — and the winning arm becomes one more row in
`engines.json`, one line in the library's extension rule and one role.

**Blocks.** Nothing in a build order; dictation is in Deferred. It settles the
composer's microphone control in plans 04 and 08, so answer it before phase 6
draws that row.

### Q105. Is the production database migrated in place, or replaced, at the first deploy from the merged tree? *(03 and 10)*

**Why it matters.** The merge to `main` is a fast-forward, and the api applies
committed migrations at start, so the first deploy from the merged tree runs
`packages/db/drizzle/0010_relay_era_pruned.sql`, which drops `conversation`,
`device`, `message` and `pairing_code` — four tables the live pre-greenfield
product still uses. It is a one-way step on live data, it happens in the same
start as plan 03's `linked_device` migration, and nothing in any plan or canon
document decides it.

**Recommended.** The two plans disagree, and both readings are worth Simon's
eye. Plan 03 recommends **migrating in place**: `user`, `session`, `account` and
the waitlist are real records worth keeping, the four dropped tables belong to a
product no shipped surface reaches any more, and `linked_device` is created
empty by the same start. Plan 10 recommends **replacing**: the relay-era product
is deleted, its accounts belong to a product that no longer exists, and a fresh
database makes the first deploy reversible in the only way that matters, because
the old one is still there.

**Otherwise.** Whichever is chosen, the other's cost is the answer's price. A
fresh database means a new `DATABASE_URL` secret, every account signs in again,
and the waitlist is lost unless it is exported first. Migrating in place must be
rehearsed against a copy, because the drop cannot be undone.

**Blocks.** 10-8's live cutover and 03-7, and through them every documentation
URL a client ships.

### Q106. Which GitHub account owns Ash's repository? *(04, read by 07)*

**Why it matters.** Ash is no longer bundled: it is released like every other
app, from a repository with the registry's GitHub App installed on it and one
release per version. Whoever owns that repository is the "Published by" line a
stranger reads on the browse card of the product's own example app, and it is
the identity whose key sits on the publishing path.

**Recommended.** The same account or organisation that owns the registry
repository and the releases repository, so one identity carries the product's
whole public GitHub surface.

**Otherwise.** Ash publishes from an account with an unrelated name, and the
marketplace card credits someone the product never mentions anywhere else.

**Blocks.** 04-1 in phase 1 moves the app folder into that repository; Ash's
first release and the registry seed entry 07-3 ships wait on the same answer.

### Q107. What does a first run with no network show? *(04, 07 and 12)*

**Why it matters.** Ash arrives from the marketplace and the model bundle is
downloaded, so a machine that has never been online can finish neither step. It
opens the product with no app, no session and nothing to type into. There is no
copy of Ash inside the product to reach for, and putting one there would undo
the reason Ash is installed rather than shipped. `PLATFORM.md` §15 rule 17
bounds any answer: offline, preparing and empty must be three states a user can
tell apart.

**Recommended.** Say it plainly and invent no fallback. The Marketplace lists
the seeded entries and Install refuses with one line — "Hearthscale needs a
connection to install this" — the onboarding step says the same and offers Try
again, and the product opens with no app installed, which every settings page
must already read correctly.

**Otherwise.** The installer carries Ash's artifact and installs it from disk on
first run, which is a bundled app under another name and stops the marketplace
being how the product's own main app arrives.

**Blocks.** 04-1's first-run verification (phase 1), 07-3's seed (phase 8), and
plan 12's install-Ash step.

### Q108. Which shield mark stands for Auto and Skip all, and do the picker's words read Manual / Auto / Skip all? *(05, read by 09)*

**Why it matters.** The answer to Q47 names a "warning shield", and Remix Icon
4.9.1 has no shield-with-warning glyph. Verified present in the pack:
`shield-fill`, `shield-flash-fill`, `shield-cross-fill`, `shield-keyhole-fill`
and `shield-check-fill`. The mark sits in a composer Simon tunes by the pixel,
and the level names are printed in the menu and in the settings search entry, so
they are product copy rather than internal names.

**Recommended.** `shield-flash-fill` for both shield states — one glyph in two
colours, so the only difference between the middle level and the last one is the
accent — with the words exactly Manual, Auto and Skip all.

**Otherwise.** Two different shield glyphs make the levels legible without
colour, at the cost of the accent no longer carrying the whole signal; any other
three words are a straight substitution inside one component.

**Blocks.** 05-9's picker (phase 10), and the two icon roles 09-2 adds to
`shell-icons.tsx` and `.design-sync` in phase 1 — so answering it before phase 1
saves a second pass over the icon table.

### Q109. Does the GitHub pull-request plugin ship inside the client, or from the marketplace like Ash? *(06, read by 04 and 07)*

**Why it matters.** Ash is no longer bundled, so "first-party means bundled" is
no longer the rule. Plans 04, 07 and 12 now say one thing — `installBundledApps`
installs the browser and the `schedules` plugin — and plan 06 still ships
`bundled/github`, found and not enabled. This is the one entry left undecided,
and the answers do not say which side of the line a first-party plugin falls on.

**Recommended.** Keep it inside the client, and add it to the list. It is the
client's answer to "pull requests in the sidebar", it discloses to a third party
so it stays disabled until the user enables it either way, and bundling keeps
plan 06 independent of the registry being live.

**Otherwise.** `bundled/github` becomes a registry entry beside Ash, plan 07
seeds a third row, and slices 06-11 to 06-13 wait on the marketplace working on
the machine under test.

**Blocks.** Nothing outright — it moves one folder and adds one registry row —
but it settles `installBundledApps` before 07-3 seeds the catalogue in phase 8.

### Q110. Does a settings nav group header carry a mark? *(08)*

**Why it matters.** Q74 gives Integrations `puzzle-fill`, and today nothing
would draw it. A group is a header, and `NavHeader`
(`packages/ui/src/settings.tsx:12-21`) draws 12 px semibold words and no mark;
the collapsed rail draws hairlines, not labels. A role in `UiIconName` that
nothing renders is dead code, so the mark needs a surface or it is not added at
all.

**Recommended.** The header carries one, and all four do — a 14 px mark in the
header's own ink before its words: General wearing `general`, Integrations
`puzzle-fill`, Apps `app`, Plugins `plugin`. It gives the chosen mark the only
surface a group has, tells the four groups apart at a glance, and costs one
optional prop on `NavHeader` and one new role.

**Otherwise.** Headers stay words, no `integrations` role is added, the icon-set
role list gains nothing in 08-6, and `puzzle-fill` waits for a surface that
names a mark.

**Blocks.** The Integrations mark in 08-6 (phase 10). The four groups themselves
are decided and do not wait for it.

### Q111. Does an installed app draw its own icon? *(08, and it gates 04-1 in phase 1)*

**Why it matters.** Ash installs from the marketplace, so no app is known to the
client by name any more, and every app and plugin — in the nav, on its page and
in the grant list — wears one of two role marks. A marketplace of apps that all
look alike is where that ends. The parts exist: the manifest declares `icon`
(`packages/contract/src/app.ts:139`), an app folder may hold `icon.svg`, and the
platform serves it with the rest of the client half
(`packages/platform/src/server.ts:1121-1128`).

**Recommended.** Yes. The client fetches `/app/<id>/ui/icon.svg` where the
manifest names an icon and draws it at the plate's size; where the manifest
names none, the role mark stands. The fetch carries the bearer token every other
call carries, because an `<img src>` cannot carry a header, and the answer is
held as a data URL, which is how a site's favicon is already drawn.

**Otherwise.** Every app wears the `app` or `plugin` mark for good, an app's
identity inside the client is its name alone, and the marketplace decides on its
own whether a listing shows a picture.

**The two branches, plainly.** **Yes** keeps `AppManifest.icon` and the
`/app/<id>/ui/icon.svg` route, and 04-1 deletes `contributes.toolViews` and
`contributes.commands` only. **No** lets 04-1 delete all three, and no app ever
draws its own mark.

**Blocks.** **04-1, which deletes `AppManifest.icon`** — a phase 1 slice, while
08-1 and 08-6 are phase 10, so a Yes answered after phase 1 would force 08-1 to
re-add a contract field an earlier slice deleted, which rule 3 forbids. It also
decides what the settings header's plate and the nav row hold.

### Q112. Does the shell get a visible keyboard focus ring? *(09)*

**Why it matters.** `packages/ui/src/theme.css` declares no `:focus-visible`
rule and no ring token, and the only focus styling in the whole shell is
`.hs-url:focus-within`. A keyboard user has no visible focus anywhere in the
client, and no theme can add one, because a theme overrides rules and there is
no rule to override. The ported theme does not supply it either: Cupertino's
focus work is subtractive — it removes Obsidian's rings — so there is nothing to
carry across. The port is simply the first thing to go looking.

**Recommended.** Yes. One `--focus` token, `0 0 0 2px var(--accent)`, and one
base `:focus-visible` rule over the shell's buttons, rows and inputs, added in
09-4, which already touches every one of them. A theme then restyles the ring
like any other token.

**Otherwise.** The ring waits for an accessibility pass that no plan in this set
owns, the client ships with no keyboard focus at all, and the deferred row for
it returns.

**Blocks.** 09-4's token list (phase 5) — one rule there, and a pass over every
control later.

### Q113. Is the bundled port called Cupertino, and does its tile credit its author? *(09)*

**Why it matters.** The proof theme now ships another author's values under MIT.
The licence asks only that the notice travels, and `LICENSE.txt` inside the
theme's folder does that under any name, so the name is a brand decision rather
than a legal one.

**Recommended.** Yes to both: the folder id `cupertino`, the display name
"Cupertino", and the author drawn under the name on its tile. It is a port — a
Hearthscale name over identical numbers would hide where the look came from,
which is worse for us and unfair upstream, and the upstream theme has carried
the name publicly since 2024.

**Otherwise.** The folder takes a name of our own and the tile drops the author
line. The MIT notice ships either way and nothing about the values or the work
changes.

**Blocks.** 09-10's folder name and its tile line (phase 10), and nothing else.

### Q114. Does Hearthscale Server ship as its own download at launch? *(10)*

**Why it matters.** The answer to Q85 distinguishes the all-in-one install from
separate Hearthscale Desktop and Hearthscale Server installs on one machine, and
the second case exists only if a server download exists. That download is a
second packaged program: `hearthd`, the dashboard shell and the engine set with
no client, its own tray, its own uninstall entry, over the `inference` data
root, built and signed in the same run as the client so the version and the
signed set stay one.

**Recommended.** Yes — it is one more installer over a tree the release already
stages and signs, and it is what makes a spare machine useful without installing
a whole client on it.

**Otherwise.** The launch download is the all-in-one alone, one tray is the only
tray anyone sees, and the server download returns when a second machine lends
compute.

**Blocks.** 10-11 (phase 12).

### Q115. What does the marketing page say at launch, and does the Pricing section survive? *(11)*

**Why it matters.** The documentation and the marketing page sit on one origin
and a reader treats them as one voice. Today the FAQ answers "Which platforms
are supported?" with "macOS and Windows, with Linux coming soon"
(`apps/landing/src/App.tsx:915`) while all three ship; the FAQ and the plan cards
price the product while `PLATFORM.md` §14 leaves every number open; and the hero
and steps still sell the deleted relay product. The documentation is forbidden
to state a price, so if the site keeps one the two surfaces disagree by
construction.

**Recommended.** The hero, the steps and the FAQ are rewritten to the local-first
product on three platforms, with no price anywhere; the Pricing section and its
header link are deleted until pricing is decided; the FAQ keeps "no online
sign-in is required for local use" as its answer about the cost of entry. The
download page offers the right installer per platform, and Log in leaves the
site, because after a public download nothing on the site needs a session.

**Otherwise.** A Pricing section stays and states a number the documentation may
not repeat, so both surfaces must be read side by side before either publishes.

**Blocks.** 11-13 (phase 13), and with it the Docs link from the marketing
header.

### Q116. Does a documentation page draw a "Copy Markdown" button? *(11)*

**Why it matters.** LM Studio draws one, and "i want the same" is the ask — but
it is the only part of their page that needs JavaScript, and a documentation
page here ships none. That rule is what makes the page crawlable, previewable,
readable with JavaScript off and copyable into an installer later. The stated
purpose is that an agent can parse the page, and an agent fetches a URL rather
than pressing a button.

**Recommended.** No button. The plain Markdown link in the article header and
the `rel="alternate"` line in the head give an agent everything and a human one
click.

**Otherwise.** About twelve lines of inline script on every documentation page,
and "no script tag of any kind" stops being a property the build can check.

**Blocks.** Nothing, but it decides one control in the docs template and is
cheapest to settle before the pages publish in 11-2, which is in phase 1.

### Q117. Is the installer literally one surface with onboarding, or does it hand over? *(12, read by 10)*

**Why it matters.** Simon wants the installer and onboarding combined. Plan 10
makes the installer NSIS chrome with no pages of its own, and `PLATFORM.md` §2
rule 13 strikes the installer from the surfaces that render `packages/ui`. Only
one reading of "combined" keeps both true.

**Recommended.** Hand-over. The installer shows no page of its own, its last
action launches the client, and the client's first window is the flow — one
continuous experience with one rendering surface.

**Otherwise.** The installer becomes a `packages/ui` consumer, which reverses
plan 10's packaging decision and §2 rule 13, and puts a second renderer in front
of every user before the product has started.

**Blocks.** 12-1, and 10-4's install and uninstall copy.

### Q118. Can the onboarding flow be re-opened, and from where? *(12, read by 08)*

**Why it matters.** Raycast keeps a Show Onboarding command for the user who
skipped a step, and the account step is explicitly skippable, so somebody will
want it back. Plan 12's constraint that every step reads live state makes it
nearly free: a re-opened flow shows completed steps as done.

**Recommended.** Yes — one row on the General settings page that re-opens the
flow.

**Otherwise.** The flow runs once per data root, and a user who skipped the
account step finds it again only by pressing the profile mark.

**Blocks.** 12-2, and one row on plan 08's General page.

### Q119. Does onboarding mention the permission level, and may it set one? *(12, read by 05)*

**Why it matters.** Q41 puts a fresh install at Manual, and plan 05 leaves it to
onboarding whether a first run mentions the level at all. The sandbox step and
the level answer the same user question — what runs without asking — so they
either sit together or the first run says nothing about either.

**Recommended.** Mention it in one sentence beside the sandbox step, and set
nothing. The level is met properly in the composer, where the work is.

**Otherwise.** The flow hands out Auto before the user has seen a single card,
which is the argument Q41 already declined.

**Blocks.** 12-1's step list, and the copy of plan 05's sandbox row.

### Q120. Does the Ash step end on the enable card, or does the install stand as consent? *(12, read by 04)*

**Why it matters.** `packages/platform/src/boot.ts:280-287` enables the chat app
today on the ground that installing the product is the consent that covers it.
Once Ash is installed by hand from the marketplace, that reasoning no longer
holds, and the enable card is where an app's disclosed facts are listed.

**Recommended.** The enable card, drawn inside the flow exactly as it is drawn
outside it. The whole reason for the step is that Ash is an app like any other,
and every other app meets its card.

**Otherwise.** The flow enables an app on the user's behalf, and the first thing
the product teaches about apps is that consent is optional.

**Blocks.** 12-1's step list, and 12-2's deletion in `boot.ts`.

### Q121. Are `PLATFORM.md` and `DESKTOP.md` deleted or archived once the launch plan is approved? *(cross-plan; every plan carries a supersedes list)*

**Why it matters.** The answer to Q98 says the older documents do not bind and
that Simon may want them deleted "to not cause any confusion", but it does not
say which. Every plan now ends in a list of statements those documents make that
the plan supersedes. If the documents stay, that list is a to-do list and each
slice strikes its own lines. If they are archived, the list is a record of what
was retired and nobody edits anything. The same answer decides whether
`AGENTS.md`'s "three documents are canon" rule moves to `docs/launch/`, and
whether `PLATFORM.md` §12's trademark sentence and §14's open list are struck or
simply left behind with the rest.

**One more rule rides on the same answer**, and it is live today.
`AGENTS.md:22` calls the launch plan "proposals, decided only when a slice lands
its canon changes", and its Conventions bullet (`AGENTS.md:215-217`) and
`CLAUDE.md:62-63` say the same in longer words: "the pre-launch plan in
`docs/launch/` proposes; a proposal becomes a decision only when the slice that
builds it writes the change into one of those three files, dated". Q98 replaced
that mechanism — the plans decide by title, allocate no decision number, and each
lists what it supersedes without proposing amendment text — so under the live
rule nothing in `docs/launch/` is ever decided, because no slice writes canon
changes back any more. Whichever way this question goes, those three sentences
are rewritten in the same commit, so one answer retires both.

**Recommended.** Archive both under `docs/archive/` on the day the launch plan
is approved, move the canon rule in `AGENTS.md` and `CLAUDE.md` to
`docs/launch/`, and keep `SOMEDAY.md` live, because the plans still fire and
amend its entries. Each plan's supersedes list then reads as a record, and no
slice carries an editing chore for a document nobody reads.

**Otherwise.** Both documents stay canon, and every slice that falsifies a
sentence strikes it in the same commit — roughly eighty edits spread across
twelve plans, each of which has to be checked against a document that is being
replaced anyway.

**Blocks.** Nothing in a build order. It decides how eighty statements are
retired, and it should be answered before the first slice lands so the answer is
the same for all of them.

---

## 01 — Inference engine and models

### Q01. Do the LM Studio-style settings reach a user at launch, or only the dashboard's expert pages?

**Why it matters.** §1 says today: "They do not pick models, quantizations or
context sizes; they install one app and it works." The dashboard this plan
builds offers a Hugging Face search with a quantisation choice, a per-model
context length and an engine selection, and it opens from an icon in the
desktop's own top row. §1 cannot stand unchanged beside it. This is an amendment
to approve, not a choice that leaves §1 alone.

**Recommended.** A dated §1 amendment: *"The default path picks nothing: a first
run surveys the machine, takes the bundle it offers, and never asks about a
model, a quantization or a context size. The dashboard is a separate surface a
person opens on purpose, and everything an expert would change lives there and
nowhere else."* The desktop client stays read-only about models.

**Otherwise.** If the client itself gains a model settings page, §1 needs a
different amendment and the client grows a surface no plan designs.

**Blocks.** 01-7, and the §1 item under canon changes.

**Decided 2026-09-05.** The recommended answer. Plan 01 states it as a decision
— every expert control lives in the dashboard and nowhere else — and the
desktop client stays read-only about models.

### Q02. Is Hugging Face discovery in scope at launch, or curated only?

**Why it matters.** Curated only removes the quantisation problem and makes every
new model a Hearthscale release. Discovery is the difference between a product
and an appliance, and Simon's ask names it.

**Recommended.** Curated in onboarding, full Hugging Face search in the
dashboard.

**Otherwise.** Curated only removes Discover from 01-7, and
`GET /local/discover*` and `POST /local/hf-token` are not built in 01-5.

**Blocks.** 01-5, 01-7.

**Decided 2026-09-05.** The recommended answer. Discover, `GET
/local/discover*` and a keychain-held Hugging Face token for gated repositories
are in slice 01-7, and the curated set is shown first.

### Q03. Ollama and LM Studio: read-only, and where does discovery live? *(01 and 02)*

**Why it matters.** Two plans build the same discovery in two places. Plan 01
slice 8 probes both runtimes inside `hearthd` and merges their catalogues there;
plan 02 slice 4 does it in `hearthp` and states that plan 01 slice 8 must be
**cut**, because a second router inside the engine means two disclosure
surfaces, two id namespaces and two answers to "where did this turn run". The
same question also decides whether we manage those runtimes at all, and whether
a discovered runtime is usable at once or needs one enabling click.

**Recommended.** Three parts. (a) Discovery lives in `hearthp`; **cut plan 01
slice 8 and `GET /local/runtimes`**; the dashboard may still list a detected
runtime as a fact about the machine. (b) Read-only — list and proxy, never
install, start, stop or load; an external runtime is outside our GPU gate and
the product says so in words. (c) Usable at once, with no enabling click: it is
loopback, the user's own software and the user's own weights.

**Otherwise.** Management doubles the discovery slice and means owning another
vendor's failures. An enabling click adds `overrides.<id>.enabled`, a toggle on
the Providers row, and a picker filter.

**Blocks.** Nothing in plan 01 — slice 8 is cut and discovery lives in `hearthp`; 02-4.

**Decided 2026-09-05.** The recommended answer, all three parts. Discovery
lives in `hearthp`, plan 01 slice 8 is cut with `GET /local/runtimes`, an
external runtime is read-only and usable at once with no enabling click, and
plan 02 slice 4 builds it.

### Q04. Voice at launch: dictation only?

**Why it matters.** A local 20B model's first token alone can exceed the whole
800 ms conversational budget on mid-tier hardware. A hands-free promise we
cannot keep is worse than no promise.

**Recommended.** Yes — press-to-talk into the composer and nothing more.

**Otherwise.** Hands-free adds a VAD, a turn detector as a third resident model,
text-to-speech, and a latency promise we must defend.

**Blocks.** Nothing in a build order; dictation and speech output are in plan 01's Deferred.

**Decided 2026-09-05.** The recommended answer — press-to-talk and nothing
more. Read together with Q12, which ships no transcription engine, it means
**no voice capability ships at launch**: the design is kept in plan 01 and the
slice is deferred with the trigger “Simon asking for voice”. Q104 asks for that
reading to be confirmed.

### Q05. Does any launch bundle carry a video model?

**Why it matters.** `sd-cli` already runs Wan 2.2 and LTX-2.5, but five seconds
is minutes on consumer hardware, and it would be the first feature where local
is visibly worse than a cloud service.

**Recommended.** No video model ships. It stays deferred with its trigger.

**Otherwise.** It is a queued background job with progress and cancel, never a
chat-latency call; 01-4's render queue is the shape it would use.

**Blocks.** 01-13 (what a bundle contains). 01-4 is unaffected.

**Decided 2026-09-05.** The recommended answer. No video model is in any tier,
and the deferred trigger stands.

### Q06. CUDA: a 645 MB optional download, or the default for NVIDIA machines?

**Why it matters.** It decides what a first run waits for, and it changes the
platform table in D4.

**Recommended.** Vulkan ships in the installer for everyone; CUDA is an offered
pack when the survey finds an NVIDIA GPU. No first run waits on 645 MB.

**Otherwise.** The installer grows by 645 MB, or the first run gains a long
download.

**Blocks.** 01-1. **Decide first.**

**Decided 2026-09-05.** The recommended answer. Vulkan ships in the installer
on every platform; CUDA (645 MB) and ROCm (218 MB) are offered packs that land
in the data root, and slice 01-1 becomes `[agent]`.

### Q07. Which platforms ship at launch? *(01, 05, 06, 10, 11)*

**Why it matters.** `hearthd` cannot run outside Windows today. §13 records the
macOS and Linux sandbox providers as unbuilt and reporting `none`, so on those
machines `Auto approve` and `No checks` already mean the same thing for `bash`.
`/docs/install/` must claim a platform set, the marketing FAQ currently claims
"macOS and Windows, with Linux coming soon", and the answer decides how
`/docs/keyboard/` prints modifiers and how `/docs/troubleshooting/` prints the
data root.

**Recommended.** **Windows x64 at launch**, macOS arm64 in the first update.
macOS x64 and Linux arm64 are out of scope either way.

**Otherwise.** If macOS ships at launch, 01-14 moves before 01-7 and 10-9 moves
into phase 7, and both need hardware that does not exist yet.

**Blocks.** 01-14, 10-9's position, 11-10 and 11-7's copy. Read by Q44 and Q57.
**Decide first.**

**Decided 2026-09-05.** Simon: “macos and Linux should be there on launch, can
we not build the sandboxes there? when doing the windows sandbox it was said it
was easier on those systems somehow, the same way claude code does it or
something.” Windows x64, macOS arm64 and Linux x64 all ship, so the Seatbelt
and bubblewrap fences, the two other engine tables, DMG/ZIP and AppImage
packaging and three-platform documentation all move into the launch build
order, and macOS x64 and Linux arm64 move to Deferred.

### Q08. Do we delete app-declared models and providers, and what becomes of `ctx.models`?

**Why it matters.** Nothing produces `AppModel` or `AppProvider`; `hearthd`
reads a different folder with a different id namespace than §10 states; and
`ctx.models` is declared in `packages/app-sdk/src/index.ts` with no handler in
the app host, while §10 says apps reach models through it and nothing else. Rule
2 forbids stubs, so all three cannot simply stay.

**Recommended.** Delete `AppModel`, `AppProvider` and the manifest fields, and
implement `ctx.models` as `list`, `complete` and `cancel` on the app host
against the new resolver — an app then reaches models the way §10 says and
declares none. **Note that plan 02 D-11 argues the opposite for `ctx.models`:**
delete it too, because an app calling a model outside a session has no entry to
record it in and would break §5.2's per-turn disclosure. Plan 02's reasoning is
the stronger one; if it wins, §10's sentence goes in the same commit.

**Otherwise.** Keeping app declarations grows 01-12 by a `PUT /local/app-models`
bridge and keeps two enable-card lines.

**Blocks.** 01-12, which lands every part of the answer.

**Pending.** Simon asked for an explanation before deciding; the recommended
answer is applied provisionally.

### Q09. Bring your own model, and gated repositories.

**Why it matters.** §10 says BYO is "tolerated, not supported", and a dropped-in
GGUF is invisible today because the library is built from a list. Llama- and
Gemma-class repositories are gated and need a token.

**Recommended.** The library is a folder scan, so a file dropped into
`models/<publisher>/<name>/` with a `model.json` appears with no UI; a Hugging
Face token for gated repositories is accepted on the dashboard and stored
write-only in the keychain.

**Otherwise.** Without tokens, gated repositories cannot be downloaded at all.

**Blocks.** 01-5, 01-7.

**Decided 2026-09-05.** The recommended answer. The library is a folder scan,
so a hand-dropped GGUF with a `model.json` appears with no UI at all, and a
Hugging Face token for gated repositories is written into the keychain and
never read back.

### Q10. Does `hearthd` keep its own linking client, and its Account card? *(01 and 03)*

**Why it matters.** §11 says today that the linking client "moves from
`hearthd/link.rs` into `hearthp`". But a device token is bound to the key that
signed for it, and a GPU box has no `hearthp` to link on its behalf. The
dashboard's Account card also points at `https://app.hearthscale.com`, a deleted
host.

**Recommended.** It keeps it. §11's sentence is amended to "Each program links
its own identity", with both programs storing the same record `{ token, api }`
and presenting the token only to that origin. `kind` is `'platform' |
'inference'`, chosen by the program that links, never by the user.

**Otherwise.** A machine that runs only the server app can never appear in the
directory, and the ask's cross-machine half cannot work. 01-11 then deletes
`link.rs` and `device-token.json`.

**Blocks.** 01-7, 01-11, 03-4.

**Decided 2026-09-05.** The recommended answer, with Simon’s reading confirmed:
“like ofc we need to log into both hearthp and hearthd to make the link through
iroh??” `hearthd` keeps `link.rs` and `device-token.json` and links itself as
`kind: 'inference'`; each program links its own identity, and pairing over
loopback on one machine never grows a sign-in.

### Q11. Does MLX ship on Apple silicon at launch?

**Why it matters.** Simon's ask says "i want mlx support too", and the plan
answers it against him, so the decision is put plainly rather than as a silent
no. Measured: MLX beats llama.cpp's Metal backend 1.4–3× on generation, and
Apple's own M5 figures show 4.06× time to first token. Against that: prefill is
MLX's weak spot, the API is still moving, and reaching it means shipping a
Python runtime inside the app or depending on `mlx-rs`, an unofficial binding.

**Recommended.** No. Ship llama.cpp `bin-macos-arm64` with Metal. Keep MLX in
`SOMEDAY.md` with a sharper trigger: a Mac in the reference set and a measured
win, prefill included.

**Otherwise.** A Python runtime inside the app is not acceptable; `mlx-rs` is
the only route, and it is unofficial.

**Blocks.** 01-14, and the MLX trigger. Blocks nothing at launch, because macOS
itself is Q07.

**Decided 2026-09-05.** The recommended answer. No MLX at launch; Metal through
llama.cpp is the Apple silicon engine, and MLX stays deferred behind a measured
win with prefill included.

### Q12. Transcription: Qwen3-ASR inside the router, or whisper.cpp as a third engine?

**Why it matters.** whisper.cpp is the known quantity, but it publishes **no
macOS CLI or server and no Windows arm64 asset**, so choosing it removes
transcription from two of the four platforms until someone builds it from
source. Qwen3-ASR inside `llama-server` removes an engine, a per-OS binary set
and a download, and covers all four — but its quality is inferred, not measured.

**The method is a listening test**, not a document: twenty recordings from
Simon's own microphone — a quiet room, background music, technical vocabulary,
an accent, and one at arm's length — transcribed by both arms and read side by
side.

**Recommended.** Qwen3-ASR inside the router, unless the listening test shows a
clear loss.

**Otherwise.** whisper.cpp costs a second engine and two platforms.

**Blocks.** Nothing in a build order; dictation is in plan 01's Deferred. It would change D4's platform table and D5's layout if it fired.

**Decided 2026-09-05.** Simon: “lets hold off on this entirely for now, we can
always add more runtimes later (we should be able to), so neither.” No
transcription engine ships, so `POST /v1/audio/transcriptions`, the
transcription column of the platform table, the ASR row in the library tree and
the whisper extension rule all leave plan 01, and the plan states instead that
a new runtime is one row in `engines.json`, one `selected` key per platform and
one line in the extension rule.

### Q13. Is the settings set the public five plus seven advanced, and no more?

**Why it matters.** Simon's ask says "all the settings that LM Studio has for
models", which is roughly sixty. The plan ships twelve. LM Studio itself
publishes only five.

**Recommended.** Twelve — `contextLength`, `gpuOffload`, `flashAttention`,
`kvCacheOnGpu`, `evalBatchSize` in the open, then `kCacheQuant`, `vCacheQuant`,
`cpuThreads`, `parallel`, `keepInMemory`, `mmap`, `seed` behind one disclosure.
A thirteenth is added only when something cannot be done without it. Sampling is
not on the list: it travels in the request body and belongs to `hearthp`.

**Otherwise.** Each extra knob is a field, a bound, a validation rule and a row.

**Blocks.** 01-5, 01-6, 01-13.

**Decided 2026-09-05.** The recommended answer. Twelve load settings — five
public, seven advanced — are the decided set, and a thirteenth is added only
when something cannot be done without it.

---

## 02 — Cloud, subscriptions and the model picker

### Q14. Do we accept OpenAI's silence as permission to drive a ChatGPT subscription through `codex app-server`?

**Why it matters.** The app-server is a published, stable third-party API that
JetBrains and Xcode already use, and the CLI is Apache-2.0 with forks explicitly
welcome. But OpenAI's Terms of Use forbid "any automated or programmatic method
to extract data or Output from the Services… except as permitted through the
API", and OpenAI has never written the permissive sentence Anthropic wrote.

**Recommended.** Ship it, with three constraints that make it the same thing
JetBrains does: we never run a login flow, we never read or write `auth.json`,
and a subscription provider never runs a scheduled turn.

**Otherwise.** 02-7 and 02-8 are cut, `codex` leaves the kind union, and
subscription support at launch means Claude only — which is itself blocked.

**Blocks.** 02-7, 02-8.

**Decided 2026-09-05.** The recommended answer. Codex ships, and its three
constraints are written into the design as the reason a scheduled or heartbeat
turn never runs on a subscription; slice 02-7 is `[agent]`.

### Q15. Do we accept Anthropic's Commercial Terms of Service so the Claude provider can ship?

**Why it matters.** Anthropic's published rules allow an end user to sign in to
the **unmodified** Claude Code binary inside another product — but only under
the Commercial Terms, only without modifying the binary, only with each user on
their own credentials, and never with "Claude Code" or "Anthropic" in our name
or logo. Slice 02-9 reaches that binary through
`@anthropic-ai/claude-agent-sdk`, and the **same page** says developers
"including those using the Agent SDK, should use API key authentication". Both
sentences apply to us at once. Anthropic has also cut off one third-party
harness before.

**Recommended.** Build 02-9 last, and ship it only after Simon accepts the
terms. The economics are provisional either way.

**Otherwise.** `claude` leaves the kind union, and Anthropic is reachable only
as an API key through a separate adapter — a different piece of work.

**Blocks.** Nothing — the Claude subscription is in plan 02's Deferred.

**Decided 2026-09-05.** Simon: “skip anthropic entirely for now not a launch
feature.” The `claude` kind, the whole `ClaudeProvider` design and slice 02-9
leave the plan, the kind union is five, and a Claude subscription is deferred
behind Simon accepting Anthropic’s Commercial Terms of Service.

### Q16. How far does the picker reverse "they do not pick models", and who answers a token count?

**Why it matters.** §1's first paragraph is a product promise, and the picker is
the most visible thing in the plan. There is a second half nobody has answered:
§1's promise includes that context sizes are never a user choice, but the design
makes a context window a **required user input** on the Ollama row, the
`openai-compatible` row and the Codex row, and puts a **Context window** field
and a **Takes tool definitions** toggle on the Add form. A user who knows
nothing about AI cannot answer either.

**Recommended.** A switch plus role defaults, and amend §1 to what is true:
Hearthscale never asks anyone to choose a quantization or a window for a model
it ships, and a user who brings their own runtime states what that runtime does
not report. The scope shrinks with 02-4's first step: if Ollama reports a
window, the field is left only on `openai-compatible` and subscription rows,
which only an expert adds.

**Otherwise.** "Switch only" drops the Defaults section from 02-5 and keeps
`roles` a file-only setting. "Per-app configuration" adds a model field to every
app's settings page, a precedence rule and a new `DESKTOP.md` surface. **If the
§1 promise must stand unamended, the Context window field cannot exist and every
provider that reports no window is simply unusable.**

**Blocks.** 02-5's Defaults section, and the §1 amendment.

**Pending.** Simon asked for an explanation before deciding; the recommended
answer is applied provisionally.

### Q17. Does a private, per-turn inward MCP server fire the shelved inward-MCP tier of §8?

**Why it matters.** §8 says "MCP is the outward boundary only… An inward
tools-only MCP tier stays shelved with a named trigger: the first app whose
author cannot write TypeScript". Slice 02-8 needs an inward server, but it is a
stdio adapter reachable only by the child we spawned, exposing only that turn's
tools, with no stable public tool names.

**Recommended.** Treat it as an adapter, not a tier. Record it in §8 as one
named exception with its confinement stated, and leave the SOMEDAY entry
unfired.

**Otherwise.** 02-8 does not ship, Codex stays text-only, and Chat cannot use a
subscription at launch.

**Blocks.** 02-8.

**Pending.** Simon asked for an explanation before deciding; the recommended
answer is applied provisionally.

### Q18. Does the first-party cloud offering graduate from `SOMEDAY.md` at launch?

**Why it matters.** `SOMEDAY.md` says a first-party cloud offering would be
"strictly opt-in and visibly separate if it ever exists, because it strays from
the core promise", and pricing is an open area.

**Recommended.** It does not graduate. The registry is the groundwork; a
first-party endpoint is one more `openai-compatible` record whenever pricing is
decided, and it costs no code today.

**Otherwise.** §1's disclosure ladder gains a fifth rung, the SOMEDAY entry
moves into §10, and plan 03 must mint the key.

**Blocks.** Nothing. No slice builds one, so a no changes not one line. The
question exists so the omission is a decision rather than an oversight.

**Decided 2026-09-05.** The recommended answer. The first-party cloud endpoint
does not graduate; the provider registry is the whole seam and it costs no code
today.

### Q19. One account per subscription provider, or many?

**Why it matters.** Many accounts costs a `CODEX_HOME` per record and nothing
else — but it also means Hearthscale creates and owns a credential directory,
which is the one thing this design otherwise never does. It also cannot be
retrofitted cheaply once threads persist a driver kind as their routing key.

**Recommended.** One account, the user's own `~/.codex` and `~/.claude`, no
`CODEX_HOME` override. We never own a credential directory.

**Otherwise.** The record gains a `home` field, the Providers page gains an Add
account row per subscription kind, and we accept custody of a directory holding
someone else's tokens.

**Blocks.** 02-7, beside Q14.

**Decided 2026-09-05.** The recommended answer. One account per subscription,
in the user’s own `~/.codex`, with no `CODEX_HOME` of ours and no `home` field
on the record.

---

## 03 — Account and device pairing

### Q20. Which origin hosts the api and the approval page?

**Why it matters.** §14 keeps the domain "blocked on a human", and `link.rs`
still points at the deleted `app.hearthscale.com`.

**Recommended.** `https://hearthscale.com`, the apex the api and the site
already share. `app.` and `admin.` stay deleted. Decide it in one pass with Q60
(the catalogue domain) and §14's registry lock and CAA.

**Otherwise.** The one constant in 03-7 changes, and the Google OAuth redirect
URI must be re-registered — a change only Simon can make.

**Blocks.** 03-7. Slices 03-3 and 03-4 land no origin constant, so nothing
before 03-7 waits on it.

**Decided 2026-09-05.** The recommended answer. The api and the approval page
live on the apex `https://hearthscale.com`; `app.` and `admin.` stay deleted,
and the one origin constant lands in slice 03-7.

### Q21. How does `apps/api` reach a deployed state, given this branch never merges?

**Why it matters.** `apps/api` deploys from `main` today, and this branch never
merges during the trial. `packages/ui/dist` must also reach the container, and
there is no `Dockerfile` at HEAD.

**Recommended.** Verify everything against a local api and a local Postgres now.
At launch, deploy the api **from this branch** to the same container, with the
workspace `packages/ui` build carried in the image.

**Otherwise.** The api and `packages/db` changes must be cherry-picked onto
`main`, which splits the product across two histories.

**Blocks.** 03-7.

**Decided 2026-09-05.** Simon: “this branch will merge to main when we are done
ofc!! you should note that down, this will all go to main!” Every “this branch
never merges” sentence is deleted; `apps/api` and the site reach the internet
through main’s existing pipeline after a fast-forward merge, and plan 10 gains
a slice that restores the `Dockerfile`, `.dockerignore` and `deploy.yml` to the
merged tree.

### Q22. Is the account a menu under the profile mark, or a page in settings?

**Why it matters.** The profile mark exists and is inert today.

**Recommended.** A menu under the mark. It is where the ask puts it, it is one
click, and it gives the inert control a destination.

**Otherwise.** A settings page needs a new `UiIconName` role, a
`.design-sync/config.json` entry, a `CLASSES.md` row and a nav slot, and D1's
named sections gain a member.

**Blocks.** 03-5.

**Decided 2026-09-05.** The recommended answer. The account is a menu under the
profile mark; the settings-page alternative is stated once, with its cost, and
rejected.

### Q23. Google only, as built, or Google plus Apple plus email?

**Why it matters.** Every extra provider is another client registration, another
set of redirect URIs and another consent screen.

**Recommended.** Google only. It is deployed, canon names it, and it is one
provider to keep correct.

**Otherwise.** The approval page grows a provider list.

**Blocks.** 03-2b.

**Decided 2026-09-05.** Simon: “default for now, we may want to add apple and
email login later post launch.” Google is the only launch provider, and Apple
and email sign-in leave plan 03 for Deferred with the trigger “post-launch,
when Simon wants them”.

### Q24. Who owns the settings page that names the engine, and does it stop being read-only? *(01, 02, 03, 08)*

**Why it matters.** Four plans write one page. `DESKTOP.md` slice 2 says "The
`Providers` page stays read-only"; plan 01 renames it **Compute** and keeps it
read-only; plan 02 makes it **read-write** with providers, keys and role
defaults and keeps the name **Providers**; plan 03 adds one row for which
computer runs inference; plan 08 sorts the page into a nav group.

**Recommended.** Plan 02 owns the page's shape and it becomes **read-write**.
Plan 01's rename to **Compute** is then in direct tension with plan 02's
**Providers**, and one name must win: **Providers** is recommended, because plan
02's page holds providers, keys and defaults rather than a machine. Plan 03
contributes exactly one row, landing after both. No model, quantization or
context control ever comes from plan 03.

**Otherwise.** If the page stays read-only, plan 02's slice 5 is cut, cloud keys
have no surface, and Q16's Context window field has nowhere to live. If the
engine choice moves into the account menu instead, discovery and a runtime
setting are mixed on one card.

**Blocks.** 01-7's naming, 02-5, 03-6, 08-6's grouping (Q71).

**Decided 2026-09-05.** Simon: “i guess this is referring to the desktop app
settings menu for providers, you should not be able to change anything in
hearthd there, just see what you are connected to.” The page keeps the name
**Providers**, plan 01’s rename to Compute is deleted, plan 02 owns the page,
and every `hearthd` row is read-only while cloud and subscription providers are
read-write.

### Q25. Free iroh relays, Pro relays at $19/month, or self-hosted relays?

**Why it matters.** n0 states in writing that the public relays are for
development and testing. A relay problem looks to a user like "the platform is
not reachable".

**Recommended.** The free public relays for launch, revisited the first time a
real remote engine is slow or refused.

**Otherwise.** Pro adds a project API secret to carry into both daemons.
Self-hosting adds a host, a DNS name and an uptime duty.

**Blocks.** Nothing — the free relays are what the N0 preset already uses.

**Decided 2026-09-05.** The recommended answer. The free public iroh relays
carry launch; Pro and self-hosted relays sit in Deferred with their triggers.

### Q26. Does a linked device ever expire, and what removes a row whose machine cannot?

**Why it matters.** A row is named by the endpoint id derived from `iroh-secret`
or `device.key`, so a reinstall onto a fresh data root, a wiped keychain or a
lost `device.key` **orphans that row for good** — nothing anywhere can remove
it.

**Recommended.** Accept it for launch. No expiry, no pruning from another
computer. One row per lost identity is a list a person can read past, and the
alternative widens the only credential the product hands out.

**Otherwise.** `DELETE /api/directory/device/:endpointId` for a row on the
caller's own account, which amends §11's "unlinking itself" — a canon change
this plan would then have to state. An expiry column plus a re-link prompt lands
in the api and in both daemons.

**Blocks.** Nothing — the default is what §11 and `directory.ts` already do.

**Decided 2026-09-05.** The recommended answer. A linked device never expires,
no computer prunes another computer’s row, and an identity lost to a reinstall
orphans its row; launch accepts that.

### Q27. Does launch accept n0's default DNS publication once an engine is dialled?

**Why it matters.** Once the platform dials an engine, the N0 preset publishes a
signed packet with this machine's relay URL and its direct IP addresses to
`dns.iroh.link` every five minutes with a thirty-second TTL, resolvable by
anyone holding the endpoint id — and the directory hands that id to every device
on the account. §1 says "Nothing leaves the machine unless the user made it so.
No telemetry, ever."

**Recommended.** Accept it for launch, because picking a remote engine **is**
the user act that starts it and the platform publishes nothing until then. State
it in §1 and repeat it in the Providers control's one line of fact.

**Otherwise.** The Minimal preset with addresses carried in the directory row,
which puts us back in the addressing business the ask removes; or a self-hosted
`iroh-dns-server`.

**Blocks.** 03-6.

**Decided 2026-09-05.** The recommended answer. Launch accepts n0’s DNS
publication, because adding a computer is the user act that starts it and
nothing is published before it; the Providers page carries one line of fact,
and removing the computer stops the publication.

### Q28. Does onboarding offer "Sign in and link", or is it settings only?

**Why it matters.** §3.5 lists the first-run steps and §1 makes linking
optional, so the default must not look required.

**Recommended.** Settings only. Onboarding never asks for an account, and the
profile mark is the whole surface.

**Otherwise.** Onboarding gains a step that must be skippable without a penalty,
and the skip must not read as a warning. See also Q101 — nobody owns onboarding.

**Blocks.** 03-2b, 03-5.

**Decided 2026-09-05.** Simon: “i will design the onboarding flow by hand,
together with the installer (kind of want to combine the to, when we get to it)
but i think i want people to create an account, but there should be a skip
button. it should say the benefit of having an account which is easy remote
compute setup.” Onboarding gains an account step with a Skip button and one
benefit sentence about remote compute; plan 12 draws it, plan 03 owns the
routes it calls, and the Skip removes no local capability.

### Q29. On one machine with both daemons, who links the engine?

**Why it matters.** Simon's own machine runs `hearthp` and `hearthd`, which
would be two rows and two separate browser sign-ins.

**Recommended.** The desktop links the platform only; the engine links from its
own dashboard or its own CLI. One program to one identity, which is what a
device token already is.

**Otherwise.** The account menu gains a second control that calls `hearthd`'s
`/local/link`, which makes the desktop a client of two servers with two auth
stories on one card.

**Blocks.** 03-5.

**Decided 2026-09-05.** Simon: “if hearthd and hearthp run on the same machine
this should be auto discovered and then wont need any sign in, it should just
work, but i guess it would be cool to have hearthd locally and in addition on a
remote too, so you have two sources of compute? is that possible?” Yes:
loopback pairing needs no account and no sign-in, and a local and a remote
engine are two records in one merged catalogue, both in the picker and either
usable as a role default.

### Q30. What are the privacy policy and terms URLs? *(03 and 11)*

**Why it matters.** Google's external consent screen needs both before it is
verified, and an unverified screen caps the flow and warns every new user. The
documentation also needs to know where legal copy lives, and whether it carries
a support address.

**Recommended.** `/legal/privacy/`, `/legal/terms/` and `/legal/security/`,
outside `/docs/`, written by whoever owns legal, with one contact line in the
site footer and nothing in the client. Plan 03 links them unchanged. Legal is
open (§14) and no plan invents a word of it.

**Otherwise.** Without the URLs the consent screen cannot be verified, and 03-7
cannot complete.

**Blocks.** 03-7, 11-10's `/docs/privacy/`, and the site footer.

**Decided 2026-09-05.** The recommended answer. `/legal/privacy/` and
`/legal/terms/` on the same origin; slice 03-7 names them and whoever owns
legal writes them.

---

## 04 — Ash: the chat agent and its harness

### Q31. Does the app keep the id `chat`, or become a new app with the id `ash`?

**Why it matters.** The id is immutable and equals the folder name (§7.2), and
it namespaces every contributed id. Under principle 3 there is no migration
code, so a new id means the old `chat` sessions become "unavailable: `chat`" and
are cleared with the leftover route. **Either answer renames the workspace
folder**, because D5 keys the folder on the app *name*: `~/Hearthscale/Chat`
becomes `~/Hearthscale/Ash`. That changes a disclosed path, which is a consented
fact, which shows one review card — and it changes the literal at
`backend.js:24` that finds the workspace root, which silently removes `bash`
when it misses.

**Recommended.** A new app with the id `ash`; delete `bundled/chat` and the
installed copy. No install outside the project has happened, so the only history
at risk is Simon's own.

**Otherwise.** Every log entry, every namespaced id and the data folder keep
saying `chat` for ever; the plan changes by two manifest lines and nothing else.

**Blocks.** 04-8.

**Pending.** Simon asked for an explanation before deciding; the recommended
answer is applied provisionally.

### Q32. Does the harness get named levels, or is the measured budget enough?

**Why it matters.** The plan replaced a four-name tier enum with one rule: no
`tools` key at all when the model does not call tools; otherwise fill 25 % of
the resolved window with the core and app tools first, then whole connectors in
attachment order. That fixes what the enum broke — on the first-drafted numbers
the browser's 19 tools could never reach the shipped 16,384-token model — and it
removes three judgement numbers, one contract type, and a word that already
means two other things in the same file.

**Recommended.** No enum. If the product later needs a word for the outcome it
is "harness level", it is a statement about a model's measured capability, and
it is never a purchase.

**Otherwise.** The thresholds must be set so the browser rides on 16,384 tokens,
which means the connector allowance is a token figure and not a tool count — at
which point the enum is a label on the measurement rather than a rule.

**Blocks.** 04-5.

**Decided 2026-09-05.** The recommended answer. No harness-level enum:
`admitTools` fills 25 % of the session model’s own window, the mandatory block
first, then whole connectors in attachment order.

### Q33. Should artifacts and visualisations be gated by the model?

**Why it matters.** Simon's ask said artifacts, AI-powered artifacts and inline
visualisations "would be connectors which Ash would unlock when higher tier
models are available". **The plan does the opposite**, so the reversal is put in
front of him: a fence costs zero tool schema and renders on a 4B model, and an
artifact is an ordinary `write` the agent already has, so gating either removes
a working capability and saves no context.

**Recommended.** No gating. The harness gates tool definitions, because those
are the only thing that costs the window.

**Otherwise.** Gating needs a reason a user can read on the chip, and the reason
cannot be "context", because these cost none.

**Blocks.** 04-1, 04-6.

**Decided 2026-09-05.** Simon: “default btw artifcats and visualisations should
work like in claude, they have the same functions.” Artifacts and inline
visualisations are not gated on the model, and they carry the same functions
Claude’s do.

### Q34. Does a cloud model get a smaller tool set than a local one?

**Why it matters.** `ModelInfo.location: 'cloud'` is published and unread. On a
cloud model, `read` sends the contents of the user's files to a third party, and
`SOMEDAY.md` already lists "route file-touching turns to local inference only"
as a candidate answer.

**Recommended.** No third axis. `admitTools` does not read `location`; the fact
is **disclosed** — the chip marks a cloud model and every assistant entry
records the provider. A user who chose a cloud model chose it deliberately, and
silently removing `bash` and every connector is a capability drop with no
visible reason.

**Otherwise.** Say which tools go — the candidate set is `bash` plus every
outbound connector tool, keeping `read` and `write` inside the workspace — and
the chip needs a second reason line beside the budget line.

**Blocks.** 04-5.

**Decided 2026-09-05.** Simon: “no we should not differentiate by where models
are hosted, if someone wants to use cloud models that is fine, no difference,
just the power of the model itself is important.” `admitTools` never reads a
model’s `location`, the tool gates read capability alone, and the
location-based tool tier is deleted rather than deferred.

### Q35. Does the artifacts plugin (04-9) ship at launch?

**Why it matters.** Slices 04-1 and 04-6 give artifacts and visualisations that
work on every model. Slice 04-9 adds the interactive page and is the only place
`.html` is rendered. It needs a **per-artifact document with a per-artifact
CSP**, because the shared realm CSP leaves an inline-script page inert.

**Recommended.** Not at launch. Move it to `SOMEDAY.md` with the trigger "a
shipped model on the reference machine that writes a working single-file page on
the first try".

**Otherwise.** It is a full app bundle with a security review, and Q36 must be
answered first.

**Blocks.** 04-9.

**Decided 2026-09-05.** Simon: “try to ship it at launch as a capability of Ash
and as a plugin that ash publishes so others can use it.” Interactive artifacts
ship in slice 04-9, as Ash’s own capability and as the `artifacts` connector
Ash publishes, with a per-artifact CSP document; the separate
`bundled/artifacts` plugin is gone.

### Q36. May an artifact call the model?

**Why it matters.** Anthropic's `window.claude.complete` bills the viewer and
has no error round trip. Locally it costs no money but occupies the one engine
slot outside any turn boundary; against a cloud provider it spends the user's
key with no card.

**Recommended.** No. An artifact reads and draws; the agent is what calls the
model.

**Otherwise.** The call needs a turn-shaped record in the log, because §5.2's
per-turn disclosure cannot have a hole in it.

**Blocks.** 04-9.

**Decided 2026-09-05.** The recommended answer. An artifact reads and draws and
never calls the model; the turn-shaped log record it would need is its deferred
trigger.

### Q37. Does `delegate` spawn a child Ash session only, or into another app?

**Why it matters.** Cross-app spawning is what §7.3's `sessions.spawn` grant
with subject `app:<target>` is for, and it needs a second manifest declaration,
an enable-card line and child-grant narrowing. **Either answer adds
`uses: "sessions"` to Ash's manifest and one enable-card line**, because
`ctx.sessions` does not exist without it.

**Recommended.** Child Ash sessions only at launch.

**Otherwise.** Ash's manifest also gains `uses: ["sessions.spawn"]`, the enable
card gains a second line, the first spawn raises a grant card, and the
Permissions "Other" list needs the row plan 05 owns.

**Blocks.** 04-7.

**Decided 2026-09-05.** Simon: “this is subagents right? i think we should
build the system so it can in theory call any other app/agent.” `delegate({
task, title, app? })` reaches any app, Ash declares `sessions` and
`sessions.spawn`, and the first spawn into another app raises a grant card with
subject `app:<target>`.

### Q38. Depth 1 and fan-out 4?

**Why it matters.** Canon fixes depth at 1 and says only that "fan-out is small;
local compute is the reason". Four is the plan's number, and the reason is
canon's own: the children share one engine slot, so two children serialise and
four already means a long wait the user is watching.

**Recommended.** Depth 1, fan-out 4, both in one `const` block, both refused by
name (`sessions.depth`, `sessions.fanout`) so the model can work with the error.

**Otherwise.** Nothing structural moves.

**Blocks.** 04-7.

**Pending.** Simon asked for an explanation before deciding; the recommended
answer is applied provisionally.

### Q39. Do `@` mentions reach outside the session's workspace?

**Why it matters.** Inside the workspace a mention costs no new authority.
Outside it, a mention would mint an `fs.read` grant on any path in the user's
home from a typed token.

**Recommended.** Workspace only. Outside it, the `+` menu's native dialog is the
consent.

**Otherwise.** The mention menu must show the grant it is about to mint, which
is a card — which is exactly what the dialog already is, so the wider version is
more UI for the same result.

**Blocks.** 04-3.

**Decided 2026-09-05.** The recommended answer. `@` mentions stay inside the
session’s workspace, and the `+` menu’s native dialog is the consent for
anything wider.

### Q40. Do child sessions appear in the sidebar only under the selected parent?

**Why it matters.** The alternative is a permanent second level in the row
model, which is the shape D4 and §4 reject for projects.

**Recommended.** Only under the selected parent, so nothing nests permanently.

**Otherwise.** `rowsOf`, the prefix-sum window and the drag hit-testing all take
a second level, and D4 needs a dated amendment saying sessions nest even though
projects do not.

**Blocks.** 04-7.

**Decided 2026-09-05.** The recommended answer. Child sessions are rows under
the selected parent only, and nothing nests permanently.

---

## 05 — Permissions and approvals

### Q41. What is the permission level on a fresh install?

**Why it matters.** It decides what a first-time user meets.

**Recommended.** `Manual` globally. It is what canon ships today (the skip
defaults off) and the quiet sandbox tier already silences most shell work on an
enforced machine.

**Otherwise.** `Auto approve` makes first run quieter, but the product hands out
its own middle level before the user has seen a single card, and §4.4's hazard
argument cuts the other way.

**Blocks.** 05-2, its default value.

**Decided 2026-09-05.** The recommended answer. A fresh install is Manual
globally, with no per-app entries.

### Q42. Is the level ever per session, or only per app?

**Why it matters.** Simon asked for it "in composer", which reads as per
conversation.

**Recommended.** Per app only. The gate knows an app; schedules and unattended
turns have no composer; and a session level is a fourth place a permission can
live.

**Otherwise.** `gateFor` already carries `sessionId`, so it is reachable — but
the settings page can no longer show the truth for a running conversation, and
the level has to be stored per session somewhere.

**Blocks.** 05-1.

**Decided 2026-09-05.** Simon: “default per app makes sense.” The level is per
app only and never per session, and the composer’s picker sets the level of the
app that owns the session.

### Q43. May `No checks` silence the deny-read ask?

**Why it matters.** §4.6 adversary 3 makes the deny-read set the one barrier a
paired remote surface never crosses, and the level is settable from any paired
surface.

**Recommended.** No.

**Otherwise.** §4.6 needs a dated amendment, and "No checks" becomes literally
true at the cost of a keychain read that no card ever names.

**Blocks.** 05-3, and the deny-read row of the action-class table.

**Decided 2026-09-05.** The recommended answer. Skip all does not silence the
deny-read ask; that row stays `ask` at all three levels, as part of the floor.

### Q44. May `Auto approve` run an unsandboxed shell command silently — and on which platforms does that ship?

**Why it matters.** §13 records the macOS and Linux sandbox providers as unbuilt
and reporting `none`, so on every non-Windows machine `Auto approve` and
`No checks` mean the same thing for `bash` **on the day this lands**, and the
floor stops holding for commands there — the deny list and the deny-read set
never reach a `bash` call in the gate. The answer must name the platforms, which
is what turns this from a deferral into a decision. See Q07.

**Recommended.** Yes, with the consequence printed in the picker's second foot
line and accepted as a dated decision. This is what §17 already decided for the
skip, and a command denylist is ruled out by the Cursor evidence.

**Otherwise.** `Auto approve` keeps the unsandboxed card where §9 reports
`none`, the middle level is worth little on two of three platforms, §17's "not
adopted" line needs a second dated reversal, and the action-class row becomes
`ask | ask | silent`.

**Blocks.** 05-3, the "Shell command, no enforcement" row, and the first
deferred entry.

**Decided 2026-09-05.** The recommended answer. At Auto an unfenced shell
command runs without asking the human but never unreviewed, and the picker’s
second foot line states what the fence does not hold on that machine. Q07
answers its platform half: all three platforms ship a fence.

### Q45. What word replaces "signed in", and is the unit the origin or the browser profile?

**Why it matters.** The predicate today treats any cookie as "signed in", so a
site the user never signed into raises a card that says they did. **The
measurement comes before the predicate**: list the cookies for ten sites Simon
is not signed in to on his own profile and count how many carry an `HttpOnly`
cookie.

**Recommended.** Measure first, then keep one card per origin on `httpOnly`
alone, with the card saying "through your browser profile — the site's cookies
go with the request" and the chip saying `reads as you`. The second option,
which does not depend on the measurement, is one card per **app** — "chat may
read websites through your browser profile" — minting one grant instead of one
per origin: a quieter surface and an honest sentence, at the cost of a coarser
brake on §7.11.

**Otherwise.** Either way the residual is stated in both directions: an
`HttpOnly` anonymous or bot-management cookie still raises a card, and a token
in `localStorage` still raises none. If the measured count contradicts the
prediction, the slice stops and this question is re-asked rather than the
predicate being tuned by name.

**Blocks.** 05-5.

**Decided 2026-09-05.** Simon: “default: The second option, which does not
depend on the measurement, is one card per app.” The browser-profile gate is
one card per app, minting one grant with subject `profile`; the `httpOnly`
predicate stays and the ten-site measurement step is deleted, because it only
existed to choose between the two options.

### Q46. Does a connector's first use raise a card, or is the attachment alone the grant? *(05 and 07)*

**Why it matters.** Today an attached connector's tool runs silently whatever
its `mutating` flag, and on Windows it has no fence either. The `connector`
grant capability exists with no minting path. The two answers are **opposite
changes to different files**, so the slice is written twice.

**Recommended.** The first-use card, one per app and connector, minting the
`connector` grant. It makes §8 true, gives the orphan capability a minting path,
and puts one check in front of an unfenced third-party MCP server on Windows. It
also changes what "Revoke every permission of this app" does, so D11's last
clause is amended.

**Otherwise.** Delete `connector` from `GrantCapability` instead, and accept in
writing that on Windows a third-party connector has neither a fence nor a card
at any level. Plan 07's own position is narrower: keep the silent path for
read-only connectors, and make a write-capable toolset a separate registry entry
whose install card says in one line that it can write.

**Blocks.** 05-4 entirely; and a write-capable connector entry, which is not in
plan 07.

**Decided 2026-09-05.** Simon: “default but the cards should fall away when
skip all permissions is enabled by the user.” A connector’s first use raises
one card per app and connector and mints the connector grant, except at Skip
all, where no card is shown and nothing is minted.

### Q47. Where does the level chip sit in the composer, and what is its mark?

**Why it matters.** No canon decides the composer's action row — D17 decides the
`+` menu only — so this is undecided rather than inherited, and Simon has been
tuning the composer by the pixel.

**Recommended.** Left of the `ContextRing`, with a closed lock at Manual and an
open lock at the other two, both already named in `shell-icons.tsx`.

**Otherwise.** Three distinct marks means one new Remix Icon pick, named in
`shell-icons.tsx`, with the `.design-sync` entry and the rebuild that goes with
it.

**Blocks.** 05-9.

**Decided 2026-09-05.** Simon: “it should sit right of the plus, three states:
hand - manual, warning shield uncolored - auto, orange(accent colored) warning
shield- skipp all permissions.” The picker sits right of the `+` in the
composer’s action row, `PermissionLevel` becomes `'manual' | 'auto' | 'skip'`,
and the marks are a hand and one shield in two colours; Q108 settles which
shield glyph, because Remix Icon 4.9.1 has no shield-with-warning.

### Q48. May an app's level be lower than the global one?

**Why it matters.** It decides whether the sandbox and origin auto-answers read
the app's level or the stricter of the two.

**Recommended.** Yes — a plain override in both directions, so "everything auto
except this app" is expressible.

**Otherwise.** Clamping upwards means the settings control has to disable the
options below the global level and say why, which is an explanation on a row
that D1 does not allow.

**Blocks.** 05-3, and 05-2's control shape.

**Decided 2026-09-05.** The recommended answer. A per-app level may be higher
or lower than the global one; there is no clamp.

### Q49. Do we build a command reviewer at all, as LM Studio's Auto Review does?

**Why it matters.** This is the plan's largest departure from Simon's own words
("modelled after LM studios system from the blog"), so it is asked plainly.

**Recommended.** No. The quiet sandbox tier is the deterministic half already,
and it **enforces** rather than analyses, so it cannot be talked past. A second,
weaker analyser beside it fails principle 5.

**Otherwise.** It becomes its own slice after 05-3, its parser is a new
dependency (mvdan/sh, BSD-3-Clause, or PowerShell's own parser, MIT — both new
to the project), and the middle level means something different for `bash`.

**Blocks.** 05-3.

**Decided 2026-09-05.** Simon: “yes i want this auto review system as the
‘auto’ option, the sandbox is not enough we need to approve and deny any
possible command, some may look scary when they are not, they should be
approved for example.” The two-stage Auto Review pipeline — a deterministic
judge, then a reviewer turn on the utility role — becomes the Auto level and
its own slice 05-3, with the sandbox still enforcing underneath and
`ConsentEntry.by` gaining `'review'`.

---

## 06 — Coding and workspace surfaces

### Q50. Does "in the sidebar" mean the right panel, or literally the left column?

**Why it matters.** It decides whether the terminal and the pull-request pane are
tabs or a new row kind in the session list.

**Recommended.** The right panel. The left column is the session list, its
windowing arithmetic assumes session-shaped rows, and every body in the product
already lives in the panel.

**Otherwise.** D3, D16 and `Sidebar.rowsOf` are re-opened, and the plan grows a
slice for a second row family.

**Blocks.** Nothing while the recommendation stands; answered otherwise it
reshapes 06-2, 06-6, 06-9, 06-11 and 06-12 and adds one slice.

**Decided 2026-09-05.** The recommended answer. “In the sidebar” is the right
panel: the terminal and the pull-request pane are right-panel tabs, and the
left column keeps its session rows.

### Q51. GitHub credentials: a pasted fine-grained token, or the OAuth device flow?

**Why it matters.** It decides whether the build is blocked on registering a
GitHub OAuth application in Simon's name. Note that plan 07 slice 5 registers a
GitHub **App** with the device flow for the connector regardless (Q65), so the
two paths may be able to share one registration.

**Recommended.** The pasted token at launch — the user's own credential, no
hosted client, no polling, nothing to register.

**Otherwise.** The plugin gains the device-flow poll and the settings page gains
a code screen, and the paste field is deleted rather than kept. 06-11 becomes
`[blocked: a registered GitHub OAuth app with device flow enabled]`.

**Blocks.** 06-11, 06-12.

**Decided 2026-09-05.** Simon: “default, should just be the same as in claude
or any coding harness, the user does the mcp auth themselves, needs to install
git and the stuff.” GitHub credentials are a fine-grained token the user
pastes, held by `ctx.secrets` in the OS keychain; we register no OAuth
application and run no loopback listener, and `git` on PATH is a stated
prerequisite rather than a flow we run.

### Q52. Does Chat ship with the terminal panel offered to everyone?

**Why it matters.** §1 says the product is "local AI for people who know nothing
about AI", and a terminal row in the default app's launcher is a developer
affordance in a consumer product. Slice 06-2 gives either answer a mechanism.

**Recommended.** Yes, Chat declares `"terminal"` in `corePanels` — the card is
the brake, and the row is one of four in an empty panel.

**Otherwise.** The line is removed from Chat's manifest, and launch has no
terminal until a coding-shaped app ships.

**Blocks.** Nothing; it changes one line of 06-6 either way.

**Decided 2026-09-05.** The recommended answer. Ash declares `terminal` in
`corePanels`, so the terminal row is in the default app’s launcher from the
first release.

### Q53. Syntax highlighting: none at launch, or Shiki now?

**Why it matters.** The product highlights nothing today — transcript code
fences are plain `<pre>`. A highlighted diff beside an unhighlighted fence looks
like a bug.

**Recommended.** None at launch; highlight the transcript and the diff together
later, with one engine.

**Otherwise.** Shiki lands in `packages/ui`, adds several megabytes and a
worker, and the transcript's fences are converted in the same slice.

**Blocks.** Nothing; it grows 06-3. Answering Q56 "adopt" answers this one too.

**Decided 2026-09-05.** The recommended answer. No syntax highlighting at
launch; the transcript’s fences and the diff get one engine together, later.

### Q54. Do pull-request writes ship at launch — approve, comment, create?

**Recommended.** No; the panel is read-only and "Open on GitHub" covers the
rest.

**Otherwise.** The write tools are mutating and outbound and ask under the
ordinary gate, the panel gains a review bar, and the token's required scopes
grow, which changes the setup copy.

**Blocks.** Nothing; answered otherwise it adds a slice after 06-12.

**Decided 2026-09-05.** The recommended answer. The pull-request panel is
read-only at launch, “Open on GitHub” covers the rest, and the setup copy asks
for a read-only token.

### Q55. What does "default diff viewer" promise: any session, or an attached repository?

**Why it matters.** D5 gives a session the workspace
`~/Hearthscale/<App name>/<Project name>/`, which the platform mints and never
makes a git repository. So as designed, the diff panel and the turn link work
only where the user attached a repository as a root.

**Recommended.** Say so plainly — the panel serves attached repositories and its
empty state asks for one.

**Otherwise.** The core has to record before-and-after for `edit` and `write` so
a turn can be diffed with no VCS at all. That is a slice of its own in the core,
and it retires the "inline per-call diffs" deferral.

**Blocks.** Nothing; answered otherwise it adds one slice before 06-5 and
rewrites 06-5's source.

**Decided 2026-09-05.** The recommended answer. The panel’s repo picker lists
every granted root that answers `/vcs/repo`, its empty state asks for one, and
diffing a session workspace that is not a repository stays deferred.

### Q56. The diff engine: adopt `@pierre/diffs`, or write ours?

**Why it matters.** Adopting means a beta pin (`1.3.0-beta.10`) that T3 already
patches locally, an Apache-2.0 licence with its notice and a statement of
changes, and Shiki arriving with it. Its worker pool is unusable in a realm and
unnecessary in the shell.

**Recommended.** Write ours. The view this plan needs is unified rows, collapse
and line selection, and owning it keeps the one component the whole product
renders patches through inside `packages/ui`, where every other UI element
lives.

**Otherwise.** The parser and the view are replaced by T3's
`StyledDiffCodeView` restyled to our tokens, Q53 is answered "Shiki now", and
the notice file gains the Apache-2.0 terms and a statement of changes.

**Blocks.** 06-3, 06-4, 06-5.

**Decided 2026-09-05.** Simon: “default but lets build it ontop/ learn form
open source diff viewers so we can build a great one.” We write the parser and
the view in `packages/ui`, and plan 06 names the eight behaviours it copies
from open-source viewers; word-level highlighting is explicitly not copied.

### Q57. Does the terminal ship on macOS and Linux at launch, where nothing is fenced?

**Why it matters.** It is the same story as Windows in practice — no platform
fences an interactive shell — but it is worth saying out loud once. See Q07.

**Recommended.** Yes, because the terminal is the user's own shell on every
platform and the card says so.

**Otherwise.** The launcher row is Windows-only and the plan gains a platform
check.

**Blocks.** Nothing; it adds one condition to 06-6.

**Decided 2026-09-05.** The recommended answer, on a premise Q07 changed. The
terminal ships on all three platforms, and because the macOS and Linux fences
are built at launch it sits outside a fence that exists, by decision, rather
than outside one that is missing.

---

## 07 — Plugins, connectors and marketplace

### Q58. Does Slack ship as a default connector at launch?

**Why it matters.** Slack needs four parts: a Marketplace-published app, a
confidential client, a **Hearthscale-hosted token-exchange endpoint holding the
secret**, and a hard-coded scope subset. One of those four is a server of ours
between the user and the workspace.

**Recommended.** No. Ship GitHub, keep "add a custom HTTP connector by URL", and
list Slack in the registry when the four parts exist.

**Otherwise.** Launch gains a hosted endpoint on the credential path, a Slack
review lead time, and a §1 amendment — a token exchange is a fourth hosted thing
and it does touch a key.

**Blocks.** Nothing. The recommended answer is what the plan builds; the other
answer adds a slice after 07-12.

**Decided 2026-09-05.** The recommended answer. Slack does not ship as a
default connector; the four missing parts are its trigger.

### Q59. Does `@hearthscale/app` publish at launch, and is the trademark check started?

**Why it matters.** The store leaving §1's internal list is the trigger
`SOMEDAY.md` names, and §12 says the trademark check against Blizzard's
*Hearthstone* is due before publication. **It is the longest lead time in the
whole plan.**

**Recommended.** Build the whole client path now and seed the registry with
connector entries plus one example app, so nothing ships as "coming soon". Open
third-party submissions when the check clears and the SDK publishes. **Start the
check this week.**

**Otherwise.** If the check is skipped, a rename later touches an npm scope, a
CLI on a user's PATH, two service names, a lock file, a log path, an ALPN string
and a URL scheme.

**Blocks.** The third-party half of 07-8, and the §1 amendment, which is written
in two branches until this is answered.

**Decided 2026-09-05.** Simon: “default, but forget about any legal checks,
delete every mention from the repo and docs, it is fine we just ship
everything.” `@hearthscale/app` publishes at launch in slice 07-8, and every
legal gate — the trademark check, the licence allow-list, the weight-licence
review, the licence review of copied work — is deleted from every plan and from
the blocked table.

### Q60. What are the registry repository's name and the catalogue's domain?

**Why it matters.** `hearthscale/registry` and
`https://apps.hearthscale.com/registry.json` are assumptions, and §14 already
has one open decision covering registry lock and CAA.

**Recommended.** Those two names, decided together with Q20 and §14's domain
hardening in one pass.

**Otherwise.** Every printed URL in `pack`, the scaffold's `$schema` and the
shipped seed file change with it.

**Blocks.** 07-8. Slices 07-3 to 07-7 run on the seed file and need no domain.

**Decided 2026-09-05.** The recommended answer. The registry repository is
`hearthscale/registry` and the catalogue is
`https://apps.hearthscale.com/registry.json`.

### Q61. Schedules: the plugin, or three tools inside Chat?

**Why it matters.** The cheap alternative is `bundled/chat` declaring
`uses: ['scheduler']` and three tool bodies — zero core change, but every other
app repeats the wrapper and there is no central point.

**Recommended.** The plugin. Beyond the fixes canon already demands it costs
about forty lines of new mechanism, and that mechanism is what the account-wide
memory app of §7.3 needs too.

**Otherwise.** 07-9 and 07-11 collapse into one small change to `bundled/chat`,
and §7.9 stays as written.

**Blocks.** 07-9, 07-11, and the §7.9 and §7.11 amendments.

**Decided 2026-09-05.** The recommended answer. The bundled `schedules` plugin
is built, and the timer, the durable record and the fire path stay in the core.

### Q62. Is the `schedules` plugin attached to Chat automatically?

**Why it matters.** D11 says the attach click is the consent; this would be the
platform making one binding the user did not click. It covers an updated machine
as much as a fresh one — the updated machine is the one that had the capability
before.

**Recommended.** Yes, once, on any data root whose `apps.json` holds no
`schedules` entry, recorded in the authority log and detachable. It replaces a
core capability, so its default state should match what the core did.

**Otherwise.** A fresh install can schedule nothing until the user opens
settings and attaches Schedules, which most people will never find.

**Blocks.** 07-11.

**Decided 2026-09-05.** The recommended answer, generalised: the plugin is
enabled once on a data root with no `schedules` entry, and the attachment comes
from `recommends`, which stops being a hint and becomes the attachment made at
enable, recorded in `apps.json`.

### Q63. Do paid apps get a reserved field now?

**Why it matters.** `SOMEDAY.md` names revenue share on paid apps as a north
star, §17 says licensing returns as an install-time gate when pricing is
decided, and pricing is the flagged-open area.

**Recommended.** No field. Adding `price` later is trivial; a policy guessed now
is not.

**Otherwise.** The registry schema gains a field the client must ignore, which
is exactly the speculative shape rule 5 forbids.

**Blocks.** Nothing; a yes changes the entry schema of 07-3.

**Decided 2026-09-05.** The recommended answer. No `price` field; paid apps
stay deferred on pricing.

### Q64. What happens to an installed app we de-list for a policy violation?

**Recommended.** The registry keeps a `removed` list; the entry disappears from
browse; the installed app keeps working and its settings row shows one line
naming the removal. **No remote kill switch** — a switch that can disable
software on a private machine contradicts the product's promise.

**Otherwise.** A kill switch needs a signed instruction channel and a statement
in the developer policies about when it is used.

**Blocks.** 07-13.

**Decided 2026-09-05.** The recommended answer. A de-listed entry leaves
browse, its mirrored asset is deleted, and the installed copy keeps working
with one line on its settings row; there is no remote kill switch.

### Q65. Whose identity registers the GitHub App?

**Why it matters.** The client id ships in every build, and abuse of it is our
incident to handle. §14 already has the same shape of decision open for the
signing identity.

**Recommended.** The same identity as the signing decision (Q84), chosen once
for both.

**Otherwise.** Moving the app between accounts later re-issues the client id and
every signed-in user must sign in again.

**Blocks.** 07-5, 07-12. It also decides the App's user-token expiry setting,
which makes the eight-hour refresh path routine or rare.

**Decided 2026-09-05.** The recommended answer. Both GitHub Apps — the
connector App and the registry App — are registered under the same identity as
the code-signing certificate, and the user-token expiry is set at registration.

### Q66. Is a per-machine IP address in GitHub Pages' access log accepted, and what does the privacy page say about it?

**Why it matters.** The catalogue GET carries no id and no query string, but it
cannot avoid carrying an IP address and a timestamp into a log Hearthscale does
not control and cannot turn off. §1 says "No telemetry, ever", and privacy copy
is legal.

**Recommended.** Accept it, disclose it in one line on the privacy page, and
keep the periodic fetch conditioned on having installed something, so a machine
that installs nothing is never seen at all.

**Otherwise.** Fetch only while the Marketplace page is open. A machine that
installed once is then never seen again — and it also never learns about an
update or a de-listing until the user visits the page, which makes Q64's removal
notice much weaker.

**Blocks.** 07-3's start-up fetch condition, and the §1 amendment.

**Decided 2026-09-05.** The recommended answer. The per-machine IP in the
catalogue host’s access log is accepted and disclosed in one line on the
privacy page, and the periodic fetch stays conditioned on having installed
something.

### Q67. Open or invite-only, and what review turnaround do we promise?

**Why it matters.** The author's obligations are copied from Zed. Hearthscale's
own obligation is not stated anywhere, and review is the one part of this design
that no script scales.

**Recommended.** Invite-only at launch — first-party entries plus hand-picked
apps — with the repository README saying so plainly and **promising no
turnaround at all**, because a promise that cannot be staffed is worse than
none. Open submissions when the SDK publishes (Q59).

**Otherwise.** Open submissions need a stated answer-time in the developer
policies and a person behind it from day one.

**Blocks.** 07-13, and the README half of 07-8.

**Decided 2026-09-05.** Simon: “it should be open right away and it should work
in two ways, kinda like extention in raycast for example work … users can
publish their extensions to GitHub and then this is automatically pulled into
the marketplace when they publish it … but i would also like a way for non
public repos to do the same, so people do not have to open source their apps if
possible.” Publishing is open to everyone from day one; the signal is a GitHub
release in a repository where the Hearthscale registry App is installed,
private repositories are supported because the registry mirrors every artifact
onto its own releases, ids are global with first claim winning, and the
reviewed badge is replaced by a provenance line.

### Q68. Which licences are on the accepted-licence allow-list?

**Why it matters.** The Action refuses an entry whose `license` is not on the
list, the submission rules name it, and §14 already holds legal open.

**Recommended.** **Do not guess a list.** Take it from the same legal review
§14 holds open. Until it lands, the Action refuses no licence and the maintainer
reads the field by eye.

**Otherwise.** A list guessed now becomes a policy the store enforces against
authors.

**Blocks.** The licence check inside 07-8's Action, and 07-13.

**Decided 2026-09-05.** Simon: “idk anything? look into how raycast or obsidian
or other projects like this handle this.” The licence policy is theirs:
`license` must be present and non-empty, is printed verbatim, and is matched
against no list.

### Q69. What exactly is in the shipped `bundled/registry.json` seed?

**Why it matters.** Slices 07-3 to 07-7 verify against it and 07-12 ships into
it, and the plan names one connector entry and "an example app" without saying
which app or where its release lives.

**Recommended.** Two entries — the GitHub connector, and the scaffold app from
`tools/create-hearthscale-app` packed by `hearthscale pack` and released on a
Hearthscale-owned personal GitHub repository — so browse is never empty and
install always has something real.

**Otherwise.** One connector entry and an empty app list, and the Marketplace's
app half ships with nothing in it.

**Blocks.** 07-3.

**Decided 2026-09-05.** Simon: “the app i meant was ash/chat! that should be
the app we ship by default but is also the example app we open source, maybe we
dont even ship it by default but in the onboarding we make people download it
from the app store to make sure this is understood, thats the best solution
tbh.” Ash is not bundled: it is released on GitHub under the MIT licence,
seeded into `bundled/registry.json` beside the GitHub connector — **two entries,
and no third** — and installed from the marketplace during onboarding. Artifacts
is not a seed row: Ash publishes that connector from its own manifest, so it
arrives with Ash.

---

## 08 — Settings and UI polish

### Q70. The nav group is called "General" and so is the first page in it. Is that acceptable?

**Why it matters.** It is the ask taken literally. The header is 12 px semibold
with no mark, and the row has a mark, so the two do not look alike.

**Recommended.** Keep both.

**Otherwise.** Rename the **group** to Client — one string — never the page,
which would touch `CORE_PAGES`, `search.ts`'s fixed list and `DESKTOP.md` slice
2.

**Blocks.** 08-6.

**Decided 2026-09-05.** The recommended answer. The first group and its first
page both keep the name General; the header carries 12 px semibold words and
the row carries a mark, so the repetition stands.

### Q71. Does Providers belong in General or in Integrations?

**Why it matters.** Plan 02 makes the page read-write (add a provider, edit a
base URL, enter a key), which voids the old read-only argument. See Q24.

**Recommended.** General, on the two arguments that survive plan 02: Simon's ask
names Integrations as "(connectors, skills)" and nothing else, and a provider is
the client's own engine setting beside Appearance and Keybindings, not something
an app reaches through.

**Otherwise.** One `group` field changes, and the settings-groups membership
sentence changes with it.

**Blocks.** 08-6.

**Decided 2026-09-05.** The recommended answer, read with Q24. Providers stays
in the General group, keeps its name, and is read-write only for the cloud and
subscription providers the user brought.

### Q72. Should the app description leave the header, or be clamped inside it?

**Why it matters.** A longer description moves the app mark today, so the header
drifts between apps.

**Recommended.** It leaves and becomes the first Information fact. Anchoring is
then structural, the browser plugin's full 200-character description is readable
for the first time, and the change deletes code rather than adding geometry.

**Otherwise.** `SettingsHeader`'s geometry gains a clamp, and the App page keeps
a two-line lockup whose height still depends on a string.

**Blocks.** 08-1.

**Decided 2026-09-05.** The recommended answer. The app description leaves the
header and becomes the first fact of the Information section.

### Q73. Should the transcript's attachment chips do anything when clicked?

**Why it matters.** The right panel does not render for an app whose main view
is its own, so a click would work in Chat and do nothing elsewhere.

**Recommended.** Inert, with the absolute path in the tooltip.

**Otherwise.** `FileChip` takes an `onOpen`, and the attachment canon entry must
say so.

**Blocks.** 08-4.

**Decided 2026-09-05.** The recommended answer. A transcript attachment chip is
inert: no click, no pointer cursor, no hover plate, and the absolute path in
the tooltip.

### Q74. Which Remix mark is Integrations, and which is Skills?

**Why it matters.** Every `remix()` role is a new SVG an icon-set author must
supply, so adding a role is a canon amendment to the drop-in role list.

**Recommended.** `plug-2-fill` for Integrations and `graduation-cap-fill` for
Skills, both verified present in `remixicon@4.9.1`.

**Otherwise.** A third option adds no role at all: alias `integrations` onto the
existing `PlugGlyph`, as `publishes`, `connectors` and `plugin` already do,
which drops the role-list canon amendment entirely.

**Blocks.** 08-6, 08-7.

**Decided 2026-09-05.** Simon: “puzzle-fill for integrations and receipt-fill
for skills.” Both roles join the interface icon table; Q110 asks whether a nav
group header draws a mark at all, because nothing renders one today.

### Q75. Does the collapsed rail get group hairlines, or is the regrouping expanded-only?

**Recommended.** Three hairlines, no labels — one element and one existing token
(`--cardb`). A 60 px rail cannot carry a word, and the hairline answers the same
question.

**Otherwise.** 08-6 loses one block, and the settings-groups decision states
that the grouping is expanded-only.

**Blocks.** 08-6.

**Decided 2026-09-05.** The recommended answer. The collapsed rail draws a 24
px hairline between two adjacent groups that both have rows, and no labels.

---

## 09 — Design system, themes and appearance

### Q76. Which face is the default interface font?

**Why it matters.** `theme.css` still imports JetBrains Mono from Google Fonts,
which is a network request on every launch. The candidates are Inter, Geist
Sans, Public Sans, Instrument Sans, IBM Plex Sans and Atkinson Hyperlegible
Next — all SIL OFL 1.1 and vendorable as one variable woff2.

**Recommended.** Inter Variable, vendored, with JetBrains Mono unchanged as the
mono face and the System drop-in kept. A commercial face is a licence purchase,
which is a legal decision, and legal is open.

**Otherwise.** Any of the other five is a one-file change; a commercial face is
not.

**Blocks.** 09-12.

**Decided 2026-09-05.** The recommended answer. Inter Variable is the interface
font, vendored into `packages/ui/src/fonts/` with its OFL notice as
`--font-app`; JetBrains Mono stays the mono face.

### Q77. Which fixed face does the wordmark wear?

**Why it matters.** `docs/DESKTOP.md:306-308` decides the wordmark is set in
`--font-brand`, "the product's own face, and never follows the interface font".
That line stands and is not up for amendment: neither Q76, nor a drop-in font
set, nor a theme ever moves the wordmark. Today `--font-brand` is a copy of the
native stack and resolves to Arial on Windows, so the lockup has no brand face
of its own.

**Recommended.** Keep it as live text and give `--font-brand` its own vendored
file, chosen once as a brand decision, at weight 600 with the existing -0.015em
tracking. It may be the same family Q76 picks, but it is named separately, so a
later change to the interface face leaves the wordmark where it is.

**Otherwise.** A distinct display face is a second vendored file with its own
licence check; `web/brand/wordmark.svg` is a second asset to keep in step with
the brand and a one-time re-tune of the lockup's spacing. Canon is unchanged on
every path.

**Blocks.** 09-12.

**Decided 2026-09-05.** Simon: “default and just make the wordmark font the one
we currently use, maybe i will change it later but this is it for now.”
`--font-brand` keeps the stack it declares today, named on its own and never
derived from `--font-app`, so the interface changes face and the lockup does
not — and on Windows the wordmark stays Arial until a brand face is chosen.

### Q78. How far does Porcelain go, and what is it called?

**Why it matters.** Porcelain is the proof that the theme system works. If it
cannot express its look with shape, depth, material, type and motion alone, the
deferred density-token group is pulled forward.

**Recommended.** A soft, roundish, grain-free look with pill icon buttons,
superellipse corners and a spring easing — near enough to the ask's benchmark to
prove the system without copying anyone's values.

**Otherwise.** A more extreme theme most likely pulls the density group forward,
which is a token group the plan deliberately defers.

**Blocks.** 09-10.

**Decided 2026-09-05.** Simon: “i want to replicate the Cupertino design for
obsidan for us, its open source so we can copy values.” The bundled proof theme
becomes a port of `aaaaalexis/obsidian-cupertino` 3.2.12 under MIT with its
values copied, its MIT notice shipping inside the theme folder; Q113 asks
whether it is called Cupertino and whether its tile credits the author.

### Q79. Does the light scheme carry grain?

**Why it matters.** `theme.css:238` sets `--grain: 0.016` on the dark base and
the light block never restates it, so a theme sees one axis with a hole in it.

**Recommended.** Yes, at 0.010, stated explicitly in the light block, so both
schemes declare it.

**Otherwise.** The light block states `0` explicitly; what it must not do is
stay silent.

**Blocks.** 09-3 and 09-5, both of which write the number.

**Decided 2026-09-05.** The recommended answer. The light scheme carries grain
at `--grain: 0.010`, stated in the light block rather than inherited from the
dark base.

### Q80. May the three bundled colourways move when they are regenerated from their accents?

**Why it matters.** `ember`, `moss` and `ocean` are hand-authored today, and the
generator cannot reproduce them exactly.

**Recommended.** Yes, regenerate. Principle 3 says a hand-authored sheet the
generator cannot reproduce is a second design kept alive.

**Otherwise.** The three sheets stay as they are, and the generator is
documented as not covering them.

**Blocks.** 09-11.

**Decided 2026-09-05.** The recommended answer. `ember`, `moss` and `ocean` are
regenerated from their accents and the hand-authored sheets are deleted; the
small shift is accepted, because a generator kept in step with hand-authored
files is a second design kept alive.

### Q81. Does "Chat text size" scale the whole reply or only its body?

**Why it matters.** At the 19 px maximum, headings render **smaller** than the
body they head.

**Recommended.** The whole reply — headings, code and tables in `em` off
`--chat-size`.

**Otherwise.** The defect stays, and the maximum is capped instead.

**Blocks.** 09-6.

**Decided 2026-09-05.** Simon: “default whole reply but also the user input
question prompt btw!” `var(--chat-size)` scales the whole reply, the user’s
prompt bubble and its edit box, and `--fs-prose` is deleted from the type
scale, taking it from 13 sizes to 12.

### Q82. Do the 22 reconciliations go through?

**Why it matters.** Twelve stray radii, two 640 weights and eight half-pixel
type sizes do not sit on any house role. A rule with twenty-two exceptions is
not a rule.

**Recommended.** Yes, all 22. Each change is at most 2 px. Any site Simon
rejects keeps its literal and is recorded in `conventions.md` as a named
exception.

**Otherwise.** Each rejection is one recorded exception, and the token set keeps
a hole where that value lives.

**Blocks.** 09-6a. Slices 09-4 and 09-6 depend on 09-6a existing, not on its
answer.

**Decided 2026-09-05.** The recommended answer. All 22 reconciliations go
through; slice 09-6a stays a slice of its own only so slices 09-4 and 09-6 can
still claim to move no pixel.

---

## 10 — Distribution, updates, signing and performance

### Q83. Which public repository carries the releases?

**Why it matters.** The feed's owner and name are baked into every shipped
`app-update.yml`, and changing them later means every installed client stops
updating.

**Recommended.** A new public `T-R3x3r/hearthscale-releases` holding no source.

**Otherwise.** An organisation reads better but moves every bookmarked URL once.
A generic provider behind R2 removes GitHub but adds a bucket, a CDN and a bill.

**Blocks.** 10-7.

**Decided 2026-09-05.** The recommended answer. The feed is the public
`T-R3x3r/hearthscale-releases` repository, named in the asset-name contract.

### Q84. Do you sign up for Azure Trusted Signing, in your own name?

**Why it matters.** Without a certificate the installer cannot elevate, so §9's
quiet sandbox tier — the thing that silences most shell work at `Auto approve` —
is struck from launch scope in writing.

**Recommended.** Yes. $9.99/month, no hardware token, a service principal in CI,
and the "Individual, in the developer's own name" identity §14 already decided.
Decide it together with Q65.

**Otherwise.** Launch is unsigned, and 05's middle level is worth much less.

**Blocks.** 10-6, and through it the elevated sandbox step.

**Decided 2026-09-05.** The recommended answer. Azure Trusted Signing in
Simon’s own name; only creating the account remains an outside act.

### Q85. Does the platform stay inside the Electron main process at launch, and what does the one tray say?

**Why it matters.** §3.3's wording "Quit Hearthscale (platform)" was written for
a machine with two trays.

**Recommended.** Keep the platform in process and ship one tray. One tray now
stops the client, the platform inside it and `hearthd`, so the label is "Quit
Hearthscale".

**Otherwise.** Splitting `hearthp` into its own process is deferred with its own
trigger; two trays would need two labels and two quit paths.

**Blocks.** 10-4's tray, and the §3.3 supervision rewrite.

**Decided 2026-09-05.** Simon: “when users install the all in one app, with has
hearthp and hearthd bundled, one tray icon is enough, when they however install
hearthscale desktop and hearthscale server seperately, even on the same
machine, two app icons should be shown.” **One tray per installed download.**
The all-in-one download owns one tray labelled “Quit Hearthscale” that stops all
three of its programs, and a Hearthscale Server download installed beside it
owns a second tray labelled “Quit Hearthscale Server” that stops only its own.
Q114 asks whether that server download ships at launch.

### Q86. How often may the product check for updates on its own, and does the toggle ship on?

**Why it matters.** §1 says "No telemetry, ever". The call is one HTTPS GET of
`latest.yml` — no identifier, no account, no body — but it is still a call.

**Recommended.** Ships on. One check 15 seconds after start, then every 6 hours.
Off means no call at all.

**Otherwise.** Shipping it off keeps §1 literal and costs the first security fix
its delivery.

**Blocks.** 10-5, and the Updates decision's wording.

**Decided 2026-09-05.** The recommended answer. The automatic-check toggle
ships on — one check 15 s after start, then every 6 h — and off means no update
network call at all.

### Q87. What memory number blocks a release?

**Why it matters.** Without a stated ceiling, no one can say the performance
work is finished.

**Recommended.** After 10-1 measures it, state a ceiling in §16. Proposed:
client plus in-process platform under **600 MB working set** at idle with chat
open, one realm shown and no panel.

**Otherwise.** §16 carries measurements and no acceptance figure.

**Blocks.** The §16 evidence rows, and any claim that the performance work is
done.

**Decided 2026-09-05.** Simon: “performance should be compared to idle versions
of the t3, claude, codex and bionic apps also installed on my pc … T3 code is
really a benchmark for how well optimised an electron app can be.” The target
is relative: slice 10-1 reads the four neighbours idle, and again with several
sessions each holding an in-app browser, on Simon’s PC in one sitting, by
process count and working set, and the release ceiling is written after the
sitting.

### Q88. Is "an app you opened stays warm" part of the product?

**Why it matters.** The contract does not already guarantee it: §7.8 governs the
backend's Node access, and §7.4 gives an app a storage capability it *may* use,
not a duty to use it.

**Recommended.** Evict at 60 seconds, and accept that an app keeping state only
in its page loses it.

**Otherwise.** An LRU of three realms; or make the guarantee real as an explicit
contract change, with its §7.4 and §7.8 edits listed under canon changes.

**Blocks.** 10-2's realm eviction. **Decide first.**

**Decided 2026-09-05.** The recommended answer. A realm is evicted 60 s after
it is hidden; an app that keeps state only in its page loses it, and the
contract never promised warmth.

### Q89. Does Nightly ship at launch, who is it for, and how often does it build?

**Why it matters.** Simon asked for it. The retrofit is cheap:
electron-builder writes `latest.yml` for the default channel and
`<channel>.yml` for any other, so adding it later adds one file and renames
nothing published.

**Recommended.** Ship both channels. One scheduled build a day at 03:38 UTC,
skipped when nothing changed, plus a manual dispatch.

**Otherwise.** Stable only, and 10-8 moves to a later release.

**Blocks.** 10-8.

**Decided 2026-09-05.** Simon: “if its an easy add later then lets skip nightly
for now, keep it simple with one release type.” One channel: the version regex,
the offer guard, the channel chips, the `channel` key and the scheduled build
are all deleted, and Nightly moves to Deferred.

### Q90. How does a user learn an update is ready?

**Why it matters.** The ask names T3's in-app flow but not the notification.

**Recommended.** The dot alone — a 6 px `--accent` dot on the title bar's
Settings mark while the status is `downloaded`.

**Otherwise.** A sidebar row like T3's pill is a new component and permanent
chrome; a one-time card in the transcript puts product news inside a user's
record; a system notification costs nothing new but interrupts.

**Blocks.** 10-5.

**Decided 2026-09-05.** Simon: “it should be the download-2-fill icon in the
top bar popping up when an update is available, left of the help icon …
pressing it triggers the download, so the icon changes to a download circle …
once downloaded it has a restart button there, which is basically the refresh
icon, that when pressed brings up a short popup informing that the update
restarts the app.” The update surface is a fourth title-bar utility button left
of Help, and the 6 px dot on the Settings mark is gone.

---

## 11 — Documentation and help

### Q91. Does a documentation page prerender to static HTML with no JavaScript, or is it a client route inside the SPA?

**Why it matters.** Only prerendering gives a page that reads with JavaScript
off, a crawlable page, a link preview, and a static tree that the deferred
offline copy and the deferred search both need. Rule 5 argues for the SPA route
on file count alone, so the plan sets both designs side by side with their file,
dependency and cost counts.

**Recommended.** Prerender.

**Otherwise.** The SPA route is fewer files but every documentation URL then
needs JavaScript to render, and the offline copy and the search become new work
rather than a re-use.

**Blocks.** 11-2, and therefore every documentation slice after it. **Decide
first.**

**Decided 2026-09-05.** Simon: “i think there may be open source Solutions to
making docs which are in markdown but render on a website, and you can easily
download form as markdown too and therefore its easy for agents to parse,
LMstudio docs pages are like this, i want the same.” Documentation prerenders
to static HTML with no JavaScript, and every page also has a raw-markdown twin
at `/docs/<path>/index.md`, with `llms.txt` and `llms-full.txt` at the site
root.

### Q92. Is the installer download public, or does it stay behind a Google sign-in?

**Why it matters.** §1 promises no online sign-in for local use, and the old
gate existed only because the installer was a private demo asset.
`downloads.ts` answers 401 to a visitor with no session today.

**Recommended.** Public. Plan 10 slice 7 deletes `apps/api`'s download routes
and the landing's sign-in branch in the same commit.

**Otherwise.** The gate stays, and 03-2b's `GET /api/signin?next=` becomes a
launch requirement rather than a convenience.

**Blocks.** Nothing in the documentation build order; it blocks the accounts
plan's sign-in destination and the site pass.

**Decided 2026-09-05.** The recommended answer. The download is public, so `GET
/api/signin?next=`, the landing’s sign-in branch, its `better-auth` dependency
and `apps/api`’s download routes are all deleted.

### Q93. Who owns the marketing site, and where does `hearthscale.com` deploy from at launch?

**Why it matters.** **No launch plan owns the site.** Plan 10 never names
`apps/landing`, `FRONTEND_DIST`, Caddy or a container, and hands the copy back;
plan 03 points at "the landing plan" that does not exist. Until somebody puts
`apps/landing/dist` on the host with `FRONTEND_DIST` set, **every documentation
URL a client ships is dead**. This is a hole, not a schedule risk.

**Recommended.** Split it. The **deploy** goes to plan 10, which already owns
the release pipeline, amended to say so in those words. The **copy pass** — the
FAQ, the hero, the steps, the download page, the footer — becomes a twelfth
plan; the FAQ still claims "macOS and Windows, with Linux coming soon" and
prices the product, and the hero still sells the deleted relay product.

**Otherwise.** The documentation ships to nowhere and 11-5 and 11-6 must be held
back from every client build.

**Blocks.** 11-7, 11-12, and therefore the release of any client built by 11-5
and 11-6.

**Decided 2026-09-05.** Simon: “look into main for this, its on that branch,
may be named differently though, but it deploys to aws lightsail, its also all
setup already, Cloudflare too with tunnels for subdomains and everything, we
can do it all.” The site is not a hole: it deploys from main’s existing
pipeline after the merge, plan 10 restores the `Dockerfile` and `deploy.yml`,
and plan 11 slice 13 writes the copy.

### Q94. Is `https://hearthscale.com/app.schema.json` served?

**Why it matters.** `app.schema.json:3` sets the `$id` every scaffolded manifest
points at. A JSON file nobody can fetch is not public communication.

**Recommended.** Serve it, copied out of `packages/app-sdk` at build time so
there is one source of truth and no hand-edited second copy.

**Otherwise.** Every scaffolded `app.json` points at a URL that 404s.

**Blocks.** 11-8.

**Pending.** Simon asked for an explanation before deciding; the recommended
answer is applied provisionally.

### Q95. Is `hearthscale` on a user's PATH after an install?

**Why it matters.** `/docs/troubleshooting/` opens with `hearthscale doctor` and
`hearthscale logs` only if it is.

**Recommended.** Yes — plan 10's NSIS installer adds the PATH entry and
broadcasts `WM_SETTINGCHANGE`.

**Otherwise.** The troubleshooting page prints the real log path for the
platform it claims, and never the placeholder `<data root>`.

**Blocks.** 11-10's `troubleshooting.md`.

**Decided 2026-09-05.** The recommended answer. The Windows installer adds the
PATH entry, and `/docs/troubleshooting/` opens with `hearthscale doctor` and
`hearthscale logs` before it names a log path; on macOS and Linux the install
page carries the one `ln -s` line, because neither an app bundle nor an
AppImage writes a PATH entry.

### Q96. Does plan 03 (account and pairing) stay in the launch?

**Why it matters.** Plan 11 does not touch the Profile button, its `PersonGlyph`
import or the three-mark comment, because plan 03 slice 5 wires them inside the
same launch. Deleting and restoring would be churn.

**Recommended.** It stays.

**Otherwise.** A named follow-up deletes all of it, including the `PersonGlyph`
export, its design-sync preview, its `CLASSES.md` row and the `person` role in
`DESKTOP.md`.

**Blocks.** Nothing; it decides whether a follow-up deletion is owed.

**Decided 2026-09-05.** The recommended answer. Plan 03 stays, so slice 11-5
leaves the Profile button, its `PersonGlyph` import and the three-mark comment
alone, and the conditional deletion follow-up is gone.

### Q97. Is the documentation source public?

**Recommended.** Private, with a `SOMEDAY.md` entry whose trigger is the
repository becoming public.

**Otherwise.** Community contributions need a moderation answer and a licence on
the prose.

**Blocks.** Nothing at launch.

**Decided 2026-09-05.** The recommended answer. The documentation source stays
private, and community contributions are deferred behind the repository
becoming public.

---

## Cross-plan — conflicts no single plan owns

### Q98. Who allocates the `DESKTOP.md` decision numbers?

**Why it matters.** §1 ends at D18, and nine plans each propose a D19. Twenty-
four new decisions are proposed in total: plan 02 (2), 03 (2), 04 (4), 05 (1),
06 (4), 07 (2), 08 (4), 09 (1), 10 (3), 11 (1). Whichever plan lands second
would otherwise write a number that already means something else. Several plans
already saw this and name their decisions by title instead.

**Recommended.** Every plan writes its decision **by title**. The number is
assigned from the register in the master plan, in landing order, by the slice
that lands it. Nothing reserves a number in advance.

**Otherwise.** Numbers are pre-allocated now, and any slice that slips leaves a
gap in canon.

**Blocks.** Every canon amendment to `DESKTOP.md` §1 — which is 24 of them.

**Decided 2026-09-05.** Simon: “forget about desktop.md, thats an old doc,
these new plans are separate docs, should have no affect from desktop.md
whatsoever, we may actually want to delete these old plans to not cause any
confusion.” No decision number is allocated anywhere: every plan states its
decisions by title, and each plan’s “Canon changes” section becomes “What the
older documents say that this plan supersedes”, a cited list with no amendment
text. Q121 carries the half Simon left open, whether those documents are
deleted or archived.

### Q99. Where does the engine set live: a programs root, or inside the app bundle?

**Why it matters.** Plan 01 D4/D5 install engines under
`%LOCALAPPDATA%\Programs\Hearthscale\Inference\engines\` and state explicitly
that §3.5 needs **no** amendment, so `--uninstall` removes them. Plan 10 D-a
**deletes the three program folders**, puts the engines in
`resources/inference/engines/` inside the app bundle, and rewrites §3.5 around
one per-user NSIS installer. Both cannot be written into §3.5.

**Recommended.** Plan 10's shape. One installer with one signed set is the
simpler thing, and it keeps "an uninstaller never touches a data root" true.
Plan 01's optional CUDA and ROCm packs still land in the data root, and
`engines.json` still records each row's root.

**Otherwise.** Plan 10's D-a is rewritten around a second install location that
its NSIS script, its `afterPack` signing pass and its uninstaller must all
handle.

**Blocks.** 10-4's `extraResources` and `afterPack` lists, and 01-1's install
path. Phase 2 installs against whatever this answers, so answer it early.

**Decided 2026-09-05.** The recommended answer. Plan 10’s shape: one installer
with one signed engine set under `resources/inference/engines/`, with plan 01’s
optional CUDA and ROCm packs still landing in the data root.

### Q100. Who builds the session-less `GET /skill` listing?

**Why it matters.** Plan 04 slice 5, “Slash commands for skills”, builds
`GET /skill?session=`, resolved at the turn boundary. Plan 08 slice 7 needs a **session-less** listing carrying
`source`, `app` and a name-collision report, because a settings page has no
session. Plan 08 states the requirement and sends it back to plan 04 by name;
plan 04's slice list does not carry it.

**Recommended.** Plan 04 owns it, and adds it to slice 04-5 in the same change
that builds the session-scoped route — one route with an optional `session`
query, one accessor, one place the collision is reported.

**Otherwise.** Plan 08 builds a second listing path, which is two readers of one
index.

**Blocks.** Nothing — 04-5 carries it in phase 6, and 08-7 reads it in phase 10.

**Decided 2026-09-05.** The recommended answer. Plan 04 owns it and adds the
session-less listing to slice 04-5, in the same change that builds the
session-scoped route — one route with an optional `session` query, one
accessor, one place a name collision is reported. Plan 04 slice 5 carries the
work, so 08-7 is `[agent]` and sequenced after it.

### Q101. Which plan owns first-run onboarding?

**Why it matters.** §3.5 says the installer ends in a first-run flow and §14
blocks its design on a human. Plan 01 hands "the onboarding step that offers the
bundle choice" to plan 10; plan 10 states plainly that onboarding has no owner
and that it does not invent one, so the installed product's first run is what
the client already has — the Permissions page's elevated-sandbox button and the
chat app's enable card, reached by hand. Plan 03's Q28 also asks whether
onboarding offers "Sign in and link".

**Recommended.** Accept that there is no designed onboarding at launch, and say
so in §3.5 and §14 rather than leaving the sentence promising one. The
installer's last page opens the app and says nothing else. If onboarding is
wanted, it is a twelfth plan beside the site copy pass (Q93).

**Otherwise.** One plan takes it, and with it the bundle choice (Q02, Q13), the
elevated sandbox step (Q84), the permission level's first appearance (Q41) and
the account offer (Q28).

**Blocks.** 01-13's bundle offer, the §3.5 first-run sentence, and the design
pass §14 keeps blocked on a human.

**Decided 2026-09-05.** Simon: “yea onboarding is wanted and needed, this can
be a new plan at the very end that i heavily design by hand too … just make it
the last plan and i will do it when we get to it. just make sure the groundwork
is laid where needed.” Onboarding is plan 12, the last plan, with two slices
Simon designs by hand together with the installer; the launch plan is twelve
categories, and plan 12 owns the flow but does not design it.

---

## Two standing rules that meet

### Q102. Do the transcript's tool marks move to Remix, or stay Lucide?

**Why it matters.** `packages/ui/src/chat-icons.tsx` draws the 20 tool-line and
status marks from `lucide-react`, 16 px at a 1.8 stroke, and `DESKTOP.md:614`
records that. They were kept outside the drop-in icon sets deliberately, so a
folder in `<shared>/icons` never touches them. `AGENTS.md`'s icon rule says every
icon comes from Remix Icon, named in `shell-icons.tsx`. Both rules stand today
and cannot both hold. Plan 09 slice 2 resolved this towards Remix without
asking; it is a decision, not a defect.

**Recommended.** Move them to Remix, as slice 09-2 writes it: three new roles
(`camera`, `alert`, `wrench`), the other 17 names mapped onto roles that exist,
`chat-icons.tsx` and `lucide-react` deleted, and a theme's icon set reaching the
transcript. The tool lines change from Lucide's strokes to Remix's fill-and-line
mix, which the rest of the interface already wears.

**Otherwise.** Slice 09-2 shrinks to writing the exception down: the icon rule
in `AGENTS.md` and `CLAUDE.md` gains "except the transcript's tool marks, which
are Lucide through `ChatIcon` and outside every icon set", `DESKTOP.md:614`
stands, `lucide-react` stays a dependency of `packages/ui`.

**Blocks.** 09-2, in phase 1. **Decide first.**

**Decided 2026-09-05.** Simon: “we can switch the tool call icons over to remix
but i want to only use the lines version for them and they should stay as a
separately authorable element so that the UI icons everywhere and the chat
icons can be authored separate, chat icons may even be authored by the app it
is running it if wanted by that app.” The transcript’s marks become Remix line
variants in their own role table; `chat-icons.tsx` survives with
`setChatIconSet` and a `chat/` subfolder in an icon set, an app may name its
own marks through `AppToolDecl.icon`, and `lucide-react` is deleted.

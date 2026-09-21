# Hearthscale — the open questions (2026-09-06, decisions since dated at their head)

## Forks are builds of a family, and no runtime installs unknown — 2026-09-21

**Decided 2026-09-21.** Simon, after seeing Prism's fork built as a package of
its own: a runtime family is one of the runtimes Hearthscale curates, one per
major model type, and a runtime of a new kind comes with a Hearthscale release.
A fork of a family is a source of builds for that family, added by naming its
GitHub repository on the family's Runtime card; its builds sit in the
family's dropdown beside the upstream ones, labelled with their source, and
one build runs at a time. A model's `engine` names the family only. No runtime
manifest, no package catalogue beyond the engine set, and no install of a
runtime the daemon cannot drive. An app names what it needs the same way: a
slot lists its models in order of preference, each with the runtime build it
needs by repository and release tag, and the first the app's Server can
install wins; a named build installs with the model and becomes the family's
active build. This replaces the same day's "forks are packages, not instance
identity" and the plan's sentence that adding a package needs no Server
release. Plan 01, the runtime family paragraph, the slot paragraph and slice 5.

## Default runtimes and unused packages — 2026-09-21

**Decided 2026-09-21.** Simon: MLX and vLLM are common enough to be installed
by default. Plan 01 D4: MLX is a default package on macOS arm64, and vLLM on
Linux x64 when the survey finds an NVIDIA GPU its manifest accepts; the
condition is the package's own host requirement. A model's format names its
package, so llama.cpp and MLX never compete for one model. Asked what happens
to a runtime an app no longer needs after an update: nothing is removed by
itself and no dialog asks at update time; the Runtime card shows **Unused**
with Remove once no plan record, model record or default row names it, and
the client's update notice names it. Plan 01, **Lifetimes, updates and
concurrency**.

## Runtime extensions cut to the daemon's own shape — 2026-09-21

**Decided 2026-09-21.** Plan 01's runtime-extension section was reviewed
against the daemon at `61c81d18` and reduced to what the code already is.
Four decisions, each recorded in the plan under its own dated heading:

- **Two execution shapes, no adapter protocol.** A package is a _server_
  (started on loopback with a secret, speaks OpenAI HTTP, as llama.cpp's
  router does today and as vLLM and `mlx_lm.server` do upstream) or a _job_
  (one process per request, request file in, output file and JSON-lines
  progress out, as `sd-cli`, whisper, sherpa-onnx and the Diffusers worker
  are today). The framed pipe protocol of the 2026-09-20 draft would have
  wrapped an HTTP server in a second protocol for no caller; it is not built.
- **Package trust is per publisher.** The catalogue lists Hearthscale-published
  packages only, run under the existing process supervision. Another
  publisher is admitted when an enforceable, host-owned execution policy
  exists and is verified on each OS; that is the trigger, not a slice. The
  draft's requirement to sandbox in the first adapter slice would have either
  blocked the five shipped families on Windows or landed enforcement no
  package needed.
- **One plan record, and the receipt is its `ready` state.** A JSON file per
  plan digest, written by atomic replacement, whose `state` moves through
  prepared, awaiting approval, installing, ready, failed, cancelled,
  denied and expired. Downloads and engine installs stay in the durable paths
  they have; nothing is reference-counted; uninstall deletes the owner's
  records and no file. The draft's ledger, receipt documents, owner references
  and digest-ordered artifact locks are not built.
- **Forks are packages, not instance identity.** Superseded the same day by
  the decision at the head of this file: a fork is a source of builds for its
  family.

The build order now starts with Explore's **Install runtime and download
model** on this machine, then app slots, then remote approval, then the move
of the five families to their shapes, then Prism, vLLM and MLX as packages.
MLX as a managed-Python server package reverses the 2026-09-05 "no MLX at
launch" and its Rust-binding-only condition, because Diffusers already ships a
managed Python environment; vLLM leaves Deferred for the same reason. The plan
lists the earlier sentences this supersedes. Two gaps stay open for slice 1:
host facts without a text runtime, and the byte cost of a locked Python
environment. This pass changes plans only.

## Target Server determines runtime compatibility — 2026-09-21

Confirmed: OS-specific runtime packages are supported by the extension plan.
The selected hearthd detects and checks its own OS, CPU architecture, accelerator
and package requirements before installation; the desktop/platform OS does not
restrict a remote Server's choices. A Windows desktop/platform can request vLLM
on a compatible Linux Server, with the additional installation approval in that
Server's UI. Package/build manifests declare supported environments; unknown or
unsupported requirements block installation with an explanation. Plan 01 owns
the automatic matching, target binding, recheck and runtime probe. This updates
the plan only; the extension/provisioning implementation remains unbuilt.

## Runtime identity and readable builds — 2026-09-21

Confirmed: runtime names must be prominent, with their supported tasks and
formats shown separately in shared chips and no dot separators. Build selectors
identify the acceleration variant, runtime, host and release rather than an
isolated build number. Plan 01 places future automatically provisioned packages
on this same page, one card per runtime package; overlapping tasks do not merge
llama.cpp, vLLM or MLX. Upstream release dates require actual catalogue metadata,
which the current engine rows do not carry. The extension system remains planned.

## No model recipes in the Server — 2026-09-20

**2026-09-20 — No model recipes in the Server.** Decided: the daemon carries
no knowledge of any particular model — no repository names, component lists,
pipeline class names, display names or per-model default settings in code.
Companions a repository lacks are found in the model's family (the Hub's
declared base model and its quantisations) and offered with one chosen, or
named by the user in Explore; a Diffusers
repository loads by the class its own index names when the installed
runtime lists it; names derive from the repository and file. This replaces
the Qwen Image 2.1 companion recipe and the MiniMax Music 3 adapter of the
same day in plan 01.

## Download fit indicators and metadata layout — 2026-09-20

Confirmed: fit estimates belong in each download variant's menu row, visible
before selection. Plan 01 keeps them consistent with the selected estimate,
including companion weights, and requires wrapped descriptive tooltips.
The fit indicator is a small colored icon on the right, keeping each menu row
to its variant label and filename; hover and accessible text carry its meaning.
Download component and runtime metadata use subtle shared detail chips instead
of dot separators. The design conventions prohibit dot-separated metadata.

## Standalone runtime provisioning and inline downloads — 2026-09-20

Confirmed: runtime/model dependency installation must also work directly from
Explore without an app. Plan 01 extends the proposed resolver/approval/receipt
flow to user-library installs and defines structured metadata matching against
explicit runtime capabilities. A missing runtime prompts for its installation
with the model; model-card prose cannot itself authorize or define executable
installation. Plan 05 applies the same remote-host approval boundary.

Build now: original and declared quantized download sources belong together in
Explore's Download options, preserving the inspected model page and exposing
the selected publisher, variant and complete supported download. The broader
runtime provisioning system remains planned.

## Runtime extensions, app dependencies and publisher identity — 2026-09-20

Requested: plan a runtime-extension interface and model dependency manifests
integrated with existing hearthd and hearthp installations. Plan 01 contains the
architecture proposal, implementation seams, durable plan/receipt flow, build
order and manual acceptance. Plans 13 and 05 contain the app adoption and
approval changes. Implementation of that extension system has not been requested.

Confirmed: same-host dependencies belong to the app's disclosed Install action;
a separate inference host requires an extra approval in its own Server UI.
Existing iroh grants and platform tool-approval skips do not authorize it.
Confirmed: distinct models retain their own publisher's identity (Prism for
Bonsai); repackaged quantizations and adapters inherit the main model's artwork.
Explore details use the supplied Bionic layout with labeled parameter,
architecture/format and capability chips, populated from actual Hub metadata.

## Model families, fit and Server diagnostics — 2026-09-20

Plan 01 records the requested Hub model tree, hardware fit guidance, live preview
feedback and combined API & access page with redacted/verbose logs. The Server
uses the desktop startup size and the shared Marketplace sidebar action.

## Local Server startup and shutdown — 2026-09-20

Plan 10 records the enabled-by-default General setting **Start Server
automatically**, a shutdown that keeps the dashboard open, and the bottom-left
**Start Server** / **Shutdown server** action using Remix `shut-down-line`.
With automatic startup off, the desktop opens the stopped dashboard and the
user starts inference explicitly. This is a local machine preference.

## Server model controls and downloadable runtimes — 2026-09-20

**Hub tasks and managed Python inference — 2026-09-20.** Plan 01 records
the flat control styling, statistics/action alignment, navigable Explore model
breadcrumbs and full Hub task marks. It also records the requested MiniMax
Music 3 support through an isolated, downloadable Diffusers/PyTorch runtime,
with real model assets, audio requests, cancellation and shared GPU scheduling.
Task metadata and the music role are part of inference contract major 3.

**Model settings occupy the inner window — 2026-09-20.** Plan 01 records the
requested model detail page with breadcrumbs, glass selection tabs without
underlines, body-size dropdown labels, menus at least as wide as their trigger,
and equal-height controls using the desktop settings tokens.

**Complete capability marks and runnable discovery — 2026-09-20.** Plan 01
records independent vision/tools/reasoning marks, runtime-relevant discovery,
explicit GGUF conversion repository selection for original model pages, and
the wider aligned results pane. The reasoning flag and Hub task list are part of contract major 3.

Requested: build the Server to match Bionic's local-model controls and cleaner
Library/Explore structure, with downloadable runtime choices and parallel
support for text, images and speech. Plan 01, **Server model controls and
downloadable runtimes**, owns the replacement of its twelve-setting ceiling,
app-release-bound engine catalogue, exclusive-only rendering and voice deferral.
The runtime adapter remains trusted code; online release metadata supplies
verified builds. No change is made to inference/action separation or local-only
administration. Unverified runtime/platform behavior stays in `NOT-BUILT.md`.
The same decision includes task-specific embedding and reranking models, their
authenticated routes and Server previews, plus image memory controls supported
by the selected runtime. These replace the earlier embeddings deferral; no
memory-provider or chat-picker behavior is implied by exposing these tasks.
Vision imports include explicit projector selection when several companions
exist. Auxiliary draft models have their own task and decoding-method metadata,
with a complete download-to-draft-picker path and no standalone chat behavior.

## Import GGUF files from this computer — 2026-09-20

Plan 01, **Import GGUF files from this computer**, adds the remaining local
library import workflow: a native picker selects existing GGUF weights and
an optional projector. Authenticated loopback administration inspects the
actual model metadata, copies and verifies it in managed storage, and commits
the manifest only after success. Sources remain untouched; progress, errors
and cancellation are visible. Auxiliary weights retain their draft-only task.
This grants no filesystem access to remote inference peers.

**2026-09-19 — Authentication review (plan 03).** Per-IP limits use the client
address resolved by the local trusted proxy. Device approval requires a trusted
origin and is not replaceable or cacheable. Queued email wakes the worker
immediately and ready deliveries are spaced by 500 ms. Password-era routes,
storage and documentation are removed; verification remains through the real UI.
Sending limits return a visible 429 response equally for new and existing emails.

**2026-09-19 — Name collection and code entry (plan 03).** After email
verification, accounts without a name must supply one before continuing;
OAuth names are retained. Six visual code boxes support continuous typing,
paste and autofill, while the email field stays left-aligned. The sign-in
copy is shortened. This replaces the email-as-account-label decision.

**2026-09-19 — Passwordless email sign-in (plan 03).** Email and a six-digit
code replace passwords and separate signup. The email also offers a confirmed,
single-use link sharing the code. Ten-minute codes, three guesses, persistent
send limits and free-tier mail budgets; rolling 90-day web sessions, ten-minute
freshness for deletion, persistent device links. Both app entry points use
`/account` with the device approval return path. See the decision by title in
plan 03.

Every question the twelve launch plans could not answer, numbered once across
the whole set. Questions that two or more plans ask in different words are
merged, and the merge names the plans that share them. Each entry gives the
question, why it matters, the recommended default, what changes if it is decided
otherwise, and the slice it blocks.

**168 questions, and none of them is open.** Q01 to Q102 were put to Simon on
2026-09-05, and Q103 to Q131 on 2026-09-06. Every one of them carries its answer
on a **Decided** line, or — where a later answer removed the question's subject
— a **Superseded** or **Moot** line naming the question that replaced it. Q132
is Simon's own decision after the approval; Q133 to Q168 are the gaps the
completeness audit found in the plans afterwards, each closed by the owning plan's
own best recommendation and never put to him. The
last two he was asked, Q130 and Q131, were raised by the pass that folded Q127 to
Q129 into the plans: the Tauri answer put the consent dialog in a shell that a client-only
machine does not run, and it handed the Hearthscale Server download to a bundler
whose installer panels are not ours. Both were answered on 2026-09-06, and the
plan was approved with them. Build phases are the ones in
[`README.md`](README.md).

---

## Approved (2026-09-06)

Every question in this file is answered. Q01 to Q168 each carry a **Decided**
line, and Simon approved the launch plan on 2026-09-06 in the same message that
answered the last two: _"Approved. Hold off on coding, I want to make sure this
is the full plan first, no more questions."_ Nothing in `docs/launch/` waits on
him, and no plan's "Open questions for Simon" section holds a question. The two
slices tagged `[needs Simon]` are 12-1 and 13-14 (added 2026-09-19), his own
design passes rather than unanswered questions.

A gap found in a plan after that approval is not put to him. It is closed by the
plan's own best recommendation, written into that plan as a dated decision, and
recorded below.

## Decided by Simon after approval (2026-09-06)

### Q132. The Server window ships inside the combined install, and the title bar opens it _(01, 03, 05, 08, 09, 10)_

**Why it mattered.** Q130 made an ungranted peer's knock a durable question on
`hearthd`'s local plane and left the surface that answers it to whichever program
the machine had — the Server shell's popup where the Hearthscale Server download
was installed, a new approval card in the desktop client where it was not, and a
command on a headless box. That is three surfaces for one question, and it also
left the client spawning and supervising `hearthd` itself while the Server
download supervised its own.

**Decided by Simon, 2026-09-06.** In his words: _"the desktop client should ship
with the same server window on the combined client! It should be an option to
open that window from the top bar, next to the help icon, should be the CPU icon
which then opens a separate app which is just the server. So basically it just
tacks onto the desktop client. It's the same as the server only installs but can
be opened from the desktop client if both are installed on the same machine."_
And on the headless case: _"on headless boxes I guess it shows in the terminal
and the user can approve in the terminal UI or with a command."_

What that settles:

- **One Server program in every install.** The Tauri Server app — the dashboard
  window, the tray, the knock popup and `hearthd` under it — ships inside the
  combined install exactly as it ships alone. The desktop client never spawns
  `hearthd`; at launch it starts the Server executable hidden, with `--no-tray`,
  and the combined install's updater carries both.
- **The title bar's CPU mark.** A fourth utility button, left of Help, launches
  that executable with `--show`; Tauri's single-instance plugin forwards the
  argument to the running copy, which shows and focuses its window.
- **One tray in the combined install, the client's.** Its Quit stops the client,
  the platform, the Server app and the engine, in plan 10's drain order. The
  Server app draws its own tray only when it runs alone.
- **One approval surface.** Every install that carries an engine carries the
  Server window, so the incoming-connection question is always that app's popup.
  The approval card in the desktop client is **dropped**. On a headless box —
  still deferred — the pending knock prints in `hearthd`'s terminal output and is
  answered there: an interactive prompt where a TTY is attached, otherwise
  `hearthd grant <endpointId>`.

**Where it is carried.** Plan 01 D12 ("One Server program, in every install"),
D7's two surfaces and D15; plan 03 E4; plan 05 ("The engine knock is not this
plan's card", and its slice 10 deleted); plan 08 decision 20 and its new slice 9;
plan 09's `server` role; plan 10's supervision, tray, artefact table and
approval-surface sections. README loses 05-10 and gains 08-9.

## Answered by recommendation after approval (2026-09-06)

Each entry names a gap a plan found in itself after the approval of 2026-09-06,
the recommendation that closed it, and the plan and slice that now carry it —
never a question waiting on an answer.

### Q133. Which role, glyph and size the title bar's Server mark takes _(08, 09, 10, 01)_

**Why it mattered.** Q132 names the CPU icon and leaves the role name and the
optical size to the reviser, and two plans were separately about to add a mark
for the same button.

**Decided 2026-09-06.** One role, `server`, drawn from Remix `cpu-line` — the
glyph `LaptopGlyph` already uses at `packages/ui/src/shell-icons.tsx:133` — at
18.5 px between Help 20 and Profile 18.5. Plan 09 slice 2 lands the role, plan 08
slice 9 draws the button, plan 10 owns the launch-and-forward, and plan 01 slice
7 draws the same mark and adds none. A drop-in icon set that replaced `laptop`
would otherwise replace the title bar's mark too, which is why it is its own
role.

### Q134. What `CatalogModel.location` may say _(01, 02)_

**Why it mattered.** Plan 01 gave the field four values and plan 02 gave the
merged card three under the same name, and `hearthd` can produce only one of
plan 01's four.

**Decided 2026-09-06.** `hearthd` serves device rows and nothing else, so the
field states `device` and exists so the merged document reads the same shape. The
merged catalogue's location is plan 02's `ModelCard.location` — `local`, `lan` or
`cloud`, derived from the resolved host — and plan 01 defines no second
vocabulary. Plan 02 deletes `CatalogModel.location` and `CatalogModel.provider`
in its slice 1, with the merge that made them necessary.

### Q135. One id scheme across the contract, the log and the UI _(01, 02)_

**Why it mattered.** Plan 01 spelled an external runtime `ollama:<model>` and a
cloud upstream `cloud:<provider>/<model>`; plan 02 owns the scheme and spells
every id `<providerId>/<modelId>`. A colon before the first slash makes the split
ambiguous.

**Decided 2026-09-06.** `<providerId>/<modelId>`, the provider id one path
segment: `hearthd`, `hearthd-<endpointId8>`, `ollama`, `lmstudio`, one per
configured provider. There is no `cloud:` prefix, and plan 02's slice 1 deletes
the synthesis that made one.

### Q136. Where a cloud upstream is configured _(01, 02)_

**Why it mattered.** Plan 01 slice 12 kept `cloud_chat` proxying inside
`hearthd`, added `providers.json` under the inference data root and served four
`/local/providers*` routes — in phase 11, eight phases after plan 02's slice 1
deletes exactly those things. That is the compatibility resurrection rule 3
forbids.

**Decided 2026-09-06.** Cloud upstreams are not `hearthd`'s. `ProviderDecl`,
`cloud_chat` and `POST /control/provider/key` are deleted by plan 02's registry
slice; the upstream record and its key live in `hearthp`'s
`<data>/providers.json` and the OS keychain; `hearthd` holds no cloud row,
proxies no cloud turn and serves no `/local/providers*` route. Plan 01 slice 12
keeps only its app-manifest half.

### Q137. Where the `bundle` engine root resolves before packaging exists _(01, 10)_

**Why it mattered.** Plan 01 slice 1 is phase 2 and verifies that the Runtime
page shows which root each engine lives in; the first slice that packages
anything is phase 7, so in a source checkout `resourcesPath` resolves to nothing.

**Decided 2026-09-06.** `paths.rs` resolves the `bundle` root from the running
executable's own directory — `<exe dir>/resources/inference/engines` — which is
where a `cargo build` leaves it and where plan 10 places it inside the app bundle
unchanged. One rule finds the engines in a source checkout and in an installed
tree; `engines.json` records `root: "bundle" | "data"` and no third value.

### Q138. Which file parts a model may declare _(01)_

**Why it mattered.** `part: weights | projector | shard | vae` admitted a value
no curated row and no extension rule produces.

**Decided 2026-09-06.** `part: weights | projector | shard`. A new part kind
arrives with the first model that has one, in the same change as that model's
row.

### Q139. One list of `settings.json`'s keys _(01)_

**Why it mattered.** Three lists of the same file disagreed:
`imageUnderstanding` had no reader anywhere, `renderGateSeconds` reached no route
and no slice, and `visionModel` was called a setting that nothing could write.

**Decided 2026-09-06.** One list, in the tree, on `GET|PATCH /local/settings` and
in the slices: keepAlive, maxLoaded, port, engine selection, autostart, JIT,
`renderGateSeconds` (slice 4) and `visionModel` (slice 9, with the one control on
the dashboard's My models page). `imageUnderstanding` is deleted.

### Q140. Who presses `POST /local/models/estimate` _(01)_

**Why it mattered.** The route was built in slice 2 and no surface called it,
which is the stub the plan's own rule refuses.

**Decided 2026-09-06.** The Defaults gear calls it as the five load fields change
and prints one line — `fits`, the device bytes and the total, labelled an
estimate and never a promise — so a context length that cannot fit is seen before
the load rather than after it. Slice 6 builds it and verifies it.

### Q141. How a download reports its progress _(01)_

**Why it mattered.** `GET /control/events` carried both `download/progress` and
`model/residency`, and the same plan's D13 states that progress has one channel.

**Decided 2026-09-06.** There is no separate download frame. A download is a
state of a catalogue row, so `model/residency` carries it with `receivedBytes`
and `totalBytes`, and a pull started from the client and one started from the
dashboard report through the same frame.

### Q142. How `CatalogModel.role` maps onto a card kind _(01, 02)_

**Why it mattered.** The mapping read "everything else is `chat`", which turned
the vision helper into a chat card an app could name, and it named an `image`
role plan 01 did not state — so `create_image` resolved to nothing on every
machine.

**Decided 2026-09-06.** A closed set. `chat` and `utility` give `kind: 'chat'`;
`image` gives `kind: 'image'`, and plan 01's image row carries `role: "image"`;
`vision` gives no card at all, because the vision model is the core's
described-image helper; `embedding` has no `hearthd` producer until the first
memory work, so an embedding card comes only from a runtime the user brought. A
role outside that set breaks loudly.

### Q143. How a paired computer becomes a provider record _(02, 03)_

**Why it mattered.** Plan 03 sent `POST /provider { kind: 'hearthd-remote', … }`
and plan 02's union has no such kind.

**Decided 2026-09-06.** A computer the user paired is a `hearthd` record carrying
`remote: { endpointId, name }`. There is no `hearthd-remote` kind: a paired
engine and this machine's engine speak the same wire and differ only in whether
`remote` is set, and a sixth kind would be a second code path for one adapter.

### Q144. Which rows may be candidates on an enable card _(02, 07, 08)_

**Why it mattered.** Plan 02 pushed an id test onto the surfaces — draw a
Download only where the id starts `hearthd/` — while plans 07 and 08 state that
the offer list is data and draw a button on every row the answer carries.

**Decided 2026-09-06.** The filter belongs to the producer. `candidates` carries
only rows this device's engine can pull — a curated `hearthd/` row in
`state: 'absent'`. A row behind a paired engine is another machine's disk and a
row from a runtime the user brought is another program's library, so neither is a
candidate at all. The surfaces test nothing about an id.

### Q145. Whether a paired computer can be re-pointed _(02)_

**Why it mattered.** `PATCH /provider/:id` accepted `remote`, and no surface
calls it.

**Decided 2026-09-06.** `remote` is not on the PATCH body. An endpoint id is the
record's identity — it is what `hearthd-<endpointId8>` is derived from and what
every stored session model names — so a computer is detached and added again
rather than re-pointed, which is what the Providers page draws.

### Q146. What happens to the fields the merge made dead _(01, 02)_

**Why it mattered.** After the merge moved into `hearthp`,
`CatalogModel.location` and `CatalogModel.provider` had no reader, and no plan's
delete table named them.

**Decided 2026-09-06.** Both are deleted in plan 02's slice 1, in the same commit
that stops merging anything into `hearthd`'s document. A row is a fact about a
model; where it runs and who serves it are facts about the record.

### Q147. Who deletes `SurfaceStore.noteAddresses` _(03)_

**Why it mattered.** Plan 03 named it dead code with no caller anywhere in the
tree and handed it to "whoever touches that file next", which is nobody.

**Decided 2026-09-06.** Plan 03 slice 6 deletes it, in the slice that already
edits the remote-surface path it was written for.

### Q148. When `AppToolDecl.icon` lands _(04)_

**Why it mattered.** The field was added in 04-1 with no declarer anywhere in the
product until 04-8, which is the stub principle 2 forbids — and the neighbouring
`minParams` already carries the opposite rule.

**Decided 2026-09-06.** `AppToolDecl.icon` lands in slice 8, with Ash's
`delegate`, its only declarer, checked at install against the 20 chat role names
plan 09 slice 2 published.

### Q149. Which level answers a cross-app spawn _(04, 05)_

**Why it mattered.** Plan 05's table silenced `sessions.spawn` at Auto and Skip
all, while the same plan's floor rule says no level answers an ask raised outside
a session — and the spawn is raised from an app RPC handler with no `sessionId`.

**Decided 2026-09-06.** `sessions.spawn` is on the floor. It asks once per app
and target at every level and mints the grant; the row in the Permissions page's
**Other** list is what plan 05 owns, and the card and the grant are the delegate
work's.

### Q150. What the shipped ask kinds are, and what a click means _(05, 06)_

**Why it mattered.** Plan 06 waited on a "closed shipped set" plan 05 never
wrote, and on a user-click rule plan 05 stated for one list only.

**Decided 2026-09-06.** `AskKind` stays an open string, because an app declares
its own; the kinds a shipped build raises are named in plan 05 — `tool`,
`sandbox.violation`, `origin.read`, `connector.use`, `connector.tools`,
`connector.login`, `schedule`, `root`, `app.dev` and the app-declared
`app:<id>/<kind>` — and plan 06 adds `terminal` to that list and to the
session-less asks no level answers. A card a user's own click raised is never
auto-answered, at any level.

### Q151. The cap on open asks per session _(05)_

**Why it mattered.** The clause named no number, so an agent could not build the
slice without inventing one, and the archived canon it came from carries none
either.

**Decided 2026-09-06.** The cap is deleted. The agent loop gates one call at a
time and an unattended ask now fails at once, so a cap could only drop a card a
person is looking at.

### Q152. What mark a contributed panel's launcher row draws _(06)_

**Why it mattered.** The plan deleted the `DocGlyph` stand-in and fell back to
"the panel's kind mark", and `kind` is `'own' | 'markdown'` — neither has a mark.

**Decided 2026-09-06.** `contributes.panels[].icon` is a path inside the app's
own folder, served by the `assets/**` arm of `GET /app/:id/ui/*`; where the
manifest names none, the row draws the app's own `AppManifest.icon`. No new
interface role is spent on a panel kind.

### Q153. What happens if `node-pty` cannot load in both runtimes _(06)_

**Why it mattered.** The stated second outcome shipped the terminal under
`hearthp` and not under the client, which is the per-host degradation the same
plan refuses for the fence, and it tagged one slice both shipped and blocked.

**Decided 2026-09-06.** The terminal then ships in **no** host until the
prebuilds load from one install: slice 6 becomes blocked, slice 7 and the
terminal halves of slice 8 go with it, and Ash's manifest declares
`corePanels: ["browser", "files", "diff"]`. The diff half is unaffected.

### Q154. The declared fields no surface reads _(06)_

**Why it mattered.** `GET /vcs/repo`'s `upstream` and `dirty`, `GET /vcs/refs`'s
`remotes`, `GET /vcs/diff`'s `base` and `head`, `TerminalSnapshot.pid` and
`PanelTab.term.shell` had no reader, and the last contradicted the plan's own
durability rule three lines below it.

**Decided 2026-09-06.** All six are deleted. Each is the field a later slice adds
with the surface that draws it, which is the rule the plan already applies to the
terminal list route it refuses to build.

### Q155. What the compiled registry document carries _(07)_

**Why it mattered.** `schema`, `generated` and `source.visibility` had no reader:
the client replaces its cache wholesale, shows its own `fetchedAt`, and prints
"source not public" from the absence of `repo`.

**Decided 2026-09-06.** The compiled file carries the entries and nothing else. A
format version would be a compatibility field with no reader; the crawler's audit
trail stays in `status.json` and in the Action's commit history.

### Q156. When the publishing page is written _(07, 11)_

**Why it mattered.** 07-13 was tagged `[agent]` in phase 8, and every artefact it
writes — the repository README, the policies, the removed list, the de-listing —
lives in the `hearthscale/registry` repository slice 8 is blocked on.

**Decided 2026-09-06.** 07-13 is blocked on the `hearthscale/registry` repository
of slice 8 and moves to phase 12, after 07-8. Its landing-page half is handed to
plan 11 slice 9 as the publishing half of `apps/landing/docs/marketplace.md`.

### Q157. Whether a nav group header's mark is optional _(08)_

**Why it mattered.** The prop was optional and every one of the three call sites
passes one.

**Decided 2026-09-06.** `NavHeader`'s `icon` is required. A header with no mark
is a state the nav does not have.

### Q158. The blur token nothing reached, and the sites that stay computed _(09)_

**Why it mattered.** The tooltip's `blur(1px)` veil mapped to no token, so a
theme that turned the glass off left one blurred surface; and four radius sites
and two type sites are computed rather than written, with no stated rule.

**Decided 2026-09-06.** A fifth material token, `--blur-tip`, covers the veil, so
the vocabulary is 42 new properties and 114 in all. The two prompt-bubble tails
and `ConnectorMark`'s corner join the reconciliations; `Appearance.tsx`'s preview
pill and `ConnectorMark`'s glyph size stay computed, because a tile draws a
picture of a control and a mark's size is derived from its own box.

### Q159. Where the theme format is documented _(09, 11)_

**Why it mattered.** Plan 09 invents a format a person authors and asked plan 11
for a page plan 11 does not carry.

**Decided 2026-09-06.** `/docs/themes/`, in the Extending section — the folder
shape, the 42 tokens, the four cascade layers, the `hs-*` class API and the
lint — written when 11-9 lands, from the "The theme API" section plan 09 slice 8
writes into `packages/ui/README.md`. A format a person authors gets a page of its
own rather than a paragraph inside the appearance page.

### Q160. How far an app may author the transcript's marks _(04, 09)_

**Why it mattered.** Q102 ends "chat icons may even be authored by the app it is
running it if wanted by that app", and both plans build the naming half only.

**Decided 2026-09-06, narrowing Q102.** An app authors the transcript's marks by
**naming** a role from the published closed list, never by shipping a drawing,
because app-authored markup must never enter the document that holds the platform
token. The drawing half is deferred with that as its trigger.

### Q161. The release checklist _(10)_

**Why it mattered.** Three passages invoked "the release checklist written into
this plan", and no such list existed, so a slice's change list read "write the
missing part of the plan".

**Decided 2026-09-06.** The checklist is written into plan 10's release-pipeline
section as six numbered steps — the version stamp, `--publish never`,
`publisherName`, the enumeration of every signed binary, the installed-artefact
rule and the one-release upload — and slice 8 runs it for the first time.

### Q162. `UpdateState.context` _(10)_

**Why it mattered.** Two reducers wrote it and nothing read it.

**Decided 2026-09-06.** The field is deleted. The renderer derives its one
available action from `status`, and the human error text is `message`.

### Q163. Where the engine binaries come from at build time _(01, 10)_

**Why it mattered.** Plan 01 assigns plan 10 the mirroring of the upstream
llama.cpp and `sd-cli` assets so a first run never depends on GitHub, and plan
10's staging script described a copy of files nothing produced.

**Decided 2026-09-06.** `tools/release/stage-inference.mjs` fetches each pinned
asset for the leg's platform and accelerator, checks its `sha256` against the
pin, unpacks it into `resources/inference/engines/…`, and skips the fetch when
the directory already carries that build. A hash that does not match fails the
build.

### Q164. Where the Hearthscale Server download is documented _(10, 11)_

**Why it mattered.** Plan 10 ships a second download and README's phase 12
promises pages that claim two downloads; plan 11's page set described one.

**Decided 2026-09-06.** `/docs/server/`, in the Extending section — what a
machine lends, the second download and its two-step install, the dashboard
window, opening it from the client, and how a new version is installed — waiting
on plan 10 slice 13 and plan 01 slice 7.

### Q165. What the documentation pages load _(11)_

**Why it mattered.** Every page was told to copy `index.html`'s Google Fonts
links, on a site that promises no telemetry and pages built to ship no script.

**Decided 2026-09-06.** The head carries no font link. The four JetBrains Mono
faces are vendored and declared by `@font-face` in `packages/ui/src/theme.css`,
which the landing already imports, so the typeface arrives on a stylesheet the
manifest links and an offline copy keeps its face.

### Q166. `DOCS_ROOT` _(11)_

**Why it mattered.** It was an exported constant with no importer: the build
script reads the JSON map, and the client calls the two functions.

**Decided 2026-09-06.** The root is module-private. Every URL the client can
produce comes out of `docsUrl` and `helpUrl`, and a second way to build one is a
second place a URL can be wrong.

### Q167. What the bootstrapper hands the client _(12)_

**Why it mattered.** The plan gave the launched client "a single argument, a hint
for the window it opens", and no slice built a reader for it.

**Decided 2026-09-06.** The bootstrapper starts the installed client with no
arguments. The client opens the flow because its own "first run seen" fact is
unset, and it opens at the first step whose live state is not yet true.

### Q168. Who adds an icon role when two plans draw the same mark _(01, 05, 06, 07, 08, 09)_

**Why it mattered.** Plan 05 slice 9 and plan 09 slice 2 both added the three
`level-*` roles, and plan 01 slice 7 and plan 09 both wanted the Server mark; the
shipped drop-in count was short of the marks other plans name in their own
slices.

**Decided 2026-09-06.** A role is added once, by the slice the design system
names — plan 09 slice 2 for the sixteen it lands, including `server` and the
three `level-*` marks — and a plan that needs a mark of its own names it in its
own slice, as 07-7 does with `download-fill` and 06-1 with `branch`. Every other
slice draws a role and re-runs no script. Plan 09 keeps the count, and the
shipped drop-in list is **81** — the 60 the archived desktop document names, plan
09's sixteen, 04-7's three, 07-7's `download-fill` and 06-1's `branch`.

---

## Answered on 2026-09-06

The twenty-nine questions the revision passes raised — Q103 to Q121 from the
first, Q122 to Q126 from the second, Q127 to Q129 from the third, and Q130 and
Q131 from the fourth — each with the answer that settled it. They stay here
rather than moving into the per-plan sections below, because every one of them
was asked by more than one plan or by the plan set as a whole.

### Q103. Which Mac and which Linux machine is everything verified on, and is the Apple membership current? _(01, 05, 09, 10, and read by 06 and 11)_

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
freedesktop icon set and the engine loading on real hardware — 10-12, 09-14 and
01-14, all in phase 12.

**Otherwise.** A platform with no machine to verify on ships unverified, which
this project does not do — so it does not ship, and the download page, the FAQ
and `/docs/install/` claim two platforms rather than three after every plan has
been written against three.

**Blocks.** 05-5 (phase 4, the Mac alone), 09-14, 01-14, 10-10, 10-11 and 10-12
(phase 12), and the two non-Windows rows of 01-13's tier check.

**Decided 2026-09-06.** macOS and Linux are built now, from Windows, and Simon
verifies them on his own machines afterwards. Simon: _"I'll do the checks for Mac
later, you won't be able to test them that's fine for now. Linux do as best as
you can on windows and I'll test it later too, try as best as you can even if
you can't test live, we'll fix it later"_. Every slice for the two platforms is
therefore `[agent]`, and each Verified paragraph is split in two: what is checked
here — WSL2, a Hyper-V Ubuntu 24.04 guest, a GitHub Actions macOS runner — and
what Simon checks on the real machine later. No slice waits on a Mac or on a
Linux desktop, and the blocked table loses both machine rows. The one half that
still waits on the outside world is macOS signing and notarisation, which needs
the Apple Developer ID.

### Q104. Confirm that no voice capability ships at launch. _(01, and read by 04 and 08)_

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

**Decided 2026-09-06.** The recommended answer. Simon: _"default skip voice input
for now"_. No voice ships: no microphone button, no dictation key and no
transcription route, so the composer's action row is drawn once.

### Q105. Is the production database migrated in place, or replaced, at the first deploy from the merged tree? _(03 and 10)_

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

**Blocks.** 10-9's live cutover and 03-7, and through them every documentation
URL a client ships.

**Decided 2026-09-06.** Neither branch as it was written: the Hearthscale tables
are replaced and nothing else is touched. Simon: _"replace the old tables but
make sure you only replace these specific tables since this DB is also used for
my personal website on other tables! They shouldn't be impacted obviously"_. The
PlanetScale database is kept and `DATABASE_URL` is unchanged. Every Hearthscale
table is already schema-qualified into the Postgres schema `hearthscale`
(`packages/db/src/schema.ts:13`), so the cutover is one statement run by hand —
`DROP SCHEMA "hearthscale" CASCADE;` — before the merged tree starts for the
first time, with the schema dumped first and the drop rehearsed against a
restored copy. Plan 03's section B2a owns the object list and the reason it
cannot be a migration file; plan 10's cutover runs it. The price is stated
rather than softened: every pre-greenfield account signs in again, and the
waitlist rows come back only from the dump.

### Q106. Which GitHub account owns Ash's repository? _(04, read by 07)_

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

**Decided 2026-09-06.** The recommended answer. Ash's repository, and the
repository of every plugin Ash publishes, belongs to the same account that owns
the registry repository and the releases repository, so one identity carries the
product's whole public GitHub surface and the "Published by" line on the
product's own app is a crawled fact.

### Q107. What does a first run with no network show? _(04, 07 and 12)_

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

**Decided 2026-09-06.** The recommended answer. Simon: _"default, this isn't
really an issue since users will likely have an internet connection since they
just downloaded the installer, but yes it just doesn't show anything and points
to the fact they don't have an internet connection to download anything and
that's needed obviously"_. The Marketplace lists the seeded entries and Install
refuses with one line — "Hearthscale needs a connection to install this" — the
onboarding step says the same and offers Try again, and the product opens with
no app installed, which every settings page reads correctly. No copy of any app
hides in the installer.

### Q108. Which shield mark stands for Auto and Skip all, and do the picker's words read Manual / Auto / Skip all? _(05, read by 09)_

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

**Decided 2026-09-06.** Two different shield glyphs, not one glyph in two
colours. Simon: _"let's use shield-check-fill for auto and just shield-line for
the skip all mode, with the line colored, the empty shield shows it's not
stopping anything"_. Manual is `hand` in the dim ink, Auto is `shield-check-fill`
in the text ink, and Skip all is `shield-line` in the accent — an empty shield,
because it stops nothing — with the words exactly Manual, Auto and Skip all. The
levels therefore read without colour. It is **three** icon roles rather than two
— `level-manual`, `level-auto` and `level-skip` — because a drop-in icon set
replaces marks by role, and one shield role could not tell Auto from Skip all.

### Q109. Does the GitHub pull-request plugin ship inside the client, or from the marketplace like Ash? _(06, read by 04 and 07)_

**Why it matters.** Ash is no longer bundled, so "first-party means bundled"
stopped being the rule. When this was asked, plans 04, 07 and 12 said one thing —
`installBundledApps` installs the browser and the `schedules` plugin — while plan
06 still shipped `bundled/github`, found and not enabled. That was the one entry
left undecided, and the answers did not say which side of the line a first-party
plugin falls on. Plans 04, 06, 07 and 12 now say one thing
(`06-coding-and-workspace-surfaces.md:59-60`).

**Recommended.** Keep it inside the client, and add it to the list. It is the
client's answer to "pull requests in the sidebar", it discloses to a third party
so it stays disabled until the user enables it either way, and bundling keeps
plan 06 independent of the registry being live.

**Otherwise.** `bundled/github` becomes a registry entry beside Ash, plan 07
seeds a third row, and the three slices that built the pull-request plugin and
its connector (slices Q126 removed) wait on the marketplace working on the
machine under test.

**Blocks.** Nothing outright — it moves one folder and adds one registry row —
but it settles `installBundledApps` before 07-3 seeds the catalogue in phase 8.

**Decided 2026-09-06.** From the marketplace, and not that plugin alone. Simon:
_"should ship from the marketplace, ideally all of these plugins that ash is
using should just come with ash, so ash publishes them all. When ash is
installed it can be added to other apps, but also maybe as standalone plugins so
ash doesn't need to be installed? Not actually sure, what's the advantage of
having it in core?"_. Every plugin of Ash's own is published by Ash's account as
its own registry entry from its own repository, because the publish signal is a
release tagged with the manifest's `version` and two products in one repository
would collide on tags. **Q126 leaves Ash one plugin**: the pull-request plugin is
removed from the launch, so the artifacts plugin is the whole of what Ash
publishes.
Ash's manifest `recommends` them, so installing Ash offers them in the same
step; each installs on its own and attaches to any app. `installBundledApps`
keeps `bundled/browser` and the `schedules` plugin, and nothing else may join
them: being first-party is not a reason to be bundled, being part of the
platform is.

**The advantage of the client folder, since it was asked.** A bundled folder
works before any registry exists, cannot be de-listed, and needs no network on a
first run. The costs are why it loses here: it can only be updated by shipping a
whole client release, every user carries it whether they want it or not, it
needs a reserved id the marketplace can never issue, and it makes "first-party
means bundled" a second distribution path beside the one every other author
uses. Only the browser and `schedules` earn it, because the platform depends on
them before a catalogue can exist. No plugin competes with the seeded GitHub MCP
connector for the id `github`, because Q126 leaves no second GitHub entry.

### Q110. Does a settings nav group header carry a mark? _(08)_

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

**Decided 2026-09-06.** The recommended answer. All four nav group headers carry
a 14 px mark in the header's own ink before their words: General `general`,
Integrations `puzzle-fill` under a new `integrations` role, Apps `app`, Plugins
`plugin`. It costs one optional prop on `NavHeader` and one new role, and 08-6
no longer waits on anything.

### Q111. Does an installed app draw its own icon? _(08, and it gates 04-1 in phase 1)_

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

**Decided 2026-09-06.** The recommended answer. Simon: _"default yes each app or
plugin should be able to bring its own svg or I guess png icon which is drawn
everywhere it's used automatically"_. An app or plugin ships `icon.svg` or
`icon.png` and names it in `AppManifest.icon`
(`packages/contract/src/app.ts:139`); the client draws it in the nav row, the
settings header plate, the grant list, the marketplace card and the enable card,
and the `app` or `plugin` role mark stands only where a manifest names none. The
fixed-name allow-list of `GET /app/:id/ui/*`
(`packages/platform/src/server.ts:1128`) gains `icon.png` beside `icon.svg`, and
`hearthscale pack` carries whichever the folder holds. The file is fetched with
the bearer token, held as a data URL and drawn as an `<img>`, never inlined, so
no app-authored SVG source reaches the document that holds the token. 04-1
therefore keeps the field and deletes `contributes.toolViews` and
`contributes.commands` only.

### Q112. Does the shell get a visible keyboard focus ring? _(09)_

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

**Decided 2026-09-06.** The recommended answer. One `--focus` token,
`0 0 0 2px var(--accent)`, and one base `:focus-visible` rule over the shell's
buttons, rows and inputs, added in 09-4. The shell's vocabulary becomes 41 new
properties and 113 in all, and a theme restyles the ring like any other token.

### Q113. Is the bundled port called Cupertino, and does its tile credit its author? _(09)_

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

**Decided 2026-09-06.** The recommended answer. The folder id is `cupertino`, the
display name is Cupertino, and the tile credits its author.

### Q114. Does Hearthscale Server ship as its own download at launch? _(10)_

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

**Blocks.** 10-13 (phase 12).

**Decided 2026-09-06.** The recommended answer. Simon: _"default, yes the
Hearthscale server can ship standalone with its own electron app and tray icon
and hearthd"_. Hearthscale Server is its own download on all three platforms,
carrying `hearthd`, the dashboard and the engine set with no client, its own
tray and its own uninstall entry, built and signed in the same run as the
client. 10-13 is `[agent]`.

**What is settled here is the download, not the toolkit.** The shell half was
put to Simon separately as **Q127** and answered the same day: the window and
the tray stay the Tauri 2 shell at `apps/inference/shell`. It is one dashboard
renderer with two hosts — a window of the installed client in the client
download, and that Tauri shell in Hearthscale Server — and the client download
is the only place an Electron runtime is installed.

### Q115. What does the marketing page say at launch, and does the Pricing section survive? _(11)_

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

**Decided 2026-09-06.** The marketing page is out of scope. Simon: _"let's ignore
the marketing page for now, I'll do it after we've build everything, the current
one will be completely replaced in design and content"_. No plan writes marketing
copy and no plan touches the marketing surface of `apps/landing/src/App.tsx`.
What the origin owes the launch is two things: the documentation tree, which
plan 11 builds, and a download URL that resolves to a real asset, which plan 10
builds. 11-13 leaves the build order and sits in Deferred with the trigger "the
build is done and Simon redesigns the site, in design and in content".

### Q116. Does a documentation page draw a "Copy Markdown" button? _(11)_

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

**Decided 2026-09-06.** The recommended answer, and the page's shape with it.
Simon: _"default but look at the LMStudio docs website please, I want the same
basically if it's a download or not but the same site structure"_. No Copy
button: the Markdown link in the article header and the `rel="alternate"` line
in the head deliver the whole stated purpose, and a documentation page ships no
script of any kind. The rest of `lmstudio.ai/docs`'s shape is copied — the band,
the left column of sections and pages, the article column, the on-this-page
column, prev/next and the footer — with two differences the zero-JavaScript rule
forces: no scroll-spy, and the two navigation columns stack rather than hide
behind a drawer. Front matter gains a `section` key naming one of Start here,
Everyday use, Extending, and Settings and privacy, and `llms.txt` emits one H2
per section.

### Q117. Is the installer literally one surface with onboarding, or does it hand over? _(12, read by 10)_

**Why it matters.** Simon wants the installer and onboarding combined. When this
was asked, plan 10 made the installer NSIS chrome with no pages of its own, and
`PLATFORM.md` §2 rule 13 struck the installer from the surfaces that render
`packages/ui`. Only one reading of "combined" kept both true.

**Recommended.** Hand-over. The installer shows no page of its own, its last
action launches the client, and the client's first window is the flow — one
continuous experience with one rendering surface.

**Otherwise.** The installer becomes a `packages/ui` consumer, which reverses
plan 10's packaging decision and §2 rule 13, and puts a second renderer in front
of every user before the product has started.

**Blocks.** 12-1, and 10-4's install and uninstall copy.

**Decided 2026-09-06.** Neither branch: one surface, and the installer is ours.
Simon: _"ohh I want to combine them, I want a fully custom installer too, which
fits our design, so not just an NSIS installer default but a fully styled
installer than while downloading walks through onboarding, I'll design this when
we get to it"_. On Windows a small signed program of ours opens our own window
about a second after the double click, reads `latest.yml`, downloads the package
while the first onboarding steps are answered, checks its `sha512`, runs the
package silently, starts the installed client and holds its window until the
client's first window is up. It is one step list with two hosts and no copy that
branches on the host. This reverses plan 10's decision that the installer is
NSIS chrome with no pages of its own, and it restores `PLATFORM.md` §2 rule 13's
installer as a `packages/ui` consumer and §3.5's payload streamed with our own
progress UI. The two questions the answer created — Q122, which technology draws
the installer, and Q123, whether macOS and Linux get one too — are both answered
on 2026-09-06: a signed Tauri bootstrapper on Windows, and the platform
convention on the other two with the client drawing the same flow.

### Q118. Can the onboarding flow be re-opened, and from where? _(12, read by 08)_

**Why it matters.** Raycast keeps a Show Onboarding command for the user who
skipped a step, and the account step is explicitly skippable, so somebody will
want it back. Plan 12's constraint that every step reads live state makes it
nearly free: a re-opened flow shows completed steps as done.

**Recommended.** Yes — one row on the General settings page that re-opens the
flow.

**Otherwise.** The flow runs once per data root, and a user who skipped the
account step finds it again only by pressing the profile mark.

**Blocks.** 12-2, and one row on plan 08's General page.

**Decided 2026-09-06.** The recommended answer. One row on the General settings
page re-opens the flow — a title, a second line naming what the flow covers, and
a `Re-open` button — written by plan 12 in the commit that builds the flow, so no
row lands ahead of the destination it opens.

### Q119. Does onboarding mention the permission level, and may it set one? _(12, read by 05)_

**Why it matters.** Q41 puts a fresh install at Manual, and plan 05 leaves it to
onboarding whether a first run mentions the level at all. The sandbox step and
the level answer the same user question — what runs without asking — so they
either sit together or the first run says nothing about either.

**Recommended.** Mention it in one sentence beside the sandbox step, and set
nothing. The level is met properly in the composer, where the work is.

**Otherwise.** The flow hands out Auto before the user has seen a single card,
which is the argument Q41 already declined.

**Blocks.** 12-1's step list, and the copy of plan 05's sandbox row.

**Decided 2026-09-06.** The recommended answer. The flow names the permission
level in one sentence beside its sandbox step and sets nothing; a fresh install
reaches its first conversation at Manual and meets the level in the composer,
where the work is.

### Q120. Does the Ash step end on the enable card, or does the install stand as consent? _(12, read by 04)_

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

**Decided 2026-09-06.** The recommended answer. The Ash step ends on the enable
card, drawn inside the flow exactly as it is drawn outside it, and
`packages/platform/src/boot.ts:281-288` — the block that enables the chat app on
the ground that installing the product is the consent — is deleted with it.

### Q121. Are `PLATFORM.md` and `DESKTOP.md` deleted or archived once the launch plan is approved? _(cross-plan; every plan carries a supersedes list)_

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

**Decided 2026-09-06.** The recommended answer. On the day the launch plan is
approved, `PLATFORM.md` and `DESKTOP.md` move under `docs/archive/`, the canon
rule in `AGENTS.md` (`:22`, `:214-216`) and `CLAUDE.md` (`:60-64`) points at
`docs/launch/`, and `SOMEDAY.md` stays live because the plans still fire and
amend its entries. Every plan's supersedes list is therefore a record of what
the archived documents say that a reader must not carry forward, not a to-do
list, and no slice edits either document.

### Q122. Which technology draws the custom installer: Tauri, or NSIS with an embedded browser? _(10 and 12)_

**Why it matters.** Q117 makes the Windows installer a signed program of ours
that must open our design about a second after a double click, on a machine
carrying nothing of ours. Two shapes render `packages/ui` as it is written. A
Tauri window is four to eight megabytes and its renderer is built exactly as
`apps/inference/shell/ui` is — that whole surface, React and the design system
included, compiles to 213 KB in this repository today — but Q114 moves the
dashboard off Tauri, so "a toolchain already in the tree" stops being an
argument, and a single-file binary needs `+crt-static` proved on a Windows
machine with no Visual C++ redistributable. NSIS with an embedded browser
control is Firefox's proven shape and one artefact instead of two; it costs
owning an `installer.nsi` of real size and a hand-written bridge, in a plugin
ecosystem far thinner than Mozilla's in-tree one.

**Recommended.** Tauri, decided by the `+crt-static` experiment that opens 10-6:
build the window with the C runtime statically linked, copy the one file to a
Windows machine with no Visual C++ redistributable, and confirm it opens. If it
does, build on it; if it does not, fall to the NSIS-plus-browser shape rather
than to an Electron installer or to stock chrome.

**Otherwise.** The NSIS shape from the start — one artefact and one toolchain,
and a larger script to own. What is not on the table is stock NSIS chrome, which
is the thing the answer to Q117 rejects.

**Blocks.** 10-6, and 12-1's step list, because which steps the installer can
draw at all depends on what draws them.

**Decided 2026-09-06.** The recommended answer. Simon: _"default, but what about
the dashboard moving off tauri? is that the tray icon?"_. The Windows download is
a **signed Tauri bootstrapper** of four to eight megabytes that draws the first
onboarding steps while it fetches the NSIS package and runs it silently, its
renderer built exactly as `apps/inference/shell/ui` is. The `+crt-static`
experiment opens 10-6 and is the one thing that can send the build to the second
choice, which is named and priced: Firefox's shape, an NSIS script hosting a
browser control. **Only one shape is ever built**, so nothing here is a fallback
branch. One consequence is stated rather than left to be discovered:
`apps/installer` is a **third workspace root** — its own Cargo workspace with
`CARGO_TARGET_DIR` outside the repository, and `apps/installer/ui` added to
`pnpm-workspace.yaml:14` as its only pnpm member — so 10-6 amends
`AGENTS.md:147-149`, which says two workspaces today. 10-6 therefore becomes
`[agent]`. Simon's sub-question became Q127, and its answer the same day
**restores the argument this entry's "Why it matters" gives up**: the server
shell stays Tauri, so the bootstrapper is the second user of a toolchain the
release already builds and signs rather than a lone crate, and `apps/installer`
is the tree's second Tauri program rather than its only one.

### Q123. Do macOS and Linux get the custom installer too, or the platform convention? _(10 and 12)_

**Why it matters.** On Windows the installer fills the download window with the
first onboarding steps. macOS has no equivalent window to fill: a downloader
`.app` is a distributed application in its own right — its own Developer ID
signature, its own notarisation, its own stapling — on the platform with the
least verification in the room, and the DMG it would sit inside is fifteen
seconds every Mac user already knows. Linux has no install step at all: an
AppImage is one file that runs.

**Recommended.** The convention on both — DMG drag-to-Applications, AppImage —
with the identical flow drawn by the client on its first run, and the step list
ordered so its first steps read correctly whether the installer or the client
draws them: one step list, two entry points, and no copy that branches per
platform.

**Otherwise.** The macOS signing surface doubles, a second notarised artefact
joins every release, and Linux still gets nothing, because there is nothing
there to decorate.

**Blocks.** Nothing in a build order — 10-10 and 10-12 build the convention
either way. A yes adds a macOS downloader and its notarisation, and it changes
12-1's step list.

**Decided 2026-09-06.** The recommended answer. macOS keeps the DMG's drag to
Applications and Linux keeps the single AppImage, and the client draws the
identical flow on its first run: **one step list, two entry points, and no step
whose copy branches on the host.** On Windows the bootstrapper draws its first
steps while the payload arrives and the client continues at the first step whose
live state is not yet true; on macOS and Linux the client draws the same steps
from the first one. Windows is therefore the only platform with two entry points,
and the installer's exclusive step — where the program installs, and the data root
under it — has no counterpart on the other two, where the convention fixes both.
Plan 12 owns the step list; plan 10 hands nothing across the boundary but one
launch argument that is a hint for the window. The rejected option is recorded
with its trigger: a downloader `.app` on macOS returns if a macOS install turns
out to be something the client's first window cannot explain.

### Q124. An app needs a capability no model on this machine has — does enabling it offer a download? _(01, read by 02, 07 and 08)_

**Why it matters.** Q08 settles that an app declares a requirement — a kind and
the capabilities it needs — and that the platform picks the best model on this
machine that meets it. Nothing yet says what happens when no row meets it. A
small-tier machine carries the utility model and the 4B chat model and nothing
that sees images (01-13), so an app that requires vision can be installed there
and matched to nothing at all. **What a turn does when nothing matches is already
decided** and is not what this asks: step 4 of role resolution refuses the turn
with the requirement in words
(`02-cloud-subscriptions-model-picker.md:906-908`), under either answer here. The
open surface is the enable card — whether enabling an app that matches nothing
offers the download that would fix it.

**Recommended.** The enable card names the missing capability and offers the
smallest curated row that meets it, as a download the user accepts or declines.
Enabling without it is allowed, and the first turn that needs the capability
fails with `model_unavailable` naming the capability — an install must never
pull gigabytes by itself, and a stated gap beats a silent one.

**Otherwise.** The app enables silently and the failure arrives in the middle of
a conversation; or every tier grows a vision model, and the smallest machines
carry weights and a projector they may never use.

**Blocks.** Nothing in a build order — the catalogue, the pull job and the tiers
are the same either way. It settles one thing: what the enable card offers in
categories 07 and 08. Category 02's refusal stands under either branch.

**Decided 2026-09-06.** The recommended answer, **plus a seam that is stated
rather than built**. Simon: _"default but we should note that this is the
opportunity to upsell an eventual cloud product, when the user cannot run it, not
something we build now but to keep in mind when initially building this"_.

`resolve()` answers `no_match` carrying the missing capability in words **and the
catalogue rows that meet it** — the smallest curated row per missing capability
first (`01-inference-engine.md:1105-1110`). The matcher returns the same pair, and
`GET /inference/models` carries it as one entry per **installed** app: either
`{ model, chosen }` or `{ model: null, reason, candidates }`
(`02-…:1190`). The enable card names the gap and offers those rows with a
**Download** each: the Model section draws in the `found` state as well as the
`enabled` one, so it stands above the Enable button rather than needing a second
surface (`08-settings-and-ui-polish.md:1138-1148`, `:1162-1168`). Enabling without accepting an
offer is allowed, and the first turn that needs the capability is refused by name.

**The seam is the offer list's shape.** The candidates are **catalogue rows, never
a hard-coded local download path**, so a row this machine cannot run locally
occupies the same place in the same words with no client change — which is where a
first-party Hearthscale cloud row would be offered the day one exists. Nothing is
built for it now: plans 01, 02, 07 and 08 each carry one Deferred row for the
hosted offering, all behind plan 02's existing trigger, pricing decided. No price
enters this surface's design, and no plan invents one.

### Q125. Does a model whose vendor publishes no parameter count ever qualify for `delegate`? _(02 and 04)_

**Why it matters.** Q38 puts `delegate` behind a parameter count of a hundred
billion and above, measured against the `params` a catalogue row carries, and a
row that states no count withholds the tool, because inventing one would be an
invented default. A local GGUF states its size, and an open-weight cloud row can
be stated from its publisher's own figure. No closed vendor publishes a count
for its own models, so as the rule stands subagents run on a 120B open-weight
model and never on a ChatGPT subscription — which reads backwards against the
reason for the bar, that such a model is hard to run locally.

**Recommended.** The two plans differ, and both readings are worth Simon's eye.
Plan 02 recommends that **the count decides, exactly as written**: the
maintained model table carries a row only where the vendor publishes a number, a
card with no count does not qualify, and a table of our opinions about a model's
class would be a claim dressed as a fact, stale the day a vendor changes a model
behind an unchanged id. Plan 04 recommends **one explicit mark beside the
count**: the maintained table marks a hosted row "strong enough to run a
subagent", set by a person and never derived, and `admitTools` admits a
`minParams` tool on a row carrying the mark or a count above the bar — two
inputs, both stated, neither invented.

**Otherwise.** Under the count alone, `delegate` is a local and open-weight
capability only, and a person on a subscription model never sees it. Under the
mark, the gate reads our judgement, which goes wrong quietly rather than loudly.

**Blocks.** Nothing. `ModelCard.params` lands in 02-1 either way; the answer
changes 04-8's gate and the maintained model table's contents.

**Decided 2026-09-06.** Neither of the two branches the plans wrote: **an absent
count is read as the vendor's silence on a hosted card, and it qualifies.** Simon:
_"when a model does not carry a param count, it is likely coming from a codex sub
or other source, or its a cloud model that means its big and powerful so it should
have all the things enabled including delegate"_.

`delegate`, and every other strength-gated capability, is admitted on a card at or
above a hundred billion parameters **and** on a `location: 'cloud'` card carrying
no count at all. **A card that runs on a machine is the other case:** a local GGUF
always states its size from its own metadata, and a bring-your-own runtime row —
Ollama, LM Studio — that reports none has a gap rather than a vendor's position, so
it withholds. `admitTools` therefore takes the row's `params` and one boolean for
whether the row is hosted, and reads nothing else about where a model runs
(`04-ash-agent-harness.md:1113-1115`). That boolean is `ModelCard.location ===
'cloud'`, and it is the one place any gate reads `location` — only ever to widen,
never to withhold (`02-…:1002`).

**No mark of ours joins the table.** The maintained model table carries a count
where the vendor publishes one and `null` where it does not, and it gains no
"strong enough to run a subagent" field: that would be a table of our opinions,
stale the day a vendor changes a model behind an unchanged id. The parameter
strings the two local runtimes already publish are read as raw counts —
Ollama's `details.parameter_size` and LM Studio's `params_string`.

### Q126. Does `github-pulls` publish agent tools at all, when the catalogue's other GitHub row already gives an agent read-only pull requests? _(06, read by 07)_

**Why it matters.** Q109 moves the pull-request plugin into the marketplace,
which puts it beside plan 07's `github` connector — the GitHub MCP server with
`X-MCP-Toolsets: repos,issues,pull_requests` and `X-MCP-Readonly: true`. A user
browsing then sees two GitHub rows, and an agent can read a pull request through
either, behind two credentials and two consent cards.

**Recommended.** Keep 06-13. The plugin holds a working pasted token for its
panel either way, so publishing its five read tools costs one manifest field and
no second credential, and it is the path that works before the Hearthscale
GitHub App is registered — an identity plan 07 still needs. The catalogue then
carries one connector row for repositories and issues and one plugin row for the
pull-request panel, and each browse description says so.

**Otherwise.** The plugin's `publishes` block and 06-13 are deleted, the panel
keeps its token, and an agent reads pull requests only through plan 07's
`github` connector.

**Blocks.** Nothing; it deletes one manifest field and one slice, or keeps both.

**Decided 2026-09-06.** Not the recommendation, and further than the alternative:
**there is no pull-request surface at launch at all.** Simon: _"i think we should
just remove this github pulls entirely for now, we just create the github mcp
connector and thats it, it can be enabled with everything it offers by a user,
lets not do more than that for github"_.

The `github-pulls` plugin is removed from the launch entirely — no plugin, no
panel, no agent tools, no registry row, and no repository to publish it from.
"Pull requests in the sidebar", one of the three lines plan 06 was asked for, is
recorded as **dropped by decision** rather than quietly missing, and a
pull-request surface of any kind sits in plan 06's Deferred with the trigger "a
user asks to review pull requests inside the product".

**GitHub is one MCP connector, and the entry narrows nothing.** Read against
"everything it offers", `X-MCP-Toolsets` and `X-MCP-Readonly` come off the entry —
each would decide once, for every user and every model, which half of GitHub the
product can reach — the transport URL becomes the all-toolsets endpoint
`https://api.githubcopilot.com/mcp/x/all`, and the one header left is
`X-MCP-Lockdown: true`, which removes no tool: it hides issue and comment text
written by accounts without push access, which a 7–14B model reads as
instructions. Three consequences follow and are stated: the write tools arrive
`mutating` from the server's own `readOnlyHint`, so a GitHub write meets the
permission level's card like any other mutating call; whether the served
definitions fit is a property of the model, and the tool budget refuses a turn by
name when they do not, which is what the connector page's per-tool switches are
for; and the install pins what is served on first sight. The connector GitHub App
is therefore registered with the repository, issue and pull-request permissions
the server's write tools need, not read-only ones — the App's own permissions and
the repositories the user picks are the only bound.

**What moves.** Plan 06 loses four slices: 06-11, 06-12 and 06-13 (the plugin and
its connector) and 06-10 (`contributes.settings`), whose only launch consumer was
the plugin's token field — building a typed field union and an app-secret route
with no declaring app is the stub principle 2 forbids, so it goes to Deferred
under canon's own trigger, "the first app declares it". Old 06-14 becomes 06-10,
and plan 06 is ten slices, every one `[agent]`. Plan 04's `recommends` loses the
row and names no GitHub plugin. Plan 07's registry seed is three rows — the GitHub
connector, Ash, and Ash's artifacts plugin. Plan 12 has no pull-request step. The
diff viewer and the terminal are untouched.

### Q127. Does Hearthscale Server's dashboard shell stay on Tauri, as built today, or move to Electron? _(Simon; 01, read by 03, 10 and 12)_

**Why it matters.** Simon's answer to Q122 carried a sub-question — _"but what
about the dashboard moving off tauri? is that the tray icon?"_ — and it deserves
its own entry, because it names a change three plans make and none of them puts
to him.

**What the dashboard is.** It is `hearthd`'s own window: Discover, My models,
Loaded, Runtime, Local API, Surfaces and Account
(`01-inference-engine.md:981-989`). It is the only surface with Discover, so
without it an installed product has no way to obtain a model at all
(`10-distribution-updates-performance.md:532`). **The tray icon is part of
that same shell and not a separate thing:** `apps/inference/shell/src/main.rs:1-3`
opens "The Tauri shell: the supervisor daemon with a tray", and the tray itself is
built at `:65`. Moving the dashboard moves the tray with it, in either direction.

**Why the plans moved it.** The answer to Q114 reads _"the Hearthscale server can
ship standalone with its own electron app and tray icon and hearthd"_, and the
plans took the word literally on 2026-09-06. That sentence answers a question
about a **download** — whether the server ships as its own product — and it is not
obvious it was also meant to choose a toolkit.

**The two costs run opposite ways.** Tauri is what is in the tree:
`apps/inference/shell` builds today, its renderer is Vite plus `@hearthscale/ui`
(`apps/inference/shell/ui/package.json`), and the Q122 answer puts a Tauri
toolchain in the release anyway — the Windows bootstrapper is a Tauri window of
four to eight megabytes (`10-…:594-596`), so one Rust GUI toolchain would serve
both. Electron is what the client already ships: one UI stack, `packages/ui` built
once, and `electron-builder` packaging both downloads in one signed run
(`01-…:876-880`); its cost is a runtime of roughly 120 MB, which is precisely why
plan 10 makes the client's dashboard a **window of the client** rather than a
second program (`10-…:515-517`).

**Recommended.** **Stay on Tauri.** The shell exists, compiles and already draws
`packages/ui`; the installer decision puts its toolchain in the release whatever
happens here; and Hearthscale Server is the download meant for a machine that
lends compute, where 120 MB of Electron buys one window. Q114's answer is then
read as it was asked — Hearthscale Server ships standalone, with its own window,
its own tray and `hearthd` — and what draws that window is left where it is.

**Otherwise.** Electron, with plans 01, 03, 10 and 12 as written: one UI stack and
one packaging tool, `apps/inference/shell` rebuilt as an `electron-vite` main
process, and its Tauri files deleted in 01-7.

**Blocks.** 01-7 (the dashboard's shell) and 10-13 (the Hearthscale Server
download's program). Both are tagged `[agent]` because their plans are written on
one branch; neither starts before this is answered. Nothing else depends on it:
plans 02, 04, 05, 06, 07, 08, 09 and 11 name neither toolkit, and no slice is
added, deleted or retagged whichever way it goes.

**Decided 2026-09-06.** **Tauri.** Simon: _"if we do tauri can the desktop app
look the same as the electron app basically? if so then yes lets do tauri for
tray and desktop app for the server"_. The condition holds, and it holds today
rather than after a port: the dashboard's renderer already draws
`@hearthscale/ui` and already reads the machine-shared appearance from the
daemon's local plane into `ThemeRoot`
(`apps/inference/shell/ui/src/main.tsx:16-38`), so the two windows carry one
design system and one colourway before a line is written, and WebView2 on
Windows is Chromium-family like the client's Electron view.

Hearthscale Server's window and its tray are therefore the Tauri 2 shell at
`apps/inference/shell`, which keeps the window, the tray
(`apps/inference/shell/src/main.rs:65`), the native consent dialog (`:105-124`)
and `hearthd` started and stopped beside it. Three things make its window the
client's twin, and plan 01 owns all three: a custom title bar
(`decorations: false`, a drag region, the lockup, and caption buttons drawn from
`packages/ui`'s own window glyphs, `packages/ui/src/shell-icons.tsx:296-346`,
which take their own clicks because WebView2 offers no caption overlay); the
client's glass, which is `--glass` over an opaque window background
(`packages/ui/src/theme.css:173-177`) and asks nothing of the window manager;
and the appearance load it already performs. On macOS and Linux the shell's
WebKit view differs from the client's Chromium in text smoothing and scrollbars
alone, and plan 10's slices 10 and 12 read that difference on the real machine.

One Tauri toolchain now serves both the shell and the Q122 bootstrapper, so the
release adds no second desktop runtime beside the client's; the server SKU is
built with `cargo tauri build` and signed in the same run as the client, which
stays `electron-builder`. 01-7 is retitled "The dashboard, in the Tauri shell",
10-13 packages the shell's own bundle, and `PLATFORM.md` §14's "the server app's
UI stack (Tauri today)" closes as **Tauri, decided**, in plan 01's supersedes
list. Plans 01, 03, 10 and 12 carry the wording. Two consequences were not
covered by the question and became new ones: Q130, because the consent dialog
lives in a shell a client-only machine does not run, and Q131, because the
server's Windows file is now the Tauri bundler's own installer.

### Q128. Does `contributes.corePanels` survive as the launcher's switch, or is it deleted? _(04 and 06)_

**Why it matters.** Two plans decide one manifest field in opposite directions,
and both slices are tagged `[agent]`, so whichever runs second silently undoes the
first.

The field is declared at `packages/contract/src/app.ts:63` as
`('browser' | 'files' | 'preview')[]` and mirrored at
`packages/app-sdk/app.schema.json:108`. Nothing reads it: the launcher hard-codes
a Browser row and a Files row
(`apps/desktop/src/renderer/src/shell/RightPanel.tsx:475-486`).

**Plan 04 deleted it.** Its manifest pruning removed the field from the contract
and from Ash's `app.json`, because adding `preview` to a field nobody reads would
leave a dead field standing, which principle 2 forbids. Plan 04 now carries the
opposite clause (`04-ash-agent-harness.md:968-970`).

**Plan 06 made it live.** Slice 2 deletes the hard-coded rows, passes
`contributes.corePanels` into the launcher and makes the field the switch it was
always declared to be (`06-coding-and-workspace-surfaces.md:787-792`); slice 3
adds `'diff'` (`:817`), slice 6 adds `'terminal'` (`:878`), and slice 10 has the
reference app declare `["files", "diff", "terminal"]` (`:944-945`). Plan 06 also
promises the field to every other plan as "a manifest-driven launcher"
(`:740-742`), and asks plan 04 for an Ash manifest declaring
`corePanels: ["browser", "files", "diff", "terminal"]` (`:731`).

The phase order makes it worse rather than better: 04-7 sits in phase 6 and 06-2
in phase 9, so the field would be deleted first and re-declared four phases later.

**Recommended.** **The field survives, and 04-7 drops the one clause that deletes
it.** Plan 04's reason was that the field is dead; plan 06 is what makes it live,
with four consumers and a promise to every plan that adds a core panel. Nothing
about artifacts changes: a `preview` tab is opened by an artifact card's click and
never by a launcher row (`04-…:971-973`), so `'preview'` is deleted from the union
in 06-2 exactly as plan 06 writes it. What changes is one line of 04-7's Changes
paragraph, and Ash's manifest keeps its `corePanels` entry.

**Otherwise.** The contract is changed twice for one field — deleted in phase 6,
re-declared in phase 9 — or plan 06's launcher reads something else, at which
point the manifest-driven launcher, the diff panel's placement, the terminal's
placement and the reference app's declaration all need a second design.

**Blocks.** Nothing outside the repository. It edits one clause of 04-7 or the
whole of 06-2, so it is answered before phase 6.

**Decided 2026-09-06.** The recommended answer: **`contributes.corePanels`
survives** as the launcher's switch. It was resolved by the plans' own
recommendation, because it is a technical gap between two plans and not a
product choice. 04-7 keeps every other change and drops the one clause that
deleted the field; 04-1's manifest pruning still deletes
`contributes.toolViews`, `contributes.commands` and `contributes.main.icon`, and
Ash's `app.json` keeps its `corePanels` line. 06-2 makes the field the switch it
was always declared to be, 06-3 and 06-6 add `'diff'` and `'terminal'`, and
`'preview'` is deleted from the union — an artifact preview is a tab kind an
artifact card's click opens, never a launcher row, so it needs no member of the
union. `PLATFORM.md` §7.2's `corePanels` row is superseded by plan 06 alone.
Plans 04 and 06 state the decision in the same words
(`04-ash-agent-harness.md:968-970`, `06-coding-and-workspace-surfaces.md:787-789`).

### Q129. Which route lets the client start a model download? _(01 and 02, read by 08 and 12)_

**Why it matters.** Two surfaces the plans build press a button that starts a
model pull from the desktop client, and no plan names the route behind it.

**The pull is `hearthd`'s.** `POST /local/models/pull`
(`01-inference-engine.md:710`, built in 01-5) sits on the local plane, which
01-3 closes with a bearer token from the keychain and an origin allowlist, and the
same plan deletes the renderer's direct fetch of `127.0.0.1:7283`
(`01-…:1086`). The platform's relay is read-only and names three paths —
`health`, `models`, `usage` — over `GET /inference/:what`
(`packages/platform/src/server.ts:300-309`). No plan adds a POST relay to
`/local/*`.

**Two surfaces need one.** Plan 08's decision 18 puts a **Download** button under
the "No model on this machine meets this" line on an app's page
(`08-settings-and-ui-polish.md:1138-1148`), its slice 8 draws that button and adds
no route of its own (`:1559-1571`), and its verification reads "Press one
**Download**: the pull must start and progress exactly as the same model pulled
from the dashboard" (`:1583-1585`). Plan 12's first onboarding step offers the surveyed tier and
says only that "it needs a running `hearthd`"
(`12-onboarding.md:231`). Progress is already answered — `model/residency`
reaches the surfaces as a `PlatformEvent` (`01-…:1047-1050`) — so only the start is
missing.

**One more sentence reads against both surfaces.** Plan 01's D15 assigns "model
management, discovery, engine selection, load defaults, connected surfaces" to the
dashboard and gives the desktop client "the composer, the model chip, the
Providers page and the dashboard icon" (`01-…:1024-1026`). One offered download is
not model management, but the row as written forbids what two plans now draw.

**Recommended.** One relayed route on the platform, owned by plan 01 beside the
catalogue it already relays, and one clause in D15 admitting it: the client may
start a pull of a catalogue row a surface offered, and nothing else on the
management plane. It is the smallest thing that makes two shipped buttons work, it
adds no state, and it keeps the `hearthd` token on the platform where every other
credential of `hearthd`'s already sits.

**Otherwise.** The enable card's Download and onboarding's model step open the
dashboard instead, so a first run crosses two windows before the first model
arrives, and plan 12's C1 — every step has a settings surface that does the same
thing — becomes a handover rather than a step.

**Blocks.** Nothing in a build order today, because 08-8 and 12-2 are both written
as though the route exists. It is answered before 01-5, which is where the pull is
built.

**Decided 2026-09-06.** The recommended answer: **one relayed route, and plan 01
owns it.** It was resolved by the plans' own recommendation, because it is a
technical gap between two plans and not a product choice. The platform serves
`POST /inference/models/pull` beside the GET relays it already carries
(`packages/platform/src/server.ts:301-310`); its body names a row of the merged
catalogue, it relays to `hearthd`'s `POST /local/models/pull` on the loopback
local plane with the install's bearer token, and it answers the catalogue row.
Progress has one channel — the `model/residency` `PlatformEvent` frame with
`receivedBytes` and `totalBytes` — so a pull started from the client and a pull
started from the dashboard are one job reported one way. A row whose location is
not this device is refused with `model_unavailable` naming the machine that
holds that engine, because the platform reaches a remote `hearthd` on the
contract plane alone; the route is the platform's, so a granted iroh peer never
sees it.

The callers name it and add no second path: the enable card's **Download**
button (plans 07 and 08), onboarding's model step (plan 12), and plan 02's
provider registry, which passes it through for this device's engine only. 01-5
builds it, and the same slice verifies that a pull started through it shows the
same row, the same progress and the same finish on the dashboard as one started
there.

### Q130. Where the client supervises `hearthd`, what asks the person to approve an incoming engine? _(03, read by 01, 05 and 10)_

**Why it matters.** The consent dialog belongs to Hearthscale Server's Tauri
shell, which runs the daemon inside its own process
(`apps/inference/shell/src/main.rs:35`, the dialog at `:105-124`), and
`ask_consent` holds the knock for 120 seconds waiting for that answer
(`apps/inference/hearthd/src/iroh_srv.rs:112-125`). Where the client is the only
download on a machine it spawns `hearthd` as a child process
(`10-distribution-updates-performance.md`, "`hearthd` is supervised by the
client"), and a child process takes no in-process consent channel;
`apps/inference/hearthd/src/daemon.rs:15-16` states the consequence in the code's
own words — "With a consent channel, an ungranted
iroh peer becomes an approval question; without one it is refused outright."
Such a machine still links as an inference device and is still offered under
**Add a computer**, so a person can add it and then read E4's "has not approved"
row for ever, with `hearthd grant <endpointId>` in a terminal the only way out.
`docs/archive/PLATFORM.md` §15 rule 18 asks for the class to be fixed rather
than the instance.

**Recommended.** The knock becomes a question on `hearthd`'s local plane that
whichever surface is present answers: the shell's native dialog where the shell
runs, an approval card in the client where the client supervises the daemon, and
`hearthd grant` on a headless box. Plan 01 would own the route, plan 05 the
client's card, and plan 03 the words.

**Otherwise.** A person whose second computer runs only the client adds it, sees
"has not approved this computer. Approve it there and check again", and finds
nothing on that machine to approve with — a compromise the surface would be
presenting as the design.

**Blocks.** Nothing in a build order: 03-6 verifies against Hearthscale Server on
one machine. It stands before a client-only computer is offered as a source of
models, which is the cross-machine verification plan 03 already defers.

**Decided 2026-09-06.** The recommended answer. Simon: _"default the connections
has to be approved if not approved it just stays on has not approved forever, but
the incoming connection should be a UI popup on the server, if I understand
correctly?"_. A knock is a **durable question on `hearthd`'s local plane**. An
ungranted iroh peer that dials is refused at once with `not_approved`, the knock
is written to `knocks.json` beside `grants.json` with its endpoint id, its first
and last sighting and its dial count, it never expires, and nothing is ever
granted automatically. `GET /local/knocks` lists what is pending;
`POST /local/knocks/:endpointId` carries the one answer, where `{ approve: true }`
writes the standing grant and `{ approve: false }` records the refusal; and a
loopback-only `GET /local/events` carries the `peer/knock` frame. That frame is
deliberately not on the contract plane's `GET /control/events`: a knock is host
administration, and a granted peer must not learn who else is asking for the
machine. The 120-second in-process consent hold
(`apps/inference/hearthd/src/iroh_srv.rs:112-129`) goes with `ConsentTx` and
`ConsentRequest`, because a question that may be answered an hour later cannot
live inside one TCP connection; the peer re-dials once the grant is written.

**Superseded in part by Q132 (2026-09-06):** the client's approval card is
dropped, because every install that carries an engine now carries the Server
window. What stands is the durable record, the route, the frame and the wording.

**Two surfaces answer the one question through the one route.** The Server app's
own popup, on every machine with a screen
(`apps/inference/shell/src/main.rs:107-123`); and, on the deferred headless
install, `hearthd`'s terminal output — an interactive prompt where a TTY is
attached, otherwise `hearthd grant <endpointId>`
(`apps/inference/hearthd/src/main.rs:22-27`). Plan 01 owns the record, the two
routes and the frame (D7, slice 3); plan 03
owns the words on the row — "<name> has not approved this computer. Approve it on
that computer, then check again." — and plan 10 states which download carries
which surface. Unapproved stays unapproved for ever: no timer, no first-turn
exception, and no automatic grant for a computer on the same account. **Check
again** asks the question at that machine again.

### Q131. Does the Hearthscale Server download get the installer's own surface, or the bundler's chrome? _(12, read by 10)_

**Why it matters.** Windows has two downloads: the client, and **Hearthscale
Server** — `hearthd`, the dashboard and the engine set with no client, its own
artefact in plan 10's download table
(`10-distribution-updates-performance.md`, "The launch downloads: one version,
one signed set"). The client's file is a signed bootstrapper of ours that never
shows a panel we did not draw. Under Q127 the server's file is produced by the
Tauri bundler (`10-…`, the Hearthscale Server download's slice), so as written it
opens that bundler's own installer panels: one product, installed twice on one
machine, with two looks. The step lists are
not the same list either — the server has no account step, no app to install and
no permission level — so what is asked is how much of that surface travels, not
what its copy says.

**Recommended.** The server download runs the same bootstrapper over a two-step
list: where it installs, and one line naming what the machine lends and what can
reach it. The window, the design and the mechanics already exist, and Q127 puts
their toolchain in the same signed release, so the cost is a second step list and
a second bundling target.

**Otherwise.** The server download ships the bundler's own panels and
`/docs/install/` says plainly that the compute-only download installs like an
ordinary program. Plan 12's surface then stays the client's alone, and its
constraint C7 — no chrome we did not draw — binds the client download only.

**Blocks.** 12-1, which cannot draw a step list without knowing whether there is
one list or two, and 10-13, which packages whichever answer this gets. 12-2 then
builds it. **Decide before 12-1.**

**Decided 2026-09-06.** The recommended answer, taken as written. The Hearthscale
Server download runs the **same signed bootstrapper** as the client download:
10-6's program, built a second time from the one crate, reading `server.yml`
instead of `latest.yml` and running the Tauri bundler's NSIS package instead of
`electron-builder`'s. Its list is **two steps and no third** — where it installs,
and one line naming what the machine lends and what can reach it, tied to the
approval surface Q130 settles. There is no account step, no model step, no app
step and no permission level, and the program exits into the dashboard. macOS and
Linux keep the DMG and the AppImage, exactly as Q123 decided for the client.

One product installed twice on one machine must not have two looks, and the
window, the design and the mechanics already exist, so the whole cost is a second
step list and a second bundling target. The release gains
`Hearthscale-Server-Setup-x64.exe` as a second unversioned installer that
accumulates its own SmartScreen reputation, the versioned server package behind
it, and `server.yml` — four keys, written by the release job, because the Tauri
bundler writes no manifest — and the signing step covers both installer binaries.
Plan 10 slice 13 builds it and slice 7 signs it; plan 12 owns the words of both
step lists, and plan 12 slice 1 is Simon's design pass over them.

---

## 01 — Inference engine and models

### Q01. Do the LM Studio-style settings reach a user at launch, or only the dashboard's expert pages?

**Why it matters.** §1 says today: "They do not pick models, quantizations or
context sizes; they install one app and it works." The dashboard this plan
builds offers a Hugging Face search with a quantisation choice, a per-model
context length and an engine selection, and it opens from an icon in the
desktop's own top row. §1 cannot stand unchanged beside it. This is an amendment
to approve, not a choice that leaves §1 alone.

**Recommended.** A dated §1 amendment: _"The default path picks nothing: a first
run surveys the machine, takes the bundle it offers, and never asks about a
model, a quantization or a context size. The dashboard is a separate surface a
person opens on purpose, and everything an expert would change lives there and
nowhere else."_ The desktop client stays read-only about models.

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

### Q03. Ollama and LM Studio: read-only, and where does discovery live? _(01 and 02)_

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

### Q07. Which platforms ship at launch? _(01, 05, 06, 10, 11)_

**Why it matters.** `hearthd` cannot run outside Windows today. §13 records the
macOS and Linux sandbox providers as unbuilt and reporting `none`, so on those
machines `Auto approve` and `No checks` already mean the same thing for `bash`.
`/docs/install/` must claim a platform set, the marketing FAQ currently claims
"macOS and Windows, with Linux coming soon", and the answer decides how
`/docs/keyboard/` prints modifiers and how `/docs/troubleshooting/` prints the
data root.

**Recommended.** **Windows x64 at launch**, macOS arm64 in the first update.
macOS x64 and Linux arm64 are out of scope either way.

**Otherwise.** If macOS ships at launch, 01-14 moves before 01-7 and 10-10 moves
into phase 7, and both need hardware that does not exist yet.

**Blocks.** 01-14, 10-10's position, 11-10 and 11-7's copy. Read by Q44 and Q57.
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

**Decided 2026-09-06.** The answer redefines the question, and the redefinition
is the decision. Simon: _"idk where this comes from but maybe it's a
misunderstanding of what I wanted, I want apps to basically say: to use this app
you need text models that can do tools and visions and then they can in theory
have a list of all models to select from that are possible to run this app on.
Then when the app is installed the user may choose any of these models, it picks
the best model based on the hardware from the list of models"_. So an app never
provides a model and never reaches one outside a turn: `AppModel`,
`AppProvider`, `AppManifest.models`, `AppManifest.providers` and `ctx.models`
are all deleted. What an app states instead is a **requirement**, carried in the
manifest's `agent.model` block — the kind of model, the capabilities it needs
(tools, vision) and an optional list of models the author has run it on. The
platform picks the best model on this machine that meets the requirement, and
the app's settings page lists the rest so the user may take another. Plan 01
supplies the catalogue the requirement is matched against, and 01-12 is
`[agent]`; plan 02 owns the block's shape, the matching and the per-app choice;
plan 04 declares Ash's; plan 08 draws the one Model row.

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

### Q10. Does `hearthd` keep its own linking client, and its Account card? _(01 and 03)_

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

**Decided 2026-09-06.** The recommended answer. Simon: _"for LMStudio and ollama
users they should now these details, it's not the default user. The normal user
is using the Hearthscale server"_. The Context window field, the tool toggle and
the image toggle exist only on rows for software the user brought — Ollama, LM
Studio, an OpenAI-compatible endpoint, a subscription. The normal user runs
Hearthscale's own engine, which reports every window and every capability, and
is never asked for a number. The picker is a switch, a cross-app preference and
a per-app override, the last of which Q08 settles.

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

**Decided 2026-09-06.** The recommended answer. Simon: _"sounds good private
adapter, this is for the ChatGPT sub usage right?"_ — and yes, it is the Codex
and ChatGPT-subscription path. The per-turn stdio server is an adapter, not a
tier: it is recorded in §8 as one named exception with its confinement stated,
reachable only by the child the core spawned, and `SOMEDAY.md`'s inbound-server
trigger stays unfired. 02-8 is held only by the outside prerequisite in its tag.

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

### Q24. Who owns the settings page that names the engine, and does it stop being read-only? _(01, 02, 03, 08)_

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

### Q30. What are the privacy policy and terms URLs? _(03 and 11)_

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
folder**, because D5 keys the folder on the app _name_: `~/Hearthscale/Chat`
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

**Decided 2026-09-06.** The recommended answer. Simon: _"okay makes sense"_. The
id is `ash`, `bundled/chat` and its installed copy go, and the workspace folder
becomes `~/Hearthscale/Ash`.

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

**Decided 2026-09-06.** Depth 1 and fan-out 4 stand, and the answer adds a rule.
Simon: _"are helpers subagents? … And yes I guess 1 and 4 is fine but I think
subagents should probably not be used unless it's like a 120+B param model which
is hard to run locally"_. A catalogue row therefore carries the model's own
parameter count — read from GGUF metadata for a local model, and from a
maintained model table in our source for a cloud or subscription row — and
`admitTools` withholds `delegate` below a hundred billion.
`AppToolDecl.minParams` is how a tool declares the bar, and Ash declares it on
`delegate` alone. What a hosted model with no published count does is Q125,
answered the same day: on a `location: 'cloud'` card the absent count is the
vendor's silence and it admits the tool, while a row that runs on a machine and
states no count still withholds it.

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

### Q46. Does a connector's first use raise a card, or is the attachment alone the grant? _(05 and 07)_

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
reshapes 06-2, 06-6, 06-9 and the two slices that built the pull-request plugin
and its panel (slices Q126 removed), and adds one slice.

**Decided 2026-09-05.** The recommended answer. “In the sidebar” is the right
panel: the terminal and the diff viewer are right-panel tabs, and the left
column keeps its session rows. Q126 (2026-09-06) removed the pull-request pane,
so the right panel carries the diff viewer and the terminal alone.

### Q51. GitHub credentials: a pasted fine-grained token, or the OAuth device flow?

**Why it matters.** It decides whether the build is blocked on registering a
GitHub OAuth application in Simon's name. Note that plan 07 slice 5 registers a
GitHub **App** with the device flow for the connector regardless (Q65), so the
two paths may be able to share one registration.

**Recommended.** The pasted token at launch — the user's own credential, no
hosted client, no polling, nothing to register.

**Otherwise.** The plugin gains the device-flow poll and the settings page gains
a code screen, and the paste field is deleted rather than kept. The plugin's own
slice becomes `[blocked: a registered GitHub OAuth app with device flow
enabled]`.

**Blocks.** The slices that built the pull-request plugin and its connector —
the slices Q126 removed.

**Decided 2026-09-05.** Simon: “default, should just be the same as in claude
or any coding harness, the user does the mcp auth themselves, needs to install
git and the stuff.” GitHub credentials are a fine-grained token the user
pastes, held by `ctx.secrets` in the OS keychain; we register no OAuth
application and run no loopback listener, and `git` on PATH is a stated
prerequisite rather than a flow we run.

**Superseded 2026-09-06 by Q126.** No app at launch declares a pasted
credential. The pull-request plugin held the only one, and it is removed with
its slices, so `contributes.settings` — the typed field union, its renderer and
the route that writes an app secret — leaves the build order for plan 06's
Deferred under the trigger “the first app that declares the field”. GitHub
authorises instead through plan 07's `github` connector, which registers a
GitHub App and runs the **device authorization grant** in 07-5. What survives of
this answer is the rule beneath it: the user performs the connector's own
authorisation, and `git` on PATH stays a stated prerequisite rather than a flow
we run.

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

**Blocks.** Nothing; answered otherwise it added a slice after the last of the
pull-request slices Q126 removed.

**Moot 2026-09-06, superseded by Q126.** The question lost its subject: no
pull-request surface ships at launch, so there is no panel to hold read-only, no
setup copy to write and no token to scope. A pull-request surface of any kind —
writes included — sits in plan 06's Deferred with the trigger “a user asks to
review pull requests inside the product”
(`06-coding-and-workspace-surfaces.md:1026`). GitHub writes reach a user only
through plan 07's `github` MCP connector, where they arrive `mutating` from the
server's own `readOnlyHint` and meet the permission level's card like any other
mutating call.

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
_Hearthstone_ is due before publication. **It is the longest lead time in the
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
seeded into `bundled/registry.json` beside the GitHub connector, and installed
from the marketplace during onboarding. **Q109 (2026-09-06) adds one row per
plugin Ash publishes and Q126 (2026-09-06) removes the pull-request plugin, so
the shipped seed is three rows: the GitHub connector, Ash, and `artifacts`.**

---

## 08 — Settings and UI polish

### Q70. The nav group is called "General" and so is the first page in it. Is that acceptable?

**Why it matters.** It is the ask taken literally. The header is 12 px semibold
with no mark, and the row has a mark, so the two do not look alike.

**Recommended.** Keep both.

**Otherwise.** Rename the **group** to Client — one string — never the page,
which would touch `CORE_PAGES`, `search.ts`'s fixed list and `DESKTOP.md` slice 2.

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

**Why it matters.** `docs/archive/DESKTOP.md:306-308` decides the wordmark is set in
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

**Blocks.** 10-8.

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

**Blocks.** 10-7, and through it the elevated sandbox step.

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
backend's Node access, and §7.4 gives an app a storage capability it _may_ use,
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

**Recommended.** Public. Plan 10 slice 8 deletes `apps/api`'s download routes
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

**Decided 2026-09-06.** The recommended answer. Simon: _"okay yes"_.
`https://hearthscale.com/app.schema.json` is served, copied out of
`packages/app-sdk/app.schema.json` by `scripts/build-docs.mjs`, so there is one
source of truth and no hand-edited second copy.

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
status marks from `lucide-react`, 16 px at a 1.8 stroke, and `docs/archive/DESKTOP.md:614`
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
are Lucide through `ChatIcon` and outside every icon set", `docs/archive/DESKTOP.md:614`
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

## Installable Cupertino and complete styling - answered 2026-09-10

Cupertino becomes a separately published GitHub theme repository and the community
authoring example. It is not bundled (decided later on 2026-09-10, replacing the
pinned release the desktop build fetched): a person installs it through the user
themes folder, and the marketplace route is mapped in plan 07. Rework the whole desktop look against Apple interfaces and Obsidian
Cupertino, including blue selection and consistent role-specific corners; remove
inline presentation barriers and expose switch/dialog styling. Preserve colourway,
font and icon composition and approval operability. Plan 09 owns the implementation;
plan 07 maps theme marketplace support, which is not implemented in this slice.

## Settings surfaces

### Settings cards, unified switch and Explore - answered 2026-09-10

**Why it matters.** The client's settings and the dashboard are one design:
both draw `packages/ui`'s settings vocabulary, so a change to a row, a switch or
a nav header lands in both. The dashboard's model browsing page was named
Discover by plan 01 slice 7.

**Decided 2026-09-10.** Simon, from the T3 Code and LM Studio settings and model
browsers he attached: the nav's group labels (General, Integrations, Apps,
Plugins; Models, Server) carry no mark, sit on the rows' own text line at the
rows' own size, with more space between one group and the next; a page's rows
form cards — a run of adjacent rows shares one bordered plate, under a muted
section heading — in place of a hairline list; there is one switch, `Toggle`,
everywhere, with the same gloss line on and off and a knob that moves only along
the track; the dashboard's Discover is renamed **Explore** and browses Hugging
Face as a list of models with the maker's mark or the publisher's picture, a
line of the card and the facts, beside the picked repository's files, header
facts and model card; and a model's maker, a provider's runtime or vendor and a
connector's service each wear their own logo everywhere the interface names
them — the model chip and picker beside the place mark, the Providers page, the
connector plate, the dashboard's library — from `packages/ui`'s `BrandMark`.

## Vendor brand marks - answered 2026-09-10

Keep the vendor logos from LobeHub and Simple Icons as an explicit exception to
the Remix-only icon rule. Plan 09 owns the exception and settings presentation;
plan 01 owns Explore.

## Hidden Server ownership - answered 2026-09-10

The combined install's Server ran with `--no-tray` after its desktop parent
had exited, leaving no tray through which to stop it. Plan 10's **A hidden
Server belongs to the desktop process that launched it** binds that lifetime
to an inherited stdin pipe, including owner crashes. Quit closes the same
pipe after draining; an independently started Server keeps its own lifetime.

### Settings card layout — 2026-09-10

Decided: darker settings cards, no repeated category titles, one permission
card per app/plugin, inset actions and empty descriptions, and a column matching
the chat composer in desktop and Server. Plan 08, **Settings card layout**.
The same decision includes section headings on Server pages, management
footers outside cards, and dropdown placement and contrast. Plan 01,
**Explore list and controls**, removes the curated Explore section and puts
search and sort on one line (2026-09-10).

### Settings headings and native file grants - 2026-09-10

All current and future settings groups have section headings, with equal first
heading spacing and stable shared column alignment (plan 08). Slider tracks
remain visible against recessed cards. The utility model menu lists only actual
models. One Grant access button offers File and Folder in a shared shell menu,
then opens the native picker and a compact app/plugin list. Recipient and editing
controls use the existing Toggle component. The popup focuses its heading on
open, without an automatic outline on the editing switch. One final action
submits the selected recipients (plan 08, clarified 2026-09-10).

Grant popup alignment (2026-09-10, plan 08): recipient logos use the heading
and description left edge; all switches share one right edge. A hairline
separates the editing control from the recipient list.

Grant popup sizing (2026-09-10, plan 08): standard settings-button sizing in
the footer and a bounded recipient scroll area, with actions remaining visible.

### Chat message edges and search interaction - 2026-09-10

Sent and streamed message edges align with the timing summary's inner text
edge. Search fields share centered idle hints, left-aligned focused input,
icon clearance and whole-field focus. Plan 08, **Chat message edges and search
interaction**.

### The profile mark opens the web login, with no menu - 2026-09-11

Q22 and plan 03 D1 are reversed. The profile mark draws no menu: a press
opens the account's web page in the browser directly. While no account is
linked it starts the link and opens the approval page; while a link is in
flight it opens the same approval page again; once linked it opens the account
service's site. `GET /account` names the service's origin for that. Nothing
opens where the platform names no account service, which is every build until
slice 03-7 lands the live origin. Cancel leaves the desktop with the menu, and
`DELETE /account/link` goes with it; a link in flight expires on its own
ten-minute clock. Unlink stays in `hearthscale account unlink` and the
computer list stays in the Providers page.

### The composer's level menu is three rows - 2026-09-11

Plan 05's picker keeps its four options and two foot lines in settings. In
the composer the same control is plain: Manual, Auto and Skip all, with no
_Follow the global level_ row, no words under a row and no foot lines. The
check sits on the level in force, and a pick sets the app's own level.
_Follow the global level_ is set from the app's settings page.

### The levels are Supervised, Auto and Full access - 2026-09-11

Plan 05's level names change in every surface: Manual is **Supervised**, Auto
stays **Auto**, and Skip all is **Full access**, marked by an open lock in
the surrounding ink rather than an orange shield. The ids `manual`, `auto`
and `skip` stay. Wherever the level is set, the control shows the mark with
the level's name and a chevron, as text until it is pressed, when it takes
the glass plate; each menu row carries one line under its name. The
composer's menu of 2026-09-11 keeps that line and stays without the follow
row and the foot lines.

### The level menu has no foot lines - 2026-09-11

Plan 05's two foot lines under the level menu, the floor and the unfenced
shell, are gone from every level menu. The floor is documented on the
permissions page; the unfenced state is stated by the sandbox card. The
settings menus keep _Follow the global level_ above the three levels.

### Auto review: the judge table, its examples, and the reviewer's card - 2026-09-11

Plan 05's Auto review keeps its two stages and changes in three places. The
judge parses with tree-sitter-bash through web-tree-sitter, because the
`mvdan-sh` package is deprecated and its successor exposes no command nodes.
Its table grows from a dozen read-only shapes to about a hundred and forty
rules, ported from Answer.AI's `safecmd` (Apache-2.0): reading, searching and
reporting commands, git's reporting and working-tree commands, files and
folders under the working directory, package managers reporting, and
toolchain versions, each rule naming the flags that run a program or reach
elsewhere. Every rule carries the commands it must accept and the commands it
must not, and the platform runs them at boot and refuses to start on a rule
that fails its own examples; that is the rule table's only test, and it is
not a test suite. The reviewer runs on the session's own chat card, not the
utility card, which stays for folding and naming sessions. Its instructions
take their risk vocabulary from Claude Code's published auto-mode rules, cut
to the shell. The approval rate is not measured.

### Auto and Full access never ask - 2026-09-11

Plan 05's level table is replaced. Only Supervised raises a card. **Full
access** runs everything a conversation can answer, anywhere on the computer,
and reviews nothing; the protected paths no longer ask at it. **Auto** runs
what stays inside the app's workspace and granted folders, reaches websites
and every connector without a card, and has every shell command, and every
file read or change beyond those folders or inside the protected set,
reviewed by the session's model: low risk runs, high risk runs only on an
explicit ask, too destructive never runs, and what is not cleared is refused
with the reviewer's reason told to the agent. The rule that the model is
never told of a refusal is dropped with the card it protected. The file kit
opens any path at Auto and Full access, so the gate, not the kit, decides.
Deletions are shell commands and are reviewed like any other. Supervised is
unchanged.

Found the same day: three in-conversation cards still bypassed the level —
the sandbox violation that names a host, `sessions.spawn`, and the first
`schedule` — and now Auto and Full access answer all three. The reviewer's
instructions are cut to six lines and its transcript sets the user's latest
message apart, because on a 4B model the long instructions read an explicit
ask as neutral; the review runs at temperature zero, which the completion
request now carries, so two identical asks get one verdict.

### Schedules is the default app, drawn by its own UI - 2026-09-11

Q61's plugin becomes the one default app, with a main view and a
many-instance panel drawn by its own `ui.js`, where every app's schedules are
listed, authored, paused and removed and each schedule's runs are read; the
Schedules settings page and the per-app section go. Plan 07's deferred
"authoring in settings: never" is reversed. The desktop draws no schedule
surface of its own: every seam the app needs is a platform capability any
app may use — a panel for every app, panel instances, the page opening tabs
and sessions, the consented `scheduler.all` capability, `extends` blocks
addressed by app id, the read-only catalogue calls, and the typed
`AppClient`. Plan 07, **Schedules as the default app**.

### An app bundles React and the design system - 2026-09-11

An app's UI is React with the components of `packages/ui`, built by vite into
its one `ui.js` and `ui.css`; the realm still serves no JavaScript from
`/ui/*`. A few hundred kilobytes per app is the accepted price. The
scaffolder writes that template.

### Extends: data offered to another app by id - 2026-09-11

A manifest may carry `extends`, keyed by the id of the app extended, holding
data whose shape that app defines; the platform stores it and interprets
nothing; the extended app reads every block addressed to it. It joins
connectors (tools attached by the user) and placed panels (a surface placed
by the user) as the passive third relation between apps, and the click that
acts on the data is the consent.

### A realm is a guest of the shell page - 2026-09-12

Plan 06's app-drawn body moves from a native view above the page to a guest
element inside it, the way the browser panel is hosted, on the app's own
partition with the same platform-served document and the same preload; the
main process admits a guest whose source is a realm document, pins it to
its partition and its document, and refuses the rest. The shell tells a
guest its slot directly and hears its ready; no bounds cross to the main
process. The reason is the class of bug a native view brings: nothing the
page draws clips or covers it, so every shell surface that met one, the
grip, the panel's edge, its maximise, dialogs and tips, needed its own
rule, and the next one would too. As a guest, an app's panel is the panel
primitive a conversation's panels are, and a maximised panel's glass shows
the app's view beneath it. The earlier rules, the clipped bounds, the grip
margin, the main view coming down under maximise and the tips beside their
buttons, are deleted. One guest per app draws every instance of its panels,
so a switch between two of its tabs changes the slot, not the page; a
switch of app loads that app's page. The dev-run capture hook captures
guests. Plan 06, dated note under **What a panel can reach**.

### The panel is the same for an app's view as for a conversation - 2026-09-12

An app's panel view stops short of the grip strip on the panel's left
edge, so the edge line shows and the pointer takes the grip, as it does
over a conversation's panels. A dragged width runs from a quarter to
two thirds of the content area, so the main view keeps its shape; the
maximise button is the way to the whole width, and while the panel is
maximised the main view's app view comes down. The view resizes live
under the drag, one frame behind the page at most; no still picture
stands in for it. Plan 06's panel section.

### A schedule's run can always be stopped, and any schedule paused or deleted - 2026-09-13

Settled with Simon, after a declared schedule's row offered Run now alone
while its run was going. A row's menu always holds Pause or Resume and
Delete, and Stop in place of Run now while a run is going, whatever the
schedule's origin. A declared schedule's rhythm and words stay its
manifest's; its pause and its removal are the record's, kept by id, so a
paused one stays paused across loads and a removed one does not come back
until its app is forgotten. One run of a schedule goes at a time; a fire
that meets one still going records a skip. Run now answers as the run
starts, and the Schedules app hears a run start or end, so the row says
Running at once. The panel's Remove shows on a declared schedule too. The
sidebar's apps stand 10px apart in both states, the same as a block's last
session stands from the next app. Plan 07's schedules section, dated
2026-09-13, and plan 08's sidebar.

### Apps re-rank by drag in the sidebar - 2026-09-13

Settled with Simon. An app row drags like a session row, on the same
press-and-move gesture, and lands among the other apps. While it is held
every session block closes, so the list is apps alone, and the dragged row
keeps the place it was taken from: the scroll's top and bottom paddings
take the height the closing blocks give up, in step with the same
transition, so the rows above gather down onto it and the rows below
gather up, and the space above may stand empty for the drag. The row
follows the pointer within the list; the others slide a slot aside as it
passes. On release the row settles into its slot first, then the order
changes and every block that was open reopens. Escape, the window losing
focus, or the pointer leaving the document put it back the same way. The
release fires no click on the row. The order is the window's view state,
kept in localStorage beside the collapsed state and the open projects; an
app the order has not met follows in the catalog's order, and the rail
draws the same order. Plan 08's sidebar.

### A realm's view is cut to the page's clipping, and toolbar tips open beside their buttons - 2026-09-12

An app's view is an operating-system view above the page, which no
`overflow: hidden` on the page cuts. The slot that reserves its region
therefore reports bounds cut to every clipping ancestor and watches those
ancestors for size changes, so a panel closing, sliding or being dragged
narrows the app's view with it, to nothing when the panel is shut. For the
same reason a toolbar tip opens beside its button, inside the toolbar row,
where the row below may be an app's own view. An app's page sits centred in
its view the way a conversation does. A time is picked from ten rows before
the list scrolls. Plan 06's panel section carries the views; plan 09 the
tips.

### Focus and selection never wear the accent - 2026-09-12

No control takes an accent outline when it is pressed, selected or
focused: the `--focus` ring is a neutral glass ring, a focused text field
turns to the glass button's edge and gloss, and a selected chip is a glass
button that darkens on hover. A long menu opens scrolled to its selected
row. The clock glyph is Remix `time-line` everywhere, the Schedules app's
icon included. A time is picked from the quarter hours of the day and a
one-time date from the next ninety days, in the shell's own menus; no
native picker is drawn. An app's panel slot draws on the shell's glass
rather than the window colour, and a resize moves a realm's bounds without
re-sending its slot. Plan 09 carries the design vocabulary; plan 07,
**Schedules as the default app**, the app.

### The Schedules list's rows, its row menu, and the column beside a panel - 2026-09-12

Settled with Simon, from the ChatGPT scheduled-tasks screens he attached.
Every schedule, run and suggestion is its own card, led by the mark of the
app it fires in, with the rhythm and the next fire on the line under the
title; a suggestion shows its rhythm beside its title and one line of its
prompt, cut with an ellipsis. A row's overflow mark, shown on hover, holds
Run now, Pause or Resume for a created schedule, and Delete in the
destructive colour behind the panel's confirm; a declared schedule offers
Run now alone, since the core re-derives it from its manifest. The panel
carries no pause switch. The core fires one trigger on demand through
`schedules.runNow`. An app's page hears its slot restated through
`client.slot`, which is how the main view learns that a panel stands
beside it: the Schedules list then drops its heading, leads with the
filters and Create, and puts the search under them. An app panel never
draws narrower than 420px, and the main view keeps 592px, the width of
that top line, where the window has room. A card's first and last rows
round their corners to the card's. Plan 07, **Schedules as the default
app**.

### The realm bridge's small rules - 2026-09-12

Settled while the Schedules app was built, for every app's page. A backend
refusal reaches the page as the backend's own message, carried as a value
across the bridge rather than as an IPC error. An app event reaches the page
under the bare type its backend emitted. `panels.open` on a key already open
focuses it and takes the title given; `panels.close` names one instance by
key, or the fresh one opened without a key. The launcher row and a fresh
instance's tab both carry the manifest's panel title. The install copy of a
bundled app and the packaged client leave the page's `ui/` source out; the
scaffolder writes that `ui/` template with the same Vite build. A one-shot
whose instant has already passed is refused. Plan 07, **Schedules as the
default app**, dated note under slice 17.

### Apps have a switch, and disabling Schedules stops the timers - 2026-09-11

An app's page carries a switch in its header in place of the Disable button,
as a connector has. Disabling the last enabled app that holds
`scheduler.all` suspends every timer; enabling one resumes them with the
usual catch-up.

### The merge before the plan is complete - 2026-09-14

`feat/greenfield` fast-forwards into `main` with the blocked slices of
`NOT-BUILT.md` unbuilt, so the site, the api and the release feed run on the
real host while the rest is built against it. This is not a launch. The rule of
2026-09-05, "merges to `main` once the launch plan is built, and not before", is
superseded, and work continues on `main`. The database cutover runs as plan 03's
B2a writes it: `DROP SCHEMA "hearthscale" CASCADE;` by hand, the personal site's
tables untouched. The old accounts, devices and conversations go with it; the
waitlist table held no rows.

### An unsigned Windows release reaches the feed - 2026-09-14

Until an Azure Trusted Signing account exists, the Windows leg of `release.yml`
builds and publishes unsigned binaries, and SmartScreen warns on them. Plan 10's
rule that an unsigned build never reaches the feed holds for macOS alone, where
Gatekeeper refuses one outright. Plan 10, slice 7.

### The waitlist is deleted - 2026-09-14

The Hearth Agent waitlist leaves the marketing page, the api and the schema
(`0012_waitlist_dropped.sql`). The Download button links the feed's `latest`
asset for the visitor's platform, Linux included, from the day the site deploys
from `main`, before the first release exists. Plan 10, **The feed is a public
releases repository on GitHub**.

### The deploy is manual - 2026-09-14

`deploy.yml` runs on `workflow_dispatch` alone; a push to `main` deploys
nothing. Work lands on `main` commit by commit, and the site and the api ship
when Simon dispatches the workflow. Plan 10, slice 9.

### The first releases are Windows and Linux - 2026-09-14

The macOS leg leaves `release.yml` until its client signing pass is verified on
a runner, so the release job assembles Windows and Linux alone and the
`latest/download/` URLs of the macOS assets answer 404 meanwhile. The
certificate that signs macOS when the leg returns is Andreas K.'s Developer ID,
accepted by Simon. Plan 10, slice 11.

### The engines download at install, pinned per release - 2026-09-15

No engine ships inside a package. `engine-set.json` still pins one build per
row with its checksum, and marks the row a machine of each architecture takes
for a kind `default`; the daemon fetches the default rows it lacks into the
data root on its first boot, on every platform, and starts its text engine on
them. The CUDA and ROCm packs stay downloads the user chooses. The rule of
2026-09-05 (Q99), "the installer carries the default engine set for the
platform, because a first run must fetch nothing more", is superseded: the
install itself needs the network, so an offline first run was never on offer.
"Latest upstream at install" was considered and refused: a build nobody tested
against the catalogue and the survey would reach users first, and every install
would hit GitHub's rate limits directly. The pins move with the app version, as
before. Plan 01, slices 1 and 13; plan 10, slice 6; `tools/release/catalog.mjs`
replaces `engines.mjs`.

### The installer surveys the machine and offers the tier - 2026-09-15

After the package is on disk, the Windows installer starts the Server it
installed under its own lease — the stdin pipe the client also holds — watches
the Server fetch the default engines, reads its survey, and shows one receipt:
the graphics device and its memory, the tier, the tier's models with their
sizes, and the CUDA or ROCm pack when the device's make earns one. The forward
press downloads it all; a **Skip the models** press downloads the pack alone,
under the line "You can pick any model later in the Server settings." The pack
is never a question. The installer then ends its lease and hands over to the
client, which starts a Server of its own. Two rules turn with it: the daemon no
longer pulls the tier by itself on an empty library (plan 12's note Seven of
2026-09-09 is reversed; the receipt asks on Windows and the models step asks
elsewhere), and the tier's membership is on the wire as `tierModels` on
`GET /control/models`. What was started is finished: a pack asked for is
recorded as wanted in `engines.json` and fetched on every boot until it is on
disk, and a model pull cut off part way resumes on boot from the part files it
left, so an installer closed mid-download completes itself the next time the
app runs. The first card is the install folder with a folder
dialog, in place of the two-line "Where it installs" card, so 10-6's `/D=`
chooser exists. Plan 10, slice 6; plan 12, slices 1 and 2.

### Direct model operations for apps - 2026-09-15

Apps must be able to request platform-mediated model operations without an
agent or chat session. This is a required SDK capability for non-chat and
text, image, audio and video applications, subject to installed provider
support. Hearthscale retains model routing, execution-location policy,
credentials, permissions and operation records; agent execution retains the
core loop. The 2026-09-06 prohibition on direct calls is superseded. The SDK,
wire and non-session lifecycle contracts remain unbuilt. Plan 02,
[Direct model operations for apps](02-cloud-subscriptions-model-picker.md#direct-model-operations-for-apps),
owns the requirement; plans 01 and 04 share its inference and harness
boundaries. Listed in NOT-BUILT.md.

## Desktop onboarding sequence and Server explanation — 2026-09-15

Adopt plan 12's **Explain the product before installing Ash**: overview, Server,
optional account, privacy/security, conditional model readiness, then apps and
Ash's Marketplace installation. Explain iroh and encrypted relay traffic on the
Server page. Automatic offline LAN discovery is required but incomplete in the
desktop; plan 03's **Offline discovery of nearby Servers** records the missing
path, and NOT-BUILT tracks it. Do not promise it in shipping copy until verified.

## Schedules is enabled by the first app that recommends it — 2026-09-17

A fresh install shows no app in the rail until one is installed from the
Marketplace. The bundled `schedules` plugin is enabled, without a card, when
the first app recommending it (Ash) is enabled, and is attached to it then.
Plan 07, **Schedules as the default app**, carries the dated note.

## Ash installs from the Marketplace, not the first run — 2026-09-17

The client's first run explains apps, plugins and connectors and ends with
**Finish**; it installs nothing. Ash, like every app, is installed from the
Marketplace. This replaces the Ash install step of **Desktop onboarding
sequence and Server explanation** above; plan 12's **The pages as designed
with Simon** records the pages.

## Paper Shaders for imagery and backgrounds - 2026-09-15

Plan 09, **Paper Shaders for imagery and backgrounds**, adopts the full Paper
React shader library through `@hearthscale/ui/shaders` for desktop and website.
The first use is the gold Heatmap in the first desktop onboarding picture;
its image is the Hearthscale mark (`apps/landing/public/mark.svg`, matching
`web/brand/mark.svg`), bundled locally. The shared recipe respects reduced motion. Additional
website placements are not selected yet.

## The site and the web app are redesigned from a clean sheet — 2026-09-17

Everything in `apps/landing` — the marketing page, the documentation pages —
is deleted, and nothing of it is reused in the redesign; the favicons, which
still carry the unchanged mark, move to `web/brand/`. The
api's link page, the one sign-in the product has, stays as it is until its
own redesign. The design-system components only the site rendered
(`ChatBubble`, `HearthAvatar` and its rig, `StatusDot`, `MenuGlyph`,
`ChevronUpGlyph`) are deleted with it. Plan 11's pages and 03-7's legal pages
wait on the redesign; NOT-BUILT.md carries the register.

## Pricing, as the site states it — 2026-09-18

Hearthscale is free, with no account and nothing that runs out, and so is
Ash; apps in the Marketplace set their own price. Development is
user-supported: an optional Supporter plan at 5 USD a month for individuals,
and a licence for organisations at 20 USD per user a month or 200 USD per
user a year. Cloud models and every other paid service stay undecided. Set
by Simon for the site's pricing page; it will evolve, and the page follows.

## The sign-in page — 2026-09-18

The nav's Account link opens `/account` on the site: "Log in or sign up",
with Continue with Google, Continue with Hugging Face and Continue with
GitHub, then email and password, all through Better Auth, which hashes the
passwords itself. Each social provider is offered only when its credentials
are set. The method a browser last signed in with is marked "Last used", from
the cookie Better Auth's last-login-method plugin leaves; it names a method
and nothing more, and it never signs anyone in by itself. Signed in, the same
page offers Log out and Delete your account, and nothing else: there is no
account page, because nothing about the person is stored beyond the row the
account is. Deletion asks the password where there is one, and needs a
session under a day old where there is none. A forgotten password is reset
through Better Auth's standard link, sent by mail through Resend, and the
page offers "Forgot your password?" only where the api can send mail; a
magic link is not offered, because a password needs no mail on the day and
a reset does. Set by Simon; plan 03's "no separate account site" stands for
everything but this page.

## The legal pages — 2026-09-18

`/legal/privacy` and `/legal/terms` exist on the site, in the shape of Atomic
Chat's pages and in Hearthscale's words: local by design, an optional account
and exactly what it stores, the sign-in providers, the reset mail, the
Marketplace, the paid plans, and the limits of liability. They stand without
the navigation bar and with the footer, like the sign-in page. The operator is
Simon Ole Wagenfuehrer, the contact is X / Twitter, https://x.com/HearthscaleAI,
and the governing law is that of the jurisdiction where the developers are
located, as Atomic Chat words it. These two are the site's legal pages; no
security page is written or wanted (2026-09-20). Google's consent screen is
pointed at the two addresses once the site is deployed.

## The enterprise page — 2026-09-18

`/enterprise` offers Hearthscale to organisations in the shape of LM Studio's
page with Obsidian's supporting-organisations block: the offer on the left,
the Enterprise licence with its two prices and the way to the pricing page,
and on the right a form — name, work email, organisation, message — that the
api passes on to the inbox by mail with the writer as reply-to. There are no
supporting organisations to list yet, so none are. The form stands only while
the api can send mail to an inbox; until then the page points at X / Twitter.

## The documentation — 2026-09-18

The documentation lives at `/docs` in the shape of Fumadocs on the site's
own stack, in Fumadocs' own grid: the sidebar hugs the left edge and holds
the search field (the desktop's own, whose placeholder sits centred and
slides left on focus; typing turns the chapters into the pages and headings
that match, with no dialog and no shortcut), the picker between the roots
— Desktop app, Hearthscale Server, Command line, Marketplace, each with its
icon and description — and the chapters, where a folder opens and closes
and the folder holding the page shows a guide line. The page column is
centred, with the crumbs, the title, "Copy Markdown" and the "Open" menu
that hands the page to ChatGPT, Claude, Cursor or Hearthscale with the
prompt "Read <url>, I want to ask questions about it.", the body, "Last
updated on" the page's last commit date, "How is this guide?" with Good
and Bad and a message that the api keeps in the `docs_feedback` table, and
the pages either side as two cards, one across the width when only one
exists. The contents column draws one line through its headings, lit
beside the headings on screen and sliding as the reading moves. The
coloured field stays under the sidebar; the page stands on the window
colour. A root is a folder under `apps/landing/docs/` whose `meta.json`
sets `root: true` with its title, description and icon; a folder is a
group with `defaultOpen` and an index page of its own; a folder's
`meta.json` orders its pages the way Fumadocs' does (`---Label---` for a
separator, `...` for the rest, `[Text](url)` for a link, `!name` to leave
one out). Beyond plain Markdown a page may write `:::callout` in five
types with their icons, `::::cards{cols}`/`:::card{icon}`,
`::::tabs`/`:::tab`, fences side by side with `tab="…"`, `::::steps`/
`:::step`, `:::accordion`, a code fence with a title, line numbers or no
copy button, coloured by Shiki in the GitHub themes, pictures, and a
heading with its own `{#id}`. Every address is slashless:
`/docs/<root>/<page>` is the page, `/docs/<root>/<page>.md` its Markdown,
`/docs` leads to the desktop app's index, and `/docs/manifest.json` holds
the roots with every page's headings and date, for the desktop client.
The dates come from git: `scripts/docs-dates.mjs` writes
`docs/last-updated.json` before the site builds, on the machine that holds
the history. The docs pages carry no nav bar and no footer. This supersedes plan
11's "no search", "no copy button" and "no in-app documentation viewer":
the client shows the same pages in a documentation mode of its own — the
Help button and every `?` open it, the sidebar holds the chapters and a
search over titles and headings, the page is read live from the site —
and registers `hearthscale://`, answering `prompt?text=…` with a new
session that carries the text as its draft.

## One accent in both schemes — 2026-09-18

The accent is `#ff9d2e` in the light scheme as in the dark: the link
underlines, the contents line, the switches and the window frame carry
the same gold everywhere, on the site and in the client. The light
scheme's darker orange is gone.

## Task-led desktop, Server and developer guides — 2026-09-18

Requested: replace the public docs with release-quality workflow guides, using LM Studio Bionic as the editorial and visual reference, with plentiful light-mode product screenshots. Cover Hearthscale Server and begin developer documentation for apps, plugins and connectors; leave CLI and Marketplace guides until those flows are ready. The content and figure conventions live in plan 11, **Task-led desktop, Server and developer guides**.

## The marketplace — 2026-09-19

Decided over 2026-09-18 and 2026-09-19, and written as plan 13, which replaces
plan 07's registry, hosting and publishing design. One catalogue of four kinds —
app, plugin, connector, theme — with kind computed and one to three categories
per app or plugin from a fixed list, and a payment kind (free, optional, paid)
as a disclosure and never a price. The catalogue lives in Postgres and the api
serves it live, to the desktop at `hearthscale.com/api/market` and as the site's
own `/marketplace` pages rendered on every request; the registry repository,
the crawler, GitHub Pages and `apps.hearthscale.com` are not built. Publishing
is Obsidian's shape with no human step: sign in with GitHub, submit a public
repository once, and every release whose tag equals the manifest's version is a
version; a five-minute conditional poll and a dashboard button find it. The
developer's own release hosts the zip and the api records its hash; the icon,
the screenshots and the README are files in the repository at the tag and
nothing is mirrored. The scan reads the built code alone — the archive, the
manifest, the imports, dynamic code, undisclosed hosts, concealment, the
pictures — and an error withholds the version; a developer may add a source
repository through the Hearthscale GitHub App and a build on GitHub's runner
that matches earns the "Build verified" mark, optionally. Install means
enabled, and an update whose facts did not widen applies itself; a widened one
parks as before. Logos are drawn in full colour as images in the store and in
the sidebar. Themes are a fourth kind with an id and a version, packed by the
same command, installed by the client into its own themes folder. The store is
one component set in `packages/ui` drawn by both hosts, with the filters in one
horizontal row and no sidebar; the desktop's settings page for it is deleted.
Paid gating waits on pricing (`docs/SOMEDAY.md`). The look is Simon's design
pass after the technical build.

### Folder-only documentation sidebars — 2026-09-19

Answered: use collapsible folders, no separator headings, and icons only for
documentation roots and linked pages. Align Marketplace and publishing prose
with the desktop guides and check it against the implemented publishing flow.
Plan 11 records the decision; plan 13 remains the publishing contract.

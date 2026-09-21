# What the launch plan did not build (2026-09-09)

## The register against the tree — 2026-09-21

Every plan was read again against the code on 2026-09-21, after the last
build slice. This section is the account a reader trusts: what is not built,
what is built differently from its plan's words, and what the audit found in
the tree that no plan names. The dated sections below it are the log of each
verification as it happened, and the numbered sections at the end are its
older indexes; where one of those contradicts this section, this section wins.
The plans' own "Where we stand" sections are surveys of the tree as it was on
2026-09-05 and read as history.

**Not built, and why**

| What                                                                                                                                                                             | Plan / slice                      | Why                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows signing, and the elevated sandbox step with it                                                                                                                           | 10 · 7                            | No Azure Trusted Signing account; the two installers, the client package and the Server bundle ship unsigned                                                                                                                                                                                 |
| The macOS leg: packaging on a runner, signing, notarisation, and anything macOS at runtime                                                                                       | 10 · 10, 10 · 11, 01 · 14, 05 · 5 | The leg was removed from `release.yml` before v0.1.0 (last form at `c9ee158`); the `mac` block and `after-pack.mjs` are in the tree, no runner builds them, and no Mac is in the room. The engine set has no whisper.cpp row for `darwin-arm64`, so a Mac would have no transcription engine |
| The device authorization grant, and the client id of the GitHub connector row                                                                                                    | 07 · 5, 07 · 12                   | No connector GitHub App; `oauth.ts` refuses with "the device authorization grant is not built" and the seed's GitHub row carries a placeholder id                                                                                                                                            |
| vLLM and MLX as managed-Python runtime packages                                                                                                                                  | 01 · runtime extensions, slice 5  | No Linux NVIDIA box and no Mac; their servers have no model routes, so the one-process-per-model arm of the server shape has no runtime to shape it against                                                                                                                                  |
| Adapter composition and model-specific custom code as packages                                                                                                                   | 01 · runtime extensions           | Deferred inside the section; nothing declares either                                                                                                                                                                                                                                         |
| The Windows Job Object over the runner                                                                                                                                           | 01 · 11                           | Supervision is a recorded-pid sweep (`children.json`) and process groups; the slice's Job Object was never written                                                                                                                                                                           |
| The daemon's own tier pull on an empty library                                                                                                                                   | 01 · 13                           | Reversed 2026-09-15: the installer and the onboarding offer the tier; `daemon.rs` fetches engines only                                                                                                                                                                                       |
| `DELETE /account/link` and a Cancel control on a link in flight                                                                                                                  | 03 · 3, 03 · 5                    | Four account routes are registered; `AccountClient.cancel()` is called only at shutdown. The plan's slice text and its route table still list both                                                                                                                                           |
| Offline discovery of nearby Servers over mDNS                                                                                                                                    | 03 (2026-09-15)                   | The Rust sides register mDNS; the platform's iroh dialer does not, and no surface lists a nearby Server                                                                                                                                                                                      |
| Long-running job and live-stream semantics for an app's own inference, and a public contract of plan 02's                                                                        | 02 (2026-09-15)                   | `ctx.inference.run(slot, request)` answers one request at a time; the rest waits on an app that needs it                                                                                                                                                                                     |
| The tool-round cap                                                                                                                                                               | 04 (register §4)                  | `packages/agent/src/loop.ts` runs `for (;;)`; the budget is tokens, not rounds                                                                                                                                                                                                               |
| Realm idle eviction; the 64-origin favicon cap; the per-entry character count cached by entry id; `webFrame.clearCache()`                                                        | 10 · 2, 10 · 3                    | Realms became guests of the shell page and `siteIcons.tsx` was deleted, so the first two have nothing left to evict or cap; the character count is a tail measure since the last usage, and the clear was gated on a scenario never run                                                      |
| The `shippable` allow-list on the deploy                                                                                                                                         | 10 · 9                            | `deploy.yml` is one `workflow_dispatch` job; a push deploys nothing (`OPEN-QUESTIONS.md`, 2026-09-14)                                                                                                                                                                                        |
| The install page's platform lines: the versioned NSIS package, libfuse2, the AppArmor command, the `apt` line, "do not extract the AppImage", "install over the current version" | 10 · 6, 10 · 12, 10 · 13, 11 · 10 | `apps/landing/docs/app/start/install.md` is 47 lines and names none of them; they were lost with the 2026-09-17 site rebuild                                                                                                                                                                 |
| The group headers' marks in the settings nav                                                                                                                                     | 08 · 6 (decision 16)              | Removed in the 2026-09-10 card pass (`48a796ae`); `NavHeader` draws words only and `integrations` is no longer an interface role                                                                                                                                                             |
| `llms-full.txt`, and `app.schema.json` served at its `$id`                                                                                                                       | 11 · 7, 11 · 8                    | Neither is emitted by `prerender.mjs`; `tools/create-hearthscale-app` writes a `$schema` URL that answers 404                                                                                                                                                                                |
| The build-time link check over `shell/docs/map.json`, the twins and `llms.txt`                                                                                                   | 11 · 11                           | Nothing outside `apps/desktop` reads the map; `vite-docs.ts` validates front matter and `meta.json` names only                                                                                                                                                                               |
| Publishing the documentation on the live host                                                                                                                                    | 11 · 12                           | The last live verification (2026-09-14) predates the rebuilt site; no deploy has run since                                                                                                                                                                                                   |
| The Server download's step list in Simon's hand                                                                                                                                  | 12 · 1                            | The client's five pages are his (2026-09-17); the installer's one card carries the placeholder wording                                                                                                                                                                                       |
| The scratch-profile walkthrough on three platforms                                                                                                                               | 12 · 2 (C5)                       | Run on Windows through the dev desktop only                                                                                                                                                                                                                                                  |
| The design pass over the store                                                                                                                                                   | 13 · 14                           | Simon's own                                                                                                                                                                                                                                                                                  |
| Recoverable app adoption, and the market's adoption phases for an app with slots                                                                                                 | 13 (2026-09-20, 2026-09-21)       | The install phases are unchanged and `stageAndSwap` is one transaction, as those sections state                                                                                                                                                                                              |
| The DesignSync upload, and previews for twelve mapped components                                                                                                                 | 09 · 13                           | `/design-login` needs an interactive terminal; 158 components are mapped and 146 have a preview                                                                                                                                                                                              |

**Built differently from its plan's words** (the plan text was not rewritten;
each plan's "State against the code — 2026-09-21" section lists these for it)

| What                                | Plan             | The truth                                                                                                                                                                                      |
| ----------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The per-model settings route        | 01 · 6           | `/local/models/{publisher}/{model}/settings`, not `/defaults`                                                                                                                                  |
| The pin                             | 01 · 7           | Residency state, not a flag in `model.json`                                                                                                                                                    |
| `sessionKey` on the request         | 02               | Never landed; plan 01 made it conditional on the prompt-cache bench and the bench chose otherwise                                                                                              |
| `InferenceError` and its codes      | 02               | Live in `packages/platform/src/inference.ts` and `packages/contract/src/control.ts`, with the contract's wider code union, not in `generation.ts` with six codes                               |
| `ctx.models`                        | 01, 02           | Both plans say it is deleted; a read-only `ctx.models.for(app)` exists and the Schedules app reads it                                                                                          |
| An app names a model                | 02               | "No app brings a model" stands for agents; an app's inference slots name exact files since plan 01's runtime-extension slice 2                                                                 |
| The approval page's sign-in         | 03 · 2b          | The email code, not Google; GitHub and Hugging Face sign in too                                                                                                                                |
| The account menu                    | 03 · 5           | Deleted 2026-09-11; the title-bar mark opens the account page on the site                                                                                                                      |
| The command parser                  | 05 · 3           | tree-sitter, not `mvdan-sh`                                                                                                                                                                    |
| The floor of asks                   | 05               | Full access answers everything, Auto reviews and never asks; the plan's "the floor holds" table and its slice 2 three-way branch describe the earlier design (`OPEN-QUESTIONS.md`, 2026-09-11) |
| The reviewer's card and its failure | 05 · 3           | The session's chat card, and a review that throws refuses rather than asks; Auto reviews out-of-reach file reads and writes as well as commands                                                |
| The level names                     | 05 · 1           | Supervised, Auto, Full access                                                                                                                                                                  |
| The thumbnail size                  | 08 · 3           | Asked at 512 px, not 64                                                                                                                                                                        |
| The onboarding row                  | 08 (decision 19) | "Show onboarding" and "Show", not "Onboarding" and "Re-open"                                                                                                                                   |
| The nav's pages                     | 08 (decision 2)  | Seven core pages; Schedules is an app and the Marketplace a window mode                                                                                                                        |
| One token vocabulary                | 09               | `.hs-app` is gone since 2026-09-17; the landing wears `.hs-shell`                                                                                                                              |
| The hand-drawn icon exceptions      | 09, README       | One remains — the four caption rectangles — plus the vendor logos of `BrandMark`; the landing's `icons.tsx` went with the site                                                                 |
| The focus ring                      | 09 · 4           | `var(--btnhov)`, not `var(--accent)`                                                                                                                                                           |
| The engines in the install layout   | 10 · 4           | None; every engine is fetched on first boot (2026-09-15)                                                                                                                                       |
| The Help button                     | 11 · 5           | Opens the client's documentation mode, not the system browser                                                                                                                                  |
| The documentation's shape           | 11               | Slashless URLs, a `<path>.md` twin, search, Copy Markdown, feedback, `meta.json` ordering, 47 pages under five roots; the plan's design section describes the site deleted on 2026-09-17       |
| Screenshots per release             | 13 · 6           | Ten, not five                                                                                                                                                                                  |
| The release watch                   | 13 · 6           | In `registry.ts`, not a `watch.ts`                                                                                                                                                             |

**Found in the tree by the audit, named by no plan** — each is a small
defect or a rule-2 leftover, left for the next pass:

- `Shell.tsx` prefers the app id `ash` in the `hearthscale://prompt` handler,
  against plan 04's "nothing hard-codes an app id".
- The transcript has no row for the `find` core tool; a call draws the
  fallback word and the `wrench` mark.
- `packages/contract/src/app.ts` declares `contributes.settings`, which
  nothing reads; `packages/platform/src/account.ts` keeps `'no-api-base'` in
  the `LinkResult` union, which nothing returns; `--mark-hi`/`--mark-lo` are
  emitted and read by nothing.
- The onboarding's account step maps every refusal but 502 to "This computer
  names no account service", which misdescribes `secret-store-unavailable`.
- `shell.css` carries one `!important` in the base layer (`.hs-docs-code pre`),
  which no theme can override.
- `--switch-*` tokens, `NavHeader`'s `first` prop, the `LevelRow` and
  `SandboxCard` extractions, `/v1/rerank`, the kind-scoped store addresses and
  the versions route exist and are recorded only here.
- `tools/create-hearthscale-app` writes a `$schema` URL that answers 404 (the
  slice 11-8 row above).

**Corrected on 2026-09-21 in the documents**: the README's planning-time
statements (coding not started, the merge to come, no CI, the macOS runner, the
slice counts, the blocked table, the deferred tables), every plan's head, the
rows of this file's numbered sections that had gone false, `SOMEDAY.md`'s fired
triggers, and the root `README.md`, `AGENTS.md` and `CLAUDE.md`.

## Review pass over the runtime-extension slices (2026-09-21)

The six slices were read again against the ground rules and reworked in
one commit. On the daemon: one plan record shape (`verified` in place of a
compatibility block and a probe field, an identity with named fields, no
run-once clone of the base row), one `job::run` that owns the process on a
scoped thread, a shared `clock::unix_now`, a shared `fork_family` for the
two routes that read a fork, one `list_rows` for every catalogue write,
`ensure_space` that counts the runtime's bytes, and an engine listing built
from precomputed sets rather than a scan per row. On the platform: one
`prepareSlot` per slot whose refusal is a reason rather than a throw, so an
optional slot with no installable model stays unplanned with its reason on
the row while a required one refuses the enable; `holdInference` for every
write of the held plans; `declaredHeld`, which both the approve and the
repair start from, so a refused update keeps the plan the slot served from
and a slot the manifest dropped has its records deleted rather than
forgotten; a settle that persists on every move, not only when the old
record was still there; and a `PlanState` type the contract shares. A
version bump alone no longer prepares anything; only a changed slot does.

Verified on this machine after the rebuild, through the platform API and
the Server's local plane: the test app's held plan answered a chat; an
update to a file the repository does not publish beside a published one
passed the first over in the app log and installed the second; a shrink to
the unpublished file alone warned in the log and the slot kept serving its
held plan, with no record left behind on the Server; an update to another
file installed beside the held plan, moved the slot when ready, deleted
the old record and answered on the new model; removing the fork removed
its build and cleared the selection, adding it back listed twelve builds,
the build installed and selected, and a plan on it served Bonsai; a plan
for a download was cancelled one second after its approval, refused a
second approval, prepared afresh under the same digest and discarded with
no partial file; the desktop's app page read the slot's model, build and
source with `Ready`.

Known and left: the `artifact` digest a peer supplies in a plan's owner
is carried, not verified, so a paired machine's inbox shows "not from the
Marketplace" only on the requester's word. The three plan records on this
machine were rewritten by hand into the new shape; there is no migration.

## Updates, admission and the Unused badge — slice 6 verification (2026-09-21)

Built: an app update keeps the plan a slot serves from and installs the
new one beside it. A changed manifest on an enabled app — a version or a
slot — prepares the new plans and commits them; a slot that already serves
holds the new digest as `next`, and the platform moves the slot the moment
that plan is `ready`, deletes the record it served from, and names in one
notice each runtime the app stopped using. The move runs on the Server's
own `plan/changed` frame, relayed by the engine link as a platform event,
and again after a repair; the app's page shows the update's state on
the slot's row and the repair button follows it. Host admission counts
every router: the load cap is the host's, and the least recently used
idle model leaves whichever family holds it. The Server marks what nothing
names: a runtime family that is installed, recommended to this host by no
default row and named by no model record and no plan reads **Unused** with
its bytes on disk beside its Remove; a Hub download outside the curated set
that no plan names reads **Unused** on its row.

Verified on this machine through the desktop in dev mode and the rebuilt
Server, with a test app whose one chat slot moved through five files: an
update from `Q4_K_M` to `Q8_0` parked the app for the new fact, the
accept committed the new plan, the row read the held plan `ready` with the
update `installing`, a call during the download answered on the held
model, and when the plan became ready the slot moved, the old record went
and the platform stayed on llama.cpp with no notice; an update to a file
already on disk settled at once with no download; an update to another
gemma file downloaded, and the desktop's app page read "Update:
gemma-3-270m-it-GGUF Q3_K_M is installing" on the slot's row; the notice
that names a runtime the app stopped using fired when a slot moved between
two server families, a run this machine cannot repeat with one; an
update to a file the repository does not publish refused at the enable
and the app kept answering on its held plan. With the cap at two and models
resident on two server families, a third load evicted the least recently
used model from the family that held it and the pair served. A plan record
kept its build tag through a catalogue refresh that listed newer and older
builds. With a family's models and every plan naming it deleted, its
Runtime card read "Unused · 88.0 MB on disk", and the gemma files the
app's earlier plans installed read Unused in My models.

Two defects found and fixed on the way, both older than the slice: a host
whose IPC channel had closed took the whole platform down — `child.send`
without a callback raises an unhandled `error` on the child, and Electron
answers an uncaught main-process exception with a modal dialog that stops
every request until it is dismissed — so every host send now hands its
error to a callback and a host that cannot spawn logs rather than raises;
and a manifest change that parked an app for review stopped the host on the
previous record while the new record kept the dead handle, so the next
call sent into a closed channel. The badge marks this machine's
pre-plan Hub downloads Unused as well, which is the rule reading history it
was not written for; a fresh install has no such rows.

Not verified here: two physical hosts of different size, and Music3's
low-memory configuration, which this machine's memory does not reach
(slice 4).

## Forks as builds of a family — slice 5 verification (2026-09-21)

Built: every engine-set row names the GitHub repository its release comes
from, and the catalogue refresh reads each native family's repositories:
the upstream the engine set names and the forks the user added. A fork is
added on the family's Runtime card by its `owner/name`; the daemon reads
its releases with the family's layout rules — a llama.cpp asset is
`llama-<tag>-bin-<host>` whatever the tag — lists the builds for this host
in the family's dropdown labelled with their source, and refuses a
repository that is the family's upstream, has no release in the family's
layout, or carries only tags the family already lists. Removing a fork
removes every build it brought, installed or not, and clears the family's
selection when it ran on one. One build runs per
family, a fork's build like any other, and a model record's `engine`
names the family. Nothing in the code or the engine set names a fork.

Verified on this machine through the rebuilt Server: adding
`PrismML-Eng/llama.cpp` listed twelve builds across its three newest
releases in the llama.cpp dropdown, each marked "from PrismML-Eng/llama.cpp";
`not a repo`, `ggml-org/llama.cpp`, `incoai/splash` and a family that is
not one were each refused with the reason; the fork's Vulkan build
installed, and selecting it restarted the llama.cpp router on it; the plan
for `prism-ml/Ternary-Bonsai-1.7B-gguf`'s PQ2_0 file named that build with
no install, and after the download the file answered "Jupiter" on it while
Qwen3 0.6B served on the same router; selecting the stock b10825 build again
made the Bonsai file refuse to load, with the build's own reason, while
Qwen3 kept serving; a catalogue refresh kept the fork's rows; removing the
fork dropped all twelve of its rows, the installed one with its folder, and
the family's selection with it, so the stock build was selected again by
hand.

An app names what it needs the same way. A slot lists its models in the
app's order of preference, each with the runtime build it needs where the
file needs one, by repository and release tag. The platform prepares the
first model the app's Server can install on its host and logs the ones it
passed over with the Server's refusal; a named build the family does not
list is read from its repository's releases, a repository other than the
upstream is recorded as a fork on the Runtime card, and the plan installs
the build with the model and makes it the family's active build once it
is ready, which the enable card, the app's page and the install review all
state. Every model a slot may choose is a consented fact.

Verified through the desktop in dev mode: a test app whose chat slot listed
the Bonsai PQ2_0 file with `PrismML-Eng/llama.cpp@prism-b10709-9a9394a`
first and a gemma file second, on a machine with no fork recorded and the
stock build active, enabled into a plan that read "install, becomes the
active build"; the fork appeared on the Runtime card, its Vulkan build
installed, the model downloaded, the llama.cpp router restarted on the
fork's build, and the app's turn answered on Bonsai. An update whose first
model named a repository that does not exist held the second, with the
platform log reading which model was passed over and why, and the app's
turn answered on gemma.

Not built: vLLM and MLX as managed-Python server families. Neither runs on
this Windows machine, and their servers have no model routes, so the plan's
one-process-per-model arm of the server shape has no runtime here to shape
it against; both wait for a Linux host with an NVIDIA GPU and for Simon's
Mac, and the D4 defaults of 2026-09-21 (MLX on Apple silicon, vLLM on Linux
with an NVIDIA GPU) stay decided and unbuilt. Choosing among a slot's models
by the host's memory rather than by the app's order is not built; the order
is the app's, and the first the Server can install wins.

## Two shapes, five families — slice 4 verification (2026-09-21)

Built: `job.rs`, the job shape as one runner — a process per request,
grouped and recorded for the sweep, stderr to the log, each stdout line to
the family, a cancel or a passed deadline ending the process tree, a
non-zero exit failing with the line that says why — and stable-diffusion.cpp,
whisper.cpp, sherpa-onnx and the Diffusers worker moved to it, each keeping
only its command line and what it reads back; the three spawn-relay-wait
copies they had are gone. llama.cpp keeps the server shape it had. The
engine set gained no `shape` field: nothing in the daemon reads one while
every family's shape is fixed by its name, so the field waits for the first
package whose shape the manifest decides, in slice 5. _Since 2026-09-21:_
every row of `engine-set.json` carries `shape`, and the daemon reads it.

Verified on this machine through the rebuilt Server: a sentence synthesized
by sherpa-onnx to a WAV, transcribed back by whisper.cpp to the same words;
a 30-step render cancelled at 13 % with its `sd-cli` gone two seconds
later; an unload of the 4B model refused with 409 while a 500-token turn
streamed through it and accepted after; a chat turn answered while a
render ran in parallel mode and the render finished; a Server killed hard
with a render running and two model children resident left no `sd-cli`,
`llama-server` or `hearthd` behind. The music piece did not run to its
end: the Diffusers worker died with an access violation while loading the
weight shards into RAM, twice, with 23 GB of the machine's 32 GB free and
the 26.5 GiB the low-memory mode needs not there; the runner reported the
exit with the worker's last line and left no Python process behind, which
is the job shape doing its part, and the family's generation on the new
runner is the one run this machine could not give. A request whose lyrics
carried no section line of their own was refused by the worker's input
check before any weight loaded.

## Remote approval — slice 3 verification (2026-09-21)

Built: `awaiting_approval` and `denied` on the plan record; the contract
plane's `/control/plans` routes — prepare, read, submit, cancel, delete —
each scoped to the requester the channel names, with `submit` the only way
a plan reaches this Server's decision and the local plane's approve and
deny routes the only ones that decide it; the `plan/changed` frame filtered
to its requester on the contract stream; the **Requests from other
computers** inbox at the top of My models; the app's Server as a choice on
its page, with a paired machine's plans committed by submission and read
back over the same connection; and the repair action asking again after a
denial or an expiry.

Verified on this machine with two endpoint identities: a paired-machine
provider record that dials this Server's own endpoint id over iroh from the
platform's own iroh key. The dial left a knock; approving it made the
record ready. Pointing the test app at that record prepared both slots over
iroh with the peer as requester, and enabling submitted them: the app page
read waiting for approval and the Server's inbox listed both requests with
the app, the slot, the requesting computer, the model, the build and the
bytes. Approving the chat request made it ready and the app's `write` ran
through the paired record; denying the image request left the app's
`paint` refused as denied; asking again submitted a fresh request, its
approval downloaded 2.0 GB and rendered an image over iroh. On the loopback
channel the peer's plans were invisible to `GET /control/plans` and its
digest answered 404. A loopback-owned plan moved through submit, cancel and
delete on the contract plane, and a cancelled plan could not be submitted
again. Revoking the peer's grant closed its live connection at once — the
grant file alone had left an established connection serving — cancelled
the plan a second app had just submitted from it, left the ready plans as
they were, and made the app's runs refuse and the provider record
unreachable. Not verified: two physical machines,
which the plan requires before this slice is called done; a Windows desktop
requesting a Linux-only package on a Linux Server, and the same package
refused on a Windows Server, which wait for slice 5's packages and a Linux
machine; an expiry after an hour; a wrong-digest or replayed submission
beyond the ownership check, since a submission carries no body.

## An app declares what it needs — slice 2 verification (2026-09-21)

Built: the manifest's `inference` slots in the contract, the SDK schema and
the consented facts; the daemon's app owner on a plan; the platform's
prepare, approve-on-enable, live slot states, retry, release on removal and
the `ctx.inference.run` operation relayed to the Server route the slot's
task names, with one authority-log line per run; the app page's **Models
this app installs** section and the enable card's slot lines. A plan for a
model already on disk is prepared at no cost and is ready as soon as it is
approved. An app with slots is not enabled by the Marketplace's adoption;
its own page shows the prepared plans and Enable approves them, so a
catalogue install of such an app ends on the Marketplace's Installed state
with the app still to enable on its page. The plan's `approved` state is
not a record state; enable moves each plan to installing in one write.

Verified on this machine through the desktop dev app and its Server. A
test app with a required chat slot on the Gemma 3 270M GGUF already in the
library and an optional image slot on a 2.0 GB DreamShaper file was placed
under the apps folder: its page showed both slots prepared, the chat slot
at no download and the image slot at its bytes, and the enable card named
both installs. Enable approved both; the chat slot was ready at once and
the app's `write` call answered through it, the image slot read installing
and the app's `paint` call was refused with that state, and after the
download the same call rendered a 256×256 picture through the Server's
queue. A second app naming the same chat model prepared a plan at no cost
and was ready on enable. Removing the first app's folder kept its two plan
records with the consent it leaves behind, as every removal keeps what an
accidental one must not lose; the folder placed again found both slots
ready without a download, and clearing the leftover deleted the records.
The model stayed on disk throughout and the second app's slot stayed
ready and answering. An enabled app whose slots have no plan on the
Server shows them as not planned with **Install the models**, which
prepares and approves them; the same action retries a failed slot. Ash,
which declares only `agent.model`, has no slots and no plan. Not
exercised: an app installed from the Marketplace catalogue with slots,
since none is published; a slot whose plan fails; music, speech,
transcription, embedding and rerank slot runs, which share one relay with
the two run here; a slot manifest change that puts the app in
needs-review.

## Explore installs a runtime and a model — slice 1 verification (2026-09-21)

Built: `plans.rs` in the daemon, the plan routes on the local plane, the
`plan/changed` frame on the local stream, the dashboard's install review and
the Download button's prepare-then-approve flow. `EngineSpec` did not grow a
publisher field: every row in the engine set and the discovered catalogue is
published by Hearthscale by construction, so a field that always holds one
value and a check that can never fail were not added; the plan's publisher
rule is the catalogue's own until a second publisher can exist. The plan's
`approved` state does not exist in the record: the local commit moves a plan
from `prepared` to `installing` in one write, and the remote decision of
slice 3 will do the same once the inbox records it. Local GGUF imports keep
their own route and do not write a plan record.

Verified on this machine. On an empty scratch data root with the bare
daemon: llama.cpp removed, a 253 MB Gemma 3 270M GGUF prepared a plan with
the runtime's install and the whole cost; approving it installed the Vulkan
build, downloaded the model, surveyed the runtime and reached `ready`, and
the install became the text selection, so a chat turn on the model answered
through it. A second variant approved and cancelled two seconds in kept its
part file and its record said `cancelled`; approving it again reused those
16.8 MB and reached `ready`. A third variant approved and the daemon killed
two seconds in resumed after restart and reached `ready`. Preparing a
present model refuses with `invalid_request`. On the real root through the
Server window: Download on the Gemma repository ran a plan with no review
and My models showed the download; with stable-diffusion.cpp removed, the
DreamShaper page read **Install runtime and download**, the review showed the
Vulkan build from leejet, the 2.0 GB file, the bytes against the free space
and the declared host, and Install and download reinstalled the runtime,
selected it again, downloaded the model and reached `ready`. Interrupting at
the engine staging step was not exercised separately from the daemon kill.
Preparing a Diffusers repository whose pipeline class the installed probe
does not list was not reached: the modular repositories tried on the Hub are
refused earlier, by discovery, as files no engine runs, and Music3's class is
listed. Plan expiry after an hour was not waited for; the record carries the
expiry the approve route checks.

## Runtime names and build labels — verification (2026-09-21)

Runtime cards are headed by the engine name, with separate shared task and
format chips. Build labels include acceleration, runtime, OS, architecture and
the exact build identifier. CUDA/ROCm versions are read from source asset names
or catalogue variant names. Isolated build-number labels and dot separators are
removed from this page. Publication dates are not present in the current engine
rows; the extension catalogue plan requires actual upstream publication metadata.

Workspace typecheck, changed-file lint and formatting, shared UI, Server UI,
desktop and optimized native builds passed. The staged Server hash matched its
release executable. Computer Use verified the five runtime cards, complete
Vulkan build choices and download sizes, CUDA 12.4 from llama.cpp's asset name,
and CUDA 13.0 on the managed Diffusers card. The acceleration picker was returned
to the active Vulkan build; no runtime was installed, switched or removed.
The restarted Server answered authenticated health with 200. The runtime
extension/provisioning system was unbuilt at this date; its six slices were
built on 2026-09-21 and are the entries at the top of this file.

## Server settings verified on this machine, and no model recipes — 2026-09-20

The daemon carries no model recipe any more: the Qwen Image 2.1 companion
list and the MiniMax Music 3 adapter are replaced by a general companion
picker (a role the repository lacks is filled from the model's family — the
Hub's declared base model and its quantisations — with one file chosen per
role, or from a repository and file the user names in Explore, pinned to that
repository's commit and checksum) and a
generic Diffusers worker that loads whatever modular pipeline a repository's
own index names, when the installed runtime's probe lists that class. The
companion picker was verified through the API on `city96/FLUX.1-schnell-gguf`
(three roles required; the family search offers 2 VAE, 5 CLIP-L and 13
T5-XXL files from `second-state` and `Green-Sky`, and the page pre-selects
one per role, with "Another repository…" and "Found files" as the way out and
back, verified on screen) and `second-state/FLUX.1-schnell-GGUF` (the VAE
found beside the weights, CLIP-L and T5-XXL chosen, one from
`comfyanonymous/flux_text_encoders`); the pull's manifest carried both pinned
sources and was then cancelled and deleted. No FLUX or
Qwen Image weights were downloaded or rendered. The dashboard's field-to-option
tables are gone; the settings document names every unavailable setting itself,
and the page was compared pixel for pixel before and after on Qwen3 4B. The one
deliberate difference: a saved value on a runtime-unsupported option can be
cleared from its menu instead of sitting in a disabled control.

Every setting of the Server settings menus was then exercised against the live
daemon by eight agents in four phases (load basics, speculative decoding,
vision, image, audio; generation, prompt; the daemon settings alone; music
alone), each reading the preset, the child's command line, the child's
`/props` and `/slots`, the log and the responses. Of the 167 settings, routes
and refusals they exercised, 144 worked as labelled on the first pass and 16
were defects, every one fixed and re-verified on the rebuilt Server: the router reports a crashed
model child as `unloaded` with an exit code and never as `failed`, so a load
that died in one second waited ten minutes holding the residency lock (every
other request waited behind it) — the exit code now marks the failure; a draft
whose vocabulary does not fit loaded with status 200 while the engine served
without speculation — the load now reads the router's `/slots` and refuses; a
generation request reloaded a resident model under the stored settings, which
lost a one-off load config — a resident model now serves as loaded and changed
settings wait for the next explicit load; the "JSON object" output constrained
nothing (llama-server takes a schema-less `json_object` as no schema) — the
object schema goes with it; a changed chat template kept the old one in the
running child (same file name, same preset line) — the file is named by its
content hash; `/v1/images/generations` without a model picked the absent
catalogue row; the render bar reached 100 % during weight loading when a loader
bar's total equalled the step count; the audio engines wrote nothing to the
Server log and whisper's "unknown language" surfaced as an OS file error; the
model children's own log lines never reached the Server (the router relays
them on stdout, which was discarded); the Info tab's loaded context was the
requested pool, not the allocated one; the memory estimate answered 200 with
nulls when the fit tool failed; projector offloading was accepted on models
without a projector; `max_tokens` was redacted in the log for the substring
`token`; English-only whisper weights offered language and translation; the
pin lingered in `model.json` after a runtime restart and a Server restart
(the pin is residency state now, ended by whatever takes the model out of
memory); every music refusal answered 409 `engine_failed`; a speech request
naming an unknown model was told "Music parameters require a music model";
a cancelled music job logged an error. The load-level seed, which had no
dashboard row and duplicated the generation seed, is deleted from both
contracts.

The generic music worker was run on the MiniMax Music 3 repository through
`/v1/audio/speech`: a 4 s bound with 4 flow-matching steps answered a 3.99 s,
44.1 kHz stereo WAV in 9.8 minutes under the low-memory mode (5.9 GB of GPU
memory); with 4 steps the piece is near silence with sound in its last
second, a smoke test of the path and not a musical result. Two of four load
attempts failed with under 1 GB of free RAM on this 32 GB machine — one
"Components did not load: transformer", one access violation in
`torch_cpu.dll` — and both loads succeeded with 13 GB or more free: the
low-memory mode needs the whole bf16 model (26.5 GiB here) in RAM, which the
Memory mode help and the docs now say. The pipeline refuses empty lyrics
(`[instrumental]` is this model card's marker); the worker matches the
request to the pipeline's inputs before any weight loads, so that refusal
takes 12 s, not a 26 GB load. A component that fails to load now reports the
last line of Diffusers' warning; a worker that dies reports its last stderr
line. The progress hook counted forward passes of the language-model wrapper,
which the pipeline never calls (it calls the inner model), so the bar stayed
at 5 % for nine minutes — the inner model is hooked now. On the rebuilt
Server an 8 s piece at the pipeline's default 30 steps answered in 17.9
minutes with sound throughout, tonal and stereo, and the bar climbed from
5 % to 85 % in even steps before the flow-matching stage.

Not verified: the draft-eagle3, draft-dflash and draft-mtp modes beyond their
refusals (no such auxiliary weights are installed); GPU split mode `row`
beyond its fast failure (Vulkan has no split buffers); Kokoro's language
selection (no Kokoro voice is installed); a real download through the
companion picker; the music memory modes `model` (time) and `none` (needs a
GPU over 28 GB); a music generation with a guidance scale set. Known and
left: body type errors on the API answer axum's 422 text instead of the coded
JSON shape (the dashboard cannot produce them); the memory estimate excludes a
vision projector because `llama-fit-params` takes no `--mmproj`; n-gram
speculation tunables are not exposed; the request-content log entry is the
client body before the settings merge.

## Download fit menu and metadata layout — verification (2026-09-20)

Fit estimates appear in download-variant and projector menu rows through the
same shared calculation as the selected badge. Each uses a colored icon on the
right of the two-line row, with a full hover title and accessible label.
Companion weights count toward
the estimate; before projector selection, the largest verified option is
reserved and the tooltip states that assumption. Descriptive tooltips wrap
within their surface. Download task, runtime and component filenames use the
compact shared details chips, with separate status text and no dot separators.

Workspace typecheck and lint passed, followed by targeted checks after the
metadata layout change. Shared UI, Server UI, desktop and optimized native
Server builds passed. The desktop rebuild used `emptyOutDir: false` after
Dropbox locked its output directory. Formatting and `git diff --check` passed.
The staged Server hash matched the release executable, and authenticated
health returned 200 after restarting the desktop and its Server.

Computer Use verified green full-GPU, blue partial-GPU and red likely-does-not-fit
labels together in Bonsai's download menu, without selecting those variants.
Its long hardware/projector explanation remained within the tooltip. Qwen
Image 2.1 displayed task/runtime chips and separate VAE/text-encoder filename
chips, with Download enabled. No model download or generation was started.
The compact follow-up build passed workspace typecheck, changed-file lint,
formatting, shared UI, Server UI, desktop and native release builds. After
restart, Computer Use verified all three colored icons aligned at the right of
Bonsai's two-line menu rows, a separate selected checkmark, and the complete fit
labels in the accessibility tree. Authenticated Server health returned 200.

## Runtime extensions and app inference dependencies — planned, unbuilt (2026-09-20)

**Superseded 2026-09-21.** The six slice entries above record what of this
was built and verified: plans for Explore, imports and app slots, remote
approval, the two execution shapes, forks as builds of a family, app
updates that keep the working slot, host-wide admission and the Unused
badge. What stays unbuilt is named there: vLLM and MLX as managed-Python
server packages, adapter composition and model-specific custom code as
packages, and the verifications this machine cannot give. The text below is
kept as the register's record of the plan before it was built.
Of the two gaps the review named, the device list is closed by the plan
reading compatibility from the installed build's own survey rather than
from a device list; the wheel sizes are open: a managed-Python package's
plan counts its lock files, not the wheels they name, so its fetch cost
reads low until the install runs.

Plan 01 defines the planned external runtime package/protocol, model dependency
graph, hardware resolution and immutable installation plans/receipts. Plans 13
and 05 connect it to hearthp app adoption and local-host approval for remote
provisioning. None of that extension/provisioning implementation is claimed:
runtime families remain built into hearthd, the current app manifest has no
inference dependency slots, and granted iroh peers cannot install runtimes or
model dependencies. The four Hub relationship lists do not execute adapter
composition. MLX, vLLM and Prism's custom ternary runtime are not integrated.
The 2026-09-21 target-host decision explicitly supports OS-specific packages:
the inference Server checks its own environment, independently of the requesting
desktop/platform OS. Windows-to-Linux runtime provisioning, local Server approval
and package/build compatibility checks remain part of the unbuilt extension flow.
The same proposed installation plan/receipt path now includes standalone model
downloads from Explore and model imports, with a missing-runtime review and a
user-library owner instead of an app dependency. Runtime matching uses
structured metadata and explicit package capabilities; automatic execution of
model-card install snippets is excluded. This standalone provisioning flow is
also unbuilt.

**Plan/code alignment — reviewed 2026-09-21.** Read-only inspection of `61c81d18`
and the current Runtime UI changes confirmed the plan's ownership and transport
boundaries still fit. The revised plan preserves the generic companion/pipeline
discovery, one runtime survey and settings-validation path, request leases,
media admission, download recovery and centralized diagnostics. Marketplace
staging must be separable from final adoption for pending host approval. Only
planning documents changed; this review adds no runtime or machine-verification
claim to the recorded manual results above.

The architecture review of the same day cut the section to the shape the daemon
already has: two declared execution shapes (a server that speaks OpenAI HTTP,
a job that is one process per request) in place of a framed adapter protocol;
a Hearthscale-only package catalogue in place of a per-package sandbox; one
plan record per plan, whose `ready` state is the receipt, in place of a ledger,
reference accounting and an artifact-lock order; and a build order that starts
with Explore's runtime-and-model install. Nothing of it is built. The two gaps
the review found and did not close are recorded here: the Server's host facts
come from the selected text runtime's `--list-devices` today, so a host with no
text runtime has no device list to prepare a plan against; and the Diffusers
lock files carry no wheel sizes, so a managed-Python package's full download
cost is not computable from what the repository holds. Both are slice 1's to
close. No runtime was started, installed or changed during this planning pass.

## Inline converted downloads — verification (2026-09-20)

Explore's Download options now combine the original repository and its declared
quantization sources with their actual variants, companion files, byte totals,
installation status and Download action. Selecting a source retains the original
model's header and breadcrumbs. Source discovery shares the model tree's
pagination and reports failed reads; obsolete requests are cancelled. Quantization
labels recognize underscores in filenames such as `qwen_image_2.1_Q4_K_M.gguf`.

Workspace typecheck and lint, Rust workspace check, Server UI and optimized
hearthd/Server builds passed. The documentation build passed with output-directory
cleanup disabled because Dropbox locked the existing directory. Changed-file
formatting and `git diff --check` passed. The staged Server hash matched the
release executable; the restarted desktop-owned Server answered authenticated
health requests.

Computer Use verified Qwen Image 2.1 on its original page with Abiray's Q4_K_M
selected and Download enabled. Selecting leejet in Download source retained the
Qwen header and breadcrumb, loaded its Q4_K variant, showed the VAE and text
encoder companions, and kept Download enabled. Its variant menu listed Q2_K
through Q8_0 with real sizes; the source menu also exposed the declared MLX and
other conversions without promising runtime compatibility. No model download or
generation was started for this verification. Standalone runtime provisioning
was unbuilt at this date and is built since 2026-09-21.

## Publisher artwork and structured model details — verification (2026-09-20)

Plan 01's publisher identity and details layout are implemented. Inference
contract major 4 carries resolved identities through the catalogue to the
platform model picker; Server discovery, library and detail views share the
same avatar component. Installer offers and download events also carry that
identity instead of guessing artwork from a model name.
Hub metadata supplies Parameters, Architecture, Formats
and labeled capability chips. GGUF metadata and Safetensors/config metadata
both contribute real facts; unknown values remain absent.

Workspace typecheck and lint, Rust workspace check, shared UI, Server UI,
desktop and optimized native builds passed. The rebuilt desktop and Server were
restarted and authenticated catalogue reads returned resolved Qwen identities.
Computer Use verified Prism artwork on the Bonsai Explore row and detail header,
Qwen artwork on repackaged quantizations, publisher avatars in My models, and
the structured details card with separate capability and context/ancestry rows.
The main app's Providers page reported this device ready with 10 models.
The installer UI build, lint and Rust checks for production and preview passed.
Its native no-install rehearsal displayed the same publisher artwork in dark
mode. No model download, package installation or inference was started for this
verification.

Hub lineage has no universal distinct-brand field. Quantization inheritance
requires a declared parent and preservation of its model name; distinct names
keep their own publisher and ambiguous multi-parent relationships select none.
This is metadata-based inference, not an authoritative Hub branding guarantee.
The identity cache persists on disk, while renderer images use normal HTTP
caching. The runtime-extension system above remains unbuilt.

## Server model tree and diagnostics verification — 2026-09-20

The Server startup size, shared Marketplace/lifecycle sidebar action, settings
buttons throughout Server, Hub relationship browser with pagination, Qwen Image
2.1 GGUF companion resolution, memory-fit estimates, API & access consolidation,
redacted/verbose logs and streaming preview feedback are implemented. Bionic's
Local Model API controls and full-GPU badge were inspected through Computer Use.
The original Qwen repository and its related-model API were read from the live
Hub; its official native-runtime instructions specify the encoder and VAE used.

Workspace typecheck and lint, Rust workspace check, optimized hearthd and
Server release builds, shared UI, Server UI, desktop and documentation builds
passed. Changed-file formatting and
`git diff --check` passed. The repository-wide format check reports 54 existing
formatting issues in untouched research/plan/component files and generated
Tauri/Vite files; these were not reformatted as part of this change.

The rebuilt desktop and Server were subsequently restarted. The staged Server
hash matched the optimized release, authenticated health and diagnostics
answered 200, and Computer Use verified the larger window, API & access entry
and full-width Shutdown server action. A complete native walkthrough remains
pending. Qwen Image 2.1 has not been downloaded or
rendered end to end on this machine. Its original Diffusers pipeline is not in
the managed 0.40.0 dependency lock; the implemented route uses the supported
GGUF quantizations with stable-diffusion.cpp. A model-tree entry alone does not
claim compatibility for arbitrary finetunes, LoRAs, INT4 or other formats.

## Local Server startup and shutdown — verification (2026-09-20)

Plan 10's **Local Server automatic startup and an independent dashboard
lifetime** is implemented. The General switch was checked in the native
Windows desktop: enabled with no preference file, saved when disabled,
discoverable through settings search, and did not stop independent inference.
Workspace typecheck/lint, Rust workspace check, Server release, shared UI,
dashboard, desktop and documentation builds passed. The native shutdown/start
walkthrough is pending: Computer Use remained stopped by physical Escape after
the active music job ended. Automatic startup was restored to its default on.
The desktop launched its owned Server with that preference and authenticated
health answered 200. The music-runtime probe inherited the desktop ownership
pipe and exceeded its deadline in desktop-owned launches. Engine children now
receive null stdin. The rebuilt owned Server reported Diffusers compatible.
Pipeline imports happen at generation time; the hardware-only probe identified
the RTX 3080 in 9.2 seconds.

## Server models and downloadable runtimes — verification (2026-09-20)

Plan 01's **Server model controls and downloadable runtimes** is implemented
for llama.cpp, stable-diffusion.cpp, whisper.cpp, sherpa-onnx and the managed
Diffusers adapter for MiniMax-Music3. The running
Bionic Windows application supplied the comparison for Explore, Library, the
model gear, load defaults and runtime pickers. The Server uses Hearthscale's
shared components and actual selected-runtime option metadata.

The follow-up native Windows walkthrough verified inner-window model settings,
the My models breadcrumb return, glass category tabs, matching numeric and
dropdown control heights, runtime menus at least as wide as their triggers,
and the shared glass file chooser opening and cancelling the native picker.
Explore's search, filters and rows align, with a 38% results pane. Search rows
showed vision, tools and reasoning together; installed Qwen rows showed both
tools and reasoning. Opening `Qwen/Qwen3-4B` offered declared GGUF conversion
repositories; choosing `Qwen/Qwen3-4B-GGUF` exposed Q4_K_M and an enabled
Download action. A new download was not submitted during this follow-up.
The mixed Qwen3.8 GGUF repository exposed an MTP draft before its main weights;
the initial variant selection now prefers main Q4_K_M weights and labels draft
options separately. The download and like counts have icons and share a row
with the Hugging Face link, whose brand mark and external arrow flank its label.
Narrow panes wrap that row.
The rebuilt native UI selected Qwen3.8's 15.3 GB Q4_K_M main weights; selecting
the F16 vision projector enabled Download and displayed 16.2 GB combined.
Inference contract major 3 carries the Hub task vocabulary and music model
settings on both the TypeScript and Rust sides. The rebuilt desktop and Server
are running that version; Providers reports this device ready. Workspace
typecheck/lint, changed-file formatting, the Rust workspace
check, and UI, native release, desktop, CLI and landing builds passed. The
staged Server executable's SHA-256 matches the native release executable.

The follow-up styling walkthrough compared Server directly with the main
desktop Settings page. Buttons and dropdowns use the same flat shared tokens;
the numeric steppers were exercised in both light and dark themes. Notes align
with card content, and the Explore breadcrumb includes the selected model.
Trending and Most downloaded returned different live rankings without the
three curated speech packs prepended. Direct repository links displayed the
repository's actual downloads, likes and task icons.

The managed Windows Diffusers runtime installed its pinned, hash-verified
Python and CUDA dependencies and passed the import/device probe on an RTX 3080
with 10 GB VRAM. The complete MiniMax-Music3 download is 26.6 GiB; the upstream
8 GB figure describes GPU memory with group offload. Its large-file download
resumed from saved bytes after two normal Server restarts. Bounded 32 MiB HTTP
ranges and a 60-second response/idle timeout avoid indefinitely stalled reads.
The native preview generated a 2.995-second instrumental WAV with 44.1 kHz
stereo, 16-bit PCM output. Playback reached the end and Save audio wrote the
file to Downloads. Qwen 0.6B remained resident throughout the music job. A second
request was cancelled in the preview; both the environment launcher and its
Python child exited, and Loaded showed only Qwen with no active media job.
The temporary model overrides were reset and the final staged Server restarted
successfully; the desktop Providers page reports this device ready.
The walkthrough corrected the instrumental lyrics marker and removed pinned
host-memory copies from low-memory offloading. The three-second request took
roughly eight minutes on this busy 32 GB RAM / 10 GB VRAM machine; low-memory
music generation is not real-time. Long songs, vocals and sustained workloads
still need their own verification.

Manual Windows verification completed model-default save/read/reset, runtime
discovery and installation, selecting the x64 CPU speech and transcription
builds, importing an Amy voice pack, a Stable Diffusion 1.5 checkpoint and
Whisper tiny English. Qwen 0.6B generated a reply; Stable Diffusion generated
a 512×512 image while Qwen stayed resident; Amy generated a playable WAV and
saved it; Whisper transcribed that WAV. Whisper recognized the sentence with
a phonetic substitution for the product name. Nomic returned 768-dimensional
embeddings; Jina ranked three documents in the expected order. Qwen2.5-VL
described the saved generated PNG. Saved JSON-schema and thinking defaults
produced the constrained response, and the temporary overrides were reset.
Invalid numeric inputs are rejected before saving. No automated tests were added.

The runtime architecture filter was corrected after a discovered ARM64 package
was offered on this x64 host; its unselected installation was removed through
Runtime. Checksum verification reports **Finishing…** and remains cancellable.
A partially downloaded Whisper model stayed paused across restart, resumed
its saved bytes and automatically resumed after a second shutdown during
downloading. Shared file downloads serialize by hash and retain partials needed
by other download intents. The selected whisper runtime was removed, reinstalled
and selected again through Runtime. Cancellation specifically during checksum
verification still needs a manual walkthrough.

The final native walkthrough corrected modal dropdown stacking and stale
Explore download status. Runtime-provided image samplers, memory controls,
tab scroll reset and the desktop Server entry point were checked in the UI.
SmolVLM's repository exposed two projectors; downloading required an explicit
selection, and the Q8 pairing correctly described the generated image. The F16
projector pairing installed separately and reused the verified shared weights,
confirmed by the daemon's local-asset reuse log;
Explore showed installed status for each selected pair. DSpark
weights imported as an auxiliary model with Info-only library controls. Qwen3
4B generated a correct reply with those weights and the selected DSpark mode;
the temporary model settings were reset. Workspace typecheck/lint, the Rust workspace check,
optimized native builds, desktop, shared UI, Server UI and landing builds pass.
The site prerendered 47 documentation pages. Dropbox file locks required
non-clearing build retries; the usual build commands encountered EBUSY.
The running desktop's Providers page recognized the Server and its ready chat
models. Its chat picker included Qwen and SmolVLM while excluding auxiliary,
audio and vector models. Retry reattached a desktop showing an old stopped
state to the current Server.

This host does not verify macOS, Linux, Metal, the native C++ CUDA builds, multi-GPU placement,
every speculative decoding method, every speech language or each upstream
model architecture. MLX and ExecuTorch/PTE adapters, multiple simultaneous
instances of the same weights with different configurations, video, image
editing and OS microphone/dictation integration are not implemented. The
supported adapters and task layouts are explicit; arbitrary models cannot
be promised solely from their file extension. The separate direct-model SDK
capability below remains unbuilt.

Plan 01's **Import GGUF files from this computer** passed a native Windows
import and inference walkthrough. The picker selected the existing
2,497,280,256-byte `Qwen3-4B-Q4_K_M.gguf`; the library displayed its GGUF name,
**Qwen3 4B Instruct Awq**, under **Local files**. The committed manifest's
SHA-256 matched the source, whose length and modification time remained
unchanged. With context 4,096, two concurrent requests and unified KV disabled,
the imported model answered **ready** and Loaded reported the expected
2,048-token per-request context at 105.8 tokens/s.
The temporary overrides were reset, and the saved settings document was empty.

The image-describer helper picker included SmolVLM's vision-capable chat model
alongside Qwen2.5-VL. Selecting SmolVLM's F16-projector variant persisted the
chosen model, and selecting **None** cleared it again.

The native local-import dialog also selected existing SmolVLM Q8 weights and
its optional Q8 projector together. My models showed **Importing 5%**; the
completed manifest contained both verified files, image-input capability and
an 8,192-token model context. Info showed 266 MB. The source files stayed
unchanged. The desktop's Providers page reported nine ready models, and its
chat picker allowed selecting both local Qwen copies and the local SmolVLM
without a missing-context error.

Both local Qwen imports completed before cancellation could be exercised, so
local-import cancellation/resume and split-file imports remain unverified
through the native UI.

## Passwordless email sign-in — verification (2026-09-19)

Simon verified the centered text and digits, pasting a code into the six-slot
input, saving a name, and a subsequent login skipping the name prompt in the
local browser. Individual-digit keyboard editing, autofill, and resuming device
approval after name collection still need manual verification.

The preview database has no `account.password` column or credential accounts.
The five-per-hour email limit was reached during manual checks; database
records confirmed the refused requests and an empty mail queue. Limited sends
now return a visible 429 instead of success, equally for new and existing email
addresses. The updated message still needs browser verification.

The source review fixed proxy IP handling for persistent limits, added trusted-
origin checks and non-replaceable device approvals, and disabled approval-page
caching. The mail worker wakes on enqueue and spaces ready deliveries by 500 ms;
the resend timer stops when it expires or the code screen closes. Shared JSON
requests no longer create a page-router import cycle or hide invalid responses.
Email validation uses the same Zod rule as Better Auth. Caddy configuration
validation, workspace typecheck/lint and API/site builds passed. The production
tunnel's resolved client IP and the reviewed device approval path still need
real deployment/device verification; neither was exercised by an HTTP script.

Plan 03's email-code replacement is implemented, including the optional link,
mail queue and persistent limits, `/account` device returns, rolling browser
sessions and fresh authentication for deletion. The local preview uses a
separate `hearthscale_auth_preview` database. Its migration succeeded; a real
sign-in request was accepted by Resend and removed from the delivery queue,
without creating an account before verification. Simon confirmed delivery and
completed sign-in through the email link in the local browser. The database
then held one verified account, a 90-day session and no remaining code.
Typecheck, lint, API/UI/site/desktop builds and the Rust workspace check passed.
Formatting passed for edited files; the full repository check reports unrelated
formatting issues. Dropbox locked build output during the first build attempts;
the individual builds succeeded after retry. The preview serves
a separate copy of the site, because rebuilding the served output can
temporarily remove the account page.

Further user-flow verification is still pending: the computer-use
tool stopped because it cannot enforce browser URL policy in the available
Firefox session. In particular, verify resend invalidation, expiry and attempts,
deletion reauthentication, and app /
onboarding device linking through the real UI. Rendering in Gmail, Outlook and
Apple Mail varies by client; the supplied mailbox screenshot confirmed the
basic email layout. Fonts and gradients are not supported by every client.
No production deployment has been performed.

This is the register of everything across the thirteen build phases that was
not built, was not built as its plan wrote it, or was built and not verified on
this machine. It is kept beside the plan, one row per item, and a row is deleted
when the thing it names is fixed.

Every row cites the plan and the slice that owns it — `10 · slice 12` is
[`10-distribution-updates-performance.md`](10-distribution-updates-performance.md),
slice 12 — where the dated note carrying the whole finding is written. The
build phases are the ones in [`README.md`](README.md).

## Required SDK capability: direct model operations

**2026-09-15 — required, not built. 2026-09-21 — built in substance.** Plan 02,
[Direct model operations for apps](02-cloud-subscriptions-model-picker.md#direct-model-operations-for-apps),
requires model operations outside an agent/chat session, including non-chat
and media applications. Plan 01's runtime-extension slice 2 built it as
`ctx.inference.run(slot, request)`: the platform routes the slot's task to the
Server the app's plans are on, and writes an `app.inference` authority record
per call. What stays unbuilt: long-running job and live-stream semantics, and a
public wire contract of plan 02's own.

## Required connection capability: offline LAN discovery

**2026-09-15 — incomplete.** Plan 03, **Offline discovery of nearby Servers**:
the Server and Rust client enable mDNS, but the desktop's platform dialer does
not, waits on `endpoint.online()`, and exposes no nearby-Server discovery list.
Implement and verify discovery, approval and inference between two LAN machines
with internet disconnected before advertising this in onboarding.

## Documentation release verification

**2026-09-18 — built, visual verification incomplete.** Plan 11,
**Task-led desktop, Server and developer guides**: the public tree contains
47 pages across Desktop, Server, Developers, CLI and Marketplace. Sixteen
light-mode screenshots captured from the real Windows desktop and Server
illustrate the guides, alongside the existing introductory image. Figures have
captions, alternative text and links to the full-size capture.

The shared UI build, site client and SSR builds, and prerender completed.
The client build used `--emptyOutDir false` because Dropbox held the existing
output folder. Typechecking and lint passed. Generated documentation links,
image paths and the desktop Help map resolve. The root formatting check
reports existing issues outside this documentation change.

Browser visual review, narrow layouts, dark-mode reading, interactive search,
full-size image opening and the final desktop Help rendering still need a
manual pass. Computer Use stopped because URL policy enforcement was
unsupported for the connected Windows browser. App, plugin, custom-view and
MCP examples were checked against source contracts; their complete enablement
and conversation flows still need real-UI verification. No deployment was
performed.

## The site and the web app, cleared for a redesign

**2026-09-17.** `apps/landing` — the marketing page, the nineteen documentation
pages of plan 11 and the site manifest — is deleted, and nothing of it is
reused (the favicons moved to `web/brand/`, where the icon script writes
them): the site and the web app are redesigned from a clean sheet
(`OPEN-QUESTIONS.md`, **The site and the web app are redesigned from a clean
sheet**). The redesign's front page is built (2026-09-18: rendered to HTML at
build time, with its Markdown mirror, sitemap, robots and llms files, served by
the api from `FRONTEND_DIST` with a real 404); the api's link page
(`apps/api/src/routes/link.tsx`) stays until its own redesign. Consequences
this register carries: the documentation is built again at `/docs` in the
Fumadocs shape (2026-09-18: five roots with a picker, folders, the sidebar
search, the contents line, Copy Markdown, Open menu, last-updated dates,
feedback into the `docs_feedback` table, Markdown twins, `manifest.json`),
and the Help button and the `?` links of 11-5 and 11-6 open the same pages in
the client's documentation mode (`shell/docs/DocsView.tsx`), inside the client's own
documentation mode, which reads the site's manifest and Markdown live; the
dates need the deploy's `fetch-depth: 0` checkout and the dating step before
the image builds, neither yet run; the `docs_feedback` migration has run on
the local database only; the client answers
`hearthscale://prompt?text=…` for the Open menu, registered by packaged
builds and checked in a dev run only, never yet from an installed build;
`app.schema.json` is not served; the manifest guide names it in the source
checkout at `packages/app-sdk/app.schema.json`; `/legal/privacy` and `/legal/terms`,
which 03-7 waits on, are built (2026-09-18) and ship with the deploy. The
design-system components only the site rendered
(`ChatBubble`, `HearthAvatar` and its rig, `StatusDot`, `MenuGlyph`,
`ChevronUpGlyph`) went with it; the remote design project still shows their
cards until the next `.design-sync` upload, which needs an interactive
`/design-login`.

## Desktop onboarding verification

**2026-09-17.** Plan 12's **The pages as designed with Simon** was checked in
the Windows development UI with models present, the account linked and the
sandbox enforced; the unlinked and unfenced states were checked with the
condition forced. The conditional download page with unfinished models, its
progress through completion, a real sign-in and a real sandbox set-up through
this sequence still need a fresh-profile walkthrough. Existing platform and
packaged-build gaps below remain.

## The Marketplace, plan 13 - 2026-09-19

**2026-09-19.** Slices 13-1 to 13-7 and 13-9 to 13-13 are built and verified on
this machine against the local api and a scratch daemon: the contract's shape,
install-means-enabled and self-applying updates (a scratch app at three
versions on real GitHub releases), the catalogue and its `ETag` from Postgres,
the submission with the ownership check against GitHub, the scan (an
undisclosed host and `eval` withheld with the file and line, a minified build
listed, a replaced asset refused until GitHub's download host serves it), the
dashboard, the store components, the site's live pages with hydration and no
console error, the desktop mode with the `hearthscale://install` handoff
through a second instance, a theme installed, updated and removed, and the
documentation with its link check: the store's page under the `marketplace`
root, the publisher's pages as the `publish` folder under the Developers
root (Ash 0.3.1 and Artifacts 0.1.1 are released with listing fields and the
seed is generated from them).

**2026-09-20.** Every secret the deploy reads exists in the repository:
`GH_API_TOKEN`, `GH_VERIFY_TOKEN`, the GitHub, Google and Hugging Face OAuth
pairs, `RESEND_API_KEY` and `MAIL_TO`; the local api runs with the GitHub and
Google pairs, the mail key and the inbox. Built and verified on this machine
since: an entry's page
under its kind, `/marketplace/apps/<id>`, `/plugins/`, `/connectors/` and
`/themes/`, in the banner of its own picture's colours, with the fact strip,
the screenshots (ten per release; Ash 0.3.2 carries ten), the install dialog
with its switches, the glass "Installed" press into the entry's settings, and
a 404 page for an address that names no entry; the version history from the
passed scans (`GET /api/market/:id/versions`); `hearthscale publish`, which
released the scratch app's 0.1.4; the About and Contact pages; a Markdown twin
for every store page and for the site's pages, given at the address itself to
a reader that ranks Markdown first, with the `Link` header, JSON-LD, the
store's lines in `llms.txt` and the two public routes in `/openapi.json`; and
the mail on a withheld release, which Resend reports sent for the scratch
app's refused 0.1.5. What this section carries:

| What                                               | Slice         | Why                                                                                                                                                                                                                                                    | What resolves it                                        |
| -------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| The live api's environment                         | 13 · slice 6  | `GH_API_TOKEN` and `GH_VERIFY_TOKEN` are in the production secrets; the deploy that carries migrations `0014_market` to `0017_email_codes` has not been dispatched, so the live site is the one before the redesign and the live catalogue is the seed | Simon dispatches the deploy                             |
| A replaced release asset lists late                | 13 · slice 6  | GitHub's download host serves the old bytes for minutes after an asset is replaced; the scan refuses the mismatch and the listing keeps the bytes a machine would get                                                                                  | Nothing; the next poll lists it once the host serves it |
| The theme check at start and every six hours       | 13 · slice 12 | Neither run was watched installing; the call it makes is the one the store's Update exercised, and the catalogue matched the folder when the client last started                                                                                       | A restart with a theme behind the catalogue             |
| The `hearthscale://` handoff on an installed build | 13 · slice 11 | Verified through a second dev instance; the registered scheme on an installed build was not exercised                                                                                                                                                  | Simon on an installed build                             |

## 1. Blocked slices, never built

| Item                                                            | Plan / slice                                                  | Why                                                                                                                                                                                                                                                                                                                                        | What fixing it takes                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows signing                                                 | 10 · slice 7                                                  | There is no Azure Trusted Signing account, so nothing signs the two installer binaries, the client's package or the Server bundle; the Windows leg publishes them unsigned, and SmartScreen warns on every one                                                                                                                             | Simon buys the account ($9.99/month); then `win.azureSignOptions`, `win.publisherName`, the `afterPack` pass over `resources\bin\` and `resources\inference\engines\`, Tauri's signing of both bundles, and the TrustedSigning step in `release.yml` |
| The elevated Windows sandbox step, and the quiet tier with it   | 10 · slice 7 (README, "What is blocked on the outside world") | An unsigned installer cannot elevate, so the quiet permission tier is struck from launch in writing                                                                                                                                                                                                                                        | Slice 7                                                                                                                                                                                                                                              |
| The macOS leg of the release                                    | 10 · slice 11                                                 | The leg is out of `release.yml` (its last form is at commit c9ee158): the Server bundle signed and notarised on a runner, and the client's `afterPack` pass, which did not find the identity in a keychain, now signs through electron-builder's; the download page names macOS as not released, and the download button leads a Mac there | The leg returns to the matrix and the release assembly from that commit, and one run goes green                                                                                                                                                      |
| The one-line installs the download page shows                   | none (the download page, 2026-09-18)                          | `/download` prints `curl -fsSL https://hearthscale.com/install-hearthp.sh \| sh`, `install-hearthd.sh`, and the two `irm … \| iex` lines for Windows, greyed as coming soon, so the page states the shape before the scripts exist; the api serves none of the four addresses, and no headless install of hearthp or hearthd is designed   | The four scripts, written and served by the api under those addresses, over a headless install the plans have yet to decide                                                                                                                          |
| The device authorization grant                                  | 07 · slice 5                                                  | No connector GitHub App exists, so `startLogin` stops with "the device authorization grant is not built"                                                                                                                                                                                                                                   | Simon registers the App with the device flow enabled and the repository, issue and pull-request permissions; then `startDeviceLogin`, the poller, `POST /connector/:id/login/device`, the code card and the CLI's copy                               |
| GitHub as the first registry connector                          | 07 · slice 12                                                 | It needs slice 5's App; the seed's GitHub row carries `"<the Hearthscale GitHub App client id>"` as its `clientId`                                                                                                                                                                                                                         | Slice 5, then the real client id and scope in `bundled/registry.json` and the Marketplace's connector install                                                                                                                                        |
| The registry repository, the crawler and the compiled catalogue | 07 · slice 8                                                  | Superseded 2026-09-19: plan 13 serves the catalogue from the api and builds no repository, crawler or Pages host                                                                                                                                                                                                                           | Nothing                                                                                                                                                                                                                                              |
| The publishing page and the developer policies                  | 07 · slice 13                                                 | Superseded 2026-09-19: plan 13 built `/account/publishing` on the site and the policies under `/docs/developers/publish/`                                                                                                                                                                                                                  | Nothing                                                                                                                                                                                                                                              |

## 2. Built differently from the plan

| Item                                                                                                                   | Plan / slice                              | Why                                                                                                                                                                                                                           | What fixing it takes                                                                           |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `nodeLinker: hoisted` is in `pnpm-workspace.yaml`, not a root `.npmrc`                                                 | 10 · slice 4                              | pnpm 11 reads the setting from the workspace file and ignores a root `.npmrc`                                                                                                                                                 | Nothing; the plan's file would have changed nothing                                            |
| The macOS signing pass runs on `afterPack`, not `afterSign`                                                            | 10 · slice 11                             | electron-builder 26 notarises inside its signing step, so a binary signed from `afterSign` lands after the ticket is issued and breaks the bundle's seal                                                                      | Nothing                                                                                        |
| The signing hook is `apps/desktop/scripts/after-pack.mjs`                                                              | 10 · slice 11                             | electron-builder refuses a hook path outside the root it resolves, which is `apps/desktop`, so it cannot sit beside the release tools                                                                                         | Nothing                                                                                        |
| Hearthscale Server installs to `%LOCALAPPDATA%\Hearthscale Server\`                                                    | 10 · slice 13                             | Tauri's NSIS `installMode: currentUser` writes `$LOCALAPPDATA\<productName>`, not the `%LOCALAPPDATA%\Programs\…` electron-builder uses; the executable keeps the crate name `hearthscale-server.exe`                         | Nothing, unless one install root for both downloads is wanted                                  |
| The Linux data root is `~/.local/share/hearthscale`, lowercase                                                         | 01 · slice 14                             | `paths.ts` and the desktop's Linux platform already wrote the lowercase name, and one root per platform beats the capital                                                                                                     | Nothing                                                                                        |
| `/docs/install` carries no `ln -s` line for Linux                                                                      | 10 · slice 12                             | An AppImage mounts at a fresh `/tmp/.mount_Hearth<random>` per run, readable only by the user who started it, so a link into it dies with the process                                                                         | A decision on what puts `hearthscale` on a Linux PATH, and the wrapper or package that does it |
| `secret-store-unavailable` is written and unreachable on Linux                                                         | 03 · slice 3, 10 · slice 12               | `@napi-rs/keyring` falls back to the kernel keyutils store when no Secret Service answers, so stopping that daemon produces no such answer                                                                                    | Simon's by-hand pass on a desktop that runs gnome-keyring, where stopping it is a real state   |
| `electron` is pinned to `43.4.0`, not `^43.4.0`                                                                        | 10 · slice 12                             | electron-builder reads the version from `apps/desktop/node_modules/electron`, which the hoisted linker does not create, and stops on a range; no matrix leg builds without the pin                                            | Nothing                                                                                        |
| A connector on Windows runs unfenced, as an ordinary child process                                                     | 05 · slice 6, 07 (`canFenceConnectors`)   | The sandbox account cannot execute a command binary outside its working tree, so `canFenceConnectors()` is false on Windows and true on macOS and Linux                                                                       | A Windows fence that can execute an arbitrary command binary                                   |
| `catalog.json` carries `tiers`, a map, in place of `tier`                                                              | 01 · slice 13                             | The tier is a fact about the machine, surveyed at every start; a constant in the release file would be a second answer                                                                                                        | Nothing                                                                                        |
| `GET` joined `PUT` on `/local/models/{publisher}/{model}/settings`, and a refused setting answers `invalid_config` 400 | 01 · slice 6                              | D7’s table names the route `/defaults` and neither verb; a gear cannot start from what is set without reading it                                                                                                              | Nothing                                                                                        |
| `instance` gained `gpuOffload`, and `flashAttention` became optional beside it                                         | 01 · slice 6                              | The constant `false` the row used to print was an invented default                                                                                                                                                            | Nothing                                                                                        |
| The dashboard needed five things no table names                                                                        | 01 · slice 7                              | A pin route, `GET /local/host`'s `modelsDir`, `instance.idleSeconds`, `/local/settings.jit` alone, and the shell's first Tauri capability file, `capabilities/dashboard.json`; `packages/ui` also gained `ShellToggle`        | Nothing                                                                                        |
| The Subscriptions row carries a **Context window** field                                                               | 02 · slice 7                              | The page design left it out, and without it every Codex card states no window and is never offered                                                                                                                            | Nothing                                                                                        |
| A Codex card states `vision: false` outright                                                                           | 02 · slice 7                              | The adapter maps a model view onto text input items only, so a card claiming to read images would be handed parts it cannot send                                                                                              | Nothing                                                                                        |
| The Codex system prompt is the thread's `baseInstructions`                                                             | 02 · slice 8                              | As `developerInstructions` it sat under the vendor's own coding-agent prompt and the model answered out of that prompt instead of using its tools; this corrects the note beside slice 7                                      | Nothing                                                                                        |
| `POST /provider` mints the id, and the body carries none                                                               | 02 · slice 5                              | The id names the keychain account and every card the record serves, so a client cannot choose it                                                                                                                              | Nothing                                                                                        |
| The approval page renders through a new `@hearthscale/ui/server` entry                                                 | 03 · slice 2b                             | The barrel reaches `Terminal`, whose `@xterm/*` bundles publish no ESM named exports, and the render must use the design system's own React                                                                                   | Nothing                                                                                        |
| The quiet tier denies only the working tree and the other apps' data                                                   | 05 · slice 2                              | On Windows a per-exec write deny stamps an inheritable ACE over every file beneath an approved folder's parent, which pushed every quiet run past the 10 s wall                                                               | Nothing; the widening is what the Deferred sandbox-approval entry describes                    |
| `withheld` reached `GET /session/:id/harness` in 04-8, not 04-6                                                        | 04 · slice 6                              | Nothing declared `minParams` until slice 8, and an always-empty list is a stub                                                                                                                                                | Nothing                                                                                        |
| The seed catalogue shipped two rows, then three                                                                        | 07 · slice 3, 07 · slice 11, 04 · slice 9 | Ash's artifacts plugin had no release when the catalogue landed                                                                                                                                                               | Nothing                                                                                        |
| `THIRD-PARTY-NOTICES.md` moved to the repository root                                                                  | 06 · slice 1, 10 · slice 4                | Slice 4 wrote the table under `apps/desktop/resources`; slice 1 moved it and added the verbatim notices, with `extraResources.from` pointing at `../../`                                                                      | Nothing                                                                                        |
| The AppImage carries its own `artifactName`, against slice 10's note                                                   | 10 · slice 12                             | The AppImage target's default name holds no architecture                                                                                                                                                                      | Nothing                                                                                        |
| The Server bundle's resources are staged inside the crate                                                              | 10 · slice 13                             | Tauri resolves `bundle.resources` against the folder holding `tauri.conf.json`, and the Cargo target directory is outside the checkout; `apps/inference/shell/bundle/` is 207 MB, gitignored and Dropbox-ignored              | Nothing                                                                                        |
| Cupertino could not be ported through the `hs-*` API alone                                                             | 09 · slice 10                             | Six things the API could not supply; `hs-mask` was added. The 2026-09-10 revision made `hs.guard` pin presence only, gave the confirm box its own class and the switch a `--switch-radius` token, and Cupertino left the tree | Nothing                                                                                        |
| 04-6's 6,000- and 1,000-token windows were not produced as written                                                     | 04 · slice 6                              | 01-6 was a later phase when 04-6 ran, so the same three cases ran on the cards this machine carries; 01-6 is built since, and the run as written has not been repeated                                                        | The three cases against a set window                                                           |
| `--mark-hi` and `--mark-lo` are emitted and read by nothing                                                            | 09 · slice 3                              | `TurnMark`, the one reader, was deleted from `packages/ui`; the transcript's rail draws its own marks                                                                                                                         | Delete the two tokens, or a reader                                                             |
| The download glyph is the line icon                                                                                    | 07 · slice 7                              | `DownloadGlyph` is Remix Icon's `download-2-line`, not `download-fill`, everywhere the ui is used: the Marketplace, Settings, and the site's download rows                                                                    | Simon chose the line glyph for every download in Hearthscale on 2026-09-18                     |

## 3. Built but not verified on this machine

**Paper Shaders, 2026-09-15:** Plan 09, **Paper Shaders for imagery and
backgrounds**. The onboarding animation and Next/Back navigation were verified
in Electron. The live OS reduced-motion setting still needs a manual check;
website shader rendering needs verification when its first placement is added.

| Item                                                                                                                                                                                              | Plan / slice                         | Why                                                                                                                                                                                                                                                                           | What fixing it takes                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Ollama                                                                                                                                                                                            | 02 · slice 4                         | Ollama is not installed; `/api/version`, `/api/tags`, `/api/ps` and `/api/show` never ran against it, so the kind is built from the plan and the research alone                                                                                                               | Simon installs Ollama with a model                                                             |
| A real cloud key                                                                                                                                                                                  | 02 · slice 6                         | No cloud account exists here; this machine's own engine behind a bearer token stood in, so one vendor's dialect of error body is all that is untested                                                                                                                         | Needs an account: one working API key                                                          |
| LM Studio's Require Authentication                                                                                                                                                                | 02 · slice 4                         | 0.4.21 exposes the switch in neither `lms server start` nor its config file, so a scratch proxy demanding a bearer stood in                                                                                                                                                   | Simon turns the switch on in LM Studio's window                                                |
| The composer ring's measured-window rule                                                                                                                                                          | 02 · slice 2, slice 4's note         | The rule is unbuilt: the ring draws from `ModelCard.contextTokens` alone and no turn's `usage.promptTokens` is written back onto the card                                                                                                                                     | Build the rule and the card correction in plan 02                                              |
| The Linux chat turn and the survey's `compatible` verdict                                                                                                                                         | 01 · slice 14                        | WSL2 offers no Vulkan device, so the router refuses `engine_failed` and the table cannot be read                                                                                                                                                                              | Simon on a real Linux box with a GPU that answers Vulkan                                       |
| The AppArmor trap                                                                                                                                                                                 | 10 · slice 12, 05 · slice 4          | The WSL2 kernel enables no AppArmor and carries no `kernel.apparmor_restrict_unprivileged_userns` sysctl; `apparmor_parser -Q` accepting the profile stood in                                                                                                                 | Simon on a real Linux box                                                                      |
| The gated Hugging Face pull                                                                                                                                                                       | 01 · slice 5                         | No gated repository was pulled; the token rides every request either way                                                                                                                                                                                                      | Simon pulls a gated model with a token                                                         |
| The DesignSync upload                                                                                                                                                                             | 09 · slice 13                        | The tool needs `/design-login` from an interactive session, so the bundle stands at `C:/Users/Bebob/hearthscale-ds-bundle` and the design project still shows the previous sync                                                                                               | An interactive session that can sign in                                                        |
| The WebView2-absent installer path                                                                                                                                                                | 10 · slice 6                         | WebView2 is installed here, so Microsoft's `/silent /install` of the bootstrapper is built and unexercised                                                                                                                                                                    | A Windows 10 image without WebView2                                                            |
| A Windows machine without the VC++ redistributable                                                                                                                                                | 10 · slice 6                         | The `+crt-static` proof is the bootstrapper's import table, not a machine                                                                                                                                                                                                     | A second Windows machine                                                                       |
| The fenced `bash` call and the terminal, in an installed build                                                                                                                                    | 10 · slices 4 and 12                 | An installed build has no chat app: a dev link is ignored by a non-dev daemon, so there is no session and no panel column                                                                                                                                                     | An app installed from the Marketplace on an installed build                                    |
| The Marketplace's offline line on screen                                                                                                                                                          | 12 · slice 2 (C6)                    | No elevated shell was available to cut the network; since 2026-09-19 `HEARTHSCALE_MARKET_URL` points a daemon at any catalogue                                                                                                                                                | An elevated shell, or an unreachable address in `HEARTHSCALE_MARKET_URL`                       |
| The decline-sandbox-in-installer case                                                                                                                                                             | 12 · slice 2                         | The sandbox account already exists on this machine                                                                                                                                                                                                                            | A machine with no sandbox account                                                              |
| Everything macOS at runtime                                                                                                                                                                       | 01 · slice 14, 10 · slices 10 and 11 | No Mac is in the room: Gatekeeper, Metal, the data root under `~/Library/Application Support`, the keychain token, `codesign`, `spctl`, the DMG's tree and `spawn-helper`'s mode are all unread                                                                               | Simon on the Mac, after the release run                                                        |
| Which engine copy the macOS daemon reads                                                                                                                                                          | 10 · slice 13, 01 · slice 14         | `bundle_root()`'s `Contents/Resources` branch decides whether the Server bundle's nested copy is 61 MB of duplication or the one that works, and it is unrun on either side                                                                                                   | Simon on the Mac                                                                               |
| The macOS leg's runner-side checks                                                                                                                                                                | 10 · slices 10, 11                   | The Windows and Linux legs ran green on `v0.1.0`; the macOS leg is out of the workflow, and its bundle, signature and DMG checks have never passed on a runner                                                                                                                | The leg's return, plan 10 slice 11                                                             |
| The iroh dialer's crash                                                                                                                                                                           | 02 · slice 2, 01 · slice 5           | The desktop died with an access violation twice when a remote engine went away — once on a refused dial, once on a killed engine — and a controlled redial did not reproduce it; the dialer hosts `@number0/iroh` in a worker thread, so a crash there is the whole process's | Move the dialer into a child process, or prove the native module survives a dropped connection |
| The Windows Firewall dialog                                                                                                                                                                       | 10 · slice 5                         | Every rebuilt `Hearthscale.exe` raises it; it runs elevated, so an unelevated session cannot answer it, and it blocks nothing                                                                                                                                                 | Simon answers it once on a signed build                                                        |
| `409 terminal.bound`                                                                                                                                                                              | 06 · slice 6                         | It needs a second surface attached to one terminal                                                                                                                                                                                                                            | A second paired surface                                                                        |
| A packaged build with `node-pty` unpacked, on macOS                                                                                                                                               | 06 · slice 6                         | The macOS prebuild was read, not run                                                                                                                                                                                                                                          | Simon on the Mac                                                                               |
| The `403 insufficient_scope` path                                                                                                                                                                 | 07 · slice 2                         | No server this slice can reach issues a token, so no call can be refused for scope                                                                                                                                                                                            | A connector that signs in                                                                      |
| Dynamic client registration against a real server                                                                                                                                                 | 07 · slice 2 and its Deferred table  | No public MCP server advertising `registration_endpoint` has been identified; the path ships unexercised and is not claimed to work                                                                                                                                           | A server that advertises one                                                                   |
| The device grant, a sign-in carrying an entry's scope, the `storage.full` and decompression-bomb arms, the EBUSY retry, a `session: 'new'` deferral, and "kept row installs first" for Ash itself | 07 · slices 4, 6, 10, 11             | Each needs an artefact or a state this machine did not reach during phase 8                                                                                                                                                                                                   | Slice 5's App for the first; the rest are one pass each                                        |
| The hosted-row and runtime-row arms of `minParams`                                                                                                                                                | 04 · slice 8                         | No cloud card has been produced here: `location: 'cloud'` is derived for Codex and non-LAN hosts since 02-7, but the one local card with no `params` is the image model, refused for its kind before the harness sees it                                                      | A Codex card in a turn that withholds a tool                                                   |
| The picker's search over more than twelve rows                                                                                                                                                    | 02 · slice 3                         | Two cards exist on this machine                                                                                                                                                                                                                                               | More cards                                                                                     |
| `app/disabled` pruning of a `new:<app>` panel record, and the empty "No repository here yet" state                                                                                                | 06 · slices 8 and 4                  | The user's own repository grant always offers a repository                                                                                                                                                                                                                    | One pass on a root with no repository grant                                                    |
| The 10 % update throttle over a real network                                                                                                                                                      | 10 · slice 5                         | A loopback feed delivers 173 MB in a second; a rate-capped copy stood in                                                                                                                                                                                                      | The first release, over the internet                                                           |
| The macOS and Linux token file paths                                                                                                                                                              | phase 2                              | Not read on either platform                                                                                                                                                                                                                                                   | Simon on the Mac and on a real Linux box                                                       |
| iroh peer administration refused by observation                                                                                                                                                   | phase 2                              | The iroh router simply carries no `/local/*` routes, so the refusal was read from the code                                                                                                                                                                                    | A second machine                                                                               |
| Cross-machine verification of the remote engine                                                                                                                                                   | 03 · slice 6 and its Deferred table  | Slice 6 verifies the whole path by dialling this machine's own `hearthd`; NAT traversal and relay behaviour are not exercised                                                                                                                                                 | A second machine or a GPU box (`hs-verify/slice6/DEFERRED.md`)                                 |
| The Tauri tray's own labels on screen                                                                                                                                                             | 10 · slice 4                         | The labels were read from the source, not from the tray                                                                                                                                                                                                                       | One pass on an installed build                                                                 |
| The Linux tier                                                                                                                                                                                    | 01 · slice 13                        | The tier a real Linux machine's memory earns was not measured                                                                                                                                                                                                                 | Simon on a real Linux box                                                                      |

## 4. Known defects left in the tree

| Item                                                                    | Plan / slice                             | Why                                                                                                                                                                                                                                                                       | What fixing it takes                                                                        |
| ----------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| An empty update feed prints GitHub's whole 404 in the Updates row       | 10 · slice 5, noted beside 10 · slice 12 | `reason(e)` in `apps/desktop/src/main/updates.ts:151` returns the error's whole message — the body, every response header and the cookies — and the row draws it                                                                                                          | One classification of the 404 in `updates.ts`                                               |
| The runner's death is half observed                                     | 01 · slice 11                            | `Router::exited()` is read on the next load, which logs once and respawns the router; the 15 s sweeper still iterates the dead router and warns until then. The Windows Job Object slice 11 named was never built: supervision is a recorded-pid sweep and process groups | Supervision of the runner child: drop its models when it exits, and a Job Object on Windows |
| The engine client's first request has no deadline                       | 10 · slice 4, owned by plan 02's client  | `EngineCatalogue.connect()` opens `/control/events` with an abort controller that carries no timeout, so a program holding 7283 without speaking HTTP hangs the platform's boot before the port probe is reached                                                          | A deadline on the first request                                                             |
| No per-turn cap on tool rounds                                          | 04 · slice 8                             | `packages/agent/src/loop.ts:106` is `for (;;)`; on a depth-refused `delegate` the 4B card repeated the same refused call about 430 times until the turn erred                                                                                                             | A round cap, and the words the turn ends with                                               |
| `hearthd`'s `unlink` swallows a failed revoke                           | 03 · slice 4                             | `link.rs:164` discards the result of the `DELETE` and forgets the token anyway, which is not rule F for the platform's own unlink                                                                                                                                         | The failure reported on the dashboard's Account card                                        |
| The app page's two destructive buttons act with no confirm              | 08 (build-order preamble)                | "Delete every session of this app" and "Revoke every permission of this app" call straight through in `settings/pages/App.tsx` (the Revoke and Delete handlers; only the app-removal button confirms); one press once deleted 65 sessions                                 | The confirm the preamble asks the page's reshaping slice for                                |
| The Artifact panel does not know which window it draws in               | 04 · slice 9                             | The plugin holds one record per providing app, so a panel placed into two windows shows the same last artifact in both                                                                                                                                                    | A per-window record, or a panel that names its host                                         |
| A downloading model resolves as an app's pick                           | 08 · slice 8, owned by plan 02           | A row the engine reports as `downloading` is in neither the registry's `absent` nor its `unusable` set, so the offer row leaves the page before the bytes are on disk                                                                                                     | One set in `inference.ts`'s `take`                                                          |
| The first turn after a platform start can be refused                    | phase 8, owned by plan 02's resolver     | The turn was refused "Nothing on this machine does" before the `hearthd` provider probe finished. `boot.ts` now awaits `inference.init()` before the server starts; whether that closes the race has not been watched                                                     | One start with a first turn sent at once                                                    |
| A Linux machine with no Vulkan device has no text engine at all         | 01 · slice 14                            | The Linux engine table carries no CPU row                                                                                                                                                                                                                                 | A CPU row in the table, or a stated requirement                                             |
| On Linux without a Secret Service the token is session-scoped           | 03 · slice 3, 10 · slice 12              | The keyutils store lives in the login session, so an account linked in one login is unlinked at the next and no second shell can read the token — `hearthscale doctor` from another terminal answers "no running daemon was found"                                        | A desktop that runs gnome-keyring, or a store that outlives the session                     |
| A packaged Linux client run from an extracted tree cannot update itself | 10 · slice 12                            | `AppImageUpdater.isUpdaterActive()` answers false and `checkForUpdates()` resolves to null; the null is now named on screen, and the copy still cannot update                                                                                                             | Nothing; the sentence is the answer                                                         |
| The registry the product reads is `hearthscale.com/api/market`          | 13 · slice 3                             | `REGISTRY_URL` in `market.ts` names the live api, which lists the seed's rows only after the deploy that carries plan 13; the seed's GitHub row still carries a placeholder `clientId`                                                                                    | The deploy, and slice 07-5 for the client id                                                |
| `cargo tauri build` rewrites `apps/inference/shell/Cargo.toml`          | 10 · slice 13                            | The bundler pins the `tauri-build` line in place, so the file must be reverted before a commit                                                                                                                                                                            | Nothing in the tree; it is a step in the release run                                        |
| A packaged 0.1.1 client over a newer data root drew an error box        | 10 · slice 6                             | "The Hearthscale platform could not start. this.created is not iterable", from the 2026-09-07 package against a data root this branch has written since; the cause was not traced                                                                                         | One reproduction on a current package                                                       |

## 5. Deliberately deferred

These are not defects. Each plan's `## Deferred` table holds its own rows with
their triggers, and [`../SOMEDAY.md`](../SOMEDAY.md) holds the rest; both are the
source, and this section is the index into them.

| Plan                           | What it defers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Where the trigger is                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 01 inference engine            | Client voice dictation; MLX on Apple silicon; macOS x64 and Linux arm64; video generation; hands-free conversation; several loaded instances of one model; a Hearthscale cloud row on the enable card; a datacenter engine; `model.yaml` adoption; per-app load settings; Parakeet; a global voice keyboard; serving the engine on the local network (never)                                                                                                                                                                                                                                         | [`01-inference-engine.md`](01-inference-engine.md) `## Deferred`                                 |
| 02 cloud and the picker        | The Claude subscription as a provider; a first-party cloud endpoint; per-model options; refreshing the model table from a URL; several accounts per subscription provider; non-chat model kinds beyond image; Anthropic as a plain API key; load settings for another vendor's runtime; the router as an app                                                                                                                                                                                                                                                                                         | [`02-cloud-subscriptions-model-picker.md`](02-cloud-subscriptions-model-picker.md) `## Deferred` |
| 03 account and pairing         | Apple sign-in; paid plans and billing; signed directory reads; linked-device expiry and pruning; `hearthd`'s secrets in the OS keychain; our own iroh relays and DNS origin; pairing a second desktop as a remote surface; the directory offering a ticket; `GET /surface/pair` and the surface list; an operator console; cross-machine verification of the remote engine; persisting a link in flight across a restart; an account avatar or page                                                                                                                                                  | [`03-account-and-pairing.md`](03-account-and-pairing.md) `## Deferred`                           |
| 04 Ash and the harness         | An artifact calling the model; `render_chart` as a validated tool; a named harness-level enum; a smaller tool set for a cloud model; `@` outside the workspace and on folders; built-in slash commands; permanent nesting of child sessions; a control over the artifact budget; `ctx.files.read`; removing the `packages/harness` and `packages/protocol` leftovers                                                                                                                                                                                                                                 | [`04-ash-agent-harness.md`](04-ash-agent-harness.md) `## Deferred`                               |
| 05 permissions                 | A per-session permission level; durable grants for sandbox path approvals; a wider judge rule table; a per-tool "always allow"; a better browser-profile measurement than `httpOnly`; thumbnails in a listing; a level shown per turn                                                                                                                                                                                                                                                                                                                                                                | [`05-permissions-and-approvals.md`](05-permissions-and-approvals.md) `## Deferred`               |
| 06 workspace surfaces          | Syntax highlighting in the diff; split view and word-level highlighting; a code editor in the panel; diffing outside git and inline per-call diffs; any pull-request surface; terminal splits and labels; a terminal surviving a platform restart; a workspace file index; an app feeding the core diff panel; `contributes.settings`; sandboxing the terminal; two surfaces on one terminal; a surface listing running terminals                                                                                                                                                                    | [`06-coding-and-workspace-surfaces.md`](06-coding-and-workspace-surfaces.md) `## Deferred`       |
| 07 plugins and the marketplace | Slack as a shipped default; a hosted model row on the enable card; the Client ID Metadata Document; a bundled stdio MCP server; extra registry URLs; signing the registry file; download counts; ratings; paid apps; a remote kill switch; `find_tools` deferred loading; a connector directory from the MCP registry; non-time triggers; authoring a schedule in settings (never); a progress bar in `packages/ui`; dynamic client registration verified; a code scan and an OSV check; a review queue; namespacing an app id; a crawler over a GitHub topic (never)                                | [`07-plugins-connectors-marketplace.md`](07-plugins-connectors-marketplace.md) `## Deferred`     |
| 08 settings and polish         | Chip metrics in `em`; `@file` tagging inside the prompt text; dragging a file onto the composer; pasting a picture; a draft surviving a restart; the duplicated sidebar widths; lifting the 2 s connector poll; the General page's two `comingSoon` rows; group labels in the collapsed rail; a picture for an attachment on Linux; splitting the `plugin` and `app` role marks; an account surface in the client; offering a hosted model where the machine can run none                                                                                                                            | [`08-settings-and-ui-polish.md`](08-settings-and-ui-polish.md) `## Deferred`                     |
| 09 design system and themes    | Theme-declared settings; a snippets folder and its layer; a theme’s CSS reaching an app realm; an app supplying a transcript mark as a drawing; `preview.png` gallery images; icon size and stroke tokens; contrast and density controls; interface size as a token scale; an in-app theme editor (never); a theme sheet reaching the landing                                                                                                                                                                                                                                                        | [`09-design-system-themes-appearance.md`](09-design-system-themes-appearance.md) `## Deferred`   |
| 10 distribution and updates    | A Nightly channel; the headless install and `hearthscale update`; splitting `hearthp` into its own process; the iroh accept listener and paired remote surfaces; macOS x64 and Linux arm64; `deb`, `rpm`, `flatpak` and `snap`; evicting an idle app-host fork; an in-app updater for Hearthscale Server; release notes in the app; staged rollouts; the installer as a repair path; a resource panel; React Compiler, transcript virtualisation and `content-visibility`; realms at `sandbox: true`; the browser panel on `WebContentsView`; discarding idle browser tabs; a crash reporter (never) | [`10-distribution-updates-performance.md`](10-distribution-updates-performance.md) `## Deferred` |
| 11 documentation               | The site’s copy pass; a help popover and `help.open`; an offline copy; a `?` on `connectors`/`install`; a `?` on a section heading; documentation versioning; a second language; a public documentation repository; recordings; a "Report a problem" route; a roadmap page; analytics (never)                                                                                                                                                                                                                                                                                                        | [`11-documentation.md`](11-documentation.md) `## Deferred`                                       |
| 12 onboarding                  | A product tour; a downloader `.app` on macOS; importing non-credential data from another AI app; restoring a profile from another machine; any measurement of the flow (never); a per-app first-run flow                                                                                                                                                                                                                                                                                                                                                                                             | [`12-onboarding.md`](12-onboarding.md) `## Deferred`                                             |

Built ahead of their triggers, so no longer deferred: plan 07's
`hearthscale publish` and per-entry version history (2026-09-19), and plan
11's documentation search, "Copy Markdown" button, Markdown twins outside
`/docs/` and legal copy under `/legal/` (2026-09-18 and 2026-09-19). Each
plan's own table still names them with the trigger it set.

And the ideas kept in [`../SOMEDAY.md`](../SOMEDAY.md), one line each:

| Item                                                                                     | Trigger                                                                          |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A shared secrets vault, and `fill(field, secretRef)` in the browser                      | The second app that asks for a key another app already holds                     |
| An automatic approval classifier                                                         | A local model small enough to run beside the chat model and good enough to trust |
| Cookie import from other browsers                                                        | A supported, documented export from the user's main browser                      |
| Deep links (`hearthscale://`)                                                            | A second emitter outside the client                                              |
| File watchers and webhooks as trigger types                                              | An app that needs one                                                            |
| Deferred tool loading (`find_tools`)                                                     | A curated local model that searches tools well                                   |
| Storage reclamation                                                                      | A measured corpus of one year                                                    |
| Backup, export and delete-everything                                                     | The first install by someone outside the project                                 |
| Sandbox memory and CPU limits                                                            | An app that misbehaves                                                           |
| Office document readers, OCR, a script runtime for documents, programmatic tool calling  | Measured out of earlier plans; no trigger named                                  |
| The inward MCP tier                                                                      | The first app whose author cannot write TypeScript                               |
| Apps callable over MCP — the inbound server                                              | The store, and a stability decision                                              |
| Feedback through the agent                                                               | The server, the public list, the deep link and a moderation answer               |
| WebMCP in the in-app browser                                                             | The standard leaving the flag stage in stable Chromium                           |
| Obsidian-level themes                                                                    | The app contract shipping; largely delivered by plan 09                          |
| Avatar presets and colourways as theme content                                           | No trigger named                                                                 |
| Compute sharing across people                                                            | A disclosure answer, which is not chosen                                         |
| Enterprise and a multi-user edition                                                      | A redesign, not a feature                                                        |
| Further first-party apps                                                                 | Examples, not commitments                                                        |
| A first-party cloud model offering                                                       | Pricing, and an account that can mint a key                                      |
| Importing non-credential data from other AI apps                                         | Legal and unplanned; credentials are never imported                              |
| The store                                                                                | The platform ambition leaving the internal list                                  |
| The landing site's outstanding work                                                      | The landing's design pass                                                        |
| A native phone client                                                                    | The platform having something worth controlling from a phone                     |
| Datacenter engines, MLX, a 1–4B thin-laptop tier, tunnelling existing runtimes           | The inference project resuming                                                   |
| CI for build, packaging and signing; the family installer's design pass; payload hosting | Release engineering, when the purchases land                                     |

## Cupertino verification and marketplace - 2026-09-10

| Item                           | Owning plan                                    | Remaining work                                                                                                                                                                                 |
| ------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cupertino beyond Windows       | 09, Installable Cupertino and complete styling | Inspect native macOS/Linux rendering, fonts and material behaviour                                                                                                                             |
| Extended theme UI verification | 09, Implementation and verification            | Exercise a long conversation with live tool cards and large sidebar/file-tree lists under multiple densities; the Windows pass covered core surfaces, live row resizing and the Artifact realm |

## PR 23 verification - 2026-09-10

| Item                                                                                          | Plan / slice                                                                      | Why                                                                                                                         | What fixing it takes                                                                                                                                                       |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings cards, unified switch, vendor marks and Explore after integration with theme styling | 09 / Settings cards, unified switch and vendor marks; 01 / Explore request states | Native Windows dark-mode settings and Explore list/menu layout inspected on 2026-09-10; detailed checks are recorded below. | Check light mode and an installed theme; exercise Server sorting, searching, pasted repository links, cards, a completed download and a gated-repository token round trip. |

## Hidden Server ownership verification - 2026-09-10

Plan 10's **A hidden Server belongs to the desktop process that launched it**
was verified for tray Quit on the installed Windows build: Simon selected
Quit, the desktop logged a completed drain and engine stop, the inference log
recorded shutdown, and no desktop, Server or engine process remained.

Still unverified: ending the desktop through Task Manager and attaching to an
independently started Server. Confirm the owned Server and engines exit after
the desktop is killed and the independent Server survives a desktop Quit.
Repeat these flows on macOS and Linux. Windows Computer Use cannot connect to
its native pipe in this session.

## Settings card layout verification - 2026-09-10

Plan 08, **Settings card layout**: Windows Computer Use inspected the rebuilt
desktop's General, Providers, Permissions, Ash and Browser plugin pages in
dark mode. The settings column matches the chat composer; provider actions,
expanded and empty permission groups, Archive and panel descriptions use the
shared card insets. The rebuilt native Server's My models, Loaded and Runtime
pages were inspected in dark mode as well.
The inline Access and Keybindings searches, Appearance folder actions, and
installed Ash Marketplace detail without an Install summary were also checked
in the rebuilt desktop window on 2026-09-10.
The five Server section headings, compact Explore search/sort row without the
curated section, inward-opening and vertically flipped menus, selected-row
contrast, nested connector menu, and separate app/plugin/connector management
footers were inspected in rebuilt native Windows apps on the same date.

Appearance, provider cards and the utility dropdown were also inspected in
light mode, then the System colour preference was restored. The expanded Add
provider form was inspected in dark mode.

Still unverified: the remaining pages in light mode, installed themes, the
expanded Add a computer form, and narrow desktop window sizes.

### Settings headings and native grants verification - 2026-09-10

Verified in the Windows development client: matching first-heading position
and card edges on General, Providers, Permissions, Keybindings and Appearance;
visible glass slider rail; utility dropdown with model entries only; native
folder picker leading to the icon/name/toggle recipient list; native file
picker opening and cancelling; readable popup fill; Escape returning to
Permissions. No access grants were created or revoked during verification.
Grant submission, partial-failure retries, multiple file selection, light
scheme and narrow-window layouts remain manually unverified. The shared UI,
Desktop and Server frontend builds, workspace typecheck and lint passed.

The final Windows UI pass checked the single Grant access menu through the
native folder picker, recipient popup and cancellation. Editing and recipient
switches share the right edge, logos share the heading's left edge, and a
`--line` divider separates the two sections. The popup opens without a focus
outline on its editing switch and uses standard settings-button footer sizing.
Its viewport-constrained body keeps the footer outside the shrinking scroll
area. Overflow rules were reviewed; a catalogue large enough to require list
scrolling was not exercised. Grant submission was not exercised because the
Computer Use skill prohibits changing in-app security permissions.
Workspace typecheck and lint, UI/Desktop/Server frontend builds, and formatting
checks on changed code passed. No programmatic tests were run.

### Chat edges and search verification - 2026-09-10

The rebuilt Windows client showed the inset on an existing assistant reply,
and Permissions showed the centered `Filter access` hint moving left when the
search icon was clicked. Source inspection confirms sent bubbles and live and
settled replies share the same `.hs-turn` inset. A fresh streamed turn and the
file-panel search were not re-exercised. UI/Desktop/Server frontend builds,
Desktop typecheck, lint and changed-code formatting passed; no programmatic
tests were run.

### The account menu - 2026-09-11

Plan 03 D1's account menu under the profile mark is not built as written: it
was built in phase 11 and deleted on 2026-09-11 in favour of a mark that opens
the web login directly (`docs/launch/OPEN-QUESTIONS.md`, **The profile mark
opens the web login, with no menu**). The menu's states are gone with it: no
in-flight surface, no Cancel, no Unlink control in the desktop, and no
"api unreachable" line. Verified on the dev desktop against the local api:
a press with no account linked opened the sign-in page in Firefox and drew
nothing; a press with no account service named opened nothing.

### Schedules as the default app - 2026-09-12

Plan 07's slices 13 to 17 are built and verified on the dev desktop: the
page lists, filters and searches every app's schedules; one was made,
renamed, paused, resumed and removed through the panel; two stayed open in
two tabs across a restart; a suggestion from a dev-linked probe app was
added; a run opened its session; Ash made one through its tool and the list
showed it; the settings search finds no schedule; the header switch took the
app off and on, and with both holders of `scheduler.all` off no run landed
for two minutes. Not verified: the packaged Windows build carrying the
built `ui.js` and `ui.css` and leaving `ui/` out, which no package run has
exercised; the scaffolder's template built outside this repository, where
`@hearthscale/ui` and `@hearthscale/app` are not published; the project
picker, since no app here declares projects; and `catchUp: 'once'` on a
schedule the page made, which the page always writes as `skip`.

### Auto review parity - 2026-09-11

The judge table's examples pass at boot, and the dev desktop ran judged and
reviewed commands through Ash at Auto. Not verified: the packaged Windows
build loading the parser's and the grammar's wasm files from the unpacked
asar (`asarUnpack` names both packages since; no packaged run has been watched
judging a command); and the share of commands the judge
clears, which is not measured (`docs/launch/OPEN-QUESTIONS.md`, **Auto
review: the judge table, its examples, and the reviewer's card**).

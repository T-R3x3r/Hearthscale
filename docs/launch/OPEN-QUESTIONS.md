# Hearthscale — the open questions (2026-09-05)

Every question the eleven launch plans could not answer, numbered once across
the whole set. Questions that two or more plans ask in different words are
merged, and the merge names the plans that share them. Each entry gives the
question, why it matters, the recommended default, what changes if it is decided
otherwise, and the slice it blocks.

**102 questions.** 97 come from the plans; Q98 to Q101 are conflicts between
plans that no single plan owns; Q102 is a conflict between two standing rules
that plan 09 had resolved on its own. Build phases are the ones in
[`README.md`](README.md).

---

## Decide first

These gate build phases 1 and 2. Nothing starts until they are answered.

| # | Question | Gates |
| --- | --- | --- |
| — | **Approve plan 05's three permission levels.** Simon's approval *is* the decision; slice 05-1 only writes it into canon | Phase 1 (05-1) and all of phase 4 |
| **Q88** | Does an app you opened stay warm? | Phase 1 — 10-2's realm eviction only |
| **Q91** | Does a documentation page prerender to static HTML, or is it a client route in the SPA? | Phase 1 — 11-2, and every documentation slice after it |
| **Q102** | Do the transcript's tool marks move to Remix, or stay Lucide? | Phase 1 — 09-2 |
| **Q06** | CUDA: a 645 MB optional pack, or the default for NVIDIA machines? | Phase 2 — 01-1 |
| **Q07** | Which platforms ship at launch? | Phase 2 — 01-1's engine table; also read by plans 05, 06, 10 and 11 |

Answer these next, before phases 3 and 4 begin:

**Q16** (how far the picker reverses "they do not pick models"), **Q03** (where
runtime discovery lives, and whether 01 slice 8 is cut), **Q41**, **Q43**,
**Q44**, **Q45**, **Q46**, **Q48**, **Q49** (what each permission level
answers), and **Q99** (the engine set's root), which phase 7 writes but phase 2
installs against.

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

### Q02. Is Hugging Face discovery in scope at launch, or curated only?

**Why it matters.** Curated only removes the quantisation problem and makes every
new model a Hearthscale release. Discovery is the difference between a product
and an appliance, and Simon's ask names it.

**Recommended.** Curated in onboarding, full Hugging Face search in the
dashboard.

**Otherwise.** Curated only removes Discover from 01-7, and
`GET /local/discover*` and `POST /local/hf-token` are not built in 01-5.

**Blocks.** 01-5, 01-7.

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

**Blocks.** 01-8 (built or cut), 02-4.

### Q04. Voice at launch: dictation only?

**Why it matters.** A local 20B model's first token alone can exceed the whole
800 ms conversational budget on mid-tier hardware. A hands-free promise we
cannot keep is worse than no promise.

**Recommended.** Yes — press-to-talk into the composer and nothing more.

**Otherwise.** Hands-free adds a VAD, a turn detector as a third resident model,
text-to-speech, and a latency promise we must defend.

**Blocks.** 01-10, 01-15.

### Q05. Does any launch bundle carry a video model?

**Why it matters.** `sd-cli` already runs Wan 2.2 and LTX-2.5, but five seconds
is minutes on consumer hardware, and it would be the first feature where local
is visibly worse than a cloud service.

**Recommended.** No video model ships. It stays deferred with its trigger.

**Otherwise.** It is a queued background job with progress and cancel, never a
chat-latency call; 01-4's render queue is the shape it would use.

**Blocks.** 01-13 (what a bundle contains). 01-4 is unaffected.

### Q06. CUDA: a 645 MB optional download, or the default for NVIDIA machines?

**Why it matters.** It decides what a first run waits for, and it changes the
platform table in D4.

**Recommended.** Vulkan ships in the installer for everyone; CUDA is an offered
pack when the survey finds an NVIDIA GPU. No first run waits on 645 MB.

**Otherwise.** The installer grows by 645 MB, or the first run gains a long
download.

**Blocks.** 01-1. **Decide first.**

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

**Blocks.** 01-10, and it changes D4's platform table and D5's layout.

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

**Blocks.** 02-9 entirely.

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

### Q22. Is the account a menu under the profile mark, or a page in settings?

**Why it matters.** The profile mark exists and is inert today.

**Recommended.** A menu under the mark. It is where the ask puts it, it is one
click, and it gives the inert control a destination.

**Otherwise.** A settings page needs a new `UiIconName` role, a
`.design-sync/config.json` entry, a `CLASSES.md` row and a nav slot, and D1's
named sections gain a member.

**Blocks.** 03-5.

### Q23. Google only, as built, or Google plus Apple plus email?

**Why it matters.** Every extra provider is another client registration, another
set of redirect URIs and another consent screen.

**Recommended.** Google only. It is deployed, canon names it, and it is one
provider to keep correct.

**Otherwise.** The approval page grows a provider list.

**Blocks.** 03-2b.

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

### Q25. Free iroh relays, Pro relays at $19/month, or self-hosted relays?

**Why it matters.** n0 states in writing that the public relays are for
development and testing. A relay problem looks to a user like "the platform is
not reachable".

**Recommended.** The free public relays for launch, revisited the first time a
real remote engine is slow or refused.

**Otherwise.** Pro adds a project API secret to carry into both daemons.
Self-hosting adds a host, a DNS name and an uptime duty.

**Blocks.** Nothing — the free relays are what the N0 preset already uses.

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

### Q28. Does onboarding offer "Sign in and link", or is it settings only?

**Why it matters.** §3.5 lists the first-run steps and §1 makes linking
optional, so the default must not look required.

**Recommended.** Settings only. Onboarding never asks for an account, and the
profile mark is the whole surface.

**Otherwise.** Onboarding gains a step that must be skippable without a penalty,
and the skip must not read as a warning. See also Q101 — nobody owns onboarding.

**Blocks.** 03-2b, 03-5.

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

### Q38. Depth 1 and fan-out 4?

**Why it matters.** Canon fixes depth at 1 and says only that "fan-out is small;
local compute is the reason". Four is the plan's number, and the reason is
canon's own: the children share one engine slot, so two children serialise and
four already means a long wait the user is watching.

**Recommended.** Depth 1, fan-out 4, both in one `const` block, both refused by
name (`sessions.depth`, `sessions.fanout`) so the model can work with the error.

**Otherwise.** Nothing structural moves.

**Blocks.** 04-7.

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

### Q40. Do child sessions appear in the sidebar only under the selected parent?

**Why it matters.** The alternative is a permanent second level in the row
model, which is the shape D4 and §4 reject for projects.

**Recommended.** Only under the selected parent, so nothing nests permanently.

**Otherwise.** `rowsOf`, the prefix-sum window and the drag hit-testing all take
a second level, and D4 needs a dated amendment saying sessions nest even though
projects do not.

**Blocks.** 04-7.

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

### Q42. Is the level ever per session, or only per app?

**Why it matters.** Simon asked for it "in composer", which reads as per
conversation.

**Recommended.** Per app only. The gate knows an app; schedules and unattended
turns have no composer; and a session level is a fourth place a permission can
live.

**Otherwise.** `gateFor` already carries `sessionId`, so it is reachable — but
the settings page can no longer show the truth for a running conversation, and
the level has to be stored per session somewhere.

**Blocks.** 05-7.

### Q43. May `No checks` silence the deny-read ask?

**Why it matters.** §4.6 adversary 3 makes the deny-read set the one barrier a
paired remote surface never crosses, and the level is settable from any paired
surface.

**Recommended.** No.

**Otherwise.** §4.6 needs a dated amendment, and "No checks" becomes literally
true at the cost of a keychain read that no card ever names.

**Blocks.** 05-3, and the deny-read row of the action-class table.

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

### Q47. Where does the level chip sit in the composer, and what is its mark?

**Why it matters.** No canon decides the composer's action row — D17 decides the
`+` menu only — so this is undecided rather than inherited, and Simon has been
tuning the composer by the pixel.

**Recommended.** Left of the `ContextRing`, with a closed lock at Manual and an
open lock at the other two, both already named in `shell-icons.tsx`.

**Otherwise.** Three distinct marks means one new Remix Icon pick, named in
`shell-icons.tsx`, with the `.design-sync` entry and the rebuild that goes with
it.

**Blocks.** 05-7.

### Q48. May an app's level be lower than the global one?

**Why it matters.** It decides whether the sandbox and origin auto-answers read
the app's level or the stricter of the two.

**Recommended.** Yes — a plain override in both directions, so "everything auto
except this app" is expressible.

**Otherwise.** Clamping upwards means the settings control has to disable the
options below the global level and say why, which is an explanation on a row
that D1 does not allow.

**Blocks.** 05-3, and 05-2's control shape.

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

### Q52. Does Chat ship with the terminal panel offered to everyone?

**Why it matters.** §1 says the product is "local AI for people who know nothing
about AI", and a terminal row in the default app's launcher is a developer
affordance in a consumer product. Slice 06-2 gives either answer a mechanism.

**Recommended.** Yes, Chat declares `"terminal"` in `corePanels` — the card is
the brake, and the row is one of four in an empty panel.

**Otherwise.** The line is removed from Chat's manifest, and launch has no
terminal until a coding-shaped app ships.

**Blocks.** Nothing; it changes one line of 06-6 either way.

### Q53. Syntax highlighting: none at launch, or Shiki now?

**Why it matters.** The product highlights nothing today — transcript code
fences are plain `<pre>`. A highlighted diff beside an unhighlighted fence looks
like a bug.

**Recommended.** None at launch; highlight the transcript and the diff together
later, with one engine.

**Otherwise.** Shiki lands in `packages/ui`, adds several megabytes and a
worker, and the transcript's fences are converted in the same slice.

**Blocks.** Nothing; it grows 06-3. Answering Q56 "adopt" answers this one too.

### Q54. Do pull-request writes ship at launch — approve, comment, create?

**Recommended.** No; the panel is read-only and "Open on GitHub" covers the
rest.

**Otherwise.** The write tools are mutating and outbound and ask under the
ordinary gate, the panel gains a review bar, and the token's required scopes
grow, which changes the setup copy.

**Blocks.** Nothing; answered otherwise it adds a slice after 06-12.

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

### Q57. Does the terminal ship on macOS and Linux at launch, where nothing is fenced?

**Why it matters.** It is the same story as Windows in practice — no platform
fences an interactive shell — but it is worth saying out loud once. See Q07.

**Recommended.** Yes, because the terminal is the user's own shell on every
platform and the card says so.

**Otherwise.** The launcher row is Windows-only and the plan gains a platform
check.

**Blocks.** Nothing; it adds one condition to 06-6.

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

### Q60. What are the registry repository's name and the catalogue's domain?

**Why it matters.** `hearthscale/registry` and
`https://apps.hearthscale.com/registry.json` are assumptions, and §14 already
has one open decision covering registry lock and CAA.

**Recommended.** Those two names, decided together with Q20 and §14's domain
hardening in one pass.

**Otherwise.** Every printed URL in `pack`, the scaffold's `$schema` and the
shipped seed file change with it.

**Blocks.** 07-8. Slices 07-3 to 07-7 run on the seed file and need no domain.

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

### Q63. Do paid apps get a reserved field now?

**Why it matters.** `SOMEDAY.md` names revenue share on paid apps as a north
star, §17 says licensing returns as an install-time gate when pricing is
decided, and pricing is the flagged-open area.

**Recommended.** No field. Adding `price` later is trivial; a policy guessed now
is not.

**Otherwise.** The registry schema gains a field the client must ignore, which
is exactly the speculative shape rule 5 forbids.

**Blocks.** Nothing; a yes changes the entry schema of 07-3.

### Q64. What happens to an installed app we de-list for a policy violation?

**Recommended.** The registry keeps a `removed` list; the entry disappears from
browse; the installed app keeps working and its settings row shows one line
naming the removal. **No remote kill switch** — a switch that can disable
software on a private machine contradicts the product's promise.

**Otherwise.** A kill switch needs a signed instruction channel and a statement
in the developer policies about when it is used.

**Blocks.** 07-13.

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

### Q68. Which licences are on the accepted-licence allow-list?

**Why it matters.** The Action refuses an entry whose `license` is not on the
list, the submission rules name it, and §14 already holds legal open.

**Recommended.** **Do not guess a list.** Take it from the same legal review
§14 holds open. Until it lands, the Action refuses no licence and the maintainer
reads the field by eye.

**Otherwise.** A list guessed now becomes a policy the store enforces against
authors.

**Blocks.** The licence check inside 07-8's Action, and 07-13.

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

### Q72. Should the app description leave the header, or be clamped inside it?

**Why it matters.** A longer description moves the app mark today, so the header
drifts between apps.

**Recommended.** It leaves and becomes the first Information fact. Anchoring is
then structural, the browser plugin's full 200-character description is readable
for the first time, and the change deletes code rather than adding geometry.

**Otherwise.** `SettingsHeader`'s geometry gains a clamp, and the App page keeps
a two-line lockup whose height still depends on a string.

**Blocks.** 08-1.

### Q73. Should the transcript's attachment chips do anything when clicked?

**Why it matters.** The right panel does not render for an app whose main view
is its own, so a click would work in Chat and do nothing elsewhere.

**Recommended.** Inert, with the absolute path in the tooltip.

**Otherwise.** `FileChip` takes an `onOpen`, and the attachment canon entry must
say so.

**Blocks.** 08-4.

### Q74. Which Remix mark is Integrations, and which is Skills?

**Why it matters.** Every `remix()` role is a new SVG an icon-set author must
supply, so adding a role is a canon amendment to the drop-in role list.

**Recommended.** `plug-2-fill` for Integrations and `graduation-cap-fill` for
Skills, both verified present in `remixicon@4.9.1`.

**Otherwise.** A third option adds no role at all: alias `integrations` onto the
existing `PlugGlyph`, as `publishes`, `connectors` and `plugin` already do,
which drops the role-list canon amendment entirely.

**Blocks.** 08-6, 08-7.

### Q75. Does the collapsed rail get group hairlines, or is the regrouping expanded-only?

**Recommended.** Three hairlines, no labels — one element and one existing token
(`--cardb`). A 60 px rail cannot carry a word, and the hairline answers the same
question.

**Otherwise.** 08-6 loses one block, and the settings-groups decision states
that the grouping is expanded-only.

**Blocks.** 08-6.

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

### Q79. Does the light scheme carry grain?

**Why it matters.** `theme.css:238` sets `--grain: 0.016` on the dark base and
the light block never restates it, so a theme sees one axis with a hole in it.

**Recommended.** Yes, at 0.010, stated explicitly in the light block, so both
schemes declare it.

**Otherwise.** The light block states `0` explicitly; what it must not do is
stay silent.

**Blocks.** 09-3 and 09-5, both of which write the number.

### Q80. May the three bundled colourways move when they are regenerated from their accents?

**Why it matters.** `ember`, `moss` and `ocean` are hand-authored today, and the
generator cannot reproduce them exactly.

**Recommended.** Yes, regenerate. Principle 3 says a hand-authored sheet the
generator cannot reproduce is a second design kept alive.

**Otherwise.** The three sheets stay as they are, and the generator is
documented as not covering them.

**Blocks.** 09-11.

### Q81. Does "Chat text size" scale the whole reply or only its body?

**Why it matters.** At the 19 px maximum, headings render **smaller** than the
body they head.

**Recommended.** The whole reply — headings, code and tables in `em` off
`--chat-size`.

**Otherwise.** The defect stays, and the maximum is capped instead.

**Blocks.** 09-6.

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

### Q84. Do you sign up for Azure Trusted Signing, in your own name?

**Why it matters.** Without a certificate the installer cannot elevate, so §9's
quiet sandbox tier — the thing that silences most shell work at `Auto approve` —
is struck from launch scope in writing.

**Recommended.** Yes. $9.99/month, no hardware token, a service principal in CI,
and the "Individual, in the developer's own name" identity §14 already decided.
Decide it together with Q65.

**Otherwise.** Launch is unsigned, and 05's middle level is worth much less.

**Blocks.** 10-6, and through it the elevated sandbox step.

### Q85. Does the platform stay inside the Electron main process at launch, and what does the one tray say?

**Why it matters.** §3.3's wording "Quit Hearthscale (platform)" was written for
a machine with two trays.

**Recommended.** Keep the platform in process and ship one tray. One tray now
stops the client, the platform inside it and `hearthd`, so the label is "Quit
Hearthscale".

**Otherwise.** Splitting `hearthp` into its own process is deferred with its own
trigger; two trays would need two labels and two quit paths.

**Blocks.** 10-4's tray, and the §3.3 supervision rewrite.

### Q86. How often may the product check for updates on its own, and does the toggle ship on?

**Why it matters.** §1 says "No telemetry, ever". The call is one HTTPS GET of
`latest.yml` — no identifier, no account, no body — but it is still a call.

**Recommended.** Ships on. One check 15 seconds after start, then every 6 hours.
Off means no call at all.

**Otherwise.** Shipping it off keeps §1 literal and costs the first security fix
its delivery.

**Blocks.** 10-5, and the Updates decision's wording.

### Q87. What memory number blocks a release?

**Why it matters.** Without a stated ceiling, no one can say the performance
work is finished.

**Recommended.** After 10-1 measures it, state a ceiling in §16. Proposed:
client plus in-process platform under **600 MB working set** at idle with chat
open, one realm shown and no panel.

**Otherwise.** §16 carries measurements and no acceptance figure.

**Blocks.** The §16 evidence rows, and any claim that the performance work is
done.

### Q88. Is "an app you opened stays warm" part of the product?

**Why it matters.** The contract does not already guarantee it: §7.8 governs the
backend's Node access, and §7.4 gives an app a storage capability it *may* use,
not a duty to use it.

**Recommended.** Evict at 60 seconds, and accept that an app keeping state only
in its page loses it.

**Otherwise.** An LRU of three realms; or make the guarantee real as an explicit
contract change, with its §7.4 and §7.8 edits listed under canon changes.

**Blocks.** 10-2's realm eviction. **Decide first.**

### Q89. Does Nightly ship at launch, who is it for, and how often does it build?

**Why it matters.** Simon asked for it. The retrofit is cheap:
electron-builder writes `latest.yml` for the default channel and
`<channel>.yml` for any other, so adding it later adds one file and renames
nothing published.

**Recommended.** Ship both channels. One scheduled build a day at 03:38 UTC,
skipped when nothing changed, plus a manual dispatch.

**Otherwise.** Stable only, and 10-8 moves to a later release.

**Blocks.** 10-8.

### Q90. How does a user learn an update is ready?

**Why it matters.** The ask names T3's in-app flow but not the notification.

**Recommended.** The dot alone — a 6 px `--accent` dot on the title bar's
Settings mark while the status is `downloaded`.

**Otherwise.** A sidebar row like T3's pill is a new component and permanent
chrome; a one-time card in the transcript puts product news inside a user's
record; a system notification costs nothing new but interrupts.

**Blocks.** 10-5.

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

### Q94. Is `https://hearthscale.com/app.schema.json` served?

**Why it matters.** `app.schema.json:3` sets the `$id` every scaffolded manifest
points at. A JSON file nobody can fetch is not public communication.

**Recommended.** Serve it, copied out of `packages/app-sdk` at build time so
there is one source of truth and no hand-edited second copy.

**Otherwise.** Every scaffolded `app.json` points at a URL that 404s.

**Blocks.** 11-8.

### Q95. Is `hearthscale` on a user's PATH after an install?

**Why it matters.** `/docs/troubleshooting/` opens with `hearthscale doctor` and
`hearthscale logs` only if it is.

**Recommended.** Yes — plan 10's NSIS installer adds the PATH entry and
broadcasts `WM_SETTINGCHANGE`.

**Otherwise.** The troubleshooting page prints the real log path for the
platform it claims, and never the placeholder `<data root>`.

**Blocks.** 11-10's `troubleshooting.md`.

### Q96. Does plan 03 (account and pairing) stay in the launch?

**Why it matters.** Plan 11 does not touch the Profile button, its `PersonGlyph`
import or the three-mark comment, because plan 03 slice 5 wires them inside the
same launch. Deleting and restoring would be churn.

**Recommended.** It stays.

**Otherwise.** A named follow-up deletes all of it, including the `PersonGlyph`
export, its design-sync preview, its `CLASSES.md` row and the `person` role in
`DESKTOP.md`.

**Blocks.** Nothing; it decides whether a follow-up deletion is owed.

### Q97. Is the documentation source public?

**Recommended.** Private, with a `SOMEDAY.md` entry whose trigger is the
repository becoming public.

**Otherwise.** Community contributions need a moderation answer and a licence on
the prose.

**Blocks.** Nothing at launch.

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

### Q100. Who builds the session-less `GET /skill` listing?

**Why it matters.** Plan 04 slice 4 builds `GET /skill?session=`, resolved at
the turn boundary. Plan 08 slice 7 needs a **session-less** listing carrying
`source`, `app` and a name-collision report, because a settings page has no
session. Plan 08 states the requirement and sends it back to plan 04 by name;
plan 04's slice list does not carry it.

**Recommended.** Plan 04 owns it, and adds it to slice 04-4 in the same change
that builds the session-scoped route — one route with an optional `session`
query, one accessor, one place the collision is reported.

**Otherwise.** Plan 08 builds a second listing path, which is two readers of one
index.

**Blocks.** 08-7.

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

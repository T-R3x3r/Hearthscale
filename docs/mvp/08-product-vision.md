# Product vision: the local AI platform

Status: **direction decided 2026-08-15; nothing here is built.** This document
is the product vision and build order for Hearthscale after the rework. It
builds on the architecture split in
[`07-local-agent-rework.md`](07-local-agent-rework.md) — inference and action
stay separate concerns — and it makes the decisions that plan left open where
they are now decided. Where the two documents disagree (transport, the web
surface, the permission posture), this one wins; where this one is silent, 07
stands. Pricing and legal remain open, as everywhere else in the repo.

Sections marked **Internal — do not communicate publicly** must not appear in
marketing copy, the website, release notes or public issues.

## The vision

Hearthscale is local AI for people who know nothing about AI. They do not pick
models, quantizations or context sizes; they install one app and it works. The
product promise is **the best experience your own hardware can give, fully
private, offline wherever the task allows** — not frontier-benchmark parity.

Frontier quality is approached a different way: **orchestration.** One chat (or
later voice) input is fronted by a router agent. Behind it sits a curated set of
specialized local models — general chat, computer use, image generation, and
whatever the open-weight ecosystem produces next. The router delegates each
task to the specialist best at it. The user never sees model switching; a swap
is a loading animation, not a menu. **This automatic orchestration is the core
of the product and the thing that must be gotten right.**

Around that core, Hearthscale grows into a platform: a family of hot-swappable
"harnesses" — separate products that share the same local inference (writing
assist anywhere you type, tab autocomplete, a music-studio UI over a local
song model, third-party tools later). That platform ambition shapes the
architecture from day one but is not the v0 product.

## Decisions made 2026-08-15

These are settled. Do not re-open them without a new dated decision.

1. **Transport: iroh, not the broker data path and not Tailscale.**
   Device-to-device connectivity uses [iroh](https://www.iroh.computer/)
   (Rust, MIT/Apache-2.0, 1.0 since June 2026). Every device holds a keypair;
   devices dial each other by public key; connections are end-to-end encrypted
   QUIC with direct paths (LAN or hole-punched) and relay only as fallback.
   Consequences:
   - the broker shrinks from a data pipe to a **directory service**: it maps a
     Hearthscale account to its devices' public keys and does nothing else on
     the hot path;
   - the E2EE project from 07 largely dissolves — device keys are the
     encryption keys; what remains is key backup/recovery (open, below);
   - two devices on the same LAN work with **no internet at all**, which the
     old broker could never do;
   - Tailscale/tsnet is rejected: hosted control plane needs an OEM deal,
     tsnet is Go inside a Rust client, and Headscale adds ops for nothing iroh
     does not already give us. (Precedent that the *experience* is right:
     LM Studio's LM Link, which is embedded Tailscale under a partnership.)
2. **The phone app is a remote surface for the desktop harness** — v1 of it,
   at least. The agent loop, tools and credentials stay on the desktop; the
   phone connects over iroh, sends intent and renders the turn. No re-login,
   nothing sensitive stored on the phone, and it inherits every desktop
   capability. Vault-style credential sync (phone as a full peer) is a later
   upgrade, not the start.
   The likely implementation shape (studied 2026-08-15 from the opencode
   server, which proves it in production): the harness runs as a headless
   local server with a session API and an event stream, and every surface —
   the desktop's own renderer over localhost, the phone over iroh — is a
   client of the same API. One API, all surfaces; consent cards are events
   any connected surface may answer under the grant below.
   In 07's terms, this surface is remote agency, and it is governed
   accordingly: **pairing, approved on the desktop, is a standing grant** —
   created locally and ahead of time, visible and revocable on the desktop.
   Under that grant the paired phone acts as an extension of the local
   surface and may render and answer consent cards. This reinterprets 07's
   acceptance criterion that approvals are answered "on the computer that
   will be changed" (the grant to answer them elsewhere is created there);
   to be agreed with Andi.
3. **The web app is kept, frozen, as the demo and funnel.** Basic chat against
   a paired device, nothing more. The powerful product is the desktop and
   phone apps, because only they can hold credentials on device and run
   offline. No new capabilities land on the web surface. (To be confirmed
   with Andi — his voice/image surfaces move to the desktop app.)
4. **Permissions: silent reads, consented mutations.** The desktop app may
   read files and mail by default — that is what lets it answer questions
   about your own data with zero setup. Every *outbound or mutating* action
   (file write, delete, send, upload, POST, any MCP write) asks first. In v0,
   "don't ask again" exists **only** for file writes inside user-chosen
   folders — never for outbound actions. This is the prompt-injection
   containment: a poisoned document can make the model *want* to exfiltrate,
   but every path out of the machine passes a consent card. Loosen later with
   evidence, not before.
5. **Integrations are local MCP with on-device OAuth.** Service integrations
   (Gmail, Google Docs, …) run as local MCP servers; OAuth tokens live in the
   OS keychain and never touch our servers or any third-party integration
   cloud. Connecting a service must be click-click-done, but the simplicity is
   UI polish over a local flow, not a hosted middleman.
6. **No credential import from other AI apps.** Reading ChatGPT's or Claude's
   on-disk tokens is a terms violation, breaks without notice and looks like
   malware to endpoint security. Importing non-credential data (chat history
   exports, memory files, MCP server configs) would be legal, but it is not
   planned for any current milestone.
7. **Two model tiers at launch, centrally curated.**
   - **Top tier**: ~30B-class flagship bundle for big GPUs (3090-class and
     up).
   - **Mid tier**: 7–14B-class bundle for Apple Silicon laptops and mid GPUs.
   Each tier is a fixed, versioned bundle (chat + specialist models) that we
   update centrally. A 1–4B thin-laptop tier is deferred until the product
   proves out. Reference machines are open (below) — a 3090 for the top tier
   is likely; a 3080 or Apple Silicon machine for the mid tier is undecided.
   **Bring-your-own-model is tolerated, not supported.** Models live in local
   files, so a technical user can swap the chat model for their own; nothing
   should actively break when they do, and we do not fight it. But there is
   no UI for it, no support commitment, and marketplace harnesses still
   target only the curated bundles — except for models a plugin itself
   declares and owns
   ([`13-extension-platform.md`](13-extension-platform.md) decision 4,
   2026-08-17). The average user never learns what model they are running.
8. **Closed apps now; protocol docs and an SDK later.** No public mention of
   open source or a marketplace. The architecture, however, treats the
   harness interface as a real boundary from day one (see **Platform
   architecture**), so publishing it later is a docs task, not a rewrite.

## Architecture

**This is a greenfield mandate.** The harness plane and every surface —
architecture, UI, all of it — are designed fresh, unburdened by any existing
design decision; the current harness is treated as gone, with reuse allowed
only where a reviewed piece happens to fit the new design. The inference
plane, though largely sound, is equally open to full redesign around the new
transport and encryption. What is *not* open is the invariants: the
inference/action split, silent-reads/consented-mutations, and
authority-created-locally survive any restart.

Three planes, connected by iroh:

```text
inference plane   client/core daemon: model catalog, download, lifecycle,
                  hardware/backend selection, inference, streaming.
                  Serves MANY models (the tier bundle) to requesters.
                  Never executes tools. (unchanged from 07)

harness plane     desktop app: router agent + harnesses, tools, permissions,
                  MCP clients, on-device credentials, memory, skills.
                  Talks to an inference provider — same machine or a paired
                  one — through one interface. (07's "action plane")

surfaces          desktop UI (primary), phone app (remote surface for the
                  desktop harness), web app (frozen demo chat).
```

**The inference client and the desktop app are separate installable apps**
(decided 2026-08-15), built and released independently. Their only coupling is
the inference contract, which has two parts:

- **Generation: an OpenAI-compatible API.** Chat completions with streaming
  and tool-call output carry chat, the router's specialist calls and
  structured proposals; the same shape's embeddings, image and audio routes
  carry the rest. This is deliberately the same surface as the committed
  public OpenAI-compatible endpoint — one API serves our own harness and,
  where the plan allows, third-party ones. (Precedent: LM Studio and Ollama
  both pair OpenAI-compatible routes with a small native API.)
- **Control: a small first-party API** for what the OpenAI shape cannot say:
  the installed tier bundle and versions, model download and progress, load
  state and residency (pre-warm, evict — the router's loading UX depends on
  it), per-model capability metadata (tool-call format), health, usage and
  cancellation.

One protocol, two transports: loopback HTTP when both apps share a machine,
the identical protocol over an iroh stream when inference is a paired device.
The harness must not know the difference. **The offline guarantee survives
the split**, under two conditions that are requirements, not implementation
detail: same-machine discovery uses a well-known local port or socket, never
the directory service; and no online sign-in is required for local use — the
account exists to pair remote devices, not to unlock your own machine. Once
models are downloaded, everything on one computer works with no internet at
all. The contract is versioned, and per
the §6.19 lesson it changes loudly: an old client is told it is old, never
left to fail as if it had never connected.

Connectivity: every device keypair registers with the **directory service**
(the descendant of the broker). Devices dial each other by key over iroh —
direct on LAN, hole-punched over the internet, relayed as last resort, always
end-to-end encrypted. The directory never sees message content.

The deployment shapes this must serve, each of which is just "a harness dials
an inference provider" plus "a phone dials a harness":

1. **Single machine** — model and harness on the same computer; loopback.
2. **Own devices** — laptop harness, desktop GPU inference; phone dials the
   laptop's harness. All hops iroh.
3. **Enterprise** — one GPU server provides inference to many employees'
   desktop harnesses; each desktop serves its owner's phone. Credentials and
   execution never leave each employee's machine (07's decided enterprise
   case, unchanged).

### Orchestration (the core)

The router agent is a product component, not a model feature:

- a task taxonomy maps user intent to a specialist (chat, computer use, image,
  …); the taxonomy is versioned with the tier bundle so router and models
  update together;
- model swaps cost real seconds on consumer GPUs; the UX owns this — visible,
  pleasant loading states, pre-warming where memory allows, and a residency /
  eviction policy in the inference plane (which model stays hot, which loads
  on demand);
- specialists are chosen per tier bundle, so a harness always knows exactly
  which models exist on the machine it runs against.

### Platform architecture — **Internal, do not communicate publicly**

Built for from day one, shipped much later:

- **Harnesses are packages** behind a stable interface: a manifest (identity,
  version, required models from the tier bundles, required permissions), a UI
  surface, and access to the shared runtime (inference, MCP, permission
  prompts, storage). The v0 chat harness is the first consumer of this
  interface — if it needs a bypass, the interface is wrong.
- **Install/enable/disable is one click** and hot: harnesses load and unload
  without reinstalling the app.
- **Entitlements from the start**: every harness launch passes a local
  entitlement check (free, licensed, subscription). v0 has exactly one
  harness and the check always passes — but the choke point exists, so gating
  paid products later is a server flag, not an architecture change.
- Third-party harnesses target **only the curated tier models** — that is
  what makes "build against a known model" possible, and it is why the tier
  bundles stay few and versioned. **Amended 2026-08-17
  ([`13-extension-platform.md`](13-extension-platform.md) decision 4):**
  plugins may additionally declare their own model downloads. Those models
  are namespaced, never router targets, and requested only by the declaring
  plugin's harnesses; the sentence above still governs the router and the
  tier bundles.
- North star, not roadmap: a store, revenue share, and a "Hearthscale One"
  bundle subscription. Nothing in v0–v1 depends on any of it.

## Build order

Prerequisite: the close-down of the remote execution path — 07's Phase 0 and
Phase 1 (web agent mode removed, daemon rejects remote tool options, protocol
stripped of remote-execution messages) — still happens first and is unchanged.
07's Phase 2+ is superseded by the sequence below. The Electron-versus-Tauri
decision from 07 ("Before Phase 0") also still gates the desktop shell.

### v0 — one impressive, private assistant

| Workstream | Owner | Contents |
| --- | --- | --- |
| Desktop shell + chat harness | T-R3x3r | The shell (per the Electron/Tauri decision); the basic knowledge-work harness: minimal tool set, silent file+mail reading, consented writes, MCP support; the harness interface it runs behind |
| Permission + consent UI | T-R3x3r | Reads-silent/mutations-ask model, consent cards, folder grants ("don't ask again" for local writes only) |
| iroh transport + directory | Andi (contract with T-R3x3r) | Device keys, pairing, dial-by-key; broker reduced to directory service |
| Phone app (remote surface) | T-R3x3r | Dials the desktop harness over iroh; renders the turn; no local credentials |
| Inference plane: multi-model serving | Andi | Tier bundles served to requesters; residency/eviction; the router's model-selection contract |
| Tier bundles + router taxonomy | Andi (models) + both (taxonomy) | Top and mid tier contents; which specialist handles which task |
| Image generation | Andi | First specialist beyond chat; model-only, no permissions |
| Web app freeze | Andi | Reduce to demo chat; no new surface work |

v0 exit: a zero-knowledge user installs the desktop app, chats with their own
files and mail, generates images, and continues the same session from their
phone — with nothing leaving their devices unencrypted and no model menu ever
shown.

### v0.5

- **Voice** — local STT/TTS in the desktop app, the "wow" surface (Andi).
- **Connectors** — credential integrations beyond mail: Gmail/Docs-class
  local MCP servers behind the click-click-connect UI (T-R3x3r). This is the
  workstream that settles the local OAuth mechanics from decision 5: our app
  registrations per service, the local redirect flow, token storage in the OS
  keychain, refresh and revocation.

### v1

- **Writing assist** — highlight text anywhere, get improvements; the first
  second harness, proving the harness interface (owner open).
- Vault-style credential sync, if the remote-surface phone proves limiting.
- Thin-laptop tier (1–4B) if demand shows up.

### Later / north star — **Internal**

- Tab autocomplete everywhere (largest per-OS effort; third-party precedent
  exists).
- Further first-party harnesses (browser plugin classifiers, music-studio UI
  over a local song model, …) — examples, not commitments.
- SDK + protocol docs published; store, entitlement server, revenue share;
  "Hearthscale One."
- Remote agency by local grant (07's future phase, unchanged).

## Pricing direction — **Internal, do not communicate publicly**

Decided as *direction* 2026-08-15; every number remains open and must not be
assumed:

- **The core product is entirely free** — the desktop app, the chat harness,
  the phone surface, the curated models.
- **Enterprise is a paid edition**: SSO, admin controls and whatever
  enterprise policy administration turns out to require. Per-seat rate open.
- **The core business is the products built on top**: paid harnesses sold as
  individual subscriptions or as the bundle ("Hearthscale One"). **This
  replaces the "Hearthscale Pro" plan framing** in `PRODUCT.md`.
- The committed **OpenAI-compatible API endpoint** stays, and its purpose is
  now explicit: it lets the Hearthscale inference engine serve harnesses and
  tools that are not ours. Which plan it lands in (enterprise or the normal
  free/paid split) is open and low-stakes.
- A **cloud model offering** inside the bundle, for tasks local models cannot
  do, is an idea only. If it ever exists it is strictly opt-in and visibly
  separate from the local product, because it strays from the core promise.
  Not a decision. **Amended 2026-08-17
  ([`13-extension-platform.md`](13-extension-platform.md) decision 5):**
  *user-configured* cloud access via plugin-declared providers is now
  supported — opt-in, visibly separate, keys local. A first-party cloud
  offering inside the bundle remains an idea only.

## Open decisions

Not settled; must not be guessed:

- ~~Harness runtime base~~ — **decided 2026-08-15**: TypeScript, built on
  the shape of pi's `pi-agent-core`, studying DeepSeek Harness's plugin
  architecture ([`09-repo-structure.md`](09-repo-structure.md)).
- ~~Electron versus extending the Tauri shell~~ — **decided 2026-08-15**:
  Electron for the desktop app (the TypeScript harness needs a Node runtime);
  the inference client keeps Rust + Tauri for its tray UI
  ([`09-repo-structure.md`](09-repo-structure.md)).
- **Reference machines** per tier (3090 top is likely; 3080 versus Apple
  Silicon for mid is open — decide in the tier-bundle work).
- Exact tier-bundle contents and the first router taxonomy.
- **Device-key backup/recovery** — what happens when the desktop dies and the
  keys with it (the remnant of 07's E2EE question).
- Relay hosting: iroh's public relays versus self-hosted, and directory
  service hosting.
- Voice stack (models, latency budget) and image-model choices per tier.
- Sandboxing beyond the consent model — automatic, never user-configured;
  research task, no committed design.
- All pricing **numbers** (the pricing *direction* is set above; rates,
  bundle price and revenue-share percentages are not).
- Two questions Andi queued for a planning session in `SHORTCUTS.md`:
  whether a zero-knowledge privacy product should have an operator console
  over other people's accounts at all (§11), and the brand contradiction
  between the product-surface carve-out and AGENTS.md rule 2 (§6.20).
- Everything 07 lists that is untouched here: legal, enterprise policy
  administration, compute sharing across people, grant scoping for future
  remote agency.

## Relationship to 07

07's core invariant survives intact: **inference and action are separate;
providing compute never grants control; the wire can only narrow authority,
never widen it.** This document changes the transport (iroh replaces the
broker data path and settles the E2EE mechanism), demotes the web app from "a
surface that may gain voice/image" to a frozen demo, sets the permission
posture (silent reads, consented mutations) where 07 deferred to "local
policy," and adds the product layer 07 scoped out: orchestration, tiers,
harness platform, phone surface. 07's Phase 0/1 close-down and its future
remote-agency-by-local-grant phase are unchanged and still binding.

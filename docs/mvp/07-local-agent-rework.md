# Rework plan: remote compute, local agency

Status: **architecture decided 2026-08-08; implementation not started.** This
plan supersedes the execution-location, web-agent and permission decisions in
[`06-agent-harness.md`](06-agent-harness.md). That document remains the record
of what was built and what may be reusable, but it is no longer the product
architecture.

## The decision

**Inference and action are separable concerns, and Hearthscale separates them.**
Where a model runs is a capacity question — which machine has the memory and the
GPU. What a model may do is an authority question — whose files, whose
credentials, whose processes. The agent harness bound the two together by
putting the tool loop on the inference host, which is why "lend me your GPU" and
"let me run commands on your computer" collapsed into the same grant. Splitting
them is the architecture. The safety properties below follow from the split;
they are not what motivates it.

Concretely: **separate the machine that provides model compute from the machine
on which an agent may act.** A Hearthscale compute device is an inference
resource. Merely making it available through Hearthscale must never make its
filesystem, processes, credentials or operating system remotely controllable.

The remote web app is therefore an **inference-only surface by default**. It may
send prompts to a paired model and render model output. Web search may be added
because it gives the model current information without granting access to the
compute host's local state. On its own authority, the web app may not:

- read or enumerate files on the compute device;
- create, edit or delete files or documents there;
- run a shell command or start a program there;
- inspect local agent memory, skills, MCP configuration or credentials;
- widen a permission, answer a local approval prompt or select a bypass mode.

Agent capabilities belong in a **local desktop interface on the computer where
the action should happen**. That app owns the tool loop, permissions,
credentials and execution. Its model may run on the same computer or on a more
powerful paired Hearthscale device; changing where inference runs must not
change where tools run.

### The destination: remote agency by local grant

Remote agency is **not abandoned — it is re-rooted.** The end state is a web
interface that always works when you sign in, plus the ability to act on a
computer remotely when that computer has said so, in one of two shapes:

- **a specific session** — granted on the device, for one identifiable remote
  session, scoped and expiring; and
- **all sessions** — a standing grant made on the device behind an unmissable
  warning and a persistent local indicator.

Both are created **on the computer that will be acted on**. Neither can be
created, widened or renewed from the browser. That is the entire difference
between this and `agent.mode`, and it is the invariant every later phase is
checked against:

> **Authorization is created locally and ahead of time. Initiation may be
> remote. The wire can only narrow a grant, never widen one.**

Per-action approval answered remotely is deliberately **not** the design. If the
user must be at the machine to approve each step, remote initiation buys
nothing — the grant is what moves ahead of time, so that the work can happen
later without the user present.

Nothing in this shape is built. The scopes, lifetime, revocation and indicator
are open (see **Decisions still open**), and until they are decided and built,
remote agency does not exist. What this section fixes is the _direction_: the
capability is being re-rooted, not retired, and Phase 0 and Phase 1 must be read
with that destination in mind.

## The split

```text
app.hearthscale.com
    -> broker -> paired compute device -> model output
                                      (inference only)

local desktop app
    -> local agent runtime -> files / apps / MCP / credentials on this computer
    -> model router -> model on this computer
                    -> or paired Hearthscale compute device (inference only)
```

The model may return a structured tool-call **proposal** from either inference
location. Only the local agent runtime can turn that proposal into an action.
The compute daemon never dispatches it itself.

### Capability matrix

| Capability                           | Remote web app                                                                 | Local desktop app                      | Paired compute device                            |
| ------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------ |
| Text chat and generation             | Yes                                                                            | Yes                                    | Runs inference only                              |
| Image/audio model inference          | Allowed                                                                        | Allowed                                | Runs inference only                              |
| Web search                           | Allowed; provider, disclosure and execution location open (see **Web search**) | Allowed                                | May serve a narrow, local-state-free search path |
| Read files on the acting computer    | No                                                                             | Yes, under local policy                | Never for a remote requester                     |
| Create/edit documents                | No                                                                             | Yes, under local policy                | Never for a remote requester                     |
| Run commands or programs             | No                                                                             | Yes, under local policy                | Never for a remote requester                     |
| MCP/service integrations             | No remote access for now                                                       | Yes; config and credentials stay local | Never hosts requester credentials                |
| Agent memory and skills              | No remote access for now                                                       | Local                                  | Not mirrored to the requester or cloud           |
| Remote agency on the acting computer | Only under a grant created on that computer                                    | Yes, under local policy                | Never on a remote requester's authority alone    |

“Local” names the **acting computer**, not necessarily the model computer. A
laptop may run the Hearthscale agent UI while a desktop with a 3090 supplies
the model. The laptop's files and credentials stay on the laptop; the desktop
does matrix multiplication and returns model output.

## Why this is the product boundary

The architectural payoff comes first: **either side can move without the
other.** A laptop can change where its model runs — on itself today, a paired
desktop tomorrow, a company GPU server next year — with no change to what the
agent may touch or whom it must ask. And a machine can offer compute without
that offer carrying authority over it. Neither is possible while the tool loop
lives on the inference host, which is the position the harness put it in.

The product consequence is that remote compute keeps its value without remote
access to the compute host. The first useful steps do not need it:

1. ask a model something it did not know, let it search the current web, and
   receive a sourced, aggregated answer;
2. interact through voice;
3. generate images and other model outputs;
4. let a local agent work with files, email, Slack, presentations and
   spreadsheets on the computer whose user is present to govern it.

**Enterprise is the decided case.** A shared GPU server provides inference to
employees while their laptops retain credentials, files, integrations and
execution. An employee receiving compute must have no path from that permission
to executing anything except inference on the shared server. File _contents_ do
reach the shared server as prompt input (see **What each side learns**); that is
acceptable here because the server sits inside the same company boundary the
data already lives in, and it stays inside the company's own Hearthscale
deployment.

**Consumer compute sharing is an idea, not a decision.** A thin laptop using the
gaming PC in the next room is clean when both machines belong to the same
person. Sharing _across people_ — a friend's GPU, a household member's, any
future marketplace — is unsolved, and the unsolved part is disclosure rather
than permissions. Nothing in this plan commits to it, and no copy should
describe it as a capability until the question below is answered.

Privacy and safety are part of the moat, not polish to add after capability.
Arbitrary command execution on a compute provider is explicitly **not** a
product goal.

## What each side learns

The acceptance criteria state what a remote requester may learn about a compute
device. The symmetric question — what a compute device learns about the
requester — must be answered too, because the answer is not "nothing".

An agent turn appends every tool result to the message list and sends the whole
list to the model on the next call. So when tools run locally and inference runs
remotely, **the inference host sees the contents of every file the agent read**,
not merely that a file was read. Folder paths, credentials, skills and memory
stay local; the document text does not. This is inherent to running a tool loop
against a remote model, not a defect of any particular implementation.

Three cases, with three different answers:

- **Same owner** (laptop plus one's own desktop) — no disclosure question at
  all. This is the case the rework targets first, and it needs nothing.
- **Enterprise** — acceptable by policy, as above. Worth stating in product
  copy rather than being discovered in a customer's security review.
- **Across people** — unsolved, and the reason consumer compute sharing is not
  a decided feature. Candidate answers exist and none is chosen: route
  file-touching turns to local inference only; redact or summarise before the
  remote call; or require the compute provider to be same-owner for any turn
  that reads local state. **This must be decided before compute sharing between
  people is offered.**

Until it is decided, the local app should know which case it is in, show the
user where inference will run for a turn that reads local state, and route
accordingly.

## Components after the rework

### Compute plane: `client/core`

The daemon on a paired compute device owns only what is necessary to provide
models:

- pairing and device identity;
- model catalog, download and lifecycle;
- hardware/backend selection;
- inference and streaming;
- transport health, cancellation and usage.

It does not start MCP servers, inspect granted folders, maintain agent memory or
skills, ask for tool approval, or execute tools. The model's ability to emit
tool-call syntax remains an **inference capability**, not permission to execute
the call.

### Action plane: local desktop app

The local app owns:

- the agent loop and its visible turn state;
- local, resource-specific permission decisions;
- file, document, application and shell tools;
- MCP clients and their credentials;
- agent memory, skills and local audit history;
- selection of local or remote inference for each run.

The interface must be a locally installed desktop app. Electron is explicitly
acceptable when it materially reduces work by reusing the React/product UI.
The conversation did **not** settle Electron versus extending the existing
Tauri shell. That is the first implementation decision and it is taken in
**Before Phase 0**, ahead of any removal, because the answer changes what Phase
0 may safely discard. Web-only agency is not an option.

The existing Rust tools are prototypes, not a security design to transplant
unchanged. In particular, the new local runtime must not inherit global
risk-tier grants, lexical-only path containment, unrestricted SSRF, incomplete
process-tree cleanup or automatic MCP startup.

### Remote web surface

`app.hearthscale.com` remains useful without an action plane:

- chat with a local or privately hosted model;
- model selection/routing and generation controls;
- current-information answers through an approved web-search design;
- voice and image-generation surfaces where they make product sense.

It has no tool permission cards, because approval belongs on the computer being
changed — under the destination in **The decision**, a remote session acts only
within a grant already made there, and the card, if any, renders there too. It
must not receive folder paths, MCP state, skill metadata or memory state from
the paired device.

### Web search

Search is an information capability rather than a computer-control capability,
and it is the one thing the remote surface needs that has no obvious host. The
browser cannot serve it: the keyless Exa quota lives on an MCP endpoint rather
than a browser-callable API, which is why it ended up in the daemon in the first
place. The local app may not be installed. So for a web-only user the request
realistically originates on the paired compute device — a computer the user
owns, though not necessarily the one they are sitting at.

That is admissible **only** as a narrow, first-party path with no local-state
reach: a query and its results, no filesystem, no processes, no credentials, and
no general-purpose tool host behind it. Three separable things are being removed
from the daemon in Phase 0, and only two of them are that host:

1. **the seeded third-party default** — removed (SHORTCUTS §5.3);
2. **the general-purpose MCP host running with full user privileges** — removed;
   this is the architecture decision, not a hardening measure;
3. **a narrow search path with no local-state access** — kept, or web search
   does not exist for a web-only user at all.

Keeping the path settles none of the product question: provider, disclosure,
credentials and billing all remain open, and the current provider was never
chosen deliberately.

### Broker and protocol

The broker routes inference. It does not route remote computer-control intent
under ordinary chat messages.

The requester/computer contract needs to express model capabilities separately
from action capabilities. `toolSupport` may describe whether a model can emit a
tool-call format; it must not imply that the compute device will execute tools.
A future remote-control session gets a separate protocol and lifecycle rather
than another `agent.mode` value.

## Rework sequence

Each phase ends in a safe working product. Do not build the new desktop agent
on top of a remotely executable compute daemon.

### Before Phase 0 — two decisions that gate the sequence

Both must land before anything is removed, because both change what Phase 0 and
Phase 1 are allowed to throw away.

**Electron versus extending the Tauri shell.** Decide it against a concrete
spike: UI reuse, installer size, daemon IPC, update path, platform behaviour and
CI. An earlier draft scheduled this in Phase 2, which is backwards — if Electron
wins, the React product UI that Phase 0 removes from the web app is precisely
what the local app wants back. Weigh the spike against what already exists: a
signed, notarized macOS DMG and a Windows installer shipping from one tag is not
a small thing to re-earn, and `client/app` is where the local agent interface
would otherwise grow.

**Who owns E2EE, and in which phase.** It is load-bearing twice over: it is what
makes the privacy claim true (SHORTCUTS §5.1, §5.2), and it is what makes a
remote grant unforgeable by the broker, which the destination in **The decision**
depends on. Browser-side key management — storage, multi-device, recovery — is a
project rather than a follow-up. It does not have to ship early, but it has to
have an owner and a phase before the grant model is designed around it.

### Phase 0 — close the remote execution path

1. Remove the agent-mode control and approval cards from the web app.
2. Make the broker and compute daemon reject remote agent/tool options rather
   than merely hiding them in the UI.
3. Stop seeding a third-party search service, and stop running a
   general-purpose MCP host on the compute daemon. Keep a narrow,
   local-state-free search path if web-only users are to have search at all —
   the three parts are separated under **Web search**, and only two of them go.
4. Stop mirroring folders, MCP servers, skills and memory counts through
   `device.hello` and Postgres.
5. Keep plain remote inference working end to end throughout.

Exit criterion: an authenticated raw web-socket client can request inference
and cancellation, but cannot make the paired computer read a path, open a
process, write a file, contact an arbitrary tool server or wait for a remote
permission answer.

### Phase 1 — make the inference boundary explicit

1. Remove `agentOptions`, `chat.answer`, agent parts and other remote-execution
   messages that no longer belong in the wire protocol.
2. Regenerate the TypeScript/Rust fixture corpus in the same change.
3. Keep model tool-call formatting as structured model output where the local
   requester needs it.
4. Define how an installed local app authenticates as a requester and selects
   either a same-machine or paired remote model.
5. Add conformance tests proving the compute daemon has no tool dispatch path.

There are no external protocol consumers to preserve — this is an internal
prototype and breaking it is free. Two caveats, both cheap, both learned here:

**Break loudly.** On 2026-08-05 required fields were added to `device.hello` and
every device on the previous build failed validation at the handshake, reporting
itself as never connected and recoverable only by reinstall (SHORTCUTS §6.19).
Freedom to break the wire is not freedom to break it silently: a client on an
old protocol must be _told_ it is old, not fail into looking like it never
existed.

**Remove the messages, keep the design.** The destination in **The decision** is
remote agency under a local grant, which needs an approval round trip, a turn
timeline and a consent card — the same shapes being removed here. They are
premature, not obsolete. Let the message inventory churn freely; do not discard
what was learned about their shape, and do not read their removal as the product
having decided against them.

### Phase 2 — establish the local agent shell

1. Build on the shell chosen in **Before Phase 0**; if that decision slipped,
   it is made here and nothing else in this phase starts until it is.
2. Put the agent orchestrator in the local app/runtime, with an explicit
   inference-provider interface beneath it.
3. Prove one vertical slice twice: the same local action using a local model and
   using a paired remote model.
4. Keep tool state and permission UI local even when inference is remote.

Exit criterion: changing the inference provider changes only where tokens are
computed. The same local policy and tool implementation act on the same local
machine.

### Phase 3 — restore local capabilities safely

Add one capability at a time, starting from the narrowest useful version:

1. local file reading with filesystem-aware containment;
2. local document creation/editing with atomic writes;
3. service-specific MCP integrations with local credential storage and
   per-tool/resource consent;
4. process execution only after process-tree containment, bounded output and a
   local-only approval design exist.

Web search is a separate information capability and should not require a
general MCP server running with full user privileges. Its provider, consent,
credentials, privacy notice and execution location must be decided explicitly.

### Phase 4 — voice and image generation

Voice and image generation are model capabilities, so they fit the compute
plane without granting computer access. Build them over the same local/remote
inference selection instead of coupling them to the agent tool runtime.

The first concrete product choices still need to be made: input/output formats,
streaming behavior, model catalog entries, where recordings/assets are stored,
and whether each surface begins in the local app, the web app or both.

### Future phase — remote agency by local grant

This is the destination from **The decision**, and it is a separate product
capability with its own protocol and lifecycle, not a mode in ordinary chat. At
minimum it requires:

- creation on the computer that will be acted on, never from the browser;
- scope to one identifiable session for a session grant, and an explicit,
  unmissable confirmation for a standing all-sessions grant;
- a continuously visible local indicator and immediate local revocation, for
  both shapes — a standing grant is durable, so seeing it and withdrawing it is
  what makes it acceptable;
- expiry for session grants, and re-affirmation rather than silent persistence
  for standing ones;
- an auditable binding between the session, the requester and the approved
  capability;
- a threat model and protocol review before implementation.

The exact authentication, scopes, lifetime and recovery UX remain open. Until
they are decided and built, remote agency does not exist — but the direction is
decided, and Phases 0 to 3 must not foreclose it.

## Migration map for the current implementation

| Current area                             | Rework disposition                                                                                                         |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `client/core/src/agent`                  | Remove from the remotely reachable compute path; reuse only reviewed pieces in the local action runtime                    |
| `client/core/src/agent/mcp.rs`           | Do not start on compute-device launch; redesign local MCP and credential handling                                          |
| `packages/protocol` agent messages       | Remove from ordinary web/device inference; add a local-requester contract only where required                              |
| Web composer modes and ask cards         | Remove from the remote web surface; keep the design — the local app needs these shapes, and so does remote agency by grant |
| Broker agent routing                     | Remove; retain inference routing, cancellation and ownership controls                                                      |
| Postgres agent parts/compaction metadata | Stop writing local action state; decide separately what conversation sync may contain                                      |
| Device folder/MCP/skill/memory mirrors   | Remove from `device.hello`, presence and Postgres                                                                          |
| File/shell/fetch tools                   | Treat as prototypes; reintroduce locally only after their individual safety criteria are met                               |
| Model tool-support detection             | Keep only as a statement about model output format, never execution authority                                              |

No existing local policy, memory, skill or MCP files should be deleted during
the rework. Stop loading them from the compute daemon, then define an explicit
one-time import if the new local app can use them safely.

## Acceptance criteria

The split is complete when all of the following are true:

- Compromising a Hearthscale web session or broker cannot cause filesystem or
  process activity on a paired compute device.
- A compute device runs the model engine and Hearthscale transport, but no MCP
  child process or general-purpose agent tool host.
- A remote web request cannot obtain local folder, credential, skill or memory
  metadata from the compute device.
- The local app can drive the same agent task through local inference and a
  paired remote model without moving tool execution or credentials.
- Every computer-changing approval is rendered and answered on the computer
  that will be changed.
- Web search can answer current questions without creating a general remote
  computer-control channel, and without a general-purpose tool host on the
  compute device.
- No remote agency exists except under a grant created on the computer it acts
  on, and no wire message can create, widen or renew such a grant.
- For any turn that reads local state, the user can see where inference will
  run before it runs — the disclosure question in **What each side learns** is
  answerable per turn rather than per deployment.

## Decisions still open

These were not settled by the conversation and must not be guessed:

- Electron versus extending the current Tauri desktop shell (**Before Phase 0**).
- **E2EE**: design, phase and owner, plus browser-side key storage, multi-device
  and recovery. Load-bearing for the privacy claim and for making a remote grant
  unforgeable by the broker.
- **Compute sharing between different people**, and the disclosure rule that
  would make it possible (**What each side learns**). Same-owner pairing needs
  no such rule; cross-person sharing cannot ship without one.
- **Grant scoping** for remote agency: what a session grant covers (time,
  folders, tiers), how the standing grant is re-affirmed and revoked, and what
  the persistent local indicator shows.
- The local app's requester authentication and broker/API transport.
- Automatic versus explicit selection of local and paired inference.
- Whether explicitly user-uploaded browser files are allowed as model input;
  ambient filesystem access is not.
- The web-search provider, disclosure, credential and billing model.
- Local agent transcript/history storage, sync and E2EE.
- The first voice and image models and which surface ships them first.
- Enterprise policy administration for local integrations.
- Every detail of future remote-control sessions beyond explicit local,
  per-session activation.

## Working split

The ownership proposed in the conversation is:

- **T-R3x3r:** the local desktop app and its agentic capabilities.
- **Andi:** image generation, voice mode and adjacent model experiences.

The shared dependency is the inference/action boundary. Phase 0 and the
requester contract must be agreed before either workstream builds on it.

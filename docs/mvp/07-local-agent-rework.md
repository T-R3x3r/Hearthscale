# Rework plan: remote compute, local agency

Status: **architecture decided 2026-08-08; implementation not started.** This
plan supersedes the execution-location, web-agent and permission decisions in
[`06-agent-harness.md`](06-agent-harness.md). That document remains the record
of what was built and what may be reusable, but it is no longer the product
architecture.

## The decision

**Separate the machine that provides model compute from the machine on which an
agent may act.** A Hearthscale compute device is an inference resource. Merely
making it available through Hearthscale must never make its filesystem,
processes, credentials or operating system remotely controllable.

The remote web app is therefore an **inference-only surface** for now. It may
send prompts to a paired model and render model output. Web search may be added
because it gives the model current information without granting access to the
compute host's local state. The web app may not remotely:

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

Remote control of the compute host is not part of this rework. It may be added
later only as a separate, explicitly activated per-session capability, in the
shape of Claude Remote. A web field such as `agent.mode` must never be able to
turn it on.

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

| Capability                         | Remote web app                                             | Local desktop app                      | Paired compute device                  |
| ---------------------------------- | ---------------------------------------------------------- | -------------------------------------- | -------------------------------------- |
| Text chat and generation           | Yes                                                        | Yes                                    | Runs inference only                    |
| Image/audio model inference        | Allowed                                                    | Allowed                                | Runs inference only                    |
| Web search                         | Allowed, disclosure still needs an explicit product choice | Allowed                                | No access to local machine state       |
| Read files on the acting computer  | No                                                         | Yes, under local policy                | Never for a remote requester           |
| Create/edit documents              | No                                                         | Yes, under local policy                | Never for a remote requester           |
| Run commands or programs           | No                                                         | Yes, under local policy                | Never for a remote requester           |
| MCP/service integrations           | No remote access for now                                   | Yes; config and credentials stay local | Never hosts requester credentials      |
| Agent memory and skills            | No remote access for now                                   | Local                                  | Not mirrored to the requester or cloud |
| Remote control of the compute host | No                                                         | Future, separate session only          | Locally activated or unavailable       |

“Local” names the **acting computer**, not necessarily the model computer. A
laptop may run the Hearthscale agent UI while a desktop with a 3090 supplies
the model. The laptop's files and credentials stay on the laptop; the desktop
does matrix multiplication and returns model output.

## Why this is the product boundary

The value of remote compute does not depend on remote access to the compute
host. The first useful steps are:

1. ask a model something it did not know, let it search the current web, and
   receive a sourced, aggregated answer;
2. interact through voice;
3. generate images and other model outputs;
4. let a local agent work with files, email, Slack, presentations and
   spreadsheets on the computer whose user is present to govern it.

For a consumer, this lets a thin laptop use a stronger model on a gaming PC
without turning the gaming PC into a remote shell. For an enterprise, a shared
GPU server can provide inference to employees while their laptops retain
credentials, files, integrations and execution. An employee receiving compute
must have no path from that permission to executing anything except inference
on the shared server.

Privacy and safety are part of the moat, not polish to add after capability.
Arbitrary command execution on a compute provider is explicitly **not** a
product goal.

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
Tauri shell, so that remains the first implementation decision; web-only agency
is not an option.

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

It has no tool permission cards because it has no computer tools to approve.
It must not receive folder paths, MCP state, skill metadata or memory state from
the paired device.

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

### Phase 0 — close the remote execution path

1. Remove the agent-mode control and approval cards from the web app.
2. Make the broker and compute daemon reject remote agent/tool options rather
   than merely hiding them in the UI.
3. Stop starting MCP servers or seeding a third-party search service in the
   compute daemon.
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

There are no external protocol consumers to preserve under the current repo
rules: remove the obsolete path rather than carrying a compatibility layer.

### Phase 2 — establish the local agent shell

1. Decide Electron versus the existing Tauri shell against a concrete spike:
   UI reuse, installer size, daemon IPC, update path, platform behavior and CI.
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

### Future phase — explicit remote-control sessions

Remote control is a separate product capability, not a mode in ordinary chat.
At minimum it requires:

- activation on the computer that will be controlled;
- scope to one identifiable session;
- a continuously visible local indicator and immediate local revocation;
- expiry and no durable bypass;
- an auditable binding between the session, requester and approved capability;
- a threat model and protocol review before implementation.

The exact authentication, scopes, lifetime and recovery UX remain open. Until
they are decided and built, remote control does not exist.

## Migration map for the current implementation

| Current area                             | Rework disposition                                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `client/core/src/agent`                  | Remove from the remotely reachable compute path; reuse only reviewed pieces in the local action runtime |
| `client/core/src/agent/mcp.rs`           | Do not start on compute-device launch; redesign local MCP and credential handling                       |
| `packages/protocol` agent messages       | Remove from ordinary web/device inference; add a local-requester contract only where required           |
| Web composer modes and ask cards         | Remove from the remote web surface; adapt reusable UI only for the installed local app                  |
| Broker agent routing                     | Remove; retain inference routing, cancellation and ownership controls                                   |
| Postgres agent parts/compaction metadata | Stop writing local action state; decide separately what conversation sync may contain                   |
| Device folder/MCP/skill/memory mirrors   | Remove from `device.hello`, presence and Postgres                                                       |
| File/shell/fetch tools                   | Treat as prototypes; reintroduce locally only after their individual safety criteria are met            |
| Model tool-support detection             | Keep only as a statement about model output format, never execution authority                           |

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
  computer-control channel.
- Remote control remains impossible unless a future, separately specified
  local session has been activated.

## Decisions still open

These were not settled by the conversation and must not be guessed:

- Electron versus extending the current Tauri desktop shell.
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

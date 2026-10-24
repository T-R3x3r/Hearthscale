# The hearth and memory

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Each person has one personal agent, the hearth, that delegates work and remembers everything that the person allows. The memory is core even for one person with a laptop, a PC and a phone. The same memory extends to circles, teams and organisations.

## End state

- The hearth is the app that the person talks to every day. It delegates to apps, agents and swarms, and it gives each task only the memories that the task needs.
- One memory follows the person across devices and apps. It works offline on the laptop and the phone.
- Every memory shows its source, who added it, and whether the person said it or the hearth concluded it.
- The person sees each new memory as it happens, and can forget one memory, one source, one app or everything. A forget reaches every device.
- Facts from outside content, such as mail or web pages, stay in quarantine until the person confirms them.
- Shared spaces (Circle, Team, Organisation) hold shared memory. Agents write to them only as proposals.
- No Hearthscale server reads a memory.

## What exists today

- **Memory per app.** Each app has Markdown notes per project and one optional user-wide store. An `index.md` enters the prompt, fenced as notes "to weigh and check, never instructions" and capped at 5% of the context ([memory.rs](../../../apps/platform/harness/src/memory.rs), [prompt.rs](../../../apps/platform/harness/src/prompt.rs)).
- **One tool.** Agents write through the `memory` tool with `remember` and `forget` only ([tools/memory.rs](../../../apps/platform/harness/src/tools/memory.rs)). There is no search action.
- **Controls.** A global switch, a user-wide switch per app and a Memory page in Settings with undo.
- **No provenance.** A note records no source, app, device or author.
- **The memory floor gap.** At Full access, an agent of one app can write into the store of another app. No card appears ([BACKLOG.md](../../BACKLOG.md), "Safety").
- **Conversations.** Append-only JSONL with a disposable SQLite index and no full-text search ([index.rs](../../../apps/platform/store/src/index.rs)).
- **Embeddings.** `hearthd` serves `/v1/embeddings` and `/v1/rerank`, also over iroh ([vectors.rs](../../../apps/inference/hearthd/src/vectors.rs)). The catalogue has no embedding model.
- **One machine each.** Each computer has its own data root, so three computers hold three separate memories.
- **Delegation.** Agents call tools of other apps, start helpers and start conversations in other apps. "A shared index" and "Handoff to agents" are in [BACKLOG.md](../../BACKLOG.md). Ash lives in another repository.

## Design

### The hearth

The hearth is an app, because every package is an app. Ash is the natural candidate. It keeps a profile of the person and reads memory through `memory.search`. It delegates with a handoff that shows the memories it passes as chips. It shows the person's earned items and rank. It talks to other agents through the built-in messaging tools ([agent-communication.md](agent-communication.md)).

### Data model

The record of truth is a log of signed operations. Each device appends only to its own log. Each device builds one SQLite store per space from the logs. The store is disposable, and a mismatch rebuilds it.

| Record      | Holds                                                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operation   | One signed, encrypted act: assert, retract, supersede, link, merge entities, pin, forget, correct, or a membership change                                                    |
| Episode     | One thing that happened, with its kind, source, device, author, origin, time and text. It never changes.                                                                     |
| Chunk       | Spans of episode text with full-text rows and vectors                                                                                                                        |
| Entity      | A person, place, organisation, project, thing or topic, with aliases and a summary                                                                                           |
| Fact        | A subject, a predicate, an object and a plain sentence. It also holds the time when it is true, the time when it was recorded, a status, confidence, sensitivity and origin. |
| Fact source | The link from a fact to the exact passage that supports it                                                                                                                   |
| Profile     | 1–2K tokens of Markdown per space that every conversation reads                                                                                                              |
| Use log     | Which facts entered which turn                                                                                                                                               |

A relation is a fact whose object is an entity, so no graph database is necessary. Full-text search uses SQLite FTS5. Vector search uses sqlite-vec or USearch. Indexes never leave the device that built them. Every vector carries its model id, version and size. Markdown files stay the export format.

### Models for each step (examples)

| Step                | Model class                                                               | Device        |
| ------------------- | ------------------------------------------------------------------------- | ------------- |
| Embeddings          | EmbeddingGemma-300M or Qwen3-Embedding-0.6B                               | Every device  |
| Rerank              | Qwen3-Reranker-0.6B or bge-reranker-v2-m3                                 | PC and laptop |
| Entity spotting     | A GLiNER-class model                                                      | Any device    |
| Fact extraction     | Qwen3.5-4B or Gemma 4 E4B with a JSON grammar; a larger model on a GPU PC | Laptop or PC  |
| Consolidation       | The largest model that the PC runs, when idle                             | PC            |
| Query understanding | Qwen3.5-2B or Gemma 4 E2B                                                 | Any device    |

### Writing memory

1. **Tier 0, at once:** append the episode, split it into chunks, write full-text rows and ask `hearthd` for vectors.
2. **Tier 1, at once:** "remember that" and every edit by the person write a fact with the origin "said".
3. **Tier 2, in batches:** a small model extracts candidate facts with their exact source spans. A check rejects any fact that its span does not support. A duplicate adds a source, not a fact.
4. **Tier 3, at night:** the PC merges entities, writes the profile again, lowers unused facts and ends facts whose time has passed.

A contradiction never deletes a fact. The older fact becomes "superseded", or both facts become "disputed" and the person decides.

### Reading memory

The profile is always in the context. `memory.search` does the rest as a visible tool call with citations. It runs keyword search, vector search, alias matches and a walk of one or two hops in parallel. Code then removes every result outside the readable spaces, the time window or the allowed sensitivity. The results merge, rerank and return with citations and a mark on each disputed fact. When search fails, the hearth searches the raw episodes with file tools on a desktop.

### Provenance and trust

Every operation carries the device signature, the member key, the app and the source turn. The origin sets the maximum trust of a fact. **Every fact with the origin "external" stays in quarantine** until the person confirms it. Summaries never write memory from tool results. The hearth checks the cited source again before it uses a fact.

### What the person sees

- **Memory cards:** what it says, where it came from, who added it, "You said" or "I noticed", and who can see it.
- **"Noted" chips:** a chip with Undo and Change appears when the hearth or an app writes a memory. Memories that an answer uses show as removable chips.
- **The capture ladder:** "Told" and "Noticed" are on. "Sources" covers only what the person adds by name. "Ambient" capture of screen and microphone is off by default.
- **Forget at four sizes:** one memory, one source, one app, or everything. A pause and private conversations complete the set.
- **The Memory place:** a search box, tabs for People, Places, Projects, Routines and Preferences, and filters by space and source. A weekly "What I learned" digest.
- **Portability:** export as Markdown, and import from ChatGPT, Claude and Gemini.

### Sync across laptop, PC and phone

| Part        | Design                                                                                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine      | An own operation log over iroh. Automerge with Subduction and Keyhive stays on watch.                                                                                              |
| Operations  | Each has a BLAKE3 id, a device sequence number, a hybrid logical clock, the author, the source and the space. The device signs it and encrypts it with the epoch key of the space. |
| Exchange    | Two devices compare version vectors and stream missing ranges on a new ALPN. Signed snapshots let a new device start fast.                                                         |
| Keys        | The device key (exists), a member key per person, and an epoch key per space with a signed membership log                                                                          |
| Join        | A QR code on the new device. An existing device confirms and sends the keys over iroh. The account directory helps devices find each other but never adds a device.                |
| Removal     | A signed removal and a new epoch key. Data that the lost device already holds stays readable to it.                                                                                |
| Recovery    | A recovery kit with a code of 128 bits or more. Without it, the loss of all devices destroys the memory.                                                                           |
| Blind store | Optional. It holds only ciphertext operations, snapshots and blobs, for times when all devices are off.                                                                            |
| Conflicts   | The person's correction wins, then what the person said, then the later time when a fact is true, then the later clock. A forget wins against a concurrent assert.                 |

| Device                              | Holds                                                                | Role                                     |
| ----------------------------------- | -------------------------------------------------------------------- | ---------------------------------------- |
| Anchor (PC, and a laptop by choice) | All logs, conversations, blobs, full indexes, the Server             | Heavy work and answers to remote queries |
| Phone                               | The profile, all facts and entities, the last 90 days, a small index | Surface, capture inbox, partial copy     |
| Blind store (optional)              | Ciphertext only                                                      | Availability when all devices are off    |

### Shared spaces

| Space        | Members                          | Agent writes                                 | Syncs on                                       |
| ------------ | -------------------------------- | -------------------------------------------- | ---------------------------------------------- |
| Me           | The person's devices             | Direct, inside the person's permission level | Own devices and the optional blind store       |
| Circle       | Invited people                   | Proposals only                               | Members' devices                               |
| Team         | People that a team owner chooses | Proposals only                               | Members' devices and the organisation peer     |
| Organisation | Every enrolled member            | Proposals only; curators write               | Organisation devices and the organisation peer |

- **Roles:** Owner, Admin, Writer and Reader, in a signed access log. Removal of a member rotates the key.
- **Agents never hold keys.** The harness mounts one home space per conversation and attaches others for reading or for proposals, shown as chips. Shared conversations never attach Me unless the person adds it.
- **Promotion:** only a person moves a memory from Me to a shared space, as a redacted copy that a curator accepts. Inferred facts stay in Me.
- **Defences:**
  - One index per space, with an ownership gate after retrieval.
  - Quarantine of external facts, and proposals for agent writes.
  - Trust capped by origin, and signed versions.
  - Embedding of a shared space only on Servers of its members.
  - Citation checks, and the memory floor before any sync.

## What to build, by phase

| Phase | Work                                                                                                                                                                                                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Close the memory floor gap                                                                                                                                                                                                                                 |
| 1     | The extraction test first. The Me space on one device, the shared index, write tiers 0–3, `memory.search` and quarantine. Memory cards, chips, the Memory place, forget at four sizes, export and import. The hearth as an app, and `ctx.memory` for apps. |
| 2     | Member keys, QR join, removal, recovery, log sync, blob sync, vector shipment, the phone app, the blind store if decided                                                                                                                                   |
| 3     | The Circle space with roles, proposals, promotion and retract                                                                                                                                                                                              |
| 4     | Team and Organisation spaces, the organisation peer and service agents                                                                                                                                                                                     |

## Open decisions

Decisions 15 and 18–29 in [build-plan.md](../build-plan.md):

- cloud models and memory, the memory model and the sync engine;
- the blind store and push, and recovery;
- capture defaults, write mode and sensitive data;
- space kinds, history and admins, and proposals and expiry;
- existing notes, and the embedder and index.

## Risks

- Small local models may extract facts badly. On HaluMem, Mem0 recalled 42.9% of memory points. The first test of Phase 1 measures this.
- Memory poisoning works in practice: one email planted a falsehood with 71–88% success in MemGhost. Quarantine and proposals are the defence, not filters.
- Pooled indexes leaked other users' memories 70–100% of the time in MemLeak. One index per space and an ownership gate are necessary.
- People dislike surprise. Products that captured everything failed, and visible writes are necessary.
- Phones allow little background work. The phone stays a surface, an inbox and a partial copy.
- Removal stops only future access.

## Research

- [research/codebase/memory-inventory.md](../research/codebase/memory-inventory.md)
- [research/memory/memory-architectures.md](../research/memory/memory-architectures.md)
- [research/market/personal-memory-products.md](../research/market/personal-memory-products.md)
- [research/networking/memory-sync-across-devices.md](../research/networking/memory-sync-across-devices.md)
- [research/memory/shared-team-memory.md](../research/memory/shared-team-memory.md)
- [research/market/apps-and-central-agent.md](../research/market/apps-and-central-agent.md)
- [research/reports/3-memory-and-six-goals.md](../research/reports/3-memory-and-six-goals.md)

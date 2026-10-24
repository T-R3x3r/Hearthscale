# Swarms

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

One prompt starts a swarm of 10 to 10,000 agents that work on one goal over pooled devices. The topology of the swarm is an area of focus.

## End state

- The person writes one prompt. A plan card shows the run mode, the number of agents, the time, the sources and the cost before the start.
- A planner selects the run mode and the topology for the task, not only the number of agents.
- Workers run on own devices first, then on circle or organisation pools, then on community compute, then on cloud overflow. The person allows each source for each run.
- A swarm mixes model families. Checks control every result, and the answer cites only checked records.
- Swarms of approximately 100 agents run on own devices, approximately 1,000 on organisation pools and circles, and up to 10,000 on community compute.

## What exists today

- A conversation keeps four helpers open at most. Helpers start no helpers, and they share the budget of the parent ([helpers.rs](../../../apps/platform/harness/src/helpers.rs)).
- `hearthd` runs llama.cpp with four slots ([load.rs](../../../apps/inference/hearthd/src/load.rs)). Batching runtimes (vLLM, MLX) are in [BACKLOG.md](../../BACKLOG.md).
- V8 isolates already fence app code, so evaluator code can run in them.
- No swarm runtime, work-unit queue or shared board exists.

## Design

### Evidence that shapes the design

- OpenAI ran approximately 10,000 agents for approximately 88 hours on a Navier–Stokes result, at a cost "in the millions of dollars". Noam Brown gave multi-agent less than 10% of the credit.
- Most of the quality gain comes by approximately 10 agents. More agents mostly buy speed.
- Designs that scale share four properties: stateless workers that do not negotiate, one shared store with a narrow API, a check before anything enters the store, and diversity by design.
- Copies of one model make the same errors. Mixed-model teams do better.

### Runtime

- A swarm runtime runs beside the helpers. Helpers stay for ordinary delegation.
- A root planner writes a plan: a run mode, a unit template, a check rule, a budget and a topology. It uses the strongest model that the person allows.
- Planners nest with approximately 10–30 agents each. 1,000 agents need two levels, and 10,000 agents need three.
- Workers use small, fast local models and send hard units up to a bigger model.

### Run modes

| Mode       | Use                                                                                      | Typical topology                          |
| ---------- | ---------------------------------------------------------------------------------------- | ----------------------------------------- |
| Wide       | Map a list of items to typed records, then merge them. Research, extraction, comparison. | A tree of planners with stateless workers |
| Evolve     | A population with an evaluator, islands and migration. Optimisation and design.          | Islands                                   |
| Tournament | Many candidates ranked by pairwise judgement. Names, ideas, strategies.                  | A bracket                                 |
| Simulate   | Agents act with a probability. "How do 5,000 customers react?"                           | A social graph                            |

All modes use a shared board, which is a channel ([agent-communication.md](agent-communication.md)). Some tasks need one channel for a group of agents, because pairwise messages cannot solve them.

### Work units

Each unit has an id, an idempotency key, a parent and its inputs. It also names a tool allowlist, an output schema, a check rule, a model class, a budget and a deadline. One unit takes 2–15 minutes of one agent and starts with a fresh context. Workers send no messages to each other and return one typed result. The coordinating Platform keeps all shared state in SQLite. The state holds an event log, units with leases, results and entities. It also holds an archive for evolve runs and a shared web cache.

### Checks

| Tier | Check                                                                                                            |
| ---- | ---------------------------------------------------------------------------------------------------------------- |
| 0    | The schema                                                                                                       |
| 1    | A deterministic evaluator, for example code in a V8 isolate, a Lean check or a numeric check                     |
| 2    | Evidence: fetch the cited page from the cache again and confirm the quote                                        |
| 3    | A jury of 3–9 different small models, weighted by reliability that the jury learns from agreement without labels |
| 4    | A strong judge for a sample and for every disputed result                                                        |

The jury method can also find devices that give bad results. It works best for short answers, such as a choice, a number or a label.

### Models in a pool

A new model joins a swarm pool only after a short screening test, because a strong model alone does not always make a group better. The model hub can rank a model by what it adds to a group.

### Scheduling and permissions

- Leases with heartbeats over iroh, deadlines and reissue handle lost devices.
- The scheduler matches units to devices by loaded models, measured speed, free memory and CPU cores. GPU devices run batched workers, and CPU-only laptops run evaluators.
- A device stops swarm work when its owner is active, on battery or hot.
- A budget governor stops new units before the spend cap.
- A swarm runs at Auto, with an automated review of every action and one scoped grant for the run. One combined card handles handoffs such as sign-ins.
- On devices of other people, workers get only tools without side effects. Workers get no personal memory, and the planner reads only a scoped excerpt.

### Interface

- A plan card before the start.
- A live board during the run: units done, running, failed and checked, plus spend.
- A "Stop and write up now" control.
- An answer that shows the source of each claim.

### Planning figures

|                                    | 100 agents                           | 1,000 agents                   | 10,000 agents                                  |
| ---------------------------------- | ------------------------------------ | ------------------------------ | ---------------------------------------------- |
| Worker devices                     | 4–5 RTX 5090-class, or 30–50 laptops | 35–60 GPU-class devices        | 350–600 GPU-class devices, plus cloud overflow |
| Planners and judges                | 1–5                                  | 30–50, two levels              | 300–500, three levels                          |
| One hour, own devices, energy only | approximately EUR 1                  | approximately EUR 9            | approximately EUR 90                           |
| One hour, cheapest APIs            | USD 2–9                              | USD 20–90                      | USD 200–900                                    |
| Where it runs first                | Own devices                          | Organisation pools and circles | Community compute                              |

Batching makes this possible: one RTX 5090 with vLLM gave 936 tokens per second over 32 streams. These figures are arithmetic from benchmarks, not tests of agent-shaped work.

### Good and poor tasks

Good tasks split into many units with a cheap check for each unit: compare every option on a market, read a lifetime of documents into memory, find every grant that matches a profile, screen thousands of suppliers. Poor tasks are one long coherent document, one judgement call, and sequential actions with side effects. For poor tasks, the planner uses 5–10 agents.

### Later research

Small trained adapters can let one model read the internal state of another model on one device. This needs a runner that links llama.cpp as a library, or a fork. A PyTorch test comes first. See [research/swarms/distributed-cognition-and-topology.md](../research/swarms/distributed-cognition-and-topology.md).

## What to build, by phase

| Phase | Work                                                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2     | Swarm runtime 1: wide mode, 10–100 agents on own devices, the work-unit queue, the shared board as a channel, check tiers 0–2, the plan card, the budget governor. Measured batching. |
| 4     | Approximately 1,000 agents on organisation pools and circles. Evolve and tournament modes. CPU evaluators. The jury and the screening test. Batching runtimes, if decided.            |
| 6     | Three-level planners, up to 10,000 agents with cloud overflow, simulate mode, vector communication research                                                                           |

## Open decisions

Decisions 9, 10, 11, 15, 42 and 43 in [build-plan.md](../build-plan.md): swarm form and sizes, contributor devices, batching runtimes, cloud models, vector communication, and models with refusals removed.

## Risks

- No controlled study shows value above 100 agents for tasks that are not math.
- A prompt injection can spread across workers. Messages go only through the harness.
- 10,000 agents need a large community. Offer the size only when the devices exist.

## Research

- [research/swarms/agent-swarms.md](../research/swarms/agent-swarms.md)
- [research/swarms/huge-agent-swarms.md](../research/swarms/huge-agent-swarms.md)
- [research/swarms/distributed-cognition-and-topology.md](../research/swarms/distributed-cognition-and-topology.md)
- [research/compute/distributed-inference-and-compute-market.md](../research/compute/distributed-inference-and-compute-market.md)

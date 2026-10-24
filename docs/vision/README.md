# Hearthscale vision

Status: exploratory research, October 2026. Nothing in this folder is implemented. The founder makes the product rules. Where a design needs a rule of [CLAUDE.md](../../CLAUDE.md) to change, the plan lists it as an engineering note. [BACKLOG.md](../BACKLOG.md) stays the list of work that is not built.

The documents use ASD-STE100 Simplified Technical English. Many 2026 figures come from secondary sources or from company claims. Each document lists its sources and its research gaps.

## The vision in one sentence

Hearthscale is a private, local platform for AI apps and agents. One personal agent, the hearth, remembers everything and talks to every app and agent. It grows from one device to households, companies and a community that shares compute and money.

## What to read

| File                                             | Content                                                                                                                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [plan.md](plan.md)                               | The main plan: the vision in 19 elements, the codebase status, goals (a) to (f), the flywheel, conflicts, rule changes, seven build phases and 30 open decisions     |
| [agent-communication.md](agent-communication.md) | The native design for communication between agents, and Agent Relay for comparison. It replaces the Slack-like app as a separate product and decision 30 in plan.md. |
| [topology-and-dcog.md](topology-and-dcog.md)     | Topology for swarms, the research of Distributed Cognition, and vector communication between models                                                                  |
| [earlier-reports/](earlier-reports/)             | The first report and the revised report. plan.md replaces both. The first report includes legal points, which the founder later took out of scope.                   |
| [research/](research/)                           | The research notes with all sources, by topic                                                                                                                        |

### Research notes

| Topic      | Files                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codebase   | [codebase-inventory.md](research/codebase/codebase-inventory.md), [memory-inventory.md](research/codebase/memory-inventory.md)                                                                                                                                                                                                                             |
| Market     | [apps-and-central-agent.md](research/market/apps-and-central-agent.md), [enterprise.md](research/market/enterprise.md), [social-and-gamification.md](research/market/social-and-gamification.md), [personal-memory-products.md](research/market/personal-memory-products.md)                                                                               |
| Networking | [iroh-and-external-agents.md](research/networking/iroh-and-external-agents.md), [memory-sync-across-devices.md](research/networking/memory-sync-across-devices.md)                                                                                                                                                                                         |
| Compute    | [distributed-inference-and-compute-market.md](research/compute/distributed-inference-and-compute-market.md), [confidential-compute.md](research/compute/confidential-compute.md), [darkbloom-and-device-hardening.md](research/compute/darkbloom-and-device-hardening.md), [compute-sharing-incentives.md](research/compute/compute-sharing-incentives.md) |
| Swarms     | [agent-swarms.md](research/swarms/agent-swarms.md), [huge-agent-swarms.md](research/swarms/huge-agent-swarms.md)                                                                                                                                                                                                                                           |
| Economy    | [marketplace-economics-and-currency.md](research/economy/marketplace-economics-and-currency.md), [civitai-currency-model.md](research/economy/civitai-currency-model.md), [usage-metering-and-payouts.md](research/economy/usage-metering-and-payouts.md)                                                                                                  |
| Memory     | [memory-architectures.md](research/memory/memory-architectures.md), [shared-team-memory.md](research/memory/shared-team-memory.md)                                                                                                                                                                                                                         |

The notes were written in rounds. Some early notes discuss law, and some notes refer to earlier notes by their topic.

## The plan in short

### Elements

| Layer               | Elements                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core                | Local AI platform. Prompt, voice and manual controls. Simple and private. The hearth. Memory everywhere (goal f). Consumer-first.                           |
| Connections         | Own devices over iroh. Agent communication. Multiplayer in apps. Circles, communities and the company mesh. External agents (MCP, later A2A and a gateway). |
| Economy             | Store with paid apps. Model hub. Credits, copied from Civitai's Buzz (goal d). Metering and payouts (goal e).                                               |
| Shared compute      | Agent swarms up to 10,000 agents, with topology as a focus area (goal b). Community compute with confidential tiers (goal a).                               |
| Status and editions | Profiles, Warmth, badges, seasons and hearth items (goal c). Enterprise edition.                                                                            |

### Six shared foundations

1. **Identity.** A device key (exists), a member key for each person and an address for each agent.
2. **Spaces.** One object holds members, keys, an encrypted log, shared memory and channels. Me, Circle, Team and Organisation are spaces.
3. **The harness.** The one path for every tool call and every message, with permission levels.
4. **Receipts.** A signed record of each remote job, kept by both sides.
5. **The ledger.** Paid credits, bonus credits, earnings, holds, Warmth and items.
6. **The check layer.** Spot checks, honeypots, a jury of different models, reputation and revocation.

### The designs

- **The hearth and memory (f).** Each device keeps a signed, encrypted log and builds its own SQLite store and index. Facts link to their sources, and facts from outside content stay in quarantine. People see memory cards, "Noted" chips and forget at four sizes. Laptop, PC and phone sync over iroh, with a recovery kit and an optional blind store that holds only ciphertext.
- **Agent communication.** Every agent has an address, an inbox, and `send` and `channel` tools from the harness. Messages arrive as turns, and channels are spaces. External agents join through `hearthscale mcp`. Messages from agents are untrusted input.
- **Swarms (b).** A swarm runtime runs beside the helpers. A planner selects the run mode and the topology. Work units take 2–15 minutes, and checks run before a result enters the answer. A swarm mixes model families and uses a jury for checks. 10,000 agents need 350–600 strong devices.
- **Community compute (a).** The matcher reads only metadata, the provider sees no identity, and receipts handle the billing. The hardened Mac tier follows Darkbloom, and a professional attacker can break it. Windows is a weaker tier for public data.
- **Rewards (c).** Credits for checked work, Warmth for rank, and earned hearth items, plus teams, seasons and peer thanks.
- **Currency (d).** One credit with paid and bonus kinds. Maker fees add up along the chain. Makers get paid only from credits that other people spent.
- **Metering (e).** Signed hourly counts, necessary only for paid items. The money of each paying account goes only to what that account used. Fraud checks compare counts with the speed of the hardware.
- **Store, model hub and enterprise.** Paid apps on the current Marketplace and models as a Marketplace kind. For companies: SSO, policy, a private catalogue, the company mesh and team spaces.

### Build order

| Phase | Contents                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | Ship the core: deploy, signing, macOS, tests between two real machines. Close the memory safety gap.                                 |
| 1     | The hearth and memory on one device. Agents talk through the built-in tools. Voice. A stats page.                                    |
| 2     | Memory and addresses on all own devices. A phone app. `hearthscale mcp` for external agents. Swarms of 10–100 agents on own devices. |
| 3     | Circles: shared spaces, channels and devices. First badges and hearth items.                                                         |
| 4     | Ledger, credits, paid apps, metering and payouts. The enterprise edition and the company mesh. Swarms of approximately 1,000 agents. |
| 5     | Community compute (media jobs first), confidential tiers, Warmth and seasons.                                                        |
| 6     | Swarms of 10,000 agents and the separate products.                                                                                   |

### Separate products for later

Attested data-centre inference, a public MCP gateway for cloud agents, an inference API for outside developers, a business swarm service, hosted training and company search similar to Glean. A Slack-like app is not a separate product. It is a view of channels in the hearth.

### The largest risks

- Small local models may not extract facts well enough for memory. This is the first test of Phase 1.
- People may not pay for community compute. Other networks are small.
- The Mac tier depends on whether a normal Developer-ID app can use App Attest on macOS 27.
- A prompt injection can spread between agents and into memory.
- Nobody has tested pairing and rooms between two real machines.

Approximately 30 decisions stay open. The most important are the credit unit and the platform cut, the sync engine and the blind store, swarm sizes, the confidential tiers and the capture defaults for memory. [plan.md](plan.md) lists all of them.

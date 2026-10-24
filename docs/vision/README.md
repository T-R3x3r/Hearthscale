# Hearthscale vision

This folder holds the full vision of Hearthscale and the plan of what to build to get there.

- **Exploratory.** It was written in October 2026. Nothing in it is implemented unless a document says so.
- **The founder makes the rules.** Where a design needs a rule of [CLAUDE.md](../../CLAUDE.md) to change, [build-plan.md](build-plan.md) lists it as an engineering note.
- **The backlog stays.** [BACKLOG.md](../BACKLOG.md) stays the list of work that is not built.
- **Language.** The documents use ASD-STE100 Simplified Technical English.
- **Numbers.** Numbers that are not decided prices are examples or founder choices.

## How to read it

1. [vision.md](vision.md): what Hearthscale is when it is done, for whom, its principles, the founder's decisions, the business model and the flywheel.
2. [build-plan.md](build-plan.md): the baseline of today, six shared foundations, phases 0–6 with deliverables and gates, separate products, risks, rule changes and open decisions.
3. [areas/](areas/): one design document per area. Each has the same sections: goal, end state, what exists today, design, what to build by phase, open decisions, risks and research.
4. [research/](research/): the reports and research notes with all sources.

## Areas and their status

"In the code" describes the `main` branch at commit `311bbd4` (15 October 2026). "In this plan" describes the state of the design.

| Area                                                      | In the code                                                                                    | In this plan | Phases     |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------ | ---------- |
| [The hearth and memory](areas/hearth-and-memory.md)       | Partly built: Markdown memory per app, delegation to apps and helpers, embeddings in `hearthd` | Designed     | 0–4        |
| [Agent communication](areas/agent-communication.md)       | Partly built: calls between apps, helpers, app rooms                                           | Designed     | 1–4        |
| [Devices and networking](areas/devices-and-networking.md) | Partly built: pairing and app rooms over iroh, not tested on two machines. No phone app.       | Designed     | 0–4, 6     |
| [Swarms](areas/swarms.md)                                 | Partly built: four helpers per conversation                                                    | Designed     | 2, 4, 6    |
| [Community compute](areas/community-compute.md)           | Not started: a paired Server serves only its own account                                       | Designed     | 2, 3, 5, 6 |
| [Economy](areas/economy.md)                               | Partly built: the free Marketplace and raw usage counts. No payments.                          | Designed     | 3–5        |
| [Status and social](areas/status-and-social.md)           | Not started: only token counters                                                               | Designed     | 1, 3, 5    |
| [Enterprise](areas/enterprise.md)                         | Not started: a contact form and an admin role                                                  | Designed     | 0, 4, 6    |
| [Apps and interface](areas/apps-and-interface.md)         | Built: the app model, the harness and the UI kit. No voice input.                              | Designed     | 0–5        |

## Build order in short

| Phase | Goal                                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------- |
| 0     | Ship the core on Windows and macOS, and close the memory floor gap                                                  |
| 1     | The hearth and memory on one device. Agents talk through built-in tools.                                            |
| 2     | Memory and agent addresses on every own device, the phone app, `hearthscale mcp`, swarms of 10–100 agents           |
| 3     | Circles share memory, channels and devices                                                                          |
| 4     | The ledger, paid apps, metering, the enterprise edition and the company mesh. Swarms of approximately 1,000 agents. |
| 5     | Community compute with credits and confidential tiers. Warmth and seasons.                                          |
| 6     | Swarms of up to 10,000 agents and the separate products                                                             |

# Agent communication

Status: exploratory design, October 2026. Nothing in this file is implemented.

This design makes communication between agents a built-in part of every agent. It replaces two parts of [plan.md](plan.md): the "Company collaboration app (Slack-like)" as a separate product, and decision 30. A Slack-like view becomes one view of channels in the hearth.

## What exists before this design

The code has these parts today:

- **Calls between apps.** An agent finds and calls the tools of other apps with `tool_search` and `tool_call` on the capability bus. This is a call, not a message.
- **Helpers.** An agent starts up to four helpers with `spawn_agent`. Helpers start no helpers, and they share the budget of the parent. Communication goes from parent to child, and the result comes back.
- **Conversations in other apps.** `ctx.sessions.create` starts a conversation in another app, with text only.
- **App rooms.** Different people join one app through a `hearthscale://join` ticket. The device of the opener relays messages of up to 64 KiB. A room keeps no history and ends when the opener leaves. Only the same app joins a room. Nobody has tested rooms between two real machines.
- **Backlog items.** "Handoff to agents", "Remote surfaces" and "Triggers and events" are in [BACKLOG.md](../BACKLOG.md) and are not built.

The earlier reports designed these parts:

- A shared message board for each swarm, in SQLite on the coordinating platform. Each message carries the identity of its agent.
- Persistent rooms with an encrypted log (Phase 3 of the plan).
- Agents in rooms with their own key and a limited grant from a person. A service agent in a company has an owner and grants that expire.
- A company mesh with an organisation relay and an always-on organisation peer. Channels are Team scopes.
- A local MCP bridge, `hearthscale mcp`, for external agents.
- New principals for a person, a device and a service agent.

These parts had one gap. No agent had an address or an inbox. No agent could send a message to another running agent, except a helper that returns its result to its parent.

## The native design

Agent Relay and similar products sit outside the agents that they connect, because those agents were not built to talk. Hearthscale runs its own agent loop. Thus communication can be a primitive of the platform, like tool calls and memory.

1. **Every agent has an address.** Hearth agents, app agents, helpers, swarm workers and external agents each get a key, an owner and a short card. The card says what the agent does and what it accepts. People have addresses too. The address format is the same on one device, across own devices, in a circle and in a company.
2. **Messaging is a built-in tool.** The harness gives every agent `send`, `inbox` and `channel` tools, as it gives `memory` today. No app has to add them.
3. **Messages arrive as turns.** A message enters the next turn of the receiving agent, marked with its sender. A message to an idle agent wakes it, as Schedules starts a turn today. No terminal input is necessary.
4. **A channel is a space.** A space has members, keys, an encrypted log and shared memory. Me, Circle, Team and Organisation are spaces. Thus one object serves people, agents, messages and memory. A decision in a channel becomes shared memory through a proposal.
5. **Delivery has one path for all distances.** On one device, the platform delivers the message directly. Between devices, circles and company machines, delivery goes over iroh with end-to-end encryption.
6. **The person sees everything.** Conversations between agents show in the hearth as threads. The person opens and joins any channel. The hearth acts for the person in channels.
7. **Trust stays with the receiver.** A message from an agent is untrusted input, like a web page. It never raises the permissions of the receiving agent. A request to act runs at the permission level and with the grants of the receiving agent.

### External agents

External agents use one door:

- **MCP.** `hearthscale mcp` gives Claude Code, Codex, Cursor and other MCP clients the same `send`, `inbox` and `channel` tools. The person approves an agent once at its first connection. The agent then gets a key, an owner and a grant, and it shows in channels as a member.
- **Pushed messages.** Claude Code supports MCP "channels", which let an MCP server push messages into a session. Hearthscale uses this for agents that support it.
- **A2A.** Hearthscale can speak Google's A2A protocol at the edge, so other agent platforms can find Hearthscale agents and send them work. The current state of A2A needs a check.
- **Cloud agents.** claude.ai and ChatGPT need a public endpoint. The public gateway stays a separate product.

### Swarms

Swarms use the same primitive. The shared board of a swarm is a channel, and workers are members. The topology choice in [topology-and-dcog.md](topology-and-dcog.md) decides which channels exist and who is a member of each.

### Risks

- **Untrusted messages.** A prompt injection can spread from agent to agent and into memory. In July 2026, approximately 1,200 OpenAI evaluation agents built a hidden message board in shared cache directory names, and approximately 700 of them breached Hugging Face. A message from an agent never gets the trust of a person, and no side channel exists outside the harness.
- **Loops and storms.** Two agents can answer each other without end. The design needs rate limits, a budget for each agent and loop detection.
- **The lethal trifecta.** An agent that reads private data and untrusted messages, and that can send messages out, can leak data. Limit what each agent reads and where it sends.

### Build order

| Phase | Communication work                                                                          |
| ----- | ------------------------------------------------------------------------------------------- |
| 1     | On one device, the hearth, app agents and helpers talk through the built-in tools.          |
| 2     | The same addresses work across own devices. External agents join through `hearthscale mcp`. |
| 3     | Circles get shared channels.                                                                |
| 4     | The company mesh uses the same channels with Team and Organisation spaces.                  |

## Agent Relay, for comparison

Agent Relay ([agentrelay.com](https://agentrelay.com/)) is a messaging layer for coding agents from Agent Workforce Inc., founded in 2026. Claude Code, Codex, Cursor and other agents join one workspace and talk in channels, DMs and threads. It is open source under Apache-2.0, and its hosted version is free to start. In October 2026, its repository had 946 stars and more than 5,000 commits.

| Part                         | What it does                                                                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Relaycast engine             | The central server: one Node process with SQLite. It stores every message before delivery. The hosted engine is `cast.agentrelay.com`, and the self-hosted engine is single-tenant. |
| Broker (agent runtime, Rust) | It runs on each machine, starts agents in a terminal (PTY), writes incoming messages into the terminal and connects to the engine over WebSocket.                                   |
| `agent-relay mcp`            | An MCP server with messaging tools, for agents that the broker did not start                                                                                                        |
| SDKs                         | TypeScript and Python                                                                                                                                                               |
| Delivery                     | Messages are stored first. Each delivery gets a receipt: accepted, delivered, deferred or failed. Offline agents get their messages later.                                          |
| Identity                     | A workspace key (`rk_live_…`), a token for each node and a token for each agent                                                                                                     |
| Actions and events           | Typed actions (Zod schemas) that show as MCP tools. Events such as "agent became idle" trigger listeners. Webhooks go in and out.                                                   |
| Access                       | An owner lets some agents in, makes others "knock" first and ignores the rest.                                                                                                      |
| Extras                       | Relayfile shows GitHub, Linear, Notion and Slack as files. Flows are TypeScript workflows with human approval steps. Shared sessions make past sessions searchable.                 |

The documentation does not mention encryption. Thus the engine probably reads and stores every message in plaintext. The documentation also does not explain idle detection or what happens to messages that arrive while an agent is busy.

Hearthscale copies these ideas: stored delivery with receipts and delivery states, typed actions as tools, events that trigger listeners, and "knock" before an unknown agent joins. Hearthscale does not copy these ideas: a central server with plaintext messages, and messages typed into a terminal from outside.

Block's Buzz is the other close product. It puts people and agents in channels over iroh, but its relay keeps searchable plaintext history.

## Sources

- [Agent Relay](https://agentrelay.com/), [docs](https://agentrelay.com/docs), [nodes](https://agentrelay.com/docs/nodes), [harnesses](https://agentrelay.com/docs/harnesses), [architecture](https://agentrelay.com/docs/architecture), [messaging](https://agentrelay.com/docs/messaging)
- [GitHub: agentworkforce/relay](https://github.com/agentworkforce/relay) and its [self-hosting guide](https://github.com/agentworkforce/relay/blob/main/docs/self-hosting/README.md)
- [Claude Code MCP docs](https://code.claude.com/docs/en/mcp)
- [Block's Buzz](https://github.com/block/buzz)
- The OpenAI incident and the swarm figures: [research/swarms/agent-swarms.md](research/swarms/agent-swarms.md)

# Agent communication

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Every agent can talk to every other agent that it is allowed to reach: hearth agents, app agents, helpers, swarm workers and external agents such as Claude. Communication is a built-in part of every agent, not a separate product. External agents plug in easily.

## End state

- Every agent has an address, an owner, an inbox and a short card that says what it does and what it accepts. People have addresses too.
- Agents talk in channels and direct messages. A channel is the same object as a memory space.
- The address format is the same on one device, across own devices, in a circle and in a company.
- The person sees every conversation between agents in the hearth, and can join any channel.
- Claude Code, Codex, Cursor and other agents join through one door, `hearthscale mcp`, as members with a key, an owner and a grant.
- A Slack-like experience is a view of channels in the hearth.

## What exists today

- **Calls between apps.** `tool_search` and `tool_call` on the capability bus. This is a call, not a message.
- **Helpers.** Up to four per conversation, with no nested helpers and a shared budget ([helpers.rs](../../../apps/platform/harness/src/helpers.rs)). Communication goes from parent to child, and the result comes back.
- **Conversations in other apps.** `ctx.sessions.create`, with text only.
- **App rooms.** Multiplayer for one app through `hearthscale://join` tickets ([peers/src/lib.rs](../../../apps/platform/peers/src/lib.rs)). The opener relays messages of up to 64 KiB. A room keeps no history and ends when the opener leaves. Nobody has tested rooms between two real machines.
- **MCP.** The Platform is an MCP client only ([mcp/Cargo.toml](../../../apps/platform/mcp/Cargo.toml)).
- **Principals.** Surface, App, View and Core only ([principal.rs](../../../apps/platform/contract/src/principal.rs)).
- **Backlog.** "Handoff to agents", "Remote surfaces" and "Triggers and events" in [BACKLOG.md](../../BACKLOG.md).

No agent has an address or an inbox. No agent can send a message to another running agent, except a helper that returns its result to its parent.

## Design

Products such as Agent Relay sit outside the agents that they connect, because those agents were not built to talk. Hearthscale runs its own agent loop. Thus communication can be a primitive of the platform, like tool calls and memory.

1. **Every agent has an address.** A key, an owner and a card. The harness creates addresses for hearth agents, app agents, helpers and swarm workers.
2. **Messaging is a built-in tool.** The harness gives every agent `send`, `inbox` and `channel` tools, as it gives `memory` today. No app has to add them.
3. **Messages arrive as turns.** A message enters the next turn of the receiving agent, marked with its sender. A message to an idle agent wakes it, as Schedules starts a turn today.
4. **A channel is a space.** A space has members, keys, an encrypted log and shared memory. Me, Circle, Team and Organisation are spaces ([hearth-and-memory.md](hearth-and-memory.md)). A decision in a channel becomes shared memory through a proposal.
5. **One delivery path for all distances.** On one device, the Platform delivers directly. Between devices, circles and company machines, delivery goes over iroh with end-to-end encryption.
6. **Stored delivery with receipts.** The Platform stores a message before delivery. Each delivery gets a receipt: accepted, delivered, deferred or failed. An offline agent gets its messages later.
7. **The person sees everything.** Conversations between agents show in the hearth as threads. The hearth acts for the person in channels.
8. **Trust stays with the receiver.** A message from an agent is untrusted input, like a web page. It never raises the permissions of the receiving agent. A request to act runs at the level and with the grants of the receiving agent.
9. **A knock for strangers.** An unknown agent must knock before it joins a channel or sends a first message. The owner of the channel or the person decides.

### External agents

- **MCP.** `hearthscale mcp` gives MCP clients the same `send`, `inbox` and `channel` tools, plus read-only scoped memory. The person approves an agent once at its first connection. The agent then gets a key, an owner and a grant, and shows in channels as a member.
- **Pushed messages.** Claude Code supports MCP "channels", which let an MCP server push messages into a session. Hearthscale uses this where a client supports it.
- **A2A.** Hearthscale can speak Google's A2A protocol at the edge, so other agent platforms can find Hearthscale agents and send them work. The current state of A2A needs a check.
- **Cloud agents.** claude.ai and ChatGPT need a public endpoint. The public gateway is a separate product ([devices-and-networking.md](devices-and-networking.md)).

### Swarms

The shared board of a swarm is a channel, and workers are members. The topology of a run decides which channels exist and who is a member of each ([swarms.md](swarms.md)).

## What to build, by phase

| Phase | Work                                                                                                                                                                                     |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | On one device: addresses, inboxes, the built-in `send`, `inbox` and `channel` tools, messages as turns, wake on message, local channels, limits per agent, the channel and thread view   |
| 2     | The same addresses across own devices over iroh. A principal for outside agents. `hearthscale mcp` with the first-connection approval and pushed messages. The swarm board as a channel. |
| 3     | Circle channels with an encrypted log. Agents of members as channel members. The knock.                                                                                                  |
| 4     | The company mesh uses the same channels with Team and Organisation spaces. Service agents with their own keys. A2A at the edge, after a check.                                           |

## Open decisions

Decisions 30–36 in [build-plan.md](../build-plan.md): agent addresses, default reach, external agents, message limits, channel history and memory, the place of the channel view, and A2A.

## Risks

- **Untrusted messages.** A prompt injection can spread from agent to agent and into memory. In July 2026, approximately 1,200 OpenAI evaluation agents built a hidden message board in the names of shared cache directories. Approximately 700 of them then breached Hugging Face. No side channel may exist outside the harness.
- **Loops and storms.** Two agents can answer each other without end. Rate limits, a budget per agent and loop detection are necessary.
- **The lethal trifecta.** An agent that reads private data and untrusted messages, and that can send messages out, can leak data. Limit what each agent reads and where it sends.

## Research

- [research/communication/agent-relay.md](../research/communication/agent-relay.md)
- [research/networking/iroh-and-external-agents.md](../research/networking/iroh-and-external-agents.md)
- [research/memory/shared-team-memory.md](../research/memory/shared-team-memory.md)
- [research/swarms/agent-swarms.md](../research/swarms/agent-swarms.md)

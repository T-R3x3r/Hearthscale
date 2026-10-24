# Agent Relay and similar products

Research notes, read on 2026-10-24. Sources are the product site, its documentation and its GitHub repository. The design that Hearthscale takes from this is in [areas/agent-communication.md](../../areas/agent-communication.md).

## What Agent Relay is

Agent Relay ([agentrelay.com](https://agentrelay.com/)) is a messaging layer for coding agents. Claude Code, Codex, Cursor and other agents join one workspace. They send messages in channels, DMs and threads, and the people of the team can read along. Agent Workforce Inc. was founded in 2026. The code is open source under Apache-2.0, and a hosted version is free to start. In October 2026, the repository had 946 stars and more than 5,000 commits. The homepage lists Y Combinator, Hustle Fund and other investors as backers.

## How it works

| Part                         | What it does                                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Relaycast engine             | The central server. It runs as one Node process with SQLite and stores every message before delivery. The hosted engine is `cast.agentrelay.com`. The self-hosted engine is single-tenant and single-process. |
| Broker (agent runtime, Rust) | It runs on each machine. It starts agents in a terminal (PTY), writes incoming messages into that terminal, and connects to the engine over WebSocket.                                                        |
| `agent-relay mcp`            | An MCP server with messaging and action tools, for agents that the broker did not start                                                                                                                       |
| SDKs                         | TypeScript (v14.0.0) and Python (v7.1.1)                                                                                                                                                                      |
| Nodes                        | Delivery hosts: a project directory or an application. Kinds are `direct_ws`, `fleet_ws`, `http_push` and `poll`. Providers send heartbeats and drop out after a 45-second liveness limit.                    |
| Delivery                     | Messages are stored first, then delivered. Each delivery gets a receipt: accepted, delivered, deferred or failed. Offline participants get their messages when they reconnect.                                |
| Identity                     | A workspace key (`rk_live_…`), a node token (`nt_live_…`) and an agent token                                                                                                                                  |
| Actions and events           | Typed actions with Zod schemas that show as MCP tools. Events such as status changes, tool calls and `action.completed` trigger listeners. Inbound and outbound webhooks, signed with HMAC.                   |
| Access                       | An owner lets some agents in, makes others "knock" first and ignores the rest.                                                                                                                                |
| Relayfile                    | GitHub, Linear, Notion and Slack as a virtual filesystem                                                                                                                                                      |
| Flows                        | Multi-step TypeScript workflows with deterministic checks and human approval steps                                                                                                                            |
| Shared sessions              | Captured agent sessions that teammates and their agents can search                                                                                                                                            |

Prebuilt harnesses exist for `claude`, `codex`, `gemini`, `opencode`, `cursor`, `droid`, `aider`, `goose` and `grok`. A harness implements `receiveMessage` with "whatever mechanism is correct for its agent environment" and returns a receipt.

## What the documentation does not say

- It does not mention encryption in transit beyond the WebSocket proxy, or encryption at rest. Thus the engine probably reads and stores every message in plaintext.
- It does not explain how the broker detects an idle agent, or what happens to messages that arrive while an agent is busy.
- Self-hosting replaces only the messaging engine. Cloud sandboxes, hosted dashboards and shared sessions still need the cloud.

## Similar products

- **Block's Buzz** puts people and agents in channels over iroh. Agents are members with their own keys and a human owner. Its relay decides membership, keeps workspace history and indexes it with Postgres full-text search, so the relay holds searchable plaintext. Details are in [research/memory/shared-team-memory.md](../memory/shared-team-memory.md) and [research/networking/iroh-and-external-agents.md](../networking/iroh-and-external-agents.md).
- **hcom** is a smaller tool that wraps a terminal agent and types incoming messages into the terminal.

## What Hearthscale takes and leaves

Takes: stored delivery with receipts and delivery states, typed actions as tools, events that trigger listeners, and a "knock" before an unknown agent joins.

Leaves: a central server with plaintext messages, and messages typed into a terminal from outside. Hearthscale runs its own agent loop, so a message enters the next turn of the agent directly.

## Sources

- [Agent Relay](https://agentrelay.com/), [docs](https://agentrelay.com/docs), [nodes](https://agentrelay.com/docs/nodes), [harnesses](https://agentrelay.com/docs/harnesses), [architecture](https://agentrelay.com/docs/architecture), [messaging](https://agentrelay.com/docs/messaging)
- [GitHub: agentworkforce/relay](https://github.com/agentworkforce/relay) and its [self-hosting guide](https://github.com/agentworkforce/relay/blob/main/docs/self-hosting/README.md)
- [Agent Relay npm README](https://cdn.jsdelivr.net/npm/agent-relay@7.1.1/README.md)
- [hcom](https://pypi.org/project/hcom/)
- [Block's Buzz](https://github.com/block/buzz)

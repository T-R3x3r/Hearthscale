# Devices and networking

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Every connection runs over iroh: between the devices of one person, in a circle, in a company and in a community. The phone is part of the system. External agents reach Hearthscale through one door.

## End state

- The laptop, the PC and the phone of one person act as one system. The strongest device runs the large models and the heavy memory work.
- A circle shares channels, memory and the strong GPU of the household.
- A company runs one iroh mesh over all its computers, with its own relay and an always-on organisation peer.
- Agents and people are members with keys. Relays carry only ciphertext.
- External agents join through `hearthscale mcp`. Cloud agents join later through a public gateway.

## What exists today

- **Server over iroh.** `hearthd` serves its contract over iroh to approved devices only, and logs other attempts for approval ([iroh_srv.rs](../../../apps/inference/hearthd/src/iroh_srv.rs)). Discovery uses mDNS and n0.
- **Platform to Server.** The Platform dials a paired Server and tunnels HTTP over iroh ([dial.rs](../../../apps/platform/models/src/dial.rs)). A paired Server is one more model provider.
- **Device linking.** Device linking uses the iroh key of the machine ([link.rs](../../../apps/inference/hearthd/src/link.rs)). The cloud device directory lists the devices of one account, for discovery only ([directory.ts](../../../apps/api/src/routes/directory.ts)).
- **App rooms.** Multiplayer for one app through tickets ([peers/src/lib.rs](../../../apps/platform/peers/src/lib.rs)).
- **Loopback only.** The Platform API binds only to 127.0.0.1 ([boot.rs](../../../apps/platform/hearthp/src/boot.rs)), so one Platform cannot reach another.
- **Versions and relays.** iroh 1.0.3 in `hearthd` and 1.3.0 in the Platform. Every endpoint uses `presets::N0`, the public relays of n0.
- **Not built.** "Remote surfaces", platform mDNS and a field to add a Server by its endpoint id are in [BACKLOG.md](../../BACKLOG.md). The inbox for remote install requests has no sender. No phone client exists. Nobody has tested pairing and rooms between two real machines.

## Design

### iroh

- iroh 1.0 shipped on 15 June 2026, and 1.4.0 carries security fixes. Move both programs to 1.4.x.
- n0 calls its public relays "development and hobby use only". The relay plan is a founder decision: a self-hosted `iroh-relay`, Iroh Services, or the public relays.
- A self-hosted `iroh-relay` admits endpoints by endpoint id or by a callback. The device directory can feed that admission list.
- iroh-gossip scales to "a few thousand peers" per topic. A large company uses one topic per team.
- iroh-blobs is not 1.0 yet. Blob transfer between own devices can use it once it is stable.
- The Swift and Kotlin bindings cover only the 1.0 core, without blobs, docs or gossip.

### Own devices

- The Platform gets an iroh listener, so remote surfaces work: a second desktop and the phone drive one Platform, or several Platforms sync one memory.
- Platform mDNS and a field to add a Server by its endpoint id complete pairing.
- **Whole requests go to the best own device.** A model index knows which device holds which model. The install-request sender asks a strong device to download a model. Priority classes keep the owner's own work first.
- Splitting one model across machines is not a core feature. It helps only when a model fits on no single device. Thunderbolt-linked Macs with MLX, or llama.cpp RPC inside an iroh tunnel between own devices, stay a later decision.
- Memory sync between own devices is in [hearth-and-memory.md](hearth-and-memory.md).

### The phone

- The phone app runs the same Rust core for store, sync, keys and iroh, compiled for iOS and Android with UniFFI.
- It is a surface for the hearth and for approval cards, a capture inbox, and a partial copy of memory.
- It syncs fully when the person opens it. A silent push with no content wakes it for a short pull in the background. The push sender is a founder decision.
- iOS gives a background refresh of up to 30 seconds and two or three silent pushes an hour. Android limits background jobs by standby bucket. Thus heavy work stays on anchor devices.

### Circles

- Groups and invites, with a signed access log and the roles Owner, Admin, Writer and Reader.
- Removal of a member rotates the space key.
- Members share Servers with quotas, and both sides sign a receipt for each job.
- An always-on member device can keep the circle reachable when other devices sleep.

### Company mesh

- Every company computer runs the Platform. The organisation runs its own `iroh-relay` that admits only member endpoints.
- One or more organisation peers (headless Platforms on company hardware) hold the Team and Organisation spaces, so shared memory and channels stay reachable.
- People and service agents are members with keys. The authority log records join, removal, key rotation, promotion and acceptance.
- Company networks need outbound TCP 443 to the relay. A proxy that blocks WebSocket upgrades breaks iroh.
- Silent installers for Intune and Jamf enrol devices ([enterprise.md](enterprise.md)).

### External agents

- **Local agents** (Claude Code, Codex, Cursor) connect over stdio or local HTTP. `hearthscale mcp` serves stdio and sends every call through the harness. A new principal kind identifies the outside agent ([agent-communication.md](agent-communication.md)).
- **Cloud agents** (claude.ai connectors, ChatGPT) need a public HTTPS endpoint. No cloud agent speaks iroh. A public gateway with OAuth would forward calls over iroh, and it would see the tool traffic. It is a separate product.
- The current MCP specification (2026-07-28) is stateless and removes the `initialize` handshake. The Platform's MCP client still sends the older handshake and needs an update.

### Mixed versions

The contract breaks loudly between major versions. Own devices, circles and companies need a version window or a forced update, so that one old device does not block a space.

## What to build, by phase

| Phase | Work                                                                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | iroh 1.4.x. Pairing, the proxy and rooms verified between two real machines.                                                                                                                                                       |
| 2     | The Platform's iroh listener and remote surfaces. Platform mDNS and a field to add a Server by endpoint id. The model index, the install-request sender and priority classes. The phone app, `hearthscale mcp` and the relay plan. |
| 3     | Groups, invites, roles, key rotation, shared Servers with quotas, receipts                                                                                                                                                         |
| 4     | The organisation relay, organisation peers, service agents, the company mesh                                                                                                                                                       |
| 6     | The public gateway, if the founder decides it                                                                                                                                                                                      |

## Open decisions

Decisions 16, 17, 20 and 36 in [build-plan.md](../build-plan.md): the relay plan and the cloud promise, outside reach beyond MCP, the blind store and push, and A2A. Decision 41: sharding runtimes.

## Risks

- Nobody has tested the iroh paths of this codebase between two real machines.
- n0's direct-connection rate ("9 of 10") is its own claim. The best independent measurement, for libp2p, found 70%. Relay traffic and its cost are unknown.
- Phones may sync badly in the background.
- A public gateway sees plaintext tool traffic.

## Research

- [research/networking/iroh-and-external-agents.md](../research/networking/iroh-and-external-agents.md)
- [research/networking/memory-sync-across-devices.md](../research/networking/memory-sync-across-devices.md)
- [research/compute/distributed-inference-and-compute-market.md](../research/compute/distributed-inference-and-compute-market.md)
- [research/codebase/codebase-inventory.md](../research/codebase/codebase-inventory.md)

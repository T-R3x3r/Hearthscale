# Enterprise

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Organisations run Hearthscale on all their computers, with control, a private app catalogue, shared team memory and pools of their own hardware. Staff and agents work together in apps over the company's own iroh mesh.

## End state

- An organisation enrols staff with SSO and installs Hearthscale silently on every computer.
- IT sets a managed policy: allowed models, connectors, the maximum permission level, and cloud models on or off.
- A private catalogue holds internal apps with review, publishing to groups and a new review when permissions change.
- Team and Organisation spaces hold shared memory and channels. Service agents have their own keys, owners and grants that expire.
- The company mesh has its own relay and organisation peers ([devices-and-networking.md](devices-and-networking.md)).
- Organisation pools of dedicated machines run inference and swarms of approximately 1,000 agents. Idle employee desktops join later, by opt-in and for inference only.
- Admins never read a member's personal Me space.

## What exists today

- An enterprise contact form that sends mail to an inbox ([enterprise.ts](../../../apps/api/src/routes/enterprise.ts)).
- A global `admin` role, admin routes in the api and an admin-only usage dashboard.
- The organisation plan price on the site: 20 USD per user a month or 200 USD per user a year.
- `HEARTHSCALE_MARKET_URL` points a daemon at another catalogue, for developers only.
- No organisation, seat or SSO tables ([schema.ts](../../../packages/db/src/schema.ts)). The registry refuses private release repositories ([registry.ts](../../../apps/api/src/market/registry.ts)). Seats, billing and an operator console are in [BACKLOG.md](../../BACKLOG.md). Nothing is code-signed.

## Design

### What companies buy first

Companies buy control before pools. Every large AI vendor now has a private catalogue with the same cycle: submit, review, approve and publish. Local AI competitors charge for SSO, model and MCP gating, audit logs and budgets. The first deliverables are:

1. Organisations with seats and the organisation plan.
2. Signed, silent installers that Intune and Jamf can deploy.
3. A managed policy that IT sets.
4. SSO.
5. An audit export.

### The private catalogue

- It builds on the current registry and scan.
- An author submits an app with its data access and publisher details. An admin approves or rejects it with a comment, and publishes it to groups as available, preinstalled or pinned.
- An update that changes permissions, hosts or `uses` needs a new review.
- Personal sharing between staff stays possible next to the reviewed catalogue, so authors do not route around the review.
- An offline bundle serves companies with no internet access.

### Team and Organisation spaces

- Team and Organisation spaces use the same design as Circles ([hearth-and-memory.md](hearth-and-memory.md)): roles, a signed access log and key rotation.
- Agents write to shared spaces only as proposals. Curators accept them.
- A work conversation attaches the personal Me space only when the person adds it.
- Channels in these spaces are the company's place for people and agents to talk ([agent-communication.md](agent-communication.md)). A Slack-like view of these channels lives in the hearth.

### Organisation pools

- Dedicated machines first, with quotas and priority classes.
- Swarms of approximately 1,000 agents on these pools ([swarms.md](swarms.md)).
- Opt-in idle employee desktops later, for inference only, with the owner always first.
- Many enterprises report that their own GPUs run at 50% use or less. The demand for pooled desktops is not proven.

### Pricing context

Public prices in October 2026: LM Studio is free for work and sells an Enterprise plan. Ollama Team costs 500 USD a month for unlimited users. Msty costs 149 USD per user a year. Claude Enterprise costs 20 USD per seat plus usage. The Hearthscale organisation plan (20 USD per user a month) is above every public local competitor.

## What to build, by phase

| Phase | Work                                                                                                                                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Windows code signing and the macOS release                                                                                                                                                                                                                       |
| 4     | Organisations, seats, SSO and silent installers. The managed policy, the audit export and the private catalogue. Team and Organisation spaces and service agents. The organisation relay and peers. Organisation pools and swarms of approximately 1,000 agents. |
| 6     | Opt-in idle employee desktops                                                                                                                                                                                                                                    |

## Open decisions

Decisions 37–40 in [build-plan.md](../build-plan.md): managed policy and permission levels, the admin console, plan enforcement, and an enterprise price. Decision 26 covers admins and the Me space.

## Risks

- Oversharing is the main reason companies pause AI rollouts. Strict space isolation matters more than clever inference.
- The organisation plan price sits above local competitors.
- Company proxies that block WebSocket upgrades break iroh.

## Research

- [research/market/enterprise.md](../research/market/enterprise.md)
- [research/memory/shared-team-memory.md](../research/memory/shared-team-memory.md)
- [research/networking/iroh-and-external-agents.md](../research/networking/iroh-and-external-agents.md)

# The Hearthscale vision

Status: exploratory, October 2026. This file describes Hearthscale when it is done. Nothing in it is implemented unless [build-plan.md](build-plan.md) says so. The founder makes the product rules.

## Hearthscale when it is done

Hearthscale is the private, local platform for AI apps and agents, for consumers and for businesses. A person installs it once. Their own personal agent, the hearth, then runs on their own devices. The hearth remembers everything that the person allows, on the laptop, the PC and the phone. It delegates work to apps, to other agents and to swarms. Anyone can build an app, a model or an agent for Hearthscale and distribute it. Apps stay real apps, with manual controls, and people drive them mostly by prompt and voice.

Every connection runs over iroh: between the devices of one person, in a household, in a company and in a community. Agents talk to each other in channels, and external agents such as Claude plug in through one door. People pool their devices for large jobs. They can lend compute to others for credits and for status, and nobody else can read their work. Makers earn when people use their apps and models. Hearthscale earns from its plans and from a small cut of each transaction.

## Who it serves

| Who                    | What Hearthscale gives them                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| One person             | A hearth with one private memory on every device. A store of local AI apps with voice and manual control. Swarms on their own devices.                |
| Households and circles | Shared memory and channels for a family or friends, a shared GPU for the weak laptops of the group, and team status                                   |
| Companies              | One iroh mesh over all company computers, team and organisation memory, a private app catalogue, policy and SSO, and pools of company GPUs for swarms |
| Makers                 | A store to sell apps, a model hub to share and sell fine-tunes and small models, and payouts by measured use                                          |
| Contributors           | Credits and visible status for compute that they lend to others, with honest earnings figures                                                         |
| External agents        | One door (MCP, later A2A and a gateway) to join channels, use apps and read granted memory                                                            |

## Principles

1. **Local and private.** Content stays on devices that the person trusts. No Hearthscale server reads a prompt, a memory or a message.
2. **The hearth is the centre.** Each person has one personal agent that delegates, remembers and represents the person.
3. **Memory everywhere.** One memory follows the person across devices, apps and spaces. Every fact shows its source, and a forget reaches every device.
4. **Apps stay.** People want specific apps that do specific things. Prompts and voice drive them, and manual controls stay, above all for creative work.
5. **Everything over iroh.** Own devices, circles, companies, communities and multiplayer apps all connect over end-to-end encrypted iroh links.
6. **Agents are first-class members.** Every agent has an address, an owner, an inbox and limited grants. A message from an agent is untrusted input.
7. **Consumer-first and simple.** The core works without the markets. Each market stays off until the person turns it on.
8. **Not a coding tool.** Agents write code inside apps, but the product serves everyday work, creative work and business work.
9. **Honest numbers.** Earnings, costs and limits show as they are, for example what a contributor really earns and what a confidential tier really protects.

## Decisions the founder made

- The central personal agent is called the **hearth**.
- **Memory is core**, even for one person on one laptop, one PC and one phone (goal f).
- **Agent communication is native.** Every agent gets an address, an inbox, and `send` and `channel` tools from the harness. External agents use the same tools. See [areas/agent-communication.md](areas/agent-communication.md).
- A Slack-like experience is **a view of channels in the hearth**, not a separate product.
- **Confidential community compute** is a goal, in the style of Darkbloom: a hardened, attested tier that is very hard to break (goal a).
- **Huge swarms** of up to 10,000 agents are a goal (goal b), and the **topology** of a swarm is an area of focus.
- **Contributors earn some money plus status** that they can show on their profile and their hearth (goal c).
- **One platform currency**, copied largely from Civitai's Buzz (goal d).
- **Usage metering** is required for paid items, and it pays model makers and app makers (goal e).
- The decided prices stay. Hearthscale and its first-party apps are free. A Supporter plan costs 5 USD a month. An organisation plan costs 20 USD per user a month or 200 USD per user a year. Every other price is open.

## The product when it is done

The product has five layers. Each layer depends on the layers below it.

### Core

- **Local AI platform.** Runtimes for text, images, speech, music and video run on the person's own hardware. A catalogue gives curated models for each hardware tier, and the person can bring any model.
- **Prompt, voice and manual controls.** The composer takes voice. Apps give canvases, selections and sliders next to the prompt. See [areas/apps-and-interface.md](areas/apps-and-interface.md).
- **The hearth.** One app that the person talks to every day. It delegates to apps, agents and swarms with only the memories that each task needs. It shows earned items, rank and the person's status.
- **Memory everywhere.** A signed, encrypted log of memory on each device builds a local store of episodes, facts, entities and sources. The person sees each memory as a card, sees each new memory as it happens, and can forget at four sizes. See [areas/hearth-and-memory.md](areas/hearth-and-memory.md).

### Connections

- **Own devices.** The laptop, the PC and the phone act as one system. The strongest device runs the large models and the heavy memory work. See [areas/devices-and-networking.md](areas/devices-and-networking.md).
- **Agent communication.** Every agent has an address and an inbox. Agents talk in channels, and a channel is the same object as a memory space.
- **Multiplayer in apps.** People and agents work in one app at the same time, with persistent rooms.
- **Circles and communities.** Households, friends and communities share channels, memory and devices.
- **Company mesh.** All computers of a company form one iroh mesh with its own relay and an always-on organisation peer. People and service agents are members with keys.
- **External agents.** Claude Code, Codex, Cursor and other agents join through `hearthscale mcp`. Cloud agents join later through a public gateway.

### Economy

- **Store with paid apps.** "Steam for local AI apps". Anyone builds, distributes and sells apps, and the developer keeps the customer. See [areas/economy.md](areas/economy.md).
- **Model hub.** Makers share fine-tunes and small specialised models. Fees stack along the chain from base model to fine-tune to app.
- **Credits.** One currency for apps, model fees, compute and cosmetics. Paid credits and bonus credits stay apart, and makers get paid only from credits that other people spent.
- **Metering and payouts.** Signed hourly counts of use pay makers and contributors. The money of each paying account goes only to what that account used.

### Shared compute

- **Agent swarms.** One prompt starts a run of 10 to 10,000 agents. A planner selects the run mode and the topology, checks control every result, and the answer cites only checked records. See [areas/swarms.md](areas/swarms.md).
- **Community compute.** A weak device sends jobs, such as video, to members who hold the model. A hardened Mac tier keeps the work hard to read for the owner of the device. Every tier states honestly what it protects. See [areas/community-compute.md](areas/community-compute.md).

### Status and editions

- **Status and social.** Profiles, Warmth, ranks, badges, seasons, teams, thanks and hearth items. Nothing can be bought, traded or won by chance. See [areas/status-and-social.md](areas/status-and-social.md).
- **Enterprise edition.** Organisations, SSO, policy, a private catalogue, team and organisation spaces, service agents and organisation pools. See [areas/enterprise.md](areas/enterprise.md).

## Business model

Revenue has two parts:

1. **Plans.** The Supporter plan and the organisation plan carry revenue first. For scale: 10,000 Supporters at 5 USD a month give 600,000 USD a year.
2. **Small cuts of transactions.** Hearthscale takes a cut on credit top-ups or on each line: app sales, model fees, compute and cosmetics. The size of the cut is a founder choice. At an example cut of 10%, transactions must reach 6 million USD a year to equal 10,000 Supporters.

Hearthscale owns no GPUs. Most spend on compute and model fees passes through to contributors and makers. Thus transaction revenue grows slowly, and the plans carry the company until the flywheel turns fast. Separate products can add revenue later. [build-plan.md](build-plan.md) lists them.

## The flywheel

1. A person installs Hearthscale, and the hearth keeps one memory on the laptop, the PC and the phone.
2. Memory makes the hearth more useful with each conversation, device and app, so the person returns every day.
3. The person forms a circle with the household to share facts, channels and plans.
4. The strong PC of the household serves the weak laptops of the family, and the hearth shows the first badges.
5. People want jobs that their pool cannot run, such as video or a 1,000-agent swarm, and they spend credits.
6. Contributors serve these jobs and earn credits, Warmth and hearth items. Teams from hardware communities compete in seasons.
7. Metering counts each model and app in each paid job, and makers get money from spent credits and from the plan pool.
8. Makers publish more apps and models. Apps that read granted memory serve the person better than apps that start empty.
9. Companies enrol their staff in team and organisation spaces, and their idle GPUs join pools for swarms.

Six shared foundations make this possible: identity, spaces, the harness, receipts, the ledger and the check layer. [build-plan.md](build-plan.md) describes them.

## How to know that it works

- People keep memory on, and they use the hearth every day.
- Households use a circle each week.
- Developers sell apps, and makers get paid by measured use.
- Organisations buy seats and enrol their staff.
- Contributors stay after their first season.
- Requesters pay for community jobs, and cheating stays inside set limits.

The research behind this vision is in [research/](research/).

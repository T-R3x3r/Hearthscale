# Community compute

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Members run jobs for other members for credits and status. A weak device sends a job, such as a video, to a member who holds the model. The owner of the providing device cannot read the work, or at least finds it very hard to read (goal a).

## End state

- A person with a weak PC uses any app that needs a strong model. Jobs go to members who hold that model, with a clear label and consent for each send.
- A hardened Mac tier proves through Apple attestation that it runs unmodified Hearthscale software with its security on.
- A matcher reads only metadata. No Hearthscale server reads a prompt, and no provider knows who sent a job.
- Each tier states honestly what it protects.
- Contributors earn credits, Warmth and hearth items ([status-and-social.md](status-and-social.md)), and they see honest earnings figures.

## What exists today

- A paired Server is one more model provider for the Platform ([dial.rs](../../../apps/platform/models/src/dial.rs)). This works only between devices of one account.
- The documentation states: "Its prompts reach the Server" ([sharing/index.md](../../../apps/landing/docs/server/sharing/index.md)).
- `hearthd` has an inbox for remote install requests, but nothing sends to it ([BACKLOG.md](../../BACKLOG.md)).
- llama.cpp runs as a child process on a loopback port ([load.rs](../../../apps/inference/hearthd/src/load.rs)).
- No routing between people, receipts, checks, reputation, relay hop, hardened engine or attestation exists.

## Design

### Routing

- **Whole jobs, not split models.** A job goes to one device that already holds the model. A download of the weights is the real cold start.
- **Media jobs first.** Video and image jobs leave a margin. An RTX 4090 makes a 5-second 720p Wan 2.2 clip in approximately 9 minutes. Hosted Wan video costs approximately 0.10 USD per second of output. Text jobs come later.
- **Sources in a fixed order:** own devices, then the circle or organisation pool, then community compute. A request never moves from local to community without consent.
- **The matcher reads metadata only:** model, size, deadline and price. The requester then sends the encrypted job directly to the attested key of the provider.
- **A relay hop** with a new endpoint key for each job hides the requester from the provider.
- **Receipts** signed by both sides bill the job, so billing needs no plaintext.
- Only the inference request leaves the requester. Tools, files, credentials and memory never travel.

### Protection layers

| Layer                            | What it does                                                                                                                       | Casual owner   | Skilled hobbyist                                       | Professional attacker                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------ | -------------------------------------------------------- |
| L0. Own devices                  | Work stays on the paired devices of the person or the organisation, over iroh                                                      | Not applicable | Not applicable                                         | Not applicable                                           |
| L1. Hardened process (Mac first) | The engine runs inside one signed process. No debugger attach, no core dumps, refusal without SIP, buffers cleared after each job. | Very hard      | Hard, but possible                                     | Breaks it (RDMA over Thunderbolt 5, or a kernel exploit) |
| L2. App Attest                   | Before each job, the provider proves an approved binary with SIP and Full Security. A new challenge follows at a fixed interval.   | Very hard      | Very hard to forge, but it does not stop a break of L1 | The proof holds, but L1 falls                            |
| L3. Unlinkability                | Inference only, no identifiers, a relay hop, random providers, tasks split over providers                                          | Strong         | Strong                                                 | Each provider still reads its own slice                  |
| L4. Integrity and revocation     | Spot checks, honeypot jobs, held earnings, removal after a failed check                                                            | Raises cost    | Limits damage                                          | Reads slices until detection                             |
| Windows and Linux tier           | TPM or Pluton boot attestation, plus L3 and L4                                                                                     | Hard           | Possible                                               | Easy compared to Mac                                     |

### The promise for each tier

| Where the work runs                            | Promise                                                                                                                                                       | Strength                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Own devices or organisation devices            | Only your machines run the work, and Hearthscale never sees it                                                                                                | Strong                             |
| Community Macs with L1–L4                      | The Mac proves through Apple that it runs unmodified Hearthscale software. The owner has no ordinary way to read the work, and no provider knows who sent it. | Very hard to break, not impossible |
| Community Windows and Linux devices            | Checks protect the integrity of the work and hide your identity, but the provider can read the work                                                           | For public data only               |
| Attested data-centre GPUs (a separate product) | Hardware isolation keeps the work from the operator                                                                                                           | Strong, except physical attacks    |

Work that the person marks as confidential goes only to own devices, organisation devices, the Mac tier or attested data-centre capacity. Swarm units carry the same label.

### The Darkbloom approach

Darkbloom (Eigen Labs) runs inference on 1,120 community Macs in 33 countries (October 2026). It uses no TEE and no end-to-end encryption: its coordinator decrypts each request to route it. The provider runs MLX inside one hardened Swift process with PT_DENY_ATTACH, Hardened Runtime and a SIP check. Apple attestation proves the binary and the security state, with a new challenge every 5 minutes. Its own threat model lists open holes: GPU buffers are not cleared, the weight check does not stop a job when it fails, and RDMA over Thunderbolt 5 bypasses the process protections. Hearthscale copies the hardening and the attestation, and removes the coordinator that reads plaintext.

### The check layer

- **Text:** LOGIC or TOPLOC spot checks. LOGIC re-scores approximately 10 positions in approximately 1 second per 10,000 tokens.
- **Media:** No cheap check exists. Honeypot jobs with known results, duplicate jobs and reputation do the work.
- **Credit:** The network computes credit from the job and never accepts a claim from the node. Earnings stay held until the account is trusted. A failed check costs held credits and reputation.
- **Limits:** New accounts run a few devices at most, with limits per IP address.

### Earnings

Money from compute is pocket money. An RTX 5090 earned approximately 0.32 USD an hour on Salad while a job ran, and an RTX 3060 approximately 0.04 USD. Status does most of the work of keeping contributors. An earnings monitor shows the demand for each device class and what a typical contributor earns.

## What to build, by phase

| Phase | Work                                                                                                                                                                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2     | Whole requests to the best own device, the model index, the install-request sender, priority classes                                                                                                                                                                                                                                              |
| 3     | Circles share Servers with quotas. Two-party receipts.                                                                                                                                                                                                                                                                                            |
| 5     | Media jobs, then text jobs. The metadata-only matcher, the relay hop and new keys per job. The hardened engine (llama.cpp or MLX as a library). App Attest after a signed test build passes on macOS 27. The Windows and Linux tier with labels. Spot checks, honeypots, reputation, revocation, held earnings, payouts and the earnings monitor. |
| 6     | Attested data-centre capacity and an inference API for outside developers, if the founder decides them                                                                                                                                                                                                                                            |

## Open decisions

Decisions 7, 8 and 14 in [build-plan.md](../build-plan.md): the confidential tiers, private-weight models, and outside demand.

## Risks

- Demand may stay small. Seven crypto-native inference networks together handle approximately 1% of the volume of OpenRouter.
- App Attest may fail for a Developer-ID app outside Eigen Labs. One unconfirmed forum report says that it fails.
- A kernel exploit defeats the hardened tier. Fast revocation and honest labels limit the damage.
- No cheap check exists for image and video output.
- Darkbloom already pays Mac owners with no platform fee. Hearthscale competes with apps, the hearth and status.

## Research

- [research/compute/darkbloom-and-device-hardening.md](../research/compute/darkbloom-and-device-hardening.md)
- [research/compute/confidential-compute.md](../research/compute/confidential-compute.md)
- [research/compute/distributed-inference-and-compute-market.md](../research/compute/distributed-inference-and-compute-market.md)
- [research/compute/compute-sharing-incentives.md](../research/compute/compute-sharing-incentives.md)

# Status and social

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Profiles, achievements, collectibles and awards give people something to show, as Steam does. Lent compute earns money and status (goal c). Scarcity exists only to show off. Status brings people back and brings new people in.

## End state

- The hearth shows the person's rank as a flame, their earned items and their badges every day.
- A private profile collects stats that the Platform computes locally. The person publishes a profile card item by item.
- Contributors earn Warmth, ranks, medals and items for verified work, and they compete in teams and seasons.
- A recap image lets people share their status.
- Nothing can be bought, sold, traded or won by chance, except items in an optional cosmetics shop that stays apart from earned items.

## What exists today

- Token counts per conversation (`SpentTokens`) and per model per hour (`model_usage` telemetry, [telemetry.ts](../../../packages/contract/src/telemetry.ts)).
- Weekly performance reports give measured speeds per model and device ([api README](../../../apps/api/README.md)).
- Accounts hold a name and a role. No profile, score, badge, team, item or stats page exists.
- Every interface icon comes from Remix Icon ([shell-icons.tsx](../../../packages/ui/src/shell-icons.tsx)). There is no class of illustrated assets.

## Design

### Three ledgers

| Ledger       | How a person gets it                                            | What it does                                   | Rules                                                         |
| ------------ | --------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------- |
| Credits      | Verified work that a requester accepted                         | Pays for jobs, swarm runs, apps and model fees | A known value from the first day                              |
| Warmth       | Verified work, weighted by model size, plus a small uptime tick | Sets the rank and the flame of the hearth      | Nobody spends it. It stays held until the account is trusted. |
| Hearth items | Achievements, ranks, seasons and team results                   | Show on the hearth and the profile             | Never sold, never random, never transferable                  |

### Stats

Stats are computed locally by the Platform and never mixed with telemetry:

- tokens run locally, hours of local inference and models run;
- people helped, jobs served and reliability;
- a hardware showcase with the speed from the weekly performance reports, so the number is hard to fake.

Compute shared counts only what the receiving side confirms with a receipt. Work between devices of one account or one household gives stats, not credits.

### Ranks and awards

- **Ranks:** named ranks on a log scale of Warmth. Each rank changes the flame of the hearth.
- **Medals:** monthly medals for the top 1%, 5% and 25% of the last 30 days. Newcomers can win them, and veterans must stay active.
- **Badges:** milestones for 1,000 to 10 million jobs or tokens served, in five levels. Tenure badges for 14 days to 5 years of lent compute.
- **Reliability status:** "Steady Hearth" (the name is an example) gives first claim on jobs, as Salad's "Star Chef" does.
- **Thanks:** a requester can send a thank-you that appears on the card of the contributor. Each month, the people helped choose a "Hearth of the Month".

### Teams, seasons and events

- Teams of a household, friends, a company or a community get a page, a banner and team stats.
- Two-week seasons follow the BOINC Pentathlon: most verified work in 14 days, most in 24 hours, most members active, most new people served and best reliability.
- Cause events, such as a community fine-tune or an open dataset, have a public progress bar and an event item for every contributor.
- Records and firsts count as status: the first hearth to serve a new model, or the largest model served on consumer hardware.

### Hearth items (examples)

- Rank flames.
- A lantern for the first million tokens served.
- Bellows for a cause event.
- An anvil for a hardware record.
- A kettle for "people helped" milestones.
- A guest book that fills with thanks.
- Team banners and season trophies.
- A "Founding Hearth" item for the first cohort.

### Recaps

A weekly, seasonal or yearly recap image, written by the person's own local model, lets people share their status. Recaps draw on stats and never on memory, unless the person adds a memory.

### Privacy

Profiles are private by default. The person publishes a signed profile card item by item. Teams are opt-in.

### What the design avoids

No points that promise a later token. No referral cascades over several levels. No leaderboard of lifetime totals only. No status that shows only on a website. No sale or trade of earned items. No pay for uptime alone.

## What to build, by phase

| Phase | Work                                                                                                            |
| ----- | --------------------------------------------------------------------------------------------------------------- |
| 1     | A local stats page                                                                                              |
| 3     | First badges, thanks and team pages, without credits. The item inventory in the hearth.                         |
| 5     | Warmth, ranks, medals, reliability status, seasons, cause events, recap images and the full set of hearth items |

## Open decisions

Decisions 12 and 13 in [build-plan.md](../build-plan.md): status visibility, and earned items only or also a cosmetics shop, with the art direction.

## Risks

- Most users ignore badges. Status works only where people see it every day, so it lives on the hearth.
- Non-technical people may not want public status. Private by default limits this risk.
- Value attracts cheating. The cheating rules exist before credits exist.

## Research

- [research/market/social-and-gamification.md](../research/market/social-and-gamification.md)
- [research/compute/compute-sharing-incentives.md](../research/compute/compute-sharing-incentives.md)

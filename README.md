# Hearthscale

**One click to bring your local AI online.**

## What it is

Hearthscale takes the AI model already running on your own machine — on your
laptop, workstation, or the GPU box in the corner — and gives it a secure,
reachable endpoint. One command, and that local model works from your phone, your
teammates' machines, and any app that speaks the OpenAI API. No port forwarding,
no firewall changes, no VPN.

It's for the people and companies keeping inference **local** — for privacy,
regulation, or proprietary data — who then need it available beyond the one box
it's running on.

> The name and the brand are locked, and **the site is live at
> [hearthscale.com](https://hearthscale.com)** — a static site auto-deploying to AWS
> Lightsail behind a Cloudflare tunnel (see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)).
> The **product** — the local-AI client and broker — and pricing are still open
> (see [`AGENTS.md`](AGENTS.md)); don't treat the mockup copy as a decision.

---

## Roadmap

The state of the company, at a glance. This is the main thing to keep current.

### Done

- [x] **Company name** — Hearthscale (rationale in [`docs/NAMING.md`](docs/NAMING.md))
- [x] **Domain** — `hearthscale.com` bought and owned
- [x] **Brand & design guidelines** — mark, Molten Gold palette, Space Grotesk +
      JetBrains Mono, industrial art direction ([`docs/BRAND.md`](docs/BRAND.md))
- [x] **Brand assets** — logo, wordmark, favicon + full app-icon set ([`web/brand/`](web/brand/))
- [x] **Landing-page mockup** — ([`web/index.html`](web/index.html))
- [x] **Website live** — [hearthscale.com](https://hearthscale.com) is up: an
      on-brand static site (pnpm monorepo, Vite/React + Express, full favicon set)
      deployed to AWS Lightsail behind a Cloudflare tunnel, auto-deploying on push
      to `main` ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ·
      [`docs/DEPLOY.md`](docs/DEPLOY.md))
- [x] **MVP hosting** — the whole product runs on that **same Lightsail service**
      as the marketing site: broker at `broker.hearthscale.com` as a second
      container behind the existing Caddy + tunnel, Postgres on PlanetScale
      (decided 2026-07-25 — [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §7).
      Note the trade: a Lightsail deploy replaces the whole service, so shipping
      the site disconnects every paired device.
- [x] **Product stack** — the product UI folds into the existing Vite + React SPA
      (no Next.js), auth is **Better Auth with Google only**, and `mvp/` merges
      into the root pnpm workspace (decided 2026-07-25 —
      [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §2, §7)

### Next

- [ ] **Proof of concept** — the working demo for the YC application
      (plans in [`mvp/docs/`](mvp/docs/00-overview.md)):
  - [x] **Wire protocol** — the contract between client, broker and web app
        ([`mvp/docs/protocol.md`](mvp/docs/protocol.md))
  - [x] **Broker** — WebSocket relay, device pairing and presence, plus a
        `fake-device` harness that stands in for the real client so the web app
        can be built now ([`mvp/apps/broker`](mvp/apps/broker)). Not yet durable:
        it needs the Postgres schema that comes with the web app.
  - [ ] **Merge `mvp/` into the root workspace** — one lockfile, one CI job, one
        Dockerfile; do this before the web app so it isn't built in the wrong place
  - [ ] Server with login + basic chat UI — the product UI folds into the existing
        `apps/web` SPA, auth + CRUD in `apps/api`, Google-only sign-in
        ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §7)
  - [ ] Installer for Windows and/or macOS
- [ ] **Polish the website** — real marketing copy (the mockup text is placeholder),
      self-hosted fonts, and the `www` redirect
- [ ] **Decide pricing** — the numbers on the mockup are placeholders
- [ ] **Talk to customers** — line up design partners / early users
- [ ] **Write the YC application** — the written answers
- [ ] **Film the YC video** — the founder video
- [ ] **Submit the YC application**

---

## Repo layout

```
README.md                  You are here — roadmap + what this is.
AGENTS.md                  How to work here (for people and coding agents).
apps/
  web/                     Vite + React SPA — the site (dashboard later).
  api/                     Express — serves the SPA + /api.
packages/ · client/        Reserved for the product (protocol, broker, desktop client).
infra/caddy/               Public router container.
docs/
  ARCHITECTURE.md          How the site + web app are built. CANON.
  DEPLOY.md                How it ships — Lightsail + Cloudflare tunnel.
  BRAND.md                 Design guidelines — mark, colour, type. CANON.
  NAMING.md                Why "Hearthscale", domain evidence, alternates.
web/                       Brand assets + the original marketing mockup (BRAND.md source).
```

## Status

Brand and name locked; the website is **live at
[hearthscale.com](https://hearthscale.com)** and auto-deploys on push to `main`.
Next up is the proof-of-concept product. Work the roadmap top to bottom.

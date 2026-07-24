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

> The name and the brand are locked. The product itself isn't built yet — the
> checklist below is the plan. Product scope, architecture, and pricing are still
> open (see [`AGENTS.md`](AGENTS.md)); don't treat the mockup as a decision.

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

### Next

- [ ] **Proof of concept** — the working demo for the YC application:
  - [ ] Installer for Windows and/or macOS
  - [ ] Server with login
  - [ ] Basic chat UI
- [ ] **Host the website** — turn the mockup into the live, hosted site (self-hosted fonts, real copy, working links)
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

Brand and name locked; the website + web app foundation is built (static site, on
the deploy pipeline — see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)). Work the
roadmap top to bottom.

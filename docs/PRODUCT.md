# Product decisions

Decided 2026-07-23. This is the canon for product scope and MVP architecture;
implementation detail lives in [`docs/mvp/`](mvp/). When something here
changes, update this file first, then `README.md`'s decided/open lists.

## Thesis

**The MVP is the one-click, zero-knowledge solution.** The client installs and
manages its own inference engine (bundled llama.cpp) — it does **not** require or
assume an existing Ollama / LM Studio / vLLM setup. Detecting and tunneling
existing runtimes (the developer story the mockup hints at) is roadmap, not MVP.

"One click to bring your local AI online" stands as the tagline: install the
client, sign in, and the models on your hardware are usable from any browser.

**The goal is agent-level AI on your own hardware — chat is only the MVP's
surface, not the product's ceiling.** Marketing speaks to the vision (assistants
and agents doing real work), not to the proof-of-concept's feature list.

## Positioning vs. MVP

The marketing site describes the **target product**, and MVP shortcuts are
internal, not messaging:

- **Privacy promise (public): nothing is stored** — inference on the user's
  hardware, pass-through relay, and any sync end-to-end encrypted. For companies
  this is non-negotiable. The MVP's server-side encrypted-at-rest chat history is
  a proof-of-concept compromise only; it must never be marketed as the design,
  and E2EE (or client-side history) is required before broad launch.
- Roles and access control plus shared billing belong to the coming Enterprise
  plan, not MVP scope.

## Surfaces

- **Chat is web-UI-only for the MVP** — a ChatGPT-style app at
  **`app.hearthscale.com`**. No public API surface at launch. The web surface is
  **remote inference only**: it may chat with a paired model and may gain web
  search, voice and image-generation capabilities, but it cannot read, change
  or execute anything on the computer providing the model.
- **Agent capabilities belong in the installed local desktop app** on the
  computer where actions happen. That app may use a model on the same computer
  or a stronger model on a paired Hearthscale device; files, tools, permissions,
  MCP credentials and execution stay on the acting computer. Remote control of
  a compute device is deferred and, if built, requires a separate session
  explicitly activated on that device
  ([`docs/mvp/07-local-agent-rework.md`](mvp/07-local-agent-rework.md)).
- **OpenAI-compatible endpoint is committed post-MVP**: a single host,
  **`api.hearthscale.com/v1`**, with per-device API keys that route through the
  existing broker/relay to the right device. It is part of the coming Pro plan
  and is intended for agentic models. (Per-device subdomains as illustrated in
  `NAMING.md` — `simon-desktop.hearthscale.com/v1` — are set aside: wildcard
  DNS/TLS and edge routing aren't worth it yet.)
- **Marketing site stays at the root domain** (`hearthscale.com`), built from the
  `web/` mockup per the roadmap. It is a separate deliverable from the product
  app; the two are not one codebase.

## Client

- **GUI tray app, named "Hearthscale"** (`client/app` + Rust
  `client/core`, llama.cpp `llama-server` sidecar). Wizard onboarding for the
  zero-knowledge audience; the local agent interface grows here rather than in
  the remote web app. Electron is allowed for that interface, but Electron
  versus extending the existing Tauri shell is still open.
- **macOS and Windows ship from the same client.** Linux and Docker/headless are
  roadmap.
- The **`hearth` CLI** from `NAMING.md` is roadmap (it serves the dev/server
  story, not the MVP audience).

## Stack (MVP)

| Area         | Decision                                                                                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Broker       | Node + TypeScript, single instance, WebSocket relay                                                                                                                                                                             |
| Auth         | Better Auth, self-hosted; **Google only** for the MVP (decided 2026-07-25)                                                                                                                                                      |
| Chat history | Server-side Postgres, encrypted at rest; E2EE roadmap                                                                                                                                                                           |
| Transport    | Relay-only through the broker; P2P/WebRTC roadmap                                                                                                                                                                               |
| Web app      | **Vite + React SPA**, folded into the app that serves the marketing site, styled per [`BRAND.md`](BRAND.md) (no default component-kit look). _Was Next.js; superseded 2026-07-25 — see [`ARCHITECTURE.md`](ARCHITECTURE.md) §7_ |

## Pricing

The plan boundaries are decided:

- **Personal — free:** one account, up to three devices, and web chat in any
  browser.
- **Pro — coming soon:** one account, unlimited devices, web chat, and an
  OpenAI-compatible endpoint for agentic models.
- **Enterprise — coming soon, priced per seat:** everything in Pro, roles and
  access control, and shared billing.

The Pro price and Enterprise per-seat rate remain open. Numbers from earlier
mockups are placeholders, not product decisions.

## Still open

Pro pricing and the Enterprise per-seat rate, trademark check
(Hearthstone/Blizzard, see `NAMING.md`), hosting/infra vendor choices, legal,
the local agent shell implementation (Electron versus Tauri), the web-search
provider/privacy model, and the detailed design of any future remote-control
session.

# Plan: Web App (`apps/web`)

## Context

The web app *is* the product surface: a ChatGPT-quality chat UI at **app.hearthscale.com** that talks to the user's own devices, plus signup, device management, pairing, and the client download page. The marketing site is a separate deliverable at the root domain (built from the parent repo's `web/` mockup) — this app carries no landing/marketing pages. Developed entirely against the `fake-device` harness so it reaches demo quality before the macOS client exists. Depends on [`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs ([broker plan](02-broker.md)).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind + shadcn/ui, **themed to [`BRAND.md`](../../docs/BRAND.md)**: Space Grotesk + JetBrains Mono (never Inter/system sans), flat/industrial, square corners (radius ≤2px), hard 1px hairlines instead of card shadows, Molten Gold `#ff9d2e` as the sole accent (solid fills only — no gradients or glows). The shadcn default look is explicitly the "before"; theme it away from day one.
- Drizzle + Postgres — owns the schema and migrations for the whole system (users, sessions, devices, chats, messages)
- Better Auth: email/password + Google OAuth, self-hosted
- Streaming: browser ↔ broker WSS (per protocol); CRUD via Next.js API routes
- Deploy: Vercel, same Postgres as the broker

## Milestones

### 1. Foundation
Scaffold, Drizzle schema + migrations, Better Auth wiring, signup/login pages, brand theme setup (fonts, tokens, hairline surfaces per `BRAND.md`). No landing page — that's the marketing site's job.

### 2. Device dashboard
- `/devices`: device list with live online/offline status (poll a REST endpoint backed by the presence tables), hardware summary, installed models, rename/remove
- `/pair`: enter the device code shown by the client → confirm via broker API → device appears in list

### 3. Chat UI (the demo centerpiece)
- ChatGPT-style layout: sidebar with conversation list, main streaming pane
- Streaming markdown rendering, stop-generation button
- Model + device selector (only online devices selectable)
- Graceful empty/error states — especially "all your devices are offline" with a pointer to setup
- WSS connection management: reconnect, resume UI state

### 4. Persistence & polish
- Persist messages as they stream; resume, rename, delete conversations
- Mobile-responsive pass — **the phone demo must feel native-quality**, this is the money shot of the YC video
- Download page serving the signed DMG (static link for MVP)

### 5. Deploy
Vercel project, env wiring to Postgres + broker URL, deployed at `app.hearthscale.com`.

## Verification

- Playwright e2e against docker-compose (Postgres + broker) + fake-device: signup → pair → send chat → streamed tokens render → reload → history persists.
- Manual mobile pass on a real phone (Safari iOS at minimum) for the chat and pairing flows.

## Exit criterion

The full product loop — signup, pair, chat with streaming, history — works against `fake-device`, on desktop and phone, deployed at app.hearthscale.com, and looks like Hearthscale (brand canon), not like a component-kit default.

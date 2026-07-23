# Plan: Web App (`apps/web`)

## Context

The web app *is* the product surface: a ChatGPT-quality chat UI at hearthscale.com that talks to the user's own devices, plus signup, device management, pairing, and the client download page. Developed entirely against the `fake-device` harness so it reaches demo quality before the macOS client exists. Depends on [`packages/protocol`](01-protocol.md) and the broker's pairing/presence APIs ([broker plan](02-broker.md)).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind + shadcn/ui
- Drizzle + Postgres — owns the schema and migrations for the whole system (users, sessions, devices, chats, messages)
- Better Auth: email/password + Google OAuth, self-hosted
- Streaming: browser ↔ broker WSS (per protocol); CRUD via Next.js API routes
- Deploy: Vercel, same Postgres as the broker

## Milestones

### 1. Foundation
Scaffold, Drizzle schema + migrations, Better Auth wiring, signup/login pages, minimal landing page (one-liner + download button).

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
Vercel project, env wiring to Postgres + broker URL, custom domain.

## Verification

- Playwright e2e against docker-compose (Postgres + broker) + fake-device: signup → pair → send chat → streamed tokens render → reload → history persists.
- Manual mobile pass on a real phone (Safari iOS at minimum) for the chat and pairing flows.

## Exit criterion

The full product loop — signup, pair, chat with streaming, history — works against `fake-device`, on desktop and phone, deployed at hearthscale.com.

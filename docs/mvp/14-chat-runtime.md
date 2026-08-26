# The chat runtime

Status: **direction decided 2026-08-25; nothing here is built.** This document
fixes the library choice for the chat surfaces so the webapp rewiring
([`10-inference-plane.md`](10-inference-plane.md)) and the unified client
([`12-installer.md`](12-installer.md)) build toward one shared chat layer
rather than growing two.

## Decision

**The chat surfaces are built on [assistant-ui](https://github.com/assistant-ui/assistant-ui)
(`@assistant-ui/react`), used headless.** We take the runtime layer and the
unstyled primitives; every visible pixel stays ours, rendered from
`packages/ui` like every other surface. The chat is not the place to
hand-roll a streaming state machine again — scroll pinning, streaming
re-renders, edit/regenerate wiring and composer state are commodity problems
the library solves, and the tools are where the product is differentiated,
not the transcript plumbing.

1. **`ExternalStoreRuntime`, not any protocol adapter.** The harness owns the
   conversation state (session store on the device, parts upserted by
   `partId`), and the browser or desktop window is a projection of it — which
   is exactly the runtime shape assistant-ui recommends for a backend with
   its own session store and its own streaming protocol. One small adapter
   module applies the session event stream to a message list: chunk appends
   text, part upserts by id, ask raises pending state, done/error settles.
   The library's protocol adapters are all wrong for us: `react-opencode`
   binds to the real OpenCode server's HTTP API and cannot be pointed
   elsewhere (it is, however, the worked example of this exact pattern —
   itself an `ExternalStoreRuntime` + `RemoteThreadList` projection of a
   session/event API — and worth reading, not depending on); `react-ai-sdk`
   assumes the Vercel data-stream protocol over HTTP fetch, which we do not
   speak.
2. **One chat layer in `packages/ui`, two transports behind it.** Per
   [`09-repo-structure.md`](09-repo-structure.md) decision 5, `packages/ui`
   is the sole source of UI components — so the assistant-ui-wrapped chat
   components and the store adapter are built there once, and the desktop
   app and the webapp both consume them. Only the transport differs: the
   desktop talks to its local harness; the browser speaks the session API
   inside iroh streams (10). The primitives are Radix-style and unstyled
   (`asChild` merges their behavior onto our own elements), so nothing about
   this dilutes the design system.
3. **What the library owns and what stays ours.** The runtime owns transcript
   state, streaming updates, composer/edit state, branch and regenerate
   logic, scroll behavior and accessibility wiring. Ours: all visuals, the
   part-to-view derivation (`agent-view.ts` survives essentially unchanged),
   and the ask/consent, plan, search and result cards — registered as custom
   part renderers and tool UIs, styled from `packages/ui`.
4. **Never assistant-cloud.** Conversations never touch our servers (10);
   the thread list comes from the device's session store over the session
   API, not from the library's hosted persistence. Only the open-source
   runtime is used.
5. **The web grant stays chat-scoped.** The library's capabilities are
   opt-in callbacks, so the web build simply does not wire the ask-answering
   path — the chat-scoped web grant from 10 decision 2 is enforced by the
   grant, and the UI honestly reflects it by never rendering an answerable
   card.
6. **Mobile is not constrained.** assistant-ui is a per-surface rendering
   layer that puts nothing on the wire; the cross-surface contract remains
   the harness session API. A native Swift phone app renders the same events
   with no knowledge of it. If the React Native fallback wins instead
   (`apps/mobile/README.md`), `@assistant-ui/react-native` exists and is
   maintained, but at 0.1.x it is a bonus, not a plan.

## Status

Implemented in the desktop shell 2026-08-26 (`apps/desktop`'s chat view
runs on `useExternalStoreRuntime` with the session-event adapter; the
webapp still awaits its iroh rewiring and will consume the same layer
when that lands).

## What it replaces

The webapp's hand-rolled chat machinery: the `ActiveGeneration` state machine
inside `ChatPage.tsx`, its scroll pinning, and its regenerate/draft wiring.
Roughly half of that code — the 250 ms Postgres checkpoints, revisions and
settle round trips — dies with the relay architecture regardless (10 moved
history to the device), so the rewiring produces a small adapter instead of a
second state machine. Delete and replace, per the ground rules; no parallel
paths.

## Noted at decision time

`@assistant-ui/react` is pre-1.0 (0.15.x, actively released). API movement is
expected and acceptable because every use is confined to the one chat layer
in `packages/ui` — an upgrade touches one package, not every surface.

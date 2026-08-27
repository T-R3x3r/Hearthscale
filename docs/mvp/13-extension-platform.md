# The extension platform: themes and plugins

Status: **direction decided 2026-08-17; nothing here is built.** This document
fills in the "Platform architecture" section of
[`08-product-vision.md`](08-product-vision.md) with a concrete design, and it
amends two of 08's points with new dated decisions (marked below). Everything
else 08 and [`10-inference-plane.md`](10-inference-plane.md) settled still
stands. Like 08's platform section, this whole document is
**Internal — do not communicate publicly** until 08's decision 8 (publish the
SDK later) is exercised.

## The model

Hearthscale copies the shape that lets Obsidian be closed source, free, and
login-free while carrying a large community ecosystem:

- **The API is open; the implementation is not.** Obsidian publishes only
  TypeScript type definitions (`obsidian.d.ts`); plugins import from an
  `obsidian` module that the closed app supplies at runtime. Hearthscale does
  the same with a `hearthscale` module and a runtime `@hearthscale/ui`
  module.
- **Plugins are a folder of files, loaded into the app.** Manifest + compiled
  JS + optional CSS, installed under the user's data directory, hot
  enable/disable, cleanup on unload.
- **Themes are pure CSS** over a large, documented set of CSS variables and
  stable class names.
- **Trust is policy and review, not a sandbox.** A vetted directory, written
  developer policies (no telemetry, no obfuscation, disclosed network use),
  and removal on violation. Hearthscale goes one step further than Obsidian:
  every tool a plugin registers still passes the consent model.
- **Distribution rides GitHub.** A release with the artifact files attached;
  a central catalog repo accepts submissions by PR; the in-app browser pulls
  from GitHub. We host nothing on the hot path, which is what keeps the core
  free with no login.

One naming rule, to keep 08's vocabulary intact: **"plugin" is the
user-facing artifact; "harness" is one thing a plugin can provide.** A plugin
may contribute harnesses, tools, UI views, themes, avatar presets, model
declarations and cloud-provider declarations, in any combination. First-party
paid products (writing assist, the music studio) are plugins whose manifest
carries a non-free entitlement — the same pipeline, gated at the existing
entitlement choke point.

## Decisions made 2026-08-17

1. **Public typed API, closed apps.** The extension API ships as published
   type definitions and documentation only (when 08 decision 8 is
   exercised); the implementation stays inside the closed apps. Until then
   the API exists privately and the v0 chat harness is its first consumer.
2. **Two artifact kinds.** *Themes* are declarative (manifest + CSS, no
   code). *Plugins* are code plus declarations (manifest + `main.js` +
   optional `styles.css` + assets). A theme can ship alone or inside a
   plugin.
3. **Extensions are shared across both apps.** Themes and plugins install
   once, under `%LOCALAPPDATA%\Hearthscale\shared\{themes,plugins}\`
   (platform equivalents likewise), and a manifest field declares which
   surfaces they run on. The selected theme applies to the desktop app and
   the inference client together by default; either app can override it with
   its own choice. Both apps render from `packages/ui`, so one `theme.css`
   styles both.
4. **Plugins may declare model downloads.** This amends 08 ("third-party
   harnesses target only the curated tier models"). The curated tier
   bundles remain the only models the router routes to; plugin models are a
   separate, namespaced class (`plugin:<plugin-id>/<model-id>`) that only
   the declaring plugin's harnesses request explicitly. The inference
   client's manifest becomes data-driven to carry them (below).
5. **Cloud model providers are declarative, and they live in the inference
   plane.** This amends 08's pricing note that a cloud offering "is an idea
   only": user-configured cloud access via plugins is now supported —
   strictly opt-in, visibly separate from local models, keys stored locally,
   never a default. A provider is a declaration (OpenAI-compatible base URL,
   key reference, model list), not code; `hearthd` proxies generation to it
   for exactly those models. The desktop app is unchanged by design — it
   already talks to `hearthd` for all inference, so cloud models arrive
   through the same contract with a `location: "cloud"` flag the UI must
   surface.
6. **No third-party code in `hearthd`.** The Rust daemon accepts
   declarations (models, providers), never plugin code. Code-carrying
   extensibility on the inference client lives in its Tauri shell UI, which
   hosts the same renderer plugin runtime as the desktop app.
7. **Trust model: disclosure, review, consent.** No plugin sandbox in v1.
   Install shows a consent card built from the manifest's disclosures
   (network endpoints, model downloads with sizes, file access outside the
   data root). Plugin-registered tools carry the `mutating` flag and route
   through `PermissionPolicy` like every built-in tool. Directory policies
   copy Obsidian's: no client-side telemetry, no code obfuscation, no
   injected ads, disclosed network use, removal on violation. This answers
   the disclosure gap named in
   [`07-local-agent-rework.md`](07-local-agent-rework.md).
8. **Distribution: sideload first, GitHub catalog later.** Dropping a folder
   into the plugins/themes directory works from day one (it is also the
   developer loop). The community catalog (a public repo, PR submission,
   automated checks plus human review, in-app browser) ships with the SDK
   publication, not before, and rides GitHub releases so we host nothing.
9. **Runtime modules resolve through a host `require`.** The loader wraps
   plugin code in a function scope and supplies `require`; plugins compile
   to a single CommonJS `main.js`. Obsidian proved this contract and its
   developer experience at ecosystem scale; import maps and bundler-external
   globals are rejected.
10. **Nothing about the workspace is forced.** Every chrome element the
    shell offers — the rail, side panels, status items — is an optional
    registration, never a requirement. A view may declare itself
    *immersive*: it owns the entire surface, the shell renders no chrome
    around it, and the view decides where (or whether) rail-style
    navigation appears. A multi-channel music-editing studio with a fully
    custom layout is the reference case the API must pass. The one
    invariant that survives immersion is `packages/ui` as the component
    source, so even a total-takeover UI still reads as Hearthscale.
11. **Settings are central.** One settings surface for the whole app, with
    a tab per plugin next to its enable/disable switch. Plugins never
    scatter settings into their own views.
12. **No disk budget for plugin models.** The install consent card shows
    the total download size; if the user accepts and the disk has the
    space, the install proceeds. The only hard stop is actual free disk
    space, checked before download. No quotas, no threshold prompts.
13. **Provider keys can be entered from any surface, including the desktop
    app.** A control route carries the key to the inference machine, which
    stores it in its OS keychain and returns only a key *reference*. The
    route is the same over loopback and over iroh (one protocol, two
    transports — the requester must not know the difference), so the
    paired-GPU-box case costs nothing extra by design. Keys transit only
    inside the end-to-end-encrypted channel, are write-only through the
    contract (no read-back route exists), and delivery from a remote
    surface requires that surface's standing grant.
14. **The user may waive consent prompts permanently** (decided
    2026-08-17). Asking on every mutation stays the default, but it is the
    user's machine and their choice: settings offer a global
    skip-all-consent switch and a per-plugin trust toggle that silences
    that plugin's prompts. Waiving is explicit, informed and revocable —
    the enable-time disclosure card still shows, and turning trust back
    off restores asking. Implementation details (exact granularity beyond
    global/per-plugin, whether a quiet indicator marks consent-free runs)
    are decided when this is built.
15. **The shared loop is the only loop** (decided 2026-08-17). Harnesses
    never bring their own turn loop, and foreign agent loops are not
    hosted — wholesale imports are rejected. Everything a plugin does
    flows through the runtime's loop and session API, which is where
    consent, steering, compaction and the session store live. Proactive
    and multi-agent products are served by the runtime capabilities in
    this document, not by opening the loop.

## Themes

**What exists**: one token file (`packages/ui/src/theme.css`) defining ~20
color/radius/shadow variables on `.hs-app`, a `data-theme` switch with
hard-coded `light`/`dark` palettes, and a `ThemeRoot` component. The desktop
app pins dark; the webapp has a cookie-backed preference.

**What a theme is**: a folder with `manifest.json` (name, version, author,
minimum contract version, base scheme) and `theme.css`. The CSS overrides
token variables and, where needed, component selectors. `base: light | dark`
declares which built-in palette the theme extends, so scheme-dependent
rendering (shadows, images) stays correct.

**What must change to make themes real**:

- **Widen the token surface.** Today's tokens cover color, radius and
  shadow; spacing, the typographic scale and per-component values live in
  Tailwind utility classes compiled at build time, out of any theme's reach.
  The token set grows to spacing steps, font sizes/weights, and
  component-level variables (button, card, bubble, consent card, avatar
  frame), and `packages/ui` components consume tokens instead of hard-coded
  utilities wherever a theme should plausibly reach.
- **Stable class names are public API.** Every `packages/ui` component gets
  a documented `hs-*` class name. Once themes exist, these names and the
  broad DOM shape freeze — renames become breaking changes. Choose them
  deliberately, once.
- **Runtime loading.** The app injects the active theme's CSS after the
  design system's own stylesheet, per surface, with no rebuild. Theme
  switching is file selection plus style-tag replacement.
- **A shared appearance config.** `%LOCALAPPDATA%\Hearthscale\shared\appearance.json`
  holds the scheme preference (`system | light | dark`) and the selected
  theme; each app may hold an override in its own data dir. The desktop
  app's pinned `theme="dark"` is replaced by this preference. The webapp
  keeps its cookie mechanism and does not load community themes (frozen
  surface, per 08 decision 3).

The avatar is themeable through what it already exposes — colorways,
`--hs-eye`, and the gradient stops — surfaced as tokens. The rig itself is
vendored and no theme or plugin ever patches it.

## Plugins

**The files** (settled 2026-08-17, with slice 3's real loader): entry points
are fixed names, not manifest fields — `renderer.js` (CommonJS, the renderer
half), `harness.js` (CommonJS, the desktop main-process half, exporting
`activate(ctx)`/`deactivate()`), `styles.css`. Presence of the file is what
declares the capability.

**The manifest** (`manifest.json`, schema in `packages/contract`, mirrored in
`hearthd`'s contract module where relevant):

```jsonc
{
  "id": "music-studio",            // unique, catalog-enforced
  "name": "Music Studio",
  "version": "1.0.0",              // semver, must match the release tag
  "minContract": 3,                // CONTRACT_VERSION gate, told loudly when old
  "surfaces": ["desktop"],         // "desktop" | "inference" | both
  "entitlement": "free",           // free | licensed | subscription
  "disclosures": {
    "network": [],                 // endpoints + why; empty means offline
    "filesOutsideDataRoot": []     // paths + why
  },
  "models": [                      // optional, decision 4
    { "id": "songgen-v1", "url": "…", "sha256": "…", "bytes": 3200000000,
      "engine": "llama-server", "launch": { } }
  ],
  "providers": []                  // optional, decision 5
}
```

**The renderer half.** `main.js` loads into the surface's renderer (desktop
renderer and/or inference shell UI, per `surfaces`). It imports two
host-supplied runtime modules — the same mechanism as Obsidian's `obsidian`
module, resolved by the plugin host, not bundled:

- **`hearthscale`** — the platform API. Register a main view (plain or
  immersive, per decision 10), a side panel, a status item, a settings tab
  in the central settings surface, a command, a tool-result renderer
  (replacing the hard-coded tool→chip map), an avatar preset/colorway (spec
  JSON only, never rig code). Read app identity (surface, version, paths).
  Get the session-API client on the desktop surface and the control-API
  client on both. Per-plugin storage (a data directory plus a small JSON
  store). Every registration returns through a cleanup registry so
  disable/unload is hot and leak-free. The module arrives through the host
  `require` (decision 9).
- **`@hearthscale/ui`** — the design system at runtime: the component
  library including `HearthAvatar`. This is what makes third-party UI look
  native by construction and keeps 09's rule ("`packages/ui` is the only
  source of UI components") true for code we do not write. Today the
  library is compiled into each app's bundle with no runtime surface; the
  plugin host exposes it as a shared runtime module and the apps consume it
  the same way.

**The harness half.** A plugin's manifest may name a harness entry point that
runs in the desktop app's main process (Node), providing
`Harness { id, systemPrompt, tools }` implementations to the harness
registry. Tools declare `mutating` and inherit consent. The music studio is
the shape-proving example: a full-screen view built from `@hearthscale/ui`,
a harness whose tools drive composition, and a declared song model that
`hearthd` downloads on consent.

**Lifecycle.** Enable/disable in settings is hot: load runs `main.js` and
collects registrations; disable runs the cleanup registry and drops the
module. The entitlement check runs at every harness launch (08's choke
point, unchanged). A dev-mode reload command closes the developer loop.

## The harness registry

Today `startServer` takes exactly one harness and `GET /harness` returns one
identity. The registry replaces the singleton:

- `startServer({ harnesses, … })` — the registry, with the chat harness as
  the only built-in entry.
- `GET /harness` returns the list; sessions carry a harness id; new-session
  creation selects one (default: chat).
- MCP tools join the harness they are configured for instead of being pushed
  into the singleton.
- The renderer's hard-coded single-view layout becomes a minimal workspace:
  the active harness's view fills the main surface, and registered views are
  reachable from a rail. Rail, side panels and status bar are chrome the
  shell *offers*, never imposes — an immersive view suppresses all of it
  and owns the whole surface (decision 10). The chat UI becomes the first
  registered view — per 08, if chat needs a bypass, the interface is wrong.

## Models and providers in the inference plane

- **The bundle manifest becomes data-driven.** Today it is embedded at
  compile time. It becomes: the curated tier manifest (shipped and updated
  with the app) plus plugin-declared model entries, merged at runtime.
  Curated tiers keep their invariants — few, versioned, router-targeted.
  Plugin models are namespaced, excluded from the router taxonomy, counted
  by the residency planner, evictable, and sha256-verified by the existing
  downloader. Download starts only after the install consent card that
  showed the size, and the only gate beyond consent is actual free disk
  space (decision 12).
- **Providers.** A provider declaration registers an OpenAI-compatible
  upstream (base URL, key reference, model ids). Keys go in the OS keychain
  on the inference machine, referenced by name from config, never stored in
  the manifest or synced. Key entry happens on whatever surface the user is
  sitting at — a write-only control route delivers the key and stores it,
  identically over loopback and iroh (decision 13). `hearthd` proxies `/v1`
  generation for provider models and reports them via the contract with
  `location: "cloud"`; everything else in the daemon treats them as models
  with zero download and zero VRAM. Surfaces must render cloud models
  visibly distinct — the offline promise is the product, and a cloud path
  is never silent. An OpenRouter plugin is then: a provider declaration
  plus a settings tab for the key — no Rust, no daemon changes.

## Runtime capabilities

Direction decided 2026-08-17; none built. Platform services the runtime
provides and plugins declare and consume — the same pattern as models and
providers. A plugin must never rig these up itself out of its Node access:
what the runtime provides is disclosed, listed in settings, and revocable;
what a plugin improvises is invisible. All of them ride the existing loop
unchanged — a trigger is a message, and everything still flows through the
session API.

1. **Scheduler.** Persisted triggers that fire by posting a prompt into a
   designated (or fresh) session under a harness. A plugin capability
   only: plugins declare schedules in the manifest so the enable-time
   card discloses them ("runs every morning at 8:00"). There is no
   user-facing cron authoring anywhere — settings only list and revoke
   what plugins declared, like grants. Time triggers first; file watchers
   and webhooks are later trigger types on the same shape. Requires the app to be running —
   which tray + autostart ([`12-installer.md`](12-installer.md) territory)
   makes effectively always; a separate headless harness daemon is the
   escalation only if tray mode proves insufficient.
   **The dynamic half** (added 2026-08-27): declaration covers standing
   rhythms known before any code runs, but an agent that decides its own
   cadence — watch this page hourly now that the sale is close, stop when
   it is over — needs a runtime API to create, adjust and cancel its own
   triggers mid-turn. Both halves land: manifest declaration for what the
   enable-time card must disclose, and a consent-gated call for what the
   agent decides later. Agent-created triggers obey the same rules as
   declared ones — listed and revocable in settings, never invisible —
   and a plugin only ever touches its own.
2. **Notifications.** The runtime raises an OS notification when an
   assistant message lands in a session no surface is viewing; activating
   it opens that session. This is the in-app half of proactive assistants;
   off-machine channels (texting services) are ordinary plugin tools under
   the consent model.
3. **Deep links.** The `hearthscale://` scheme registered with the OS:
   any link anywhere on the machine opens the app at a specific place —
   a session, a settings section, a plugin view (plugins register routes
   for their own views). The glue between the app and everything outside
   it: notification clicks, the community page's install buttons, shared
   "look at this conversation" links. Built after notifications, whose
   clicks are its first emitter.
4. **Sessions capability.** An authenticated session-API client handed to
   tools and harness activation, so an agent can spawn another session,
   send it prompts, wait on or stream its progress, and message other
   agents — orchestrators and agent teams as plain tool calls. Ships with
   spawn depth and count limits, and consent cards raised by background
   sessions must surface on whatever the user is viewing.
   **Continuing counts as much as spawning** (added 2026-08-27, from the
   Hermes review): the capability includes enqueueing a user turn into an
   *existing* session — the primitive that goal-style auto-continuation
   and every "pick the conversation back up" pattern rides on. A host that
   can only create sessions cannot express an agent that returns to one.
5. **Standing grants.** Durable allows beyond today's folder writes, for
   recurring proactive actions a consent card cannot interrupt (the 8:00
   message while the user sleeps). The consent-design-heavy piece;
   decision 14's per-plugin trust toggle covers the trust-fully end, so
   this only needs to serve the middle ground between ask-always and
   trust-fully.
6. **Prompt composition.** A harness's system prompt stops being one
   fixed string. Two mechanisms, deliberately different in how they
   occupy context:
   - **Layers, always in context**: attachable documents assembled into
     the system prompt at turn start — persona documents (a `soul.md`
     giving a hearth avatar its voice) and user-authored context. Named,
     attached per harness or per session, visible and removable by the
     user; plugins ship them, users drop their own in. The design care
     is precedence and visibility, not machinery.
   - **Skills, progressively disclosed — copy pi's implementation**
     (badlogic/pi-mono, which follows the Agent Skills standard). A
     skill is a folder with a `SKILL.md`: YAML frontmatter (`name`,
     `description`) plus instructions and optional helper files. Only
     the name and description of every discovered skill sit in the
     system prompt; when a task matches, the model loads the full body
     itself through the ordinary `read` tool — nothing else enters
     context until needed. Discovery scans the shared data root and
     plugin folders; name collisions warn and keep the first found; the
     user can force-load a skill by naming it. Skills never bloat a
     session that does not use them.
   The earlier skills design (06 §6.3) belonged to the deleted agent
   layer and is not revived. The standing rule holds: built when the
   first consumer exists — the hearth-avatars direction (a persona
   document per avatar) is the likely one for layers.
7. **Secrets vault.** One central store for the user's keys and secrets —
   account-scoped ideally, device-scoped when not signed in — held in the
   OS keychain behind the platform seam, entered once by the user. A
   plugin reads a secret through a one-time permission ("may OpenRouter
   read your openrouter key?") that becomes a standing, revocable grant,
   so plugins are seamless without ever holding or storing keys
   themselves. Whether account scope means syncing vault entries between
   devices (and under what encryption) is decided when accounts grow that
   far; the vault itself does not wait for that answer.

8. **Memory** (direction decided 2026-08-18). Three tiers:
   - **Per-session plugin memory.** The enabler is small and comes
     first: tool execution learns which session it runs in (the server
     already knows; the loop passes it through), and session deletion
     informs the harness. With that, a plugin shards its own storage by
     session — each song project, each persona chat, its own memory. No
     new store needed.
   - **Account-wide long-term memory.** One shared store of durable
     facts about the user — account-scoped, device-scoped when signed
     out, exactly the vault's scoping. Plugins read it only through a
     one-time permission that becomes a standing, revocable grant (the
     vault's access pattern too): granted, a plugin instantly knows your
     stuff; denied, it starts blank. The store is the user's, not any
     plugin's — visible, editable and deletable entry by entry.
   - **Plugin-scoped long-term memory.** A plugin that is denied the
     shared store — or simply prefers privacy — builds its own long-term
     memory in its own storage, no grant needed, never leaving the
     plugin.
   Open at build time: how entries get written (extraction by the
   utility model, an explicit remember tool, or both), the entry format,
   and the surface where the user reads and prunes their memory. The
   privacy weight is real: memory is the most personal data the product
   holds, and the same rules apply as everywhere — on the device, never
   in our database, nothing silent.

9. **Heartbeat** (decided 2026-08-27, from the Hermes review). A
   standalone capability beside the scheduler, because the shape is
   different and the building block must stay simple: one recurring
   prompt attached to an *existing* session, fired as an ordinary user
   turn **only while the session is idle** — never mid-run — with missed
   ticks coalesced into one. The scheduler answers "at 8:00, start this";
   the heartbeat answers "while this conversation lives, keep it
   breathing". Plugins declare heartbeats like schedules (disclosed at
   enable time, listed and revocable in settings), and the whole thing is
   the sessions capability's continue primitive on a timer — deliberately
   small enough that a plugin author understands it in one sentence.

10. **The in-app browser handle** (decided 2026-08-27). **Plugins bring
    their own browser tools; the runtime lends the browser.** Nothing
    forces a plugin to use it — a plugin may bundle its own automation —
    but driving the shell's Chromium is the encouraged path, because it
    is the only one where the human can watch. The capability is a thin
    handle on the plugin context (shape 1): open/goto, read the page,
    click, type, evaluate, screenshot, close. A plugin composes its own
    tools on top and declares browser use in its manifest, so the
    enable-time card discloses it and browser access stays per plugin.
    - **The panel opens itself.** The first call opens the right panel,
      creates or focuses a browser tab bound to that session, and marks
      it as driven by the plugin, so the agent's navigation happens in
      front of the user rather than in a hidden process.
    - **One browser, the user's own.** The same Chromium and the same
      persistent profile the human browses in — real cookies, real
      history, no second browser downloaded per plugin, and none of the
      fresh-profile bot-detection posture a bundled headless browser
      carries.
    - **The handoff is the payoff.** A login wall or captcha is not a
      dead end: the tool raises an ask, the human takes the visible tab,
      solves it, and the agent continues. This is the same pause-for-
      human posture as the consent model, and it only works because the
      browser is shared.
    - **Transport.** Commands ride the existing session event stream and
      results return over a small harness route — the request/response
      shape the consent flow already uses, so it works unchanged over
      iroh when the surfaces separate
      ([`10-inference-plane.md`](10-inference-plane.md)).
    - **WebMCP is the reason to own this seam.** Pages that expose typed
      tools via the WebMCP draft are discovered and called through this
      handle, on the user's machine and session, with nothing routed
      through anyone's cloud. Page-declared tools are third-party tools:
      the `external` tier and ordinary consent cards apply unchanged, per
      [`06-agent-harness.md`](06-agent-harness.md) §5.3 — a page's
      self-description never sets its own trust. Background in
      [`SOMEDAY.md`](SOMEDAY.md); this capability is its precondition,
      and it lands when the standard leaves the flag stage.
    Open at build time: whether a plugin may touch tabs it did not open
    (the default should be no), and a headless mode on the same handle
    and profile for background checks that must not steal focus.

With these ten, a Poke-shaped proactive assistant, cron-style automation
and an agent that books your tickets in a browser you can watch are
plugins, not runtime forks.

## Build order

Ordered so every slice lands something usable alone, earliest the things
that get more expensive the longer they wait:

| Slice | Contents |
| --- | --- |
| 1. Theme foundation | Widen tokens; `hs-*` class names on `packages/ui`; runtime theme loading; shared appearance config; desktop scheme preference replaces pinned dark |
| 2. Harness registry | Registry in `packages/harness`; per-session harness selection; `GET /harness` lists; renderer workspace shell (optional chrome, immersive views) with chat as the first registered view |
| 3. Plugin host, desktop | Manifest schema in `packages/contract`; loader (host `require`) + lifecycle + cleanup registry; `hearthscale` and `@hearthscale/ui` runtime modules; central settings surface with per-plugin tabs; sideloading; install consent card |
| 4. Plugin models | Data-driven manifest in `hearthd`; namespaced plugin entries; download consent flow; free-space check |
| 5. Providers | Provider declarations; keychain-backed keys with the write-only key-delivery route; `/v1` proxy; `location: "cloud"` through the contract; settings tabs on both surfaces |
| 6. Plugin host, inference shell | The renderer plugin runtime in the Tauri shell UI; `surfaces` honored end to end; theme carry-over verified on both apps |
| 7. Community page + SDK | Published typings + docs; the community web page where plugins and themes live; the community tab in the desktop app that installs from it; submission checks and policies. Gated on 08 decision 8 and rides the installer/signing work in [`12-installer.md`](12-installer.md) |

Slices 1–2 are cheap now and expensive later (class names and the registry
freeze into public API the moment third-party code exists). Slice 7 is
explicitly later — nothing before it requires hosting, accounts, or public
commitment.

## Open decisions

Not settled; must not be guessed. Decisions 9–13 (2026-08-17, same day)
closed the module mechanism, workspace granularity, settings placement, disk
policy and provider-key UX; what remains:

- **Community governance** — review capacity, policy text, dispute
  handling. Deliberately deferred until plugins exist: the community web
  page and the desktop app's community tab are built in slice 7, and
  governance is decided against real submissions, not in advance. Pricing
  numbers (revenue share included) stay open per 08.
- Everything 08 and 10 list as open, unchanged. (Bring-your-own-loop,
  briefly open here, was closed by decision 15: the shared loop is the
  only loop.)
- **Inbound MCP** — exposing plugin tools, harness spawning and
  marketplace install to any MCP-capable agent, including external ones —
  is a noted future direction ([`SOMEDAY.md`](SOMEDAY.md), 2026-08-26),
  not scope here. Its one present-day consequence: plugin tool
  declarations stay caller-agnostic — no tool contract may assume the
  internal loop is the only caller it will ever have.

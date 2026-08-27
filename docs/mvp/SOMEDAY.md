# Someday

Features seen elsewhere that the product should eventually have. **Nothing in
this file is a commitment, a roadmap, or v1 scope** — an entry here means "do
not lose this idea," never "build this next." When an entry graduates, it gets
a numbered decision doc and is struck from this list with a pointer.

Each entry records the date it was noted, what the thing is, and why it fits
this product in particular — so a future reader can re-evaluate it without
re-researching it.

## Plugins callable over MCP — the inbound server (noted 2026-08-26)

**What:** Hearthscale gains an **inbound MCP surface**, so any MCP-capable
agent — the central chat agent, another plugin's harness, or an external
agent entirely (Claude, a coding CLI, whatever the user runs) — can operate
the platform through tools:

- **Call a plugin's tools.** A plugin may expose (a subset of) its harness
  tools over MCP; the music studio's composition tools become callable by
  any agent, not only from inside its own view.
- **Spawn installed plugins.** Launching a harness session or opening a
  plugin view is itself an exposed tool, so an outside agent can start the
  studio and drive it.
- **Browse the marketplace and install plugins,** behind user permission —
  discovery and install-with-consent as tools, so an agent can fetch a
  capability it is missing.

**Why it fits here:** it is the symmetric half of what is already decided.
[`06-agent-harness.md`](06-agent-harness.md) §5 built the outbound MCP
*client*; this makes the platform a *server*, and the machinery it needs
already has names in [`13-extension-platform.md`](13-extension-platform.md):
the harness registry knows every plugin's tools, the sessions capability
defines spawn, the consent model governs every mutating call no matter who
makes it, and the entitlement choke point still gates paid plugins. Done
right, Hearthscale becomes the local tool hub for whichever agent the user
prefers — the plugins are the value, and MCP makes them reachable without
making anything about them cloud-shaped.

**Boundaries that carry over unchanged:**

- **13 decision 15 stands.** An external agent brings its own loop, but the
  inbound surface exposes *tool calls*, never hosts that loop — every call
  still lands in the runtime's session/consent machinery.
- **Consent is per-caller.** An external agent is a remote surface like the
  phone: it gets a standing, revocable grant created by approval on the
  desktop, and its mutating calls raise the same cards. Cards from a caller
  no window is watching must surface wherever the user is (capability 4's
  rule already says this for background sessions).

**What it presupposes, which is why it is not v1:** the plugin host, the
harness registry and the marketplace (13's slices 2, 3 and 7) all built
first; a pairing/grant story for external callers; and a stability decision,
because an exposed tool name and schema become public API the moment an
outside agent depends on them. **The one thing to take into account now:**
plugin tool declarations must stay caller-agnostic — nothing about a tool's
contract may assume the internal loop is the only thing that will ever call
it. 13's open-decisions list carries this pointer.

## Feedback, wishes and bug reports through the agent (noted 2026-08-25)

**What:** the product's own feedback channel is the chat agent. The default
agent knows about a first-party MCP server on the Hearthscale website with
tools like *submit feedback*, *add a roadmap wish*, *report a bug*; whatever
the user tells the agent lands on a public roadmap and bug list that the
website shows to everyone. The website's "send feedback" button is a deep
link that opens the app on a new chat with a pre-written prompt — the MCP
wiring already in place in front of the message — so the visitor only types
their feedback and hits send.

**Why it fits here:**

- **The channel is the gate.** Feedback arrives only from inside a running
  agent, so every submission comes from someone actually using the product —
  no anonymous drive-by forms. (Honestly: any MCP client could call the
  server too; the gate is friction, not authentication. If that matters
  later, the submission can carry something only a paired install has.)
- The machinery is already decided, not new: the MCP client and its
  `external` tier mean every submission passes a consent card showing
  exactly what leaves the machine ([`06-agent-harness.md`](06-agent-harness.md)
  §5) — which is the right privacy posture for a product whose pitch is that
  nothing leaves the machine. Deep links into the app are a decided
  capability ([`13-extension-platform.md`](13-extension-platform.md)); this
  adds only "open a chat with a prefilled composer" as a deep-link target.
- Dogfooding cuts both ways: the feedback flow demonstrates the agent + MCP
  + consent story to every user who files a wish.

**What it presupposes, which is why it is not v1:** a first-party MCP server
and a public roadmap/bug-list surface on the website — both new build-outs on
a website that currently has none of this — plus the prefilled-chat deep-link
target and a way to ship a default `mcp.json` entry pointing at the server.
Also a moderation answer, because a public list fed by an agent is a public
list fed by whatever users type.

## WebMCP in the in-app browser (noted 2026-08-25)

**What:** [WebMCP](https://webmachinelearning.github.io/webmcp/) (Web Model
Context Protocol) is a draft browser standard from the W3C Web Machine
Learning Community Group, driven by Google and Microsoft engineers. A website
registers typed, JSON-Schema-described tools via a `navigator.modelContext`
API, and an agent driving the browser discovers and calls them directly —
instead of screenshotting the page and guessing where to click. Shipping
behind Chrome flags in 2026; a Community Group draft, not yet on the W3C
standards track.

**Why it fits here:** the agent runs on the user's machine, so an in-app
browser it operates is the natural place for WebMCP — page-exposed tools are
called locally, from the user's own IP and session, with nothing routed
through anyone's cloud. It also slots into machinery that already exists:

- WebMCP tools are third-party tools discovered at runtime, exactly what the
  MCP client design already governs — the same `external` tier, always, and
  the same consent cards ([`06-agent-harness.md`](06-agent-harness.md) §5.3's
  "the tier is ours" rule applies unchanged to a web page's self-description).
- The per-page tool list is dynamic, which lands on the same tool-budget and
  snapshot-per-turn discipline the MCP hub established.

**Status (2026-08-27): the precondition is met and WebMCP support is
intended.** The in-app browser exists (the right panel's Chromium), and the
browser-handle capability that plugins drive it through
([`13-extension-platform.md`](13-extension-platform.md), capability 10)
names WebMCP as a reason it is host-owned. What remains gating is the
standard itself: it ships behind Chrome flags, so this lands when it leaves
the flag stage in stable Chromium. Whoever picks it up should re-check the
spec's shape first; it was pre-standards-track when noted.

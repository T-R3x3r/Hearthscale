# Someday

Features seen elsewhere that the product should eventually have. **Nothing in
this file is a commitment, a roadmap, or v1 scope** — an entry here means "do
not lose this idea," never "build this next." When an entry graduates, it gets
a numbered decision doc and is struck from this list with a pointer.

Each entry records the date it was noted, what the thing is, and why it fits
this product in particular — so a future reader can re-evaluate it without
re-researching it.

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

**What it presupposes, which is why it is not v1:** an in-app browser surface
in the desktop app — itself unplanned; no decision doc mentions one. WebMCP
is only worth revisiting when (a) an in-app browser exists or is being
decided, and (b) the standard has left the flag stage in stable Chromium.
Whoever picks this up should re-check the spec's shape first; it was
pre-standards-track when noted.

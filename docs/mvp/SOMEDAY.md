# Someday

Features seen elsewhere that the product should eventually have. **Nothing in
this file is a commitment, a roadmap, or v1 scope** — an entry here means "do
not lose this idea," never "build this next." When an entry graduates, it gets
a numbered decision doc and is struck from this list with a pointer.

Each entry records the date it was noted, what the thing is, and why it fits
this product in particular — so a future reader can re-evaluate it without
re-researching it.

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

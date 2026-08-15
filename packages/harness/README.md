# @hearthscale/harness — the agent runtime

The TypeScript agent runtime consumed by `apps/desktop`: the agent loop, the
tool interface, the permission policy, and the inference-provider seam. This
is a fresh start — nothing is ported from the removed Rust harness
(`client/core/src/agent`, recoverable from git history; its findings live in
`docs/mvp/SHORTCUTS.md` §10 and must not be reintroduced).

Design inputs, decided 2026-08-15 (see `docs/mvp/09-repo-structure.md`):

- **Language: TypeScript** — the language nearly every modern harness is
  written in (pi, opencode, openwork, DeepSeek Harness, Claude Code,
  Gemini CLI).
- **Starting skeleton: pi's `pi-agent-core` shape** (MIT) — a minimal loop
  with few tools and extension points, not a feature framework.
- **Architecture to study: DeepSeek Harness (dsh)** — its
  everything-is-a-plugin design (model adapters, tools, sandbox, UI all
  behind replaceable boundaries) is the shape Hearthscale's hot-swappable
  harness platform needs.

Non-negotiables carried in from `docs/mvp/08-product-vision.md`:

- Silent reads, consented mutations; every outbound or mutating action asks.
  "Don't ask again" exists only for local file writes in user-chosen folders.
- Inference is reached only through `@hearthscale/contract`'s provider seam;
  swapping local for paired-remote inference changes nothing else.
- Tool-call proposals from a model are output format, never authority.

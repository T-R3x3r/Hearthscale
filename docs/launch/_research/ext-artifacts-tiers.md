# Artifacts, inline visualisation, and capability tiers

Research digest for the Hearthscale launch plan. Date: 2026-09-05.
Scope: how AI chat products produce and render artifacts and inline
visualisations, how an artifact calls the model at runtime, and how products
decide which tools a given model may have. Ends with a proposal for Hearthscale.

**Verified** = I read the source, the shipped typings, the vendor doc or the
live API and quote it. **Inferred** = my reading, marked as such.

---

## 1. Claude Artifacts — two generations, and the second one matters more

### 1.1 The old shape: a tagged block in the reply

The widely-documented form wraps artifact content in an XML-ish tag the client
strips before rendering prose:

```
<antartifact identifier="[kebab-case-id]" type="[mime-type]" title="[description]">
[content]
</antartifact>
```

`identifier` is stable across turns, which is what makes "make the bars blue"
produce **version 2 of the same artifact** rather than a new one.
Types are literal MIME strings the client switches on:
`text/html`, `application/vnd.ant.react`, `image/svg+xml`,
`application/vnd.ant.mermaid`, `text/markdown`, `application/vnd.ant.code`,
plus `application/json` / `text/csv` / `application/xml` for data.
(Verified: https://www.reidbarber.com/blog/reverse-engineering-claude-artifacts)

### 1.2 The current shape: an artifact is a *file*

The 2026 Claude system prompt says something different and much more useful to
us. Quoted verbatim from the leaked `claude-opus-5.md`
(https://github.com/asgeirtj/system_prompts_leaks, `Anthropic/claude-opus-5.md`,
section `artifact_usage_criteria`):

> An artifact is a file written with create_file. Placed in
> `/mnt/user-data/outputs` with one of the extensions below, it renders in the
> user interface.
>
> Any file type is fine, but these extensions render specially in the UI:
> Markdown (.md), HTML (.html), React (.jsx), Mermaid (.mermaid), SVG (.svg),
> PDF (.pdf).

and, at the end of the same section:

> Never include `<artifact>` or `<antartifact>` tags in responses to users.

**This is the single most important finding for Hearthscale.** The mature design
is *not* a bespoke artifact protocol. It is: the agent writes an ordinary file
with an ordinary file tool into a known directory, and **the surface renders by
extension**. No new tool, no new streaming part, no new consent path — the file
write is already gated, already logged, already attributable.

The decision rules the prompt gives the model are worth copying almost verbatim,
because they are the accumulated answer to "when is a thing an artifact":

> **Use artifacts for**: custom code solving a specific user problem; data
> visualizations, algorithms, technical reference · any code snippet >20 lines ·
> content for use outside the conversation (reports, articles, presentations,
> blog posts) · long-form creative writing · structured reference content users
> will save or follow · modifying/iterating on an existing artifact · a
> standalone text-heavy document >20 lines or >1500 characters.
>
> **Do NOT use artifacts for**: short code answering a question (≤20 lines) ·
> short creative writing · **lists, tables, enumerated content, regardless of
> length** · brief structured/reference content; single recipes · short prose ·
> anything the user explicitly asked to keep short.

And the framing test, from the same prompt:

> What matters is standalone artifact vs conversational answer. A blog post,
> article, story, essay, or social post … is a standalone artifact the user will
> copy or publish elsewhere: file. A strategy, summary, outline, brainstorm, or
> explanation is something they'll read in chat: inline.

Two constraints stated in that section shape any implementation:

- "Create single-file artifacts unless asked otherwise; for HTML and React, put
  CSS and JS in the same file."
- **"NEVER use localStorage, sessionStorage, or ANY browser storage APIs in
  artifacts. These are NOT supported and artifacts will fail in Claude.ai."**
  Persistence goes through an explicit bridge instead (§1.4).

The React runtime's library list is fixed and preloaded — `lucide-react@0.383.0`,
`recharts`, `mathjs`, `lodash`, `d3`, `plotly`, `three` (r128), `papaparse`,
SheetJS, shadcn/ui, `chart.js`, `tone`, `mammoth`, `tensorflow` — with "only
Tailwind core utility classes (no compiler)". External `<script src>` in an HTML
artifact is restricted to `https://cdnjs.cloudflare.com`.

### 1.3 The sandbox

Artifacts render in an iframe on **`https://www.claudeusercontent.com`** — a
separate origin, not `srcdoc`, so the browser gives it full site isolation and a
separate process. Three layers: cross-origin iframe with a `sandbox="…"`
attribute; CSP response headers on the artifact origin bounding `script-src` and
`connect-src`; `window.postMessage()` as the only channel back to the chat page.
(Verified — Reid Barber, above.)

### 1.4 The runtime bridges

Three distinct bridges exist; do not confuse them.

**(a) `window.claude.complete` — the original chat bridge.**

```js
const response = await window.claude.complete('prompt you would like to complete');
```

String in, string out, one parameter. The model is told: *"When using artifacts
and the analysis tool, you have access to `window.claude.complete`."* Billing is
the *viewer's*: "the current user will be required to sign into their own
Anthropic account so that the prompt can be billed against them, and not against
you." Three documented weaknesses that apply to any copy of the idea: no
conversation state (serialise history into the string), **no error round-trip to
the outer model** (the artifact's exceptions are invisible in chat, so the model
cannot self-repair), and no response-format parameter — hence the prompt advice
*"Your entire response must be a single, valid JSON object. Do not include any
text outside of the JSON structure."*
(https://simonwillison.net/2025/Jun/25/ai-powered-apps-with-claude/)

**(b) A keyless `fetch` to the real API — what the current prompt teaches.**
From `anthropic_api_in_artifacts` in `claude-opus-5.md`:

```javascript
const response = await fetch("https://api.anthropic.com/v1/messages", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    model: "claude-sonnet-4-6",
    max_tokens: 1000,
    messages: [{ role: "user", content: "Your prompt here" }],
  })
});
const data = await response.json();
```

> The assistant should never pass in an API key, as this is handled already.

The frame's CSP allows that one origin and the shell injects credentials. The
same call takes an `mcp_servers` parameter, so an artifact can drive the user's
connectors:

```javascript
mcp_servers: [{ "type": "url", "url": "https://mcp.asana.com/sse", "name": "asana-mcp" }]
```

and the response is a heterogeneous block list the page must demultiplex **by
`type`, never by position**: `text`, `mcp_tool_use`, `mcp_tool_result`.
The prompt spells out the anti-pattern:

```javascript
// WRONG - Assumes specific ordering
const firstText = data.content[0].text;
// RIGHT - Find blocks by type
const toolResults = data.content.filter(i => i.type === "mcp_tool_result")…
```

**(c) `window.storage` — key-value persistence for chat artifacts.**

```
await window.storage.get(key, shared?)     → {key, value, shared} | null
await window.storage.set(key, value, shared?)
await window.storage.delete(key, shared?)
await window.storage.list(prefix?, shared?) → {keys, prefix?, shared}
```

Design rules from the prompt: hierarchical keys `table:record_id` under 200 chars,
no whitespace/slashes/quotes; **values under 5 MB per key**; rate limited, so
batch related data into one key rather than looping; **last-write-wins** for
concurrent updates; `shared: false` (personal) is the default, `shared: true` is
visible to every viewer and the user must be told; and a sharp edge —
"accessing non-existent keys will throw errors, not return null".

### 1.5 The published-artifact contract — `claude.use(name)`

Published artifacts (pages that outlive the chat) use a *namespaced* bridge with
a declared capability manifest. Runtime contract **0.2.21** serves exactly four
capabilities: `artifact`, `downloads`, `mcp`, `self` (deprecated alias of
`artifact`). Verified from the shipped typings in the leaked
`artifact-capabilities` skill.

The whole of `window.claude` on that contract:

```ts
interface Claude {
  use<K extends keyof ClaudeCapabilityMap & string>(name: K): Promise<ClaudeCapabilityMap[K] | null>;
}
interface Window { claude: Claude }
```

Rules stated in the typings — every one of them is a cheap rule that prevents an
expensive redesign:

- **`use()` answers one question: can this view run the capability's code?**
  Permission stays on the calls: "a consent prompt, rate limit, or policy refusal
  arrives on the first call, never here."
- **`null` is indistinguishable by design** — not served, not granted, or module
  load failure all resolve `null`. "Design for absence."
- **Timing**: `window.claude` exists before the page's script runs and carries
  only `use`; the namespace resolves later, *never* during the first synchronous
  run, unordered against `DOMContentLoaded`, and resolves `null` after **10 s**
  if no viewer shell answers. Render without it and light features up on resolve.
- **The namespace is frozen and platform-owned**; assigning to it or
  `defineProperty` on it throws. Wrap it for your own helpers.
- **Declaration gestures on redeploy**: omitting `capabilities` carries the
  stored declaration forward unchanged (and preserves the contract pin); `{}` is
  the explicit clear-all; a non-empty object is a **full-set declaration** —
  anything stored but not restated is revoked.
- **Version movement is deliberate**: `contract: 'latest'` or a pinned version,
  "never a side effect of editing".

**`artifact.publish` — the page writes itself.**

```ts
function publish(html: string): Promise<{ version: string }>;
function publish(files: Record<string, PublishFile | null>): Promise<{ version: string }>;
type PublishFile = string | Blob | { content: string | Blob; contentType?: string };
```

State machine, verbatim:

- The write is **compare-and-set** against the version this view is running.
- `html` form: on success **this view reloads too**. `files` form: this view keeps
  running with state intact, its next publish builds on the version it just made,
  and only *other* views reload.
- **`conflict` is routine**, not an error to apologise for: "the shell is already
  reloading every open view to the winning version, so the correct handling is
  almost always to do nothing beyond aborting local optimistic UI". Stash unsent
  input in `sessionStorage` first — JS variables do not survive the reload.
- Content rule: a **complete document starting with `<!doctype html>`**, rendered
  from the page's canonical state. Never serialise the live DOM, because
  `document.documentElement.outerHTML` "contains viewer-session state and injected
  runtime scripts".
- Error codes (branch on `code`, never message text): `conflict | not_writer |
  not_declared | too_large | invalid_content | read_only_path | rate_limited |
  consent_required | upstream_error | not_granted | capability_disabled |
  capability_removed | transform_error`. Retry only `upstream_error`, once, after
  a short randomised delay; treat `rate_limited` as "batch more", never as
  "retry-loop". The lifecycle codes are **permanent for the view**.
- "Publishing runs with the VIEWER's authority and identity… Every version is
  attributed and the full page is replaced atomically — there is no partial
  update."

**`mcp` — a page calling the user's connectors.** The closest existing analogue to
what Hearthscale would build.

```js
capabilities: { mcp: { servers: [{ server: "Slack", tools: ["search", "post_message"] }] } }
```

- `server` is the connector's **display name**, settled: "it will never accept a
  connector id (ids are per-viewer-account facts; a published page runs for many
  viewers)."
- **Every entry needs a non-empty `tools` array**; empty or omitted "is refused
  and never means 'all tools'". To publish without connector access, omit `mcp`.
- Two arms: `watchTool(server, tool, input, handler, opts?)` for *displaying*
  data (replays cache, refreshes when stale, polls only via `refetchInterval`,
  returns a sync unsubscribe) and `callTool(...)` once for an *action*.
- Result shape:

```ts
interface CallToolResult {
  content: ({ type: "text"; text: string }
          | { type: "image"; data: string; mimeType: string }
          | { type: string; [k: string]: unknown })[];
  structuredContent?: unknown;
  payload?: unknown;   // structuredContent, else first text block parsed as JSON, else that text
  cache?: { storedAt: number; revalidating: boolean };  // absent = executed fresh
}
```

- Errors: `needs_reauth | server_not_connected | selection_required |
  server_not_found | server_unavailable | not_in_manifest | blocked_by_policy |
  approval_required | tool_error | bad_request | cancelled | rate_limited |
  upstream_error | …`.
- **Annotations are unverified self-description.** `ToolAnnotations` carries
  `readOnlyHint` / `destructiveHint`, to be used "to shape UX … never as a safety
  proof". Caching derives from them: wire-explicit `readOnlyHint: true` defaults
  to `{staleTime: 0, gcTime: 5 min}`; wire-explicit `readOnlyHint: false` can
  never be cached — "policy floor: a declared write can never be cached or
  re-executed by cache machinery".
- The `cache` marker is **shell-attested**: "the broker strips any inbound
  `cache` field from upstream results before store and before delivery". Drive
  "last updated" from `result.cache.storedAt`, never `Date.now()`.
- **A page that declares `mcp` cannot be shared publicly.**

`downloads` is the fourth: `capabilities: { downloads: true }`, then
`await downloads.save({ filename, data })` — "the viewer sees a confirmation and
may decline — a save is never silent or guaranteed".

**Why this matters.** Anthropic converged on exactly the shape Hearthscale
already has one layer down: a declared capability manifest, per-capability grants
resolved by the shell, permission on the call not on the handle, a broker that
strips and re-attests provenance, and a refusal to let the sandboxed page name
internal ids. Our `AppManifest.uses`, connector slots and consent broker are the
same design.

---

## 2. ChatGPT and Gemini

**ChatGPT Canvas is a tool namespace, `canmore`**, with three functions
(verbatim from the leaked `OpenAI/gpt-5.5-thinking.md`):

```ts
type create_textdoc = (_: {
  name: string,
  type: "document" | "code/python" | "code/html" | "code/react" | … | "code/other",
  content: string,
}) => any;

type update_textdoc = (_: {
  updates: Array<{ pattern: string, multiple?: boolean, replacement: string }>,
}) => any;

type comment_textdoc = (_: {
  comments: Array<{ pattern: string, comment: string }>,
}) => any;
```

Design points worth stealing:

- **Update is a regex patch list**, not a whole-document rewrite — the opposite of
  Anthropic's choice, and cheaper in output tokens for long documents.
- Only `code/react` and `code/html` preview; everything else is text with syntax
  highlighting. "Default to `code/react` if the user asks for code meant to be
  previewed."
- Creation criteria are a short list ("the user will want to print or send the
  document", "iterate on a long document", "a new space to write in") plus the
  explicit escape hatch "the user explicitly asks for canvas".
- Two hard rules: **"DO NOT repeat the created/updated content into the main
  chat, as the user can see it in canvas"**, and one canvas tool call per turn,
  retry at most twice.

Separately, ChatGPT exposes `python_user_visible` — a *second* Python tool whose
whole purpose is that its output is shown ("code that makes plots, displays
tables/spreadsheets/dataframes"). Its chart rules are about visual consistency,
not correctness: "never use seaborn", "give each chart its own distinct plot (no
subplots)", "never, ever, specify colors or matplotlib styles — unless explicitly
asked" — the same problem Hearthscale's colourway system solves for its own UI.

**Gemini Canvas** is the same idea again (a side panel document with version
history, previewing single-file HTML/React apps). Its system prompts describe
"immersive" documents rather than artifacts. I found no leaked type definition
worth quoting; treat the ChatGPT and Anthropic shapes as the two real options.
*(Inferred.)*

---

## 3. Open-source clients

### 3.1 Open WebUI — licence caution

Artifacts are triggered by **renderable content, not fence language**: single-page
HTML, SVG, complete webpages (HTML+JS+CSS combined, HTML mandatory), ThreeJS/D3.
"Documents (Markdown or Plain Text), Code snippets, and React components are not
rendered as Artifacts."
(https://docs.openwebui.com/features/chat-conversations/chat-features/code-execution/artifacts/)

Rendering is a **sandboxed `srcdoc` iframe** — same document, not a separate
origin — with four user toggles under **Settings > Interface**, verbatim:
*iframe Sandbox Allow Scripts* (on), *iframe Sandbox Allow Forms* (on),
*iframe Sandbox Allow Downloads* (on), *iframe Sandbox Allow Same Origin*
(**off**). The docs warn that with same-origin on, "script inside a preview is
same-origin with the application, meaning it can reach your session rather than
being confined to the frame." CSP is a deployment env var `IFRAME_CSP`, suggested
`default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'none'`.

Open WebUI also has **Rich UI Embedding**: a plugin function returning an
`HTMLResponse` with the right headers is embedded as an interactive iframe rather
than printed as text
(https://docs.openwebui.com/features/extensibility/plugin/development/rich-ui/).
That is the closest existing analogue to "a tool result that is a live view".

**Licence, verified by reading `LICENSE` on `main`:** not BSD-3 despite looking
like it. It is BSD-3 plus clause 4, which "strictly prohibit[s] … altering,
removing, obscuring, or replacing any 'Open WebUI' branding" except where total
end users "does not exceed fifty (50) within any rolling thirty (30) day period",
or with written permission. **Do not vendor Open WebUI code into Hearthscale.**

### 3.2 LibreChat — MIT (verified, 42.8k stars)

Renders **React, HTML, SVG, Markdown and Mermaid** in a side panel
(https://www.librechat.ai/docs/features/artifacts). Live preview is CodeSandbox
**Sandpack**; the editor moved from Sandpack/CodeMirror to Monaco in PR #12109,
keeping Sandpack for preview only. The deployment cost is quoted in their docs:
add `frame-src 'self' https://*.codesandbox.io` to your CSP, and "by default,
LibreChat connects to CodeSandbox's public CDN, which may also transmit
telemetry"; self-hosting the bundler is the offered fix. Mermaid renders
**directly**, bypassing the bundler, with bounded canvas dimensions on PNG export;
PR #12337 replaced the React-markdown artifact renderer with static HTML.

**Reading for us:** Sandpack buys npm-package React artifacts at the price of an
external bundler origin and telemetry — a non-starter for a local-first product.
LibreChat's own trajectory is *away* from the bundler.

### 3.3 Chatbox — GPL-3.0 (verified, `chatboxai/chatbox`, 41.6k stars)

Renders HTML preview, Mermaid and LaTeX inline from fenced blocks. GPLv3 makes
vendoring unattractive for a shipped desktop client; prior art only.

---

## 4. Inline visualisation: the small end

Two mechanisms, and mature products use both:

**(a) Fenced code blocks the renderer recognises.** Zero model plumbing: the model
writes ` ```mermaid `, ` ```vega-lite ` or a markdown table and the client
renders it. Cheap, works with any model that can follow an instruction, degrades
to visible source on failure, and costs nothing in the tool schema.

**(b) A tool the model calls.** `render_chart({spec})` returns a card. Costs a
tool slot and a JSON schema in every request, but the spec is *validated*, a bad
spec is a tool error the model can repair, and the client fully controls the
visual.

Libraries, licences and versions verified live against the npm registry today:

| library | version | licence | shape |
| --- | --- | --- | --- |
| `mermaid` | 11.17.2 | MIT | text DSL → SVG; `mermaid.render(id, text)` → `{ svg }` |
| `vega-lite` | 6.4.3 | BSD-3-Clause | declarative JSON grammar |
| `vega` | 6.4.0 | BSD-3-Clause | Vega-Lite compiles to it |
| `vega-interpreter` | 2.3.2 | BSD-3-Clause | npm description: "CSP-compliant interpreter for Vega expressions" |
| `chart.js` | 4.5.1 | MIT | imperative config object |
| `@observablehq/plot` | 0.6.17 | ISC | terse marks grammar |
| `recharts` | 3.10.1 | MIT | React components (Claude's choice) |

A whole Vega-Lite spec — the point is that it is small enough for a 7B model to
emit correctly on the first try:

```json
{
  "$schema": "https://vega.github.io/schema/vega-lite/v5.json",
  "data": {"values": [{"month": "Jan", "spend": 120}, {"month": "Feb", "spend": 95}]},
  "mark": "bar",
  "encoding": {
    "x": {"field": "month", "type": "nominal"},
    "y": {"field": "spend", "type": "quantitative"}
  }
}
```

CSP notes for a strict host: the `$schema` URL is metadata and is not fetched at
render time; `vega` compiles expressions with `new Function`, so under a CSP
without `'unsafe-eval'` you must use `vega-interpreter` (which exists for exactly
this case). Chart.js and Mermaid need no `eval`. Mermaid injects `<style>`, so
`style-src 'unsafe-inline'` is required — which Hearthscale's realm CSP already
grants.

---

## 5. Capability gating: how products pick a tool set per model

### 5.1 models.dev — the shared catalogue (MIT)

`https://models.dev/api.json` is the de-facto community model registry; OpenCode
consumes it. **MIT**, data as TOML per provider/model in `sst/models.dev`,
published at three endpoints: `api.json` (providers + models), `models.json`
(provider-agnostic facts), `logos/{provider}.svg`. Verified live: **213
providers, 4.5 MB** in today's `api.json`. A real entry, quoted from the fetched
JSON:

```json
{
  "id": "llama-4-maverick-17b-128e-instruct-fp8",
  "name": "Llama-4-Maverick-17B-128E-Instruct-FP8",
  "family": "llama",
  "attachment": true,
  "reasoning": false,
  "tool_call": true,
  "temperature": true,
  "knowledge": "2024-08",
  "release_date": "2025-04-05",
  "modalities": { "input": ["text", "image"], "output": ["text"] },
  "open_weights": true,
  "limit": { "context": 128000, "output": 4096 },
  "cost": { "input": 0, "output": 0 }
}
```

Only three fields matter for gating: **`tool_call`**, **`limit.context`**,
**`modalities.input`**. Optional: `structured_output`, `status`, `interleaved`.

### 5.2 Cline — Apache-2.0, the richest real example

`apps/vscode/src/shared/api.ts` on `main`, quoted verbatim:

```ts
export interface ModelInfo {
	name?: string
	maxTokens?: number
	contextWindow?: number
	/** Prompt/input token budget reported by the provider. Kept separate from the total context window. */
	maxInputTokens?: number
	supportsImages?: boolean
	supportsPromptCache: boolean // this value is hardcoded for now
	supportsReasoning?: boolean
	inputPrice?: number
	outputPrice?: number
	thinkingConfig?: { maxBudget?: number; geminiThinkingLevel?: "low" | "high"; supportsThinkingLevel?: boolean }
	/**
	 * SDK capability list preserved verbatim at the catalog boundary
	 * (`adaptSdkModelInfo`). Never reconstruct this from the boolean flags
	 * above — those cover only a subset of capabilities (e.g. `tools` has no
	 * boolean), and the SDK treats a populated list as authoritative. Absent
	 * means "capabilities unknown", which SDK checks fail open on.
	 */
	capabilities?: readonly string[]
	modalities?: ModelModalities
	operation?: ModelOperation
	operationModes?: readonly ModelOperationMode[]
}

export interface OpenAiCompatibleModelInfo extends ModelInfo {
	temperature?: number
	systemRole?: "developer" | "system"
	supportsReasoningEffort?: boolean
	supportsTools?: boolean
	supportsStreaming?: boolean
}
```

Two lessons in that comment block: (1) **a capability list beats a pile of
booleans**, and it must be carried verbatim from the source of truth rather than
reconstructed; (2) **absent means unknown**, and Cline's SDK checks *fail open* —
a choice a consent-gated platform should invert.

### 5.3 Continue — Apache-2.0

Two capabilities, autodetected and user-extendable:

```yaml
models:
  - name: My Model - OpenAI-Compatible
    provider: openai
    apiBase: http://my-endpoint/v1
    model: my-custom-model
    capabilities:
      - tool_use
      - image_input
```

`tool_use` **gates Agent mode entirely**. Documented limitation: "you cannot
override autodetection — you can only add capabilities."
(https://docs.continue.dev/customize/deep-dives/model-capabilities)

### 5.4 OpenCode — tiers and per-agent permissions

OpenCode reads models.dev and adds a per-feature tier flag beside
`compat.supportsTools`, for *code mode* (the model writes a short orchestration
program instead of receiving N tool schemas):

- `preferred` — reliably writes orchestration programs; `auto` engages code mode;
- `capable` (or absent) — can run it when forced with `enabled: true`, but `auto`
  keeps normal tool exposure;
- no tool support at all → cannot use code mode; **there is no separate
  "unsupported" tier**.
- "The flag is capability metadata owned by the provider plugin's catalog; core
  only reads the generic compat field."

That is the levels idea in its cleanest published form: a **small enum per
feature, owned by the catalogue, read generically by the core, resolving three
ways (auto / forced / impossible)**.

Tool *access*, separately, is per agent and permission-shaped:

```json
{ "agent": { "plan": { "permission": { "edit": "deny", "bash": "deny" } } } }
```

with `allow` / `ask` / `deny` per tool, wildcard-matched against the underlying
tool name so "the same syntax works for built-ins, custom tools, and MCP tools".
The older boolean `tools: { name: true|false }` field is deprecated in favour of
it. (https://opencode.ai/docs/agents/)

### 5.5 The heuristics people actually use

Synthesised across the four projects; partly inferred:

- **Tool-calling is binary and comes from the catalogue**, never guessed. Where
  unknown, products probe once with a trivial tool and cache the answer.
- **Context window sets the tool budget.** A tool schema is roughly 100–400
  tokens; 30 tools is 6–12k tokens on *every* request. Every product with
  small-model support caps exposed tool count somewhere.
- **Parameter count is not used as a direct signal** by anyone. It acts
  indirectly, through hand-curated allow-lists of known-good local models.
- **Quality of tool calling is in no catalogue.** The public proxies are the
  Berkeley Function Calling Leaderboard (BFCL) V4 — April 2026, reweighted to
  Agentic 40% / Multi-Turn 30% / Live 10% / Non-Live 10% / Hallucination
  (correctly declining to call) 10%, AST-based evaluation
  (https://gorilla.cs.berkeley.edu/leaderboard.html) — and τ-bench for
  policy-adherence in simulated dialogues. Neither is machine-readable per model
  id in a form you can ship, so everyone hand-curates.

---

## 6. Where this lands in Hearthscale (verified against the repo)

- **A per-app realm already *is* the sandboxed surface.**
  `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src\main\realms.ts`
  gives each app a `WebContentsView` with `partition: persist:app-<appId>` and the
  realm preload as its only bridge. The document is served by the daemon at
  `GET /realm/:id` —
  `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\platform\src\server.ts:1185`
  — with a CSP computed from the manifest:

```
default-src 'none';
script-src 'self' 'sha256-<hash of the inline boot script>';
style-src 'self' 'unsafe-inline';
img-src 'self' data:;
font-src 'self';
connect-src 'self' <manifest disclosures.network…>
```

  The inline boot script is hashed into the CSP, so nothing else runs inline.
  This is *stricter* than Open WebUI's `srcdoc` sandbox and equivalent in effect
  to Anthropic's separate-origin design (own partition, own CSP, bridge only).

- **The browser is already an app-published connector**, which is the template.
  `docs/archive/PLATFORM.md` §7.11: the browser is a *plugin* (`isPlugin`,
  `packages/contract/src/app.ts`) that `publishes: { connector: 'browser' }` over
  a third transport `{ kind: 'app', app }`; "the providing app's enablement is the
  connector's lifecycle, tool calls ride the existing app-host channel, and the
  slot, bind card, per-connector grants and tool pinning apply unchanged. No MCP
  process, no new auth path."

- **Model capability metadata already exists in the right shape and has no
  consumer.** `packages/contract/src/control.ts`:

```ts
export interface ModelInfo {
  id: string;
  name: string;
  role: string;
  /** Which tool-call format the model emits — a statement about output
   *  format, never about execution authority. */
  toolCallFormat: 'native' | 'generic' | 'none';
  contextLength: number;
  location?: 'cloud';
}
```

  with `TierBundle { tier: string; version: string; models: ModelInfo[] }` for the
  curated hardware tiers. Verified: `grep toolCallFormat` across the workspace
  finds **only the two type declarations** (`contract/src/app.ts:115`,
  `contract/src/control.ts:40`) — no use site. The two axes every other product
  gates on are already published by `hearthd` and currently ignored.

- **The tool-budget hook exists.** `packages/platform/src/apps.ts:77`:
  `connectors: { slot: string; include?: string[]; max?: number }[]` in
  `AgentSpec`. The shipped `packages/app-sdk/src/index.ts` currently exposes only
  `agent.tools.connectors()` and `ctx.connectors.tools()` with no filter, so
  wiring a budget is an addition, not a rewrite.

- **The prompt composer already takes a window budget**:
  `composePrompt(layers, skills, contextTokens)` with `SKILLS_BUDGET = 0.01` of
  the window for the skills index (`packages/agent/src/prompt.ts`). A tool-schema
  budget is its natural sibling.

- **Tier resolution has a stated home.** `packages/agent/src/types.ts`: "Prompt
  and tool set are resolved at the turn boundary and never mid-stream, so a
  capability granted mid-session needs no reload." A tier computed there behaves
  correctly when the user swaps model mid-session.

- **The fenced-block insertion point is one line.**
  `apps/desktop/src/renderer/src/shell/ChatView.tsx:1875` is
  `<ReactMarkdown remarkPlugins={[remarkGfm]}>{turn.text}</ReactMarkdown>` with
  **no `components` map** — `packages/ui/src/CodeBlock.tsx` exists
  (`{ code, language }`, "the product's only code presentation") and is not yet
  wired in. Adding `components={{ code: … }}` that switches on the fence language
  gives Mermaid and Vega-Lite for free.

- **Transcript cards already exist**: `contributes.toolViews: { tool, kind?:
  'chip' | 'card' }[]`, `contributes.main: { kind: 'own' | 'core-session' |
  'markdown' }`, `packages/ui/src/UnknownPart.tsx` for unregistered parts, and
  `sessions/<id>/files/` "under the artifact budget" (`PLATFORM.md` §10).

---

## Recommendation for Hearthscale

- **Render fenced blocks first — it is a one-file change and it needs no model
  capability at all.** Give `ChatView.tsx:1875` a `components` map that routes
  ` ```mermaid ` (MIT) and ` ```vega-lite ` (BSD-3, with `vega-interpreter`
  because our realm CSP has no `'unsafe-eval'`) to renderers, and everything else
  to the existing `CodeBlock`. Works on a 4B model, degrades to visible source,
  costs zero tool schema, and ships before any tier machinery exists.

- **Make artifacts a file convention, not a protocol — copy Anthropic's second
  generation, not its first.** The agent already has `write`; an artifact is a
  file it writes into the session's `files/` folder with a known extension
  (`.md`, `.svg`, `.mermaid`, `.html`), and the transcript draws a card for it by
  extension. No new tool schema, no new streaming part, no new consent path: the
  write is already gated, logged and attributable. Put Anthropic's
  `artifact_usage_criteria` (>20 lines / >1500 chars / "standalone vs
  conversational"; and explicitly **not** for lists and tables) into the app's
  prompt layer verbatim — it is the accumulated answer to "when is a thing an
  artifact".

- **Give the interactive half to a first-party app that publishes an `artifacts`
  connector**, exactly like the browser plugin: a plugin with no sidebar entry
  whose tools are `artifact_open(handle)` / `artifact_versions(handle)`, whose
  view is the existing `/realm/:id` document with its computed CSP, own storage
  partition and hashed inline boot. Nothing in the contract changes — the
  app-backed transport, the slot, the bind card, per-connector grants and tool
  pinning all apply as written. **No React, no bundler, no Sandpack, no
  CodeSandbox origin** — LibreChat's own direction is away from the bundler and
  its telemetry.

- **Gate on two axes only, from data `hearthd` already publishes.** A tier is a
  pure function of `ModelInfo.toolCallFormat` and `ModelInfo.contextLength`,
  resolved at the turn boundary (`packages/agent/src/types.ts` already fixes
  capability resolution there, never mid-stream):

  | tier | condition | tool budget | unlocks |
  | --- | --- | --- | --- |
  | `none` | `toolCallFormat: 'none'` | 0 | chat + fenced-block rendering |
  | `small` | `'generic'`, or `contextLength < 32_000` | ≤ 8 | core file tools; one connector slot |
  | `standard` | `'native'` and `≥ 32_000` | ≤ 20 | + artifacts, + browser, + multi-slot connectors |
  | `large` | `'native'` and `≥ 128_000` | ≤ 48 | + sub-sessions/specialists, + model-calling artifacts |

  Enforce the budget through the `max` already in `AgentSpec.connectors`. Publish
  the resolved tier on the session's model row so the user sees *why* a feature is
  absent — "this model cannot call tools" beats a silently missing button. Where a
  capability is unknown, **fail closed**: the inverse of Cline's documented
  fail-open, because our tool calls carry consent.

- **The first three unlockable features, in order.** (1) **Artifacts** at
  `standard` — a file the agent writes, rewrites and versions, shown in the
  panel. (2) **`render_chart` as a validated tool** at `standard` — the fenced
  renderer stays for everyone; the unlock is a Vega-Lite schema the runtime
  validates so a bad spec becomes a tool error the model can repair, which is the
  part that needs a good tool-caller. (3) **Model-calling artifacts** at `large` —
  an artifact reaching the local model over the app-host channel, exposed as a
  `hearthscale.use('model')` promise resolving `null` when the tier does not serve
  it.

- **Copy the published-artifact protocol rules verbatim; they are free.**
  `use()` only answers "can this view run it" and permission lives on the call;
  `null` is indistinguishable by design; the namespace is frozen; full-document
  replacement under compare-and-set with `conflict` treated as routine; never
  serialise the live DOM; a non-empty capability object is a full-set declaration
  that revokes what it does not restate; the broker strips and re-attests any
  freshness marker; and connector grants name a **display name plus an explicit
  non-empty tool list**, never "all tools".

## Open questions

- Do artifacts ship at launch at all, or is the launch surface chat + browser +
  connectors with artifacts as the first post-launch unlock? Fenced-block
  rendering is a day's work; the artifacts app is a slice.
- Is an artifact **shareable** — exported to a file, published to a URL, opened by
  a second device? Almost every hard part of Anthropic's design (viewer
  authority, per-viewer billing, "a page declaring `mcp` cannot be shared
  publicly", `not_writer`) exists *only* because artifacts are shared. A
  local-only artifact needs none of it, and that is a large simplification.
- May an artifact call the model, and on whose budget? Locally it is free but it
  occupies the GPU and has no turn boundary; against a cloud provider it spends
  the user's key with no consent card. Refusing runtime model calls entirely is a
  defensible product position.
- Whole-document rewrite (Anthropic) or regex patch list (ChatGPT `update_textdoc`)
  for edits? Patches are far cheaper in output tokens on long documents but need a
  good tool-caller and fail confusingly on a small model — which makes the choice
  itself tier-dependent.
- Do we vendor a curated capability table for cloud models, or read `models.dev`
  (MIT) at build time? Reading it live is a network call the daemon otherwise
  never makes; vendoring it is a staleness problem.
- Should a tier be **overridable** by the user ("give this model everything
  anyway")? Continue allows adding capabilities but never removing them; the
  opposite — a user forcing 40 tools onto a `generic` model — produces bad turns
  the user then blames on the product.
- Does an artifact get **persistence** (a `window.storage` equivalent, scoped per
  artifact, personal only)? It is what turns a chart into a tracker, and it is a
  new durable store with its own quota and its own consent line.
- Is there a third gating axis? Cost and latency are absent from the table today,
  so a cheap cloud model with a small window and an expensive one with a huge
  window are treated purely by size.

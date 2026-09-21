# 02 — Cloud, subscriptions and the model picker

## State against the code — 2026-09-21

Built: slices 1 to 8; the Ollama arms of slice 4 and a real key in slice 6 are
unverified here, and `main` carries the product since 2026-09-14. Built
differently, in full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21": `sessionKey` never landed;
`InferenceError` and its wider code union live in
`packages/platform/src/inference.ts` and `packages/contract/src/control.ts`,
not `generation.ts`; "Direct model operations for apps" is built in substance
as `ctx.inference.run(slot, request)` by plan 01's runtime-extension slice 2,
with job and live-stream semantics and a public contract still open; a
read-only `ctx.models.for(app)` exists where this plan says `ctx.models` is
deleted; an app's inference slots name exact model files (plan 01,
2026-09-20), beside this plan's "no app brings a model", which stands for
agents.

Planned 2026-09-05, revised 2026-09-06. Branch `feat/greenfield`, which merges
to `main` when the rebuild is done. **Nothing in this plan is open.** The
decisions dated 2026-09-05 stand as written; the four that were pending an
explanation — what an app declares about models, how far the picker reverses
"they do not pick models", whether a private per-turn MCP adapter fires the
shelved inward tier, and what a parameter count is for — and the two that came
back after them — what an absent parameter count means, and what an app is
offered when no model on this machine meets its requirement — are all decided
2026-09-06 and dated where they land. The download an enable card offers presses
**the relayed download route plan 01 owns**; this plan names that route and
defines none of its own. The statements in the older documents that this plan
makes false are listed at the end, under their own heading.

## The ask

> lay the groundwork for a cloud solution for inference, i think this should wire directly into hearthp so it can be used together with hearthd local inference, i think we need an internal router/switch then which combines the two endpoints so users can easily switch between cloud input and local input.

> also i would like to build in support to use your Ai subscription such as codex or claude (with claude it may be more difficult since they have strict TOS) but codex should for sure be possible to use, this again should use the separate input so that in theory in the model picker we can switch between all out local models from hearthd, cloud models, ai subscriptions and maybe even also ollama and lmstudio endpoints. that may be the best Solution, our model picker just shows anything that is possible on the device and ofc gated by the type of model that app needs (a chat agent needs chat completion while a music app needs a different kind of endpoint codex doesnt have, you get the idea).

## Where we stand

Drawn from `_research/codebase-providers-agent.md`,
`_research/codebase-canon-digest.md`, `_research/codebase-desktop-shell.md`, and
direct reads of the repository.

**There is one provider and its id is a constant.** The only seam between the
agent and inference is `InferenceProvider.complete(request, signal)` in
`packages/agent/src/types.ts:18-20`, plus `ImageProvider.generateImage` at
lines 23-28. The only implementation is `LoopbackProvider` in
`packages/platform/src/inference.ts:30-138`, an HTTP client over
`http://127.0.0.1:7283`. `InferencePlane` (`inference.ts:152-201`) wraps it,
holds the constant `providerId = 'hearthd:loopback'` (line 156), and resolves
roles by taking the first `role === 'chat'` model from `GET /control/bundle` as
`model` and the first `role === 'utility'` as `summaryModel`. `ResolvedModels`
(`inference.ts:140-148`) is `{ model, summaryModel, contextTokens }`. That is
the whole router today: two roles, first match, one endpoint.

**Per-turn disclosure is broken.** `server.ts:1776, 1830, 1859` write
`options.inference.providerId` into every `assistant.inference` field whatever
`view.model` names. A session set to a cloud model records `hearthd:loopback`.
That contradicts `PLATFORM.md` §5.2 ("**`inference` records the resolved
provider id**, so a turn that left the machine through an app-declared cloud
provider says so") and §10 ("The resolved provider id is on every turn before
the first token").

**The cloud path is two halves that never meet.** The platform parses
`AppManifest.providers` (`packages/contract/src/app.ts:121-126, 169`) and shows
it on the enable card, then ignores it: nothing in `packages/platform` reads
`manifest.providers`, nothing forwards it to `hearthd`, and `consentedFacts`
(`app.ts:306-331`) omits it, so adding a provider never re-asks. `hearthd`
reads its own `shared/plugins/<id>/manifest.json`, lists provider models as
`cloud:<provider>/<model>` with `role: "cloud"`, `context_length: 0`,
`location: "cloud"` (`server.rs:74-99`), proxies them in `cloud_chat`
(`server.rs:552-620`) with a key from its own keychain, and serves a write-only
`POST /control/provider/key` (`server.rs:101-119`) that nothing calls. Two id
namespaces exist (`cloud:`, `plugin:`) and canon names a third (`app:<id>/<model>`,
§10).

**The renderer bypasses the platform.** `apps/desktop/.../Shell.tsx:322-327`
fetches `http://127.0.0.1:7283/control/bundle` directly, with no auth. Local
models are `role === 'chat' && !location`, cloud models are `location === 'cloud'`
(517-524). The chip (1003-1048) shows `LaptopGlyph` or `CloudGlyph`, the model
name in mono uppercase, and a tooltip whose provider label is string-split out
of the id (`modelId.split(':')[1].split('/')[0]`). The menu (1351-1389) has two
`MSection`s, `ON THIS DEVICE` and `CLOUD PROVIDERS`. With a remote engine the
bundle is null, the chip is hidden, and no model can be chosen while the
platform still runs turns.

**Budgets use the wrong window.** `contextTokens` is always the first chat
model's `contextLength` (`inference.ts:184`), even when the session runs another
model or a cloud model whose `contextLength` is reported as `0`. Compaction
(`packages/agent/src/compaction.ts:13-15`), the skills budget
(`prompt.ts:25`) and the tool-definition budget (`server.ts:1960-1988`) all key
on it. `HEARTHSCALE_CTX` is a development environment knob inside the production
resolver (`inference.ts:179-184`).

**Overflow is detected by prose.** `server.ts:1820` runs
`/context size|exceed_context/i.test(step.error ?? '')`, inside the read of
`step.error` at `:1809-1822`. §10 says "Context overflow is
a structured code the compact-and-retry-once path keys on, never a match on the
upstream's prose."

**Tool calls are dropped when a server ends with `stop`.** `finishReason()`
(`inference.ts:219-221`) maps everything but `length` and `tool_calls` to
`stop`; `runTurn` executes only when `finish === 'tool_calls'`
(`loop.ts:128`). Several OpenAI-compatible servers end a tool-call reply with
`stop`.

**`ctx.models` is declared and not implemented.** `packages/app-sdk/src/index.ts:190-194`
types `complete`, `cancel` and `list`; the host `buildContext` has no `models`
member and `apps.ts` has no `models.*` RPC handler. Its `ModelInfo`
(`app-sdk/src/index.ts:57-61`) also diverges from the contract's.

**Contract shapes.** `packages/contract/src/control.ts`: `TierBundle
{ tier, version, models: ModelInfo[] }`; `ModelInfo { id, name, role: string,
toolCallFormat: 'native'|'generic'|'none', contextLength, location?: 'cloud' }`.
`toolCallFormat` is read nowhere. `packages/contract/src/generation.ts`:
`ChatCompletionRequest { model, messages, tools? }` — no session key, no
`stream_options`, no usage on `ChatCompletionChunk`. `ChatMessage.content` is a
plain string; there are no multimodal content parts.

**Routes.** `packages/platform/src/server.ts:280-318` relays
`GET /inference/health|models|usage` to `/control/health|bundle|usage` and
`GET /v1/models` plus `POST /v1/chat/completions` byte for byte.
`/control/usage` does not exist on `hearthd`, so `/inference/usage` is a 503
generator.

**The settings surface.** `apps/desktop/.../settings/pages/Providers.tsx` is 29
lines: `SettingsTitle` plus one `InfoRow` "This device: N models installed" and
one `InfoRow` per cloud provider name split out of an id. `DESKTOP.md` line 245:
"The `Providers` page stays read-only." The nav order (`corePages.tsx:9-17`) is
`general | appearance | keys | providers | connectors | permissions | schedules`.

**Canon that binds.** §1: "They do not pick models, quantizations or context
sizes; they install one app and it works." §2 rule 1: "Inference and action are
separate concerns… `hearthd` never executes a tool." §10: "There is no provider
registration API"; "App-declared cloud providers are declarations; the key
travels… to the inference machine's keychain over a write-only route the
inference project owns"; "Role resolution is the core's; the residency plan and
the prompt cache are `hearthd`'s." §1's disclosure ladder: "An app-declared
cloud provider: opt-in, marked in the model list and on every turn."
`SOMEDAY.md` Inference: "detecting and tunneling existing runtimes (Ollama, LM
Studio)" is deferred. `SOMEDAY.md` Product: "A first-party cloud model offering
inside the bundle… strictly opt-in and visibly separate if it ever exists."
§14 open: "the router taxonomy".

**One dependency already present, and no new one.**
`packages/platform/package.json:17` carries `@modelcontextprotocol/sdk ^1.30.0`,
which ships both the client and the server halves. Nothing else is added.

## What we copy, and from whom

| Source | Licence | What we take | Verified? |
| --- | --- | --- | --- |
| T3 Code, `apps/server/src/provider/*` (`https://github.com/pingdotgg/t3code`, read locally at `C:\Users\Bebob\AppData\Local\t3code-src`) | **Licence not established.** Read for design only; nothing is copied | The posture: **spawn the vendor binary, never own the credential.** The `ServerProviderModel` field set. The picker grouped by configured instance rather than by vendor. A posture and a field set, no code | Source verified by reading it; the licence is not, so no line of it may land in ours |
| `openai/codex`, `codex-rs/app-server-protocol` (`https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol`) | Apache-2.0 | The JSON-RPC-over-stdio method names and shapes: `initialize` / `initialized`, `account/read`, `account/login/*` (which we do **not** call), `model/list` with cursor paging, the item and approval type unions. We generate or vendor types from `codex app-server generate-json-schema` on the machine, not from a hand transcription. | The handshake, `account/read`, `account/rateLimits/read`, `account/usage/read`, `model/list`, `skills/list` and `config/read` are verified. **The turn methods are not** — see the inferred paragraph below |
| Ollama, `docs/api.md` (`https://github.com/ollama/ollama/blob/main/docs/api.md`) | MIT | `GET /api/version` as the liveness probe, `GET /api/tags` for the library, `POST /api/show` for `capabilities` (the only way to learn tool support), and `/v1/chat/completions` for traffic. Honour `OLLAMA_HOST`. | Verified |
| LM Studio, `lmstudio-js` (`https://github.com/lmstudio-ai/lmstudio-js`) and the REST docs | MIT for the SDK and CLI; docs prose is not reusable | `GET /api/v1/models` alone, for `max_context_length`, `capabilities.vision`, `capabilities.trained_for_tool_use`, `type` and `loaded_instances[].config.context_length`; `Authorization: Bearer` when the user enabled Require Authentication. **We adapt, we do not vendor.** | Verified. `GET /api/v1/models` is **LM Studio 0.4.0 or later**; that is the stated floor, and an older install answers 404 with its own message (the adapter design) |
| The discovery rule all three converge on | — | **No port scanning.** Probe the two well-known ports with a short timeout, let the user override the base URL, and treat a refused connection as "not installed" rather than an error. | Verified across three vendors |

Adapted rather than copied: T3's `ModelCapabilities` is a generic list of
`optionDescriptors` that the UI renders as dropdowns. We take the idea that
capabilities are data on the model, and reject the generic descriptor list as
speculative for a first launch — our card carries fixed, named fields.

Inferred, not verified — four things. The first three are confirmed the same
way, by running `codex app-server generate-json-schema` on Simon's machine
before any code is written; the fourth is confirmed against the installed
Ollama, and it is listed here because it decides a visible rule:

1. **The method names that drive a turn.** The digest's verified method set is
   `initialize`, `initialized`, `account/login/*`, `account/read`,
   `account/rateLimits/read`, `account/usage/read`, `model/list`, `skills/list`
   and `config/read`. `turn.started` and `turn.completed` appear only as
   canonical *event* names in T3's own normalised vocabulary, not as app-server
   methods. The adapter design names `thread/start` and `turn/create` as the
   likely pair; the schema decides.
2. **What a turn accepts as input.** Nothing verified shows that a Codex turn
   takes a full model view — a system prompt, prior assistant messages carrying
   tool calls, and `tool` results. Codex supplies its own instructions and emits
   item-typed content rather than one text stream. The mapping from a
   Hearthscale model view onto Codex's input items is stated in the adapter design as a
   proposal and is confirmed or replaced from the schema.
3. **That a thread accepts a per-turn MCP server configuration.** The digest
   confirms MCP-related approval types (`mcp_elicitation_approval`) and an
   `mcp.status.updated` event, which implies MCP support, but the configuration
   path is not quoted.
4. **Whether Ollama reports a context window at all.** The digest's `/api/ps`
   sample carries `expires_at` and `size_vram` and no window, and lists
   `POST /api/show` as returning `model_info` and `capabilities` without
   quoting `model_info`'s contents. That sample does not prove the negative,
   and the adapter design currently builds a visible rule on it: every Ollama row ships
   disabled until the user types a number. So slice 4 opens by calling
   `GET /api/ps` with a model loaded and `POST /api/show` per model against the
   Ollama installed on Simon's machine, and reading the two responses.
   - If `/api/ps` reports the loaded instance's window, that is Ollama's
     effective value and it is used exactly as LM Studio's
     `loaded_instances[0].config.context_length` is. The "listed disabled until
     the user states one" rule, the Ollama **Context window** field on the
     Providers page and the paragraph under discovery that defends it are all
     deleted in the same change.
   - If only `/api/show` reports `model_info.<arch>.context_length`, that is the
     weights' trained maximum and not the allocation, so it is not the window,
     the same way LM Studio's `max_context_length` is not; the stated-number
     rule stands.
   - If neither reports one, the stated-number rule stands unchanged.

If (1) or (2) does not hold, slice 7 stops and Codex is not a provider at
launch. If (3) does not hold, slice 8 stops and Codex stays text-only. (4)
never stops a slice; it decides which of two rules slice 4 builds.

## Design

### The router lives in `hearthp`, and `hearthd` is one provider among several

`packages/platform/src/inference.ts` is replaced by a **provider registry**.
`hearthd` becomes one record in it. No other process routes.

Reasoning: two routers means two disclosure surfaces, two key custodies and two
places that answer "where did this turn run". Choosing between a local engine
and a third party decides whether the user's bytes leave the machine, and every
mechanism that already governs that — consent, grants, the durable log, the
authority record — lives in `hearthp`. `hearthd` keeps what only it can do:
weights, engines, downloads, residency, the prompt cache. This is Simon's
instruction and it is the smaller system.

This reverses `PLATFORM.md` §10's placement of cloud providers in the inference
plane, which is listed at the end among the statements this plan makes false.

### Provider kinds are a closed union of five

```ts
type ProviderKind =
  | 'hearthd'             // a Hearthscale engine: this machine's, or one paired
  | 'ollama'              // a local Ollama endpoint
  | 'lmstudio'            // a local LM Studio endpoint
  | 'openai-compatible'   // any base URL plus an API key
  | 'codex';              // a ChatGPT subscription through `codex app-server`
```

**Five, and Anthropic is not one of them.** A Claude subscription is not a
launch feature, so there is no `claude` kind to be a stub for something nothing
calls (rule 2), no Anthropic dependency, and no naming rule to enforce. The
Deferred entry says what adding the kind would cost and what has to be true
first.

There is no `hearthscale-cloud` kind. Rule 2 forbids a stub for a capability
nothing calls, and pricing is an open area. **The groundwork Simon asked for is
the registry itself**: a first-party cloud offering, when it exists, is one more
record of kind `openai-compatible` whose base URL is ours and whose key an
account mints. That is the whole seam, and it costs nothing to leave empty.

### One id scheme in the catalogue, the log and the UI

`<providerId>/<modelId>`. `providerId` matches `^[a-z0-9][a-z0-9-]*$`; the model
id is everything after the first slash and may itself contain slashes and
colons. Examples: `hearthd/qwen3-4b`, `ollama/llama3.2:latest`,
`lmstudio/google/gemma-4-26b-a4b`, `codex/gpt-5.6-sol`,
`openrouter/anthropic/claude-sonnet-5`.

**A provider id is one path segment**, because the model id is everything after
the first slash. So this machine's engine is `hearthd` and each paired remote
engine is `hearthd-<endpointId8>` — `hearthd-4f2a91b0/qwen3-4b` — rather than a
colon-and-slash spelling that would make the split ambiguous.

Deleted and replaced: `hearthd`'s `cloud:<provider>/<model>` synthesis, and the
practice of splitting a display name out of an id in the UI
(`Shell.tsx:1042`, `Providers.tsx:6-11`). The provider's display label comes
from its record; nothing parses an id for presentation.

**No app brings a model** (decided 2026-09-06), so §10's reserved
`app:<id>/<model>` namespace has no producer and is deleted with `AppModel`
(`packages/contract/src/app.ts:106, 168`). Plan 01 lands that deletion; what an
app states instead is a requirement (the requirement block).

**One carve-out, stated rather than hidden.** `GET /v1/models` and
`POST /v1/chat/completions` keep relaying `hearthd`'s bare ids byte for byte.
§6.3 calls them "the local model endpoint for any program that speaks the
OpenAI API", and that surface is `hearthd`'s catalogue, not the router's: a
program pointed at it is talking to the local engine and must see the engine's
own ids. So the rule is "one scheme in the merged catalogue, the durable log and
every Hearthscale surface; the OpenAI-compatible endpoint stays `hearthd`'s own
namespace".

### The model card, and the engine's own row

Two types, on two wires, and neither pretends to be the other — but only one of
them is this plan's to define.

**The engine row is plan 01's, and this plan does not define one.**
`01-inference-engine.md` deletes `GET /control/bundle`, `TierBundle` and
`ModelInfo` and replaces them with `GET /control/models` answering one
`ModelCatalog` document of `CatalogModel` rows (its catalogue decision and its
delete table: "`contract/src/control.ts`: `TierBundle`, `DownloadProgress`,
`ModelStatus.progress` | `ModelCatalog` and `CatalogModel`"). `CatalogModel`
already carries every field this plan reads: `id`, `name`, `role`,
`plannedContextLength`, `instance.contextLength`, `capabilities.tools`,
`capabilities.vision`, `params`, `state` and `reason`. Defining a second engine
row here would be the compatibility shim rule 3 forbids, so there is none: the
file that defines the engine row is `packages/contract/src/control.ts` and it
belongs to plan 01.

What this plan needs from that row, and what plan 01 must therefore keep: a
window that is what the engine **allocated** rather than what the weights claim,
which is `instance.contextLength` while a model is loaded and
`plannedContextLength` otherwise; `capabilities.tools` and `capabilities.vision`
as booleans the engine reports rather than prompt-side protocol names; `params`
as the parameter count the GGUF publishes, `null` where it publishes none; and
`role` as a closed union whose members this plan maps in the adapter design.
Plan 01 deletes `toolCallFormat` for the same reason this plan would have — two
declarations, no reader — and deletes the `plugin_extensions` and
`PluginManifestFile` paths that synthesise rows outside that union.

**`ModelCard` is registry-only.** No daemon serves it. Only `hearthp` can build
one, because a card carries the provider-prefixed id and the location, which are
facts about the record, not about the model.

```ts
type ModelKind = 'chat' | 'embedding' | 'image';

interface ModelCard {
  /** `<providerId>/<modelId>`; globally unique across every provider. */
  id: string;
  provider: string;
  name: string;
  /** The endpoint shape. An app declares the kind its agent needs. */
  kind: ModelKind;
  /** Derived from the resolved host for every kind that has one, whatever the
   *  kind: `127.0.0.1`, `::1` and `localhost` give `local`; a private or
   *  link-local address, a `.local` name and a single-label host name give
   *  `lan`; every other host gives `cloud`. `codex` has no host — the binary
   *  reaches the vendor — so its cards are `cloud` as a property of the kind.
   *  Recomputed whenever a base URL changes. */
  location: 'local' | 'lan' | 'cloud';
  /** The effective window, in tokens. Absent when neither the provider nor
   *  the record states one; a card with no window is never offered.
   *  Corrected to the engine's own `usage.promptTokens` once a turn has run
   *  on this card. */
  contextTokens?: number;
  /** Whether the model accepts request-side tool definitions. */
  tools: boolean;
  /** Whether the model accepts image content parts. */
  vision: boolean;
  /** The model's own parameter count, in the raw unit plan 01's catalogue row
   *  states — a 4-billion-parameter model carries `4022458880`, never `4`.
   *  Absent when neither the provider nor the maintained table states one.
   *  Absent is not zero: on a `cloud` card it is what the vendor publishes,
   *  which a strength gate admits, and on any other card it is a gap, which
   *  withholds. */
  params?: number;
}
```

**`kind` is three members because three are reportable today.** Ollama and LM
Studio both report embeddings, and `hearthd` reports an image role, so all three
have a producer and the picker filter has something to do. `audio` and `video`
have neither producer nor consumer, and rule 2 forbids a stub for a capability
nothing calls. `kind` names an *endpoint shape*, not a medium — which is why
`audio` could not be one member anyway: speech-to-text, text-to-speech and music
generation are three request shapes. Simon's music app declares a kind that does
not exist yet; the Deferred entry says what adding one costs.

**`vision` and `params` are on the card because something reads them** (decided
2026-09-06). `vision` is what plan 01's described-image path keys on: when the
**resolved** card cannot take image parts, `hearthp` describes the image with the
vision model before the turn, so the resolver must know which of the two a card
is. `params` is what plan 04's `delegate` gate keys on. Both follow the `tools`
rule for where a value comes from: a provider that reports the fact supplies it,
a record the user created carries what the user stated, and nothing is guessed.
What absence *means* differs by field, and each field says so where it is
defined: an unreported `vision` is a plain no, and an unreported `params` is
unknown. `minContext` stays gone: no manifest declares one, and a card with no
window is already refused.

**An absent count is unknown, and on a hosted card unknown qualifies** (decided
2026-09-06). `delegate` and every other strength-gated capability are admitted on
a card at or above a hundred billion parameters, and on a `location: 'cloud'`
card carrying no count at all: no closed vendor publishes a count for its own
models, so there the absence is what the vendor states rather than a figure we
failed to read, and a model reached that way is above the bar by the reasoning
that set it. A card that runs on a machine is the other case — a GGUF always
states its own size, so a `hearthd` card without a count does not exist, and a
bring-your-own runtime row reporting none has a gap rather than a fact and
withholds the tool. Ollama states `details.parameter_size` and LM Studio
`params_string`, so that gap is rare. Plan 04's `admitTools` therefore reads two
card fields, `params` and `location`, and nothing else about where a model runs.

**`roles` is not on the card.** Only `hearthd` reports a role, so a `roles` array
on a card would be empty for every kind but one, and a user who set `roles.chat`
to an Ollama model would contradict it. The card carries `kind`; the user's
`roles` map in `providers.json` carries the choice, and `PUT /inference/role/:role`
enforces `kind: 'chat'` on both roles. Role resolution needs nothing more.

**`state` is not on the card either.** The `provider/changed` event fires
on a provider add, edit, removal or status change, and on nothing else — not on
a model loading or unloading inside a runtime we do not own. A residency mark
would therefore show whatever the last probe happened to see. §10 already decides
the right mechanism — `model/residency` on the event stream — and it is
unimplemented. The mark is deferred with that as its trigger. Residency is still
*read* by the probe, for one reason only: it is where a runtime's effective
context window lives — certainly LM Studio's, and possibly Ollama's, which is
the fourth unverified item above.

**The window rule, in three sentences.** A card's `contextTokens` starts as the
effective window the provider reports; a provider that reports none takes it
from `ProviderRecord.contextTokens`, which the user states on the Providers
page; a card that still has no window is listed in the picker **disabled**, with
the reason in words, and no role may name it. **The provider's number is only
ever an estimate, and the engine's own count replaces it.** The first turn that
runs on a card reports `usage.promptTokens` on its final chunk, and from then on
that measured value — plus what the loop appended after it — is what the budgets
key on, which is what §15 rule 10 and §10's "the engine's effective value, never
the catalogue's claim" both require. That matters most where a runtime loads on
demand: LM Studio's JIT loading means a probe of a not-yet-loaded model sees no
instance, so the first turn is budgeted from the user's stated number and the
second from the engine's. Until a card has a measured value the composer's ring
draws nothing at all (the picker), because §15 rule 7 forbids presenting a derived
number as a live measurement, and the `context_overflow` compact-and-retry path
is what catches a first-turn estimate that was too generous.

A window of zero was the alternative and it does not work. `toolBudgetRefusal`
(`packages/platform/src/server.ts:1961-1988`) computes
`budget = floor(0 * 0.25) = 0`, so any non-empty tool set refuses the turn with
`assistant { stop: 'refused' }`. `maybeCompact` (`packages/agent/src/compaction.ts:39`)
tests `tokensBefore <= contextTokens * 0.7`, so a zero window compacts on the
first message and on every turn after. `composePrompt`'s skills budget
(`packages/agent/src/prompt.ts:25`) drops every skill description. A card with no
window is unusable, so it is shown as unusable.

### The provider record and where it is stored

**The file holds only what a user authored. Everything else is derived at every
daemon start.** This machine's `hearthd` is always present, Ollama and LM Studio
are probed on their well-known ports, and the `codex` binary is looked for on
PATH — none of those needs writing down, because the next start recomputes them.
What cannot be recomputed is what the user did: an `openai-compatible` record, a
remote engine the user paired and picked, an override on a derived record, the
role defaults, and a model picked for one app instead of left automatic. So
`<data>/providers.json`, owned by `hearthp`, is:

```jsonc
{
  // Records the user created: an OpenAI-compatible endpoint, or a paired engine.
  "providers": [
    { "id": "openrouter", "kind": "openai-compatible",
      "label": "OpenRouter", "baseUrl": "https://openrouter.ai/api/v1",
      "contextTokens": 200000, "tools": true, "vision": true },
    { "id": "hearthd-4f2a91b0", "kind": "hearthd", "label": "Studio PC",
      "remote": { "endpointId": "4f2a91b0…", "name": "Studio PC" } }
  ],
  // Overrides on derived records, keyed by the derived id. Every field optional.
  "overrides": {
    "ollama":   { "contextTokens": 32768 },
    "lmstudio": { "baseUrl": "http://192.168.1.40:1234" },
    "codex":    { "binPath": "/opt/homebrew/bin/codex" }
  },
  "roles": { "chat": "hearthd/qwen3-4b", "utility": "hearthd/qwen3-0.6b" },
  // One entry per app whose user picked a model instead of leaving it automatic.
  "apps": { "ash": "lmstudio/google/gemma-4-26b-a4b" }
}
```

```ts
interface ProviderRecord {
  id: string;
  kind: ProviderKind;
  /** False for every record the user created; true for this machine's
   *  `hearthd`, a probed runtime and the subscription binary. A derived record
   *  is not in the file, is recomputed at every daemon start, and cannot be
   *  removed. */
  derived: boolean;
  label?: string;
  baseUrl?: string;
  /** The window every card from this provider takes when the provider itself
   *  reports none. Stated by the user; never invented. */
  contextTokens?: number;
  /** Only `openai-compatible`: whether its models take request-side tool
   *  definitions, and whether they take image content parts. Stated on the Add
   *  form; the endpoint cannot say. */
  tools?: boolean;
  vision?: boolean;
  /** Only a `hearthd` record for another machine: the endpoint id the core
   *  dials over iroh, and the machine name the user was shown when they
   *  paired it. This machine's own engine record has none. */
  remote?: { endpointId: string; name: string };
  /** Only `codex`: an absolute path to the binary, for a daemon that did not
   *  inherit the login shell's PATH. */
  binPath?: string;
}
```

Three things follow, and each closes a hole a persisted record would have left.
A runtime the user uninstalls leaves **nothing** behind — no permanently broken
row, no stale `not-installed` record to explain. `DELETE /provider/:id` means
one thing and always works: it removes a record the user created. And a record
the user never made cannot be deleted, so the Providers page offers **Remove**
on exactly the rows `DELETE` accepts, which is what that page draws.

**Where `roles.utility` comes from, and why `roles.chat` is not seeded.** The
first time the `hearthd` probe succeeds and `roles.utility` is absent from the
file, the registry writes it from the engine's own catalogue: the first `role:
'utility'` row. Compaction and titling are the core's own work, no app asks for
them, and the small model is the right one — so a seed is the honest default and
the user may change it. `roles.chat` is **not** seeded and starts absent, because
a seeded chat default would pre-empt the automatic pick and every app would run
on whichever row the engine happened to list first (role resolution).
`roles.chat` therefore means one thing only: a preference the user set across
apps. The seeding rule keys on the probe rather than on a "has this been seeded"
flag, so deleting `roles.utility` while `hearthd` is reachable re-seeds it on the
next start; if the probe never succeeds, the file carries no `roles` and a turn
needing `utility` refuses with the reason in words rather than guessing.

**Keys are never in the file, and there is no `keyRef`.** A key goes to the
existing keychain store (`packages/platform/src/secrets.ts`,
`KeychainSecretStore`, already namespaced by data root) under the account name
`provider:<id>` — derived from the record's id, because storing a value the file
can compute is two sources for one fact. That store needs no code change, only a
caller. A key is written once and never read back out of a route.

**This machine's `hearthd` record is derived and not removable, and a remote
engine is a second record beside it.** The local engine needs no account and no
sign-in: `hearthp` finds it on loopback, as it does today. An account exists so
that an engine on *another* machine can be found and dialled, and pairing one
(plan 03) is what creates a second `hearthd` record — `hearthd-<endpointId8>`,
holding the endpoint id and the machine name the user was shown. The registry
dials it over iroh exactly as `boot.ts:159-194` does today and hands the proxy's
loopback URL to the adapter; the cards it serves carry `location: 'lan'`,
because the bytes leave this computer for another machine the user owns, and the
chip and the pre-turn layer must both say so.

**Two compute sources run at once, and that is the point of a registry.** The
local engine and each paired remote engine are separate records: both are probed,
both merge their models into the one catalogue, both appear in the picker under
their own heading, and either may be a role default. Nothing swaps, so nothing
has to be swapped back. `<data>/inference.json` is deleted rather than reshaped —
one file holds provider configuration — and a remote record is removed like any
record the user created, which detaches that engine and leaves the local one
alone.

**The subscription record is derived and is never added by hand.** There is no
base URL and no key to type, so the Add provider form cannot make one. Instead
the registry looks for the `codex` binary at daemon start — on PATH, or at
`overrides.codex.binPath` when the user set one — and derives the record either
way. When the binary is found the row carries the account state (the adapter
design). When it is not found the row is present, reads "Not found on PATH" and
carries a **Choose binary** path field and **Check again**; that path is the one
field the user may author on a derived subscription record, and it is written to
`overrides`. A row is shown rather than hidden because a daemon started from
Finder, launchd or a desktop session does not inherit the login shell's PATH, so
`codex` under `/opt/homebrew/bin`, `~/.local/bin` or an nvm prefix probes as
absent on a machine where the user is signed in and the binary works. Hiding the
row there leaves a signed-in user with nothing to look at and nothing to press.

The registry holds, in memory per record:

```ts
interface ProviderState {
  record: ProviderRecord;
  provider: InferenceProvider;
  /** Present only on a record whose kind can serve `kind: 'image'` cards. */
  image?: ImageProvider;
  models: ModelCard[];
  status: 'ready' | 'unreachable' | 'unauthenticated' | 'not-installed' | 'error';
  message?: string;      // shown verbatim on the Providers page
  checkedAt: number;
}
```

`not-installed` is its own status because the message differs and so does the
remedy: T3 distinguishes a spawn failure ("Codex CLI (`codex`) was not found on
PATH") from a protocol failure precisely so the row can say which, and here the
first offers **Choose binary** while the second offers **Check again**. A
provider whose `create` or probe fails becomes an `error` record with a message.
It never throws into a boot path or a turn. That is ordinary runtime error
handling, not a fallback.

**The `create_image` core tool resolves through the same registry, and it
resolves late.** `packages/platform/src/apps.ts:1012-1016` registers the tool
inside the `tools.image` RPC, and Ash's backend calls `await ctx.tools.image()`
unguarded inside `activate` (`backend.js:29` in **Ash's own repository**, which
plan 04 slice 1 moved out of this tree; it is `bundled/chat/backend.js:29` in the
tree today). So the registration must never fail: `imageTool(this.options.inference.provider)` becomes
`imageTool(registry)`, the tool holds the registry rather than a resolved
provider, and the resolution happens inside `execute` — the `image` member of
the record serving the first `kind: 'image'` card, in `roles`-independent
catalogue order. `hearthd` is the only kind that serves one today. A machine whose
`hearthd` probe has not yet succeeded therefore starts Ash normally, and starts
generating images the moment `hearthd` answers, because nothing was composed
once at boot. When no image card exists the one tool call fails with "no image
model is available" and the turn continues; §7.9 already allows a core tool to
fail with a named error, and the provider record's own rule stands — it never
throws into a boot path.

### The common request, stream and tool-call shape

`InferenceProvider.complete(request, signal): AsyncIterable<ChatCompletionChunk>`
stays. Every provider maps into it.

**Plan 01 lands most of this shape for one provider; this plan generalises it to
many.** `01-inference-engine.md` slice 3 owns `sessionKey` on the request,
`usage` on the final chunk with `stream_options: { include_usage: true }`,
structured error codes with the prose match at `server.ts:1820` deleted, tool
calls executing whatever the finish reason (`loop.ts:128`), and the per-model
`contextTokens` that `toolBudgetRefusal`, `maybeCompact` and `composePrompt`
key on. This plan does not rebuild any of it. What it adds is what only exists
once there is more than one provider: the codes a third party can raise, the
provider on the error, the record status those codes drive, and the provider id
on the durable entries. The shapes below are stated in full so the design is
readable in one place; the change lists in the build order name only this plan's
half.

Three additions to `packages/contract/src/generation.ts`:

```ts
interface ChatCompletionRequest {
  model: string;            // the bare model id, provider-local
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  /** Stable per session, so an engine can pin a session to a slot (§10).
   *  An adapter input, not a wire field. */
  sessionKey: string;
}

interface ChatCompletionChunk {
  id: string;
  model: string;
  delta: Partial<ChatMessage>;
  finishReason?: 'stop' | 'length' | 'tool_calls';
  /** Present on the final chunk when the upstream reports it. */
  usage?: { promptTokens: number; completionTokens: number };
}

class InferenceError extends Error {
  code: InferenceErrorCode;
  provider: string;
}

type InferenceErrorCode =
  | 'context_overflow'    // read at server.ts:1820; drives compact-and-retry-once
  | 'auth'                // sets the record's status to `unauthenticated`
  | 'rate_limit'          // shown verbatim in the refusal; the record stays `ready`
  | 'unavailable'         // sets the record's status to `unreachable`
  | 'tools_unsupported'   // refuses the turn; the record's `message` holds the
                          // upstream's text and the Providers row shows it
  | 'other';              // shown verbatim; the record stays `ready`
```

Every code has a named consumer above; a code that gained none would be deleted.
`tools_unsupported` is raised by an `openai-compatible` endpoint that rejects a
request carrying `tools`, which is the only kind whose tool support is a user's
claim rather than a provider's report (the adapter design).

**No code edits a value the user typed.** `contextTokens` and `tools` are stated
inputs — "Stated by the user; never invented" in the provider record — and §15
rule 5 says "A tool's own claims never decide policy for anything arriving from
outside". An upstream 400 is exactly something arriving from outside, and the
same 400 comes back from a wrong base URL and from a wrong model id, so treating
it as proof about tool support would silently flip a toggle for the wrong
reason. So `tools_unsupported` refuses the turn with the reason in words, writes
the upstream's text into the record's `message`, and leaves `tools` as the user
set it. The Providers row then shows the user's claim and the endpoint's answer
side by side, and the user clears the toggle.

**`sessionKey` is an adapter input, not a wire field.** Only the `hearthd`
adapter puts it in the request body, because §10 makes it `hearthd`'s mechanism:
"a stable session key so `hearthd` can pin a session to an engine slot; the
mechanism is `hearthd`'s". Every other adapter takes it and does nothing with
it — Ollama, LM Studio and a hosted OpenAI-compatible endpoint have no such
field, and a strict endpoint rejects an unknown top-level key with a 400. It is
required rather than optional because the contract "breaks loudly"
(`AGENTS.md:49-64`), and an optional field with an invented default is what canon
forbids.

**The error must reach the caller, so the turn step carries it.**
`packages/agent/src/loop.ts:38-44`'s `finished` step gains
`code?: InferenceErrorCode`, and the loop's error path (`loop.ts:113-118`) sets
it from an `InferenceError`. Without it there is no path from an adapter to
`server.ts`: `runTurn` yields `finished { reason, error?: string, partialText? }`
and `server.ts:1809-1819` reads `step.error`, a flattened string.

Four defects close with all this. The first two are plan 01's to close for the
one engine; this plan extends each to every adapter:

- `server.ts:1820`'s prose match is replaced by `step.code === 'context_overflow'`.
  Every adapter classifies its upstream's error: OpenAI's
  `context_length_exceeded`, LM Studio's `contextLengthReached` stop reason,
  Ollama's message, llama-server's non-2xx.
- `loop.ts:128` becomes `executing = calls.length > 0`. A server that ends a
  tool-call reply with `stop` now works.
- `usage.promptTokens` from the final chunk is stored on the `assistant` entry
  (`AssistantEntry` in `packages/contract/src/platform.ts:207`), and
  `maybeCompact` measures the newest stored value **plus an estimate of what the
  loop appended since** — which is §15 rule 10's own sentence — rather than
  re-counting the whole view. The stored number also corrects the card's
  `contextTokens` (the model card), so the second turn on a JIT-loaded LM Studio model is
  budgeted from the engine rather than from the user's estimate.
- A provider's status stops being a guess: the code that ended a turn updates the
  record, so the Providers page and the picker agree with what just happened.

### Adapters: one HTTP family, one process family

**`HttpProvider`** — one class, four kinds, and it implements **both** contract
interfaces. It is the present `LoopbackProvider` generalised: base URL, optional
`Authorization: Bearer`, SSE parsing, the 60 s idle deadline
(`IDLE_DEADLINE_MS`), tool-call fragment accumulation. It always sends
`stream_options: { include_usage: true }`; llama-server and Ollama already emit
usage on the last chunk and ignore the flag, LM Studio and OpenAI need it. It
also implements `ImageProvider.generateImage` over
`POST /v1/images/generations`, exactly as `LoopbackProvider` does today
(`inference.ts:30, 50-60`), and the registry attaches that half as
`ProviderState.image` **only for the `hearthd` kind**, because that is the only
kind that serves a `kind: 'image'` card. The name `LoopbackProvider` is deleted
— it is no longer loopback-only.

Catalogue per kind:

| Kind | Catalogue call | `contextTokens` | `tools` | `location` |
| --- | --- | --- | --- | --- |
| `hearthd` | `GET /control/models` (plan 01's catalogue document) | `instance.contextLength` while the model is loaded, else `plannedContextLength` — never `maxContextLength`, which is only what the weights claim | `capabilities.tools` | from the resolved host: `local` for this machine's engine, `lan` for a record with `remote` set |
| `ollama` | `GET /api/tags`, then `POST /api/show` per model cached by digest | **the record's `contextTokens`**, unless the fourth unverified item lands a reported window | `capabilities` contains `"tools"` | from the base URL host |
| `lmstudio` | `GET /api/v1/models` (LM Studio 0.4.0 or later) | `loaded_instances[0].config.context_length` when an instance is loaded, else the record's `contextTokens` | `capabilities.trained_for_tool_use` | from the base URL host |
| `openai-compatible` | `GET /v1/models` | the record's `contextTokens` | the record's `tools` | from the base URL host |

The two capability fields come off the same call:

| Kind | `vision` | `params` |
| --- | --- | --- |
| `hearthd` | `capabilities.vision` | plan 01's `params`, read from the GGUF metadata and `null` where the file publishes none |
| `ollama` | `capabilities` contains `"vision"` | `details.parameter_size` on `GET /api/tags` — `"3.2B"` read as a raw count |
| `lmstudio` | `capabilities.vision` | `params_string` on `GET /api/v1/models` — `"26B-A4B"` read as its total, 26B |
| `openai-compatible` | the record's `vision` | the maintained model table |
| `codex` | the maintained model table | the maintained model table |

Both runtimes state a rounded string in a call the adapter already makes, so a
bring-your-own runtime's rows carry a count as the engine's own do.

**The maintained model table is a small file in our source**,
`packages/platform/src/model-table.ts`, keyed by the model half of a card id. It
exists because a hosted endpoint reports neither a parameter count nor image
support, and `GET /v1/models` never will. It carries what the vendor itself
publishes about a named model and nothing else: a count where the vendor states
one, which is what holds a small open-weight model behind a hosted endpoint below
the bar; **`null` where it states none**, which is most closed vendors, and on a
hosted card that silence admits `delegate` rather than guessing at the model's
class; and no `vision`, which costs a card nothing, because an image is described
before the turn instead. **It adds no field of its own.** A "strong enough" mark
would be a table of our opinions, a claim dressed as a fact, stale the day a
vendor changes a model behind an unchanged id, so the gate reads what the card
already carries and nothing else. The table is maintained by us and refreshed at
a release; fetching it from a URL is a Deferred item, since that is phoning home
and §1 says "no telemetry, ever".

**Why the catalogue's claim is never the window.** LM Studio's
`max_context_length` is what the weights support (262144 in the sample) while
the loaded instance's `config.context_length` is what was actually allocated
(4096 in the same sample); a session budgeted at the first number against the
second overflows on the first long turn. LM Studio also loads on demand: with
JIT on — the default — `/api/v1/models` lists every downloaded model and
`loaded_instances` is empty until the first request, so the common first turn is
budgeted from the user's stated number against whatever LM Studio then
allocated. That is why the measured `usage.promptTokens` is the authority from
the second turn on (the model card) and the `context_overflow` compact-and-retry path
catches the first.

Ollama may be worse and the plan does not pretend to know:
`OLLAMA_CONTEXT_LENGTH` defaults to `0`, meaning Ollama picks 4k, 32k or 256k by
VRAM, and the digest's `/api/ps` sample reports `expires_at` and `size_vram` and
no window. The digest does not establish that no route reports one, so slice 4
opens by reading `GET /api/ps` and `POST /api/show` against the installed Ollama
(the fourth unverified item above). Until that answer exists the design is the
conservative one: Ollama's window is the record's stated number, and until the
user states one its cards are listed disabled with "This runtime does not report
its context window. Set one in Settings → Providers." If `/api/ps` reports the
loaded instance's window, that rule and the field it needs are deleted in slice
4 and Ollama is treated exactly like LM Studio.

**LM Studio's version floor is stated, not discovered.** `GET /api/v1/models` is
LM Studio 0.4.0 and later. There is no fallback to `/api/v0/models` or
`/v1/models`: two catalogue shapes for one runtime is the compatibility branch
rule 3 forbids. A 404 on the probe therefore gets its own message rather than a
bare protocol error — "This LM Studio is older than 0.4.0. Update it, or add it
by hand as an OpenAI-compatible provider." — which is the same reasoning that
keeps `not-installed` separate from `error`.

**Why `openai-compatible` states its tool support.** `GET /v1/models` reports
neither a window, nor tool support, nor image support. Claiming `tools: true`
for an endpoint that reports nothing is the same invented default this plan rejects for
`toolCallFormat: 'generic'` — and it is worse, because the picker filters on
that field, so a model that takes no request-side tool definitions would be
offered to Ash. The window, the tool toggle and the image toggle are all fields
on the Add provider form, and an untouched toggle is a stated "no". When an
endpoint rejects a request carrying `tools` anyway, the adapter raises
`InferenceError { code: 'tools_unsupported' }` and the turn is refused with the
upstream's own words; the record keeps the value the user typed and shows the
contradiction on its row (the request shape).

`kind` mapping: `hearthd`'s `CatalogModel.role` maps as a closed set. `chat` and
`utility` give `kind: 'chat'`; `image` gives `kind: 'image'`; `vision` gives **no
card at all**, because the vision model is the core's described-image helper,
resolved by plan 01's description path from the catalogue's own `visionModel`
field and never a card a session runs on. `embedding` has no `hearthd` producer
until the first memory work, so an `embedding` card comes only from a runtime the
user brought (slice 4): Ollama `capabilities` containing `"embedding"`, and LM
Studio's v1 `type` of `"embedding"`, its other value being `"llm"`. A role
outside that set is a contract violation that breaks loudly rather than being
mapped to `chat`. `hearthd` serves no other role after plan 01: today's
`role: "cloud"` rows (`server.rs:86-97`) and `role: "plugin"` rows
(`manifest.rs:147-151`) are both deleted, the first by this plan's slice 1 and
the second by plan 01, which removes `plugin_extensions`, `enabled_plugins`,
`PluginManifestFile` and `PluginModelEntry` outright.

**LM Studio's bearer token.** LM Studio has a Require Authentication setting; a
server with it on answers 401 to every call. A discovered `lmstudio` record
therefore gets the same write-only key field as a cloud record, stored under
`provider:<id>` like every other key, and a row that reads `unauthenticated`
tells the user to paste the token from LM Studio's own settings.

**`CodexProvider`** — one long-lived `codex app-server` child, spawned lazily on
first use, newline-delimited JSON-RPC on stdin and stdout.

```
spawn: codex app-server          (no CODEX_HOME override; the user's own ~/.codex)
-->  initialize { clientInfo: { name: "hearthscale", title: "Hearthscale", version },
                  capabilities: { experimentalApi: true } }
<--  { userAgent, codexHome, ... }
-->  initialized {}                                          (notification, no id)
-->  account/read
<--  { account, requiresOpenaiAuth }
       account present                      -> status ready, label from planType, email shown
       null and requiresOpenaiAuth          -> status unauthenticated,
                                               message "Sign in with `codex login`, then check again."
       null and not required                -> status ready, no account line
-->  model/list { cursor? }                                  (loop until nextCursor is absent)
```

**We never call `account/login/start`.** The credential stays inside OpenAI's
binary; Hearthscale never sees a token, never writes `auth.json`, never reads
it. That is T3's posture, and it is one of the three constraints the decision to
ship Codex rests on: no login flow of ours, no touching `auth.json`, and no
unattended turn.

**The turn mechanism is the inferred part.** The proposal is: one Codex thread
per turn — `thread/start` → `turn/create` carrying the model view as input items
→ stream `content.delta` events mapped to `ChatCompletionChunk.delta.content` →
`turn.completed` → close. Stateless behind the same seam, at the cost of one
extra RPC round per turn; Codex's own prompt cache keys on the prefix, so
nothing is lost that matters. Neither method name is in the research, and neither
is the input item shape a turn accepts for a system prompt, prior assistant
messages carrying tool calls, and `tool` results. Slice 7 opens by reading them
out of `codex app-server generate-json-schema` on Simon's machine, and the
mapping from a Hearthscale model view onto Codex's input items is written then.
If a Codex turn cannot take a full model view, slice 7 stops.

Approval requests from the Codex agent (`command_execution_approval`,
`file_change_approval`, `exec_command_approval`, `apply_patch_approval`) are
**denied**, with the reason "Hearthscale runs tools; this agent may not." This
keeps §2 rule 1 intact: the process holding the model executes nothing.
`model/list` reports no context length, so a Codex card's window is the record's
stated `contextTokens` and the row on the Providers page asks for it.

**The process provider's failure design.**

- **The handshake has a 10 s deadline** (T3's `AUTH_PROBE_TIMEOUT_MS`). A spawn
  failure gives `status: 'not-installed'` with the message "Codex CLI (`codex`)
  was not found on PATH." A handshake that starts and stalls gives
  `status: 'error'` with the protocol message. The two are never merged, because
  the remedies differ.
- **A turn has the same 60 s idle deadline as `HttpProvider`.** §10 requires it:
  "Sixty seconds with no progress signal … aborts the request and ends the turn."
  For a child process the progress signal is any JSON-RPC line on stdout.
- **Cancellation ends the thread, never the child.** `complete` takes an
  `AbortSignal` and the composer has a stop button. `HttpProvider` aborts its
  fetch; a process provider instead sends the thread's own cancel or interrupt
  method and closes the thread, and the child survives for the next turn. The
  method name is read out of `codex app-server generate-json-schema` alongside
  the other inferred names in slice 7's first step. The loop abandoning a turn
  after a tool error takes the same path.
- **Lifecycle.** One child per record, spawned lazily on first use, killed at
  daemon shutdown, killed when the record's probe is re-run after an `error`,
  and killed when a subscription binary that was present is no longer found at a
  daemon start. A child that exits mid-turn ends the turn with
  `InferenceError { code: 'unavailable' }` and sets the record to `unreachable`;
  the next use spawns a fresh child. No orphan survives the daemon.
- **Binary resolution, and the two ways it fails.** On Windows, `codex`
  installs as a `.cmd` shim and `child_process.spawn` cannot start a
  `.cmd` without the extension or a shell; the rule is to resolve the name
  against `PATHEXT` and spawn the resolved absolute path, never a bare name and
  never `shell: true`. On macOS and Linux the failure is the opposite one: a
  daemon started by launchd, Finder or a desktop session inherits a minimal PATH,
  so a binary under `/opt/homebrew/bin`, `~/.local/bin` or an nvm prefix is not
  found although it works in the user's terminal. Both resolve the same way —
  `overrides.<id>.binPath` wins when set, PATH is searched otherwise, and the
  row says which of the two states it is in (the provider record). The same
  resolution answers "is it installed" for the derived-record rule.

### The tool bridge is an adapter, not an inward MCP tier

**Decided 2026-09-06.** Slice 8 runs one MCP server of ours, and it does not
fire §8's shelved inward tier. §8 shelves a *tier*: a public, stable tool
surface an app author could write against instead of TypeScript. This is a stdio
server spawned per turn, reachable only by the `codex` child the core spawned,
exposing exactly that turn's admitted tools under names that change with the
turn, and gone when the turn ends. It is recorded in §8 as one named exception
with that confinement written down, and `SOMEDAY.md`'s inbound-server entry
stays unfired with its trigger intact — the first app whose author cannot write
TypeScript.

This is what makes a ChatGPT subscription usable at all: without it Codex is
text-only and Ash, which needs tools, cannot run on it.

### Role resolution, and what compaction runs on

Two roles, `chat` and `utility`, unchanged from canon. A session turn resolves
in order, and the first step that names a usable card wins:

1. **The session's newest `settings.model` entry**, when the session has one. If
   that id names no card in the merged catalogue, or names a card with no window,
   **the turn is refused** — `assistant { stop: 'refused' }` with the reason in
   words: "The model this session uses, `ollama/llama3.2`, is not available:
   Ollama is not reachable. Pick another model." It is never rerouted. A user who
   chose a local model and then closed Ollama must not have the next message run
   on a cloud provider because a role default happened to name one; a silent swap
   is exactly the fallback rule 3 forbids, and the tool-set rule already says so
   for scheduled turns.
2. **The app's own model**, `apps.<appId>` in `<data>/providers.json`, when the
   user picked one on that app's settings page. If it names no card, or a card
   that no longer meets the app's requirement block, the turn is refused the same
   way and points at that page.
3. **Otherwise the automatic pick**: the best card on this machine that meets the
   app's requirement block, by the ordering stated with the block.
4. **When no card meets the block the turn is refused**, with the requirement in
   words: "Ash needs a chat model that takes tool definitions. Nothing on this
   machine does. Install one, or add a provider in Settings → Providers."

Steps 1 and 2 name a card a person chose for this session or this app, so an
unusable one is refused and never replaced — a silent swap is exactly the
fallback rule 3 forbids, and the tool-set rule already says so for scheduled
turns. Step 3 is not a swap: nobody chose anything there, and the pick is what
the app asked for.

`utility` resolves against `roles.utility` in one step, refusing when it is
absent or names no card and pointing at Settings → Providers → Defaults. No app
owns compaction or a title, so no requirement block applies and there is nothing
to pick from.

**Both roles accept only `kind: 'chat'` cards.** `roles.chat` is the user's
preference across apps and `roles.utility` drives compaction and titling; both
end in a chat completion, so an `embedding` or `image` card named as either
would fail every turn it resolved. So `PUT /inference/role/:role` refuses a card whose
`kind` is not `chat`, and the Providers page's two `SettingsSelect`s list only
chat cards. The `kind` filter is the route's, not the picker's, so a hand-edited
`providers.json` gets the same refusal as a bad request.

**The id scheme leaves every existing session's stored model behind, and that is
the intended behaviour.** A durable `settings` entry on Simon's machine holds a
bare `qwen3-4b` or a `cloud:<p>/<m>` id, and after slice 1 neither names a card.
Step 1 therefore refuses the next turn in every session that ever had a model
picked, naming the stale id and pointing at the chip. Rule 3 forbids the
alternative — a migration that rewrites old ids, or a fallback that quietly
resolves them to the role default — so the refusal is the design. It is the
first thing Simon will meet on his own data root, so slice 1's verification
walks it deliberately.

The picker matches the refusal: a provider that is `unreachable`,
`unauthenticated`, `not-installed` or in `error` keeps its rows **visible and
disabled**, with the record's `message` beneath the section heading, so the user
sees why the model they chose stopped working and re-chooses in one place.

`POST /session/:id/message` **validates `body.model` against the merged catalogue**
before writing the `settings` entry (closing the hole at `server.ts:435-441`); an
unknown id is a 400 naming the id.

Compaction and titling run on the resolved
`utility` model, which is local by default. The `compaction` entry gains
`inference: '<providerId>'` beside its existing `model`, so a summary that left
the machine says so. This answers the privacy question honestly instead of
hiding it: the derived work runs where the user's setting puts it, and the log
records it.

### Where a turn runs is known before it runs

`runSessionTurn` resolves the model and the provider **once**, before the first
model round, and hands both to `runTurn`. Three consequences:

- `assistant.inference` is written with the resolved provider id, not a
  constant. Finding 1 closes.
- The `turn/started` event carries `{ sessionId, model, provider, location }`,
  so the composer can draw the chip before the first token. §10's sentence
  becomes true.
- When `location !== 'local'` the core appends one `turn` prompt layer, and its
  wording is decided: **"This turn runs on <provider label>, which is not this
  computer. Anything the tools read is sent to it."** The agent's static persona
  loses "runs entirely on this computer" — it is false under any non-local
  provider. That sentence is `backend.js:12` in **Ash's own repository**, which
  plan 04 slice 1 moves out of this tree, so its removal is a change to Ash's
  released manifest and backend and not an edit this repository can make. The
  core `turn` layer is what lands here.

**The disclosure lands in slice 1, not with the first cloud key.** A non-`local`
turn is reachable the moment the registry exists: a `hearthd` record with
`remote` set serves `location: 'lan'` cards from slice 1, and an off-box Ollama
does the same from slice 4. Shipping the layer with slice 6 would leave five
slices in which a turn leaves the machine and says nothing, which is the exact
defect §5.2 and §10 name. So the core `turn` layer and the deletion of the
persona's false clause are both in slice 1.

**Ownership of the persona sentence, stated once.** This plan deletes the clause
"runs entirely on this computer" from the agent's persona, because this plan is
what makes it false, and it owns the core `turn` layer that replaces the
guarantee with a per-turn statement. `04-ash-agent-harness.md` owns any rewrite
of the persona beyond that deletion, and owns where Ash's source lives. This
plan assumes only that the composer draws the chip from `turn/started`.

### Where a model is hosted narrows nothing

**Decided: a model is judged by what it can do, never by where it runs.** A
cloud or subscription model gets the same tool set as a local one, and no surface
offers a "local only" tier. **No gate ever withholds a tool on `location`**: what
narrows a tool set is the card's `tools` flag, its window and its parameter
count. `location` is read by one gate and only ever to widen — a hosted card with
no published count clears the strength bar rather than falling below it (the
parameter count) — so the rule holds in the direction it was written for.

Reasoning: §2 rule 1 separates capacity from authority, and §10 states the brake
plainly — "Role resolution is automatic and does not consider what a turn will
read; the disclosure before the turn is the user's brake." A per-location tool
tier would be a third authority state in a consent model canon deliberately made
two-state with one skip (§4.4). The disclosure ladder in §1 already covers this
rung: "opt-in, marked in the model list and on every turn."

One exception, and it is a refusal rather than a narrowing: **a scheduled or
heartbeat turn never runs on a subscription provider.** It is one of the three
constraints that make driving a ChatGPT subscription the same thing JetBrains
does — no login flow of ours, no reading or writing of `auth.json`, and no
unattended turn — and OpenAI's own auth documentation names API keys as the
path for automation. A scheduled turn whose session model is a subscription card
is refused with `assistant { stop: 'refused' }` and the reason in words, matching §4.5's
precedent that an unattended ask refuses rather than waits. It is never silently
rerouted; a silent swap is exactly the fallback rule 3 forbids.

### Direct model operations for apps

**Decided 2026-09-15; required, not built.** The SDK must let an authorized
app invoke a model operation without creating an agent, a chat session or a
tool call. A non-chat interface can request a summary, an embedding, an image,
audio processing or video generation directly through the platform, subject to
the operation being supported by a configured provider. Agent execution still
uses Hearthscale's core loop; a direct operation does not introduce an
app-owned agent runner.

The app states its operation and model requirements. Hearthscale retains
provider credentials, model resolution, execution-location policy and resource
management. Direct means outside the conversational loop, not direct access to
a provider or inference host. Every operation needs an app-attributed record
of its resolved model/provider, location, lifecycle and outcome even when no
session exists. Unsupported operations and unmet requirements fail visibly;
they do not silently change the model or execution location.

The public SDK and wire contracts, non-session operation records, and job or
stream semantics for long-running and live media operations remain to be
designed and implemented. This requirement does not claim support for every
modality today. Plans 01 and 04 share the inference and harness boundaries;
this plan owns the model-access capability. The prohibition on direct model
calls in the 2026-09-06 decision below is superseded.

### An app states a requirement, never a model

**Decided 2026-09-06; amended 2026-09-15: an app never provides a model.**
Direct platform-mediated operations are required by **Direct model operations
for apps** above. The obsolete `AppContext.models` and SDK `ModelInfo`
(`app-sdk/src/index.ts:57-61, 190-194`) are declared and unimplemented, and under
rule 2 they are removed, together with `AppModel`, `AppProvider` and the two
manifest fields that carried them (`packages/contract/src/app.ts:106, 121-126,
168-169`). The built path reaches a model through an agent, which the core
drives and discloses; image generation reaches one through the core
`create_image` tool, which §7.9 already says raises no card and which the
registry resolves. Direct operations require their own records rather than a
synthetic conversation. The deleted interfaces are not the contract for that
capability. §10's sentence "Apps reach models through `ctx.models` and nothing
else" is superseded, and is listed at the end.

For an agent, an app states what a model must be able to do — "a text model
that takes tools and images" — and, optionally, the models it is known to run
well on. It never names a model the user must have. `AppManifest.agent`
(`packages/contract/src/app.ts:143`) gains a required `model` block:

```ts
agent?: {
  name: string;
  description?: string;
  model: {
    kind: ModelKind;        // 'chat' for every app that exists today
    tools: boolean;         // does the agent need request-side tool definitions
    vision: boolean;        // does the agent send images to the model
    /** Models the author knows the app runs well on, as the catalogue spells
     *  them, without a provider prefix. A preference in the pick, never a
     *  requirement: a name that matches no card on this machine costs nothing. */
    models?: string[];
  };
}
```

A kind, two capability flags and a list — every one read against a field the card
already carries. `minContext` is not among them: no manifest declares one, and a
card with no window is refused before any requirement is read.

**A card meets the block when `card.kind === block.kind`, and `card.tools` if the
block asks for tools, and the card has a window.** One predicate over one card,
not a capability negotiation. The picker for a session lists only cards that meet
it, so a chat agent never sees an embedding model and an app that needs tools
never sees a model that cannot take them.

**When nothing meets the block, the matcher names what would** (decided
2026-09-06). Resolution is not a boolean: for an app no usable card meets, it
returns the reason **and the candidate rows**. `candidates` carries only rows
this device's engine can pull — a curated `hearthd/` row in `state: 'absent'` on
plan 01's catalogue row. A row behind a paired engine is another machine's disk
and a row from a runtime the user brought is another program's library, so
neither is a candidate at all and neither reaches a surface. Plans 07 and 08
therefore draw a **Download** on every row the answer carries and test nothing
about its id; they draw whatever that list holds on the enable card and offer a curated row as a download the user
accepts or declines; enabling without it is allowed. Because the list is
catalogue rows rather than a hard-coded local download, a first-party cloud row
appears there the day one exists (Deferred). A candidate is the enable card's,
never the menu's: the picker still lists only the cards a turn could run on. What
a turn does when nothing matches is unchanged: step 4 of role resolution refuses
with the requirement in words, and an install never pulls gigabytes by itself.

**The download that offer presses is the relayed download route plan 01 owns,
and the registry only names the record it runs against** (decided 2026-09-06).
Plan 01 puts `POST /inference/models/pull` on `hearthp`, which starts a pull by
relaying to `hearthd`'s `POST /local/models/pull`
(`01-inference-engine.md:710`) and reports
progress the way that pull already does, so the enable card and onboarding press
one thing; this plan builds no second download path and adds no field to carry
one. The record the route runs against is **this device's engine and no other**:
the local plane is loopback-only, and a peer reached over iroh presents a grant
and never sees it (plan 01's two principals), so a candidate row from a paired
remote engine is another machine's disk and a row from a runtime the user brought
is another program's library, and neither is a candidate at all — the matcher
filters them out, so no surface has an id to test. The offer lives on the enable
card,
never on the Providers page, so the `hearthd` row there stays read-only (the
Providers page).

**`vision` admits image parts into the app's turns, and narrows nothing.** An
app that declares `vision: false` may not send an image part, and a `user` entry
carrying one is refused; an app that declares `vision: true` sends them, and the
platform delivers them either way — natively when the resolved card takes image
parts, and otherwise as plan 01's description, made in `hearthp` before the turn.
So the flag never costs the app a model: a text-only card serves a
vision-declaring app on any machine that has a model with `role: "vision"`, and
on a machine with neither the image arrives as "could not be described" with the
reason, which is plan 01's wording and needs no second surface here. It is a
consented fact for the same reason — an image goes wherever the turn goes,
including a provider that is not this computer. A card that takes images
natively gets no bonus in the ordering: a larger model that needs one description
is still the better model.

**The automatic pick is that predicate plus one ordering**, and the ordering is
the answer to "the best model this machine can run":

1. `roles.chat`, when it meets the block — the user's stated preference across
   apps beats anything computed.
2. A card whose model id is named in `models`, because the author has run the app
   on it.
3. The highest `params`. A card with no count sorts below every card with one —
   not because it is small, since on a hosted card an absent count is what admits
   a strength-gated capability, but because this step answers "the best model
   this machine can run" and a hosted model answers a different question. A
   person who wants their turns to run off this machine picks that card for the
   session or the app, or names it in `roles.chat`, which is this ordering's
   first step.
4. Catalogue order, so the pick is stable between two identical cards.

Cards that cannot run on this machine are not in the list to be ordered — the
engine's own catalogue marks a local model `unavailable` or `absent` with its
reason, and a card behind a provider that is not `ready` cannot serve a turn —
and those same cards are what the candidate list is made of. That is the whole
of "based on the hardware": the engine already decides what fits, and this plan
does not second-guess it. `location` is not a term in the ordering — it reads
the author's list and the count, and never where a card runs.

**The user may override the pick, per app.** The app's settings page carries one
**Model** row: **Automatic** first, then every card meeting the block, with the
author's own names marked. Automatic stores nothing, so the machine's best card
is recomputed as the catalogue changes; any other choice is written to
`apps.<appId>` in `providers.json` and resolves ahead of the pick. Plan 08 draws
the row; this plan owns the route behind it and the resolution order.

Ash's manifest declares
`"model": { "kind": "chat", "tools": true, "vision": true }`. The block is
required, not defaulted — an invented default would silently offer a music app a
chat model. `packages/app-sdk/app.schema.json:44-47` gains it in the same change,
because §7.2 says "The SDK ships `app.schema.json`, so `"$schema"` gives
autocomplete and inline errors before the app runs", and a schema that does not
know a required field is a schema that lies.

`consentedFacts` (`app.ts:306-331`) gains `agent.model`, so an app that changes
what it asks of a model re-asks on the enable card.

### Routes on `hearthp`

All authenticated like every other route (§2 rule 4). Keys go in and never come
out.

**One wire shape for a provider, used by both routes that report one.**
`ProviderState` (the provider record) holds live `InferenceProvider` and
`ImageProvider` objects and cannot cross a wire, so the wire shape is its own
type and it is defined once:

```ts
interface ProviderStatus {
  id: string;
  kind: ProviderKind;
  label: string;
  location: 'local' | 'lan' | 'cloud';
  status: 'ready' | 'unreachable' | 'unauthenticated' | 'not-installed' | 'error';
  /** The upstream's own words, rendered as quoted untrusted text. */
  message?: string;
  checkedAt: number;
  modelCount: number;
  /** False for `hearthd`, a probed runtime and a subscription binary. */
  removable: boolean;
  /** Present on a signed-in subscription record. */
  account?: { email: string; plan: string };
  /** Whether a key is stored. Never the key. */
  hasKey: boolean;
}
```

| Route | Answers |
| --- | --- |
| `GET /inference/models` | `{ providers: ProviderStatus[]; models: ModelCard[]; roles: { chat?, utility? }; apps: Record<string, { model: string; chosen: boolean } \| { model: null; reason: string; candidates: string[] }> }` — the merged catalogue, plus one entry per **installed** app: the card it resolves to right now and whether a person chose it, or the reason it resolves to none and the candidate rows the enable card offers. `chosen: false` is the automatic pick, and it is what the chip draws before a session's first turn. No longer a relay to the engine. |
| `GET /provider` | `ProviderStatus[]`. The same rows the catalogue carries, without the models. |
| `POST /provider` | `{ id, kind, label?, baseUrl?, key?, contextTokens?, tools?, vision?, remote? }` → creates a record, writes the key to `provider:<id>`, probes once, returns the status. It accepts two kinds and no others: `openai-compatible` from the Add form, with an id slugged from the label, and `hearthd` with a `remote { endpointId, name }` block. A computer the user paired is a `hearthd` record, never a kind of its own: `POST /provider { kind: 'hearthd', label, remote: { endpointId, name } }`. There is no `hearthd-remote` kind — a paired engine and this machine's engine speak the same wire and differ only in whether `remote` is set, and a sixth kind would be a second code path for one adapter. Plan 03's Add-a-computer control makes that call, and the `name` it sends is the machine name the directory showed. A subscription record is never created here (the provider record). |
| `PATCH /provider/:id` | `{ label?, baseUrl?, key?, contextTokens?, tools?, vision?, binPath? }`. `remote` is not among them: an endpoint id is the record's identity — it is what `hearthd-<endpointId8>` is derived from and what every stored session model names — so a computer is detached and added again rather than re-pointed, which is what the Providers page draws. One route for both: on a record the user created it edits the record, and on a derived record it writes `overrides.<id>`. Changing `baseUrl` recomputes `location` on every card the record serves. This is how the user states an Ollama window, moves LM Studio to another host, or points at a binary PATH does not carry. |
| `DELETE /provider/:id` | Removes the record and deletes the keychain entry. On a remote engine record it detaches that engine and leaves this machine's alone. **Refused for every derived record** — this machine's `hearthd`, a probed runtime and the subscription binary — because the next daemon start would derive it again and the user would be pressing a button that does nothing. |
| `POST /provider/:id/check` | Re-probes now; returns the record's `ProviderStatus`. |
| `PUT /inference/role/:role` | `{ model }` sets a role default; validated against the merged catalogue, refused for a card with no window, and refused for a card whose `kind` is not `chat` (role resolution). `{ model: null }` on `chat` clears the preference and returns the app to the automatic pick. |
| `PUT /inference/app/:appId/model` | `{ model }` writes `apps.<appId>`, refusing a card that does not meet that app's requirement block; `{ model: null }` deletes the entry and returns the app to **Automatic**. This is the route behind plan 08's Model row. |

Deleted: `GET /inference/usage` (it relays to `/control/usage`, which `hearthd`
does not serve) and **`GET /inference/health` outright**. Nothing in
`apps/desktop/src` or `packages/platform/src` reads either, and per-provider
status is `GET /provider`'s answer, so keeping a second route with the same
content is the dead code rule 2 forbids. Both are struck from §6.3 below. `GET
/v1/models` and `POST /v1/chat/completions` keep relaying to `hearthd`
unchanged, per the id scheme's stated carve-out; the base URL they relay to
comes from the `hearthd` record in the registry, replacing
`options.inference.provider.baseUrl` (`server.ts:286`). The relayed download
route plan 01 owns resolves its target the same way — the derived `hearthd`
record for this device — and it is plan 01's route, so it is not in the table
above.

**`PlatformHello.inference` is deleted.** `packages/contract/src/platform.ts:540-541`
types it `'ok' | 'unreachable'` and `server.ts:255` writes it from
`options.inference.status()`. With a registry of many providers one boolean has
no meaning: every surface reading it would be reading a fact about one record.
Per-provider status is on `GET /provider`, and that is the only place it lives.

**A surface refetches on an event, because `catalogSeq` has no reader.**
`catalogSeq` is written at `packages/platform/src/server.ts:258` and typed at
`packages/contract/src/platform.ts:545`, and nothing in `apps/desktop/src` reads
it; the desktop refetches on typed `PlatformEvent`s — `app/changed`,
`grant/changed`, `connector/status`, `reader/changed`. So the refresh story is
the same one every other settings surface uses: `PlatformEvent` gains
`{ type: 'provider/changed'; provider: string }`
(`packages/contract/src/platform.ts:400-430`), it fires on any provider add,
edit, removal, override or status change, and both the model chip and the
Providers page subscribe to it — the chip in slice 1, the page in slice 5. The
`catalogSeq` bump stays, because a surface that has only polled `GET /hello`
should still see the change, but it is not what makes the picker current.

**How often a ready provider is re-probed, stated because nothing else implies
it.** A catalogue is refetched at daemon start, when the Providers page opens,
when **Check again** is pressed, and when a turn on that provider ends with a
code that changes its status. It is **not** polled. A model pulled in Ollama
mid-session therefore appears at the next of those four moments and not before,
which is honest and cheap; polling a runtime we do not own, for a list that
changes when the user does something in another program, buys freshness the user
can get by opening the page.

### Discovery of local runtimes

At daemon start and when the Providers page opens: `GET /api/version` on
`http://127.0.0.1:11434` (honouring `OLLAMA_HOST`) and `GET /api/v1/models` on
`http://127.0.0.1:1234`, each with a 500 ms timeout. **No port scanning.** A
refused connection means "not installed" and shows nothing.

**Decided: a discovered runtime is listed and usable at once, with no enabling
click, and Hearthscale never manages it.** Nothing leaves the machine: it is the
user's own software, the user's own weights, on loopback, and §2 rule 2's logic
for silent reads applies exactly. There is no `enabled` flag and no toggle,
because there is nothing for either to guard. Managing the runtime is out of
scope in the same breath: we list its models and proxy turns to it, and we never
install, start, stop, load or unload anything inside it — an external runtime is
outside our own GPU gate, and the Providers page says so in one line. A **cloud**
provider is never discovered — it is added by hand with a base URL and a key. A
**subscription** is never discovered as an endpoint either; the binary is looked
for at `overrides.codex.binPath` or on PATH, and the row is derived either way
(the provider record).

"Usable at once" has one honest limit, and its size depends on the fourth
unverified item. LM Studio reports the window of a loaded instance, so a runtime
with a model loaded works with nothing typed. Ollama, on today's evidence,
reports none, so its rows are visible but disabled until the user states one on
the Providers row — a missing input surfaced, not a capability withheld. If
slice 4's first step finds a window on `/api/ps`, that limit disappears
entirely.

**Nothing derived is ever left behind.** A runtime the user uninstalls, or a
subscription binary that is removed, simply is not derived at the next daemon
start, so no stale row survives and no `not-installed` record accumulates. Only
an override the user wrote persists, and it applies again if the runtime returns.

A discovered runtime that answers 401 shows `unauthenticated` with the message
naming LM Studio's Require Authentication setting, and its row carries the same
write-only key field a cloud row has.

**`location` is derived from the host, for every kind that has one.**
`127.0.0.1`, `::1` and `localhost` give `local`; a private or link-local
address, a `.local` name and a single-label host name give `lan`; every other
host gives `cloud`. The rule does not branch on kind, because a kind is not a
place: an `openai-compatible` record pointed at `http://127.0.0.1:8080/v1` — the
llama.cpp endpoint the research names — is `local` and must not claim the bytes
left; an `ollama` record pointed at `http://192.168.1.40:11434` is `lan`; and one
pointed at `https://ollama.example.com` is `cloud`, because those bytes reach
someone else's machine. A `hearthd` record with `remote` set gives `lan` without
reading a host at all, because iroh dials an endpoint id and the machine is one
the user owns.

`codex` gives `cloud` as a property of the kind rather than of a host: there is
no base URL at all, the child binary reaches the vendor, and every card that
record serves leaves the machine. That is the one place the rule reads a kind,
and it reads it because the kind genuinely has no host.

**`location: 'cloud'` is the hosted mark plan 04's strength gate reads** beside
`params`, so what counts as hosted is derived once, here, from the address the
bytes actually go to.

`location` is recomputed whenever `PATCH /provider/:id` changes a base URL, so a
user who points their Ollama record at a machine down the hall gets the LAN
glyph, the LAN section and the pre-turn disclosure without doing anything else.
The Providers section that holds them is called **Runtimes on this device or
network**, so a loopback Ollama is not described as being on the network.

### The picker

The chip stays where it is (`Shell.tsx:1003-1048`, the chat header). Four
changes:

1. The model list comes from `GET /inference/models` through `api.ts` with the
   platform token, refetched on the `provider/changed` event. The direct
   fetch at `Shell.tsx:322-327` is deleted. A remote engine no longer hides the
   chip.
2. The glyph and the tooltip come from the card's `location` and the provider's
   `label`, never from splitting an id.
3. The menu has one `MSection` per provider, in a fixed order by location: this
   device, then the engines and runtimes on the network — each remote engine
   under the machine name the user was shown — then subscriptions, then cloud.
   Each row shows the model name. A provider that is not `ready` keeps its rows
   visible and disabled, with the record's `message` under the section heading.
4. Rows are filtered by the owning app's requirement block, and the row the
   session resolves to right now is marked — the model a person chose, or the
   automatic pick when nobody has. A search field appears above the sections
   when the filtered list exceeds twelve rows.

No residency mark. `provider/changed` fires on a provider's own state, never on
a model loading inside a runtime we do not own, and the catalogue is re-probed at
four named moments rather than polled (the route table), so a mark drawn from
the last probe would be stale, and §15 rule 7 forbids a UI that "presents a
derived number as a live measurement". §10 already names the right mechanism —
`model/residency` on the event stream — and it is unimplemented; the mark is
deferred with that as its trigger.

Icons: `LaptopGlyph` and `CloudGlyph` exist
(`packages/ui/src/shell-icons.tsx:133-135`). Two new marks are needed for the
network section and the subscription section, picked on remixicon.com and never
drawn. They are **`server-line`** for an engine or runtime reached over the
network and **`account-circle-line`** for a subscription: both are present in
`remixicon` 4.9.1, and both are line variants because the two marks already in
this menu are — `LaptopGlyph` is `cpu-line` and `CloudGlyph` is `cloud-line`.
Each lands as a `remix('role', 'name')` call in
`packages/ui/src/shell-icons.tsx` with its `@category` tag; then
`packages/ui/scripts/remix-icons.mjs` is run, which scrapes those calls and
rewrites `packages/ui/src/remix-paths.ts` with the 24-unit paths — that file
carries the path data and is never edited by hand, so a name added without
running the script draws nothing. A `packages/ui/CLASSES.md` row, a
`.design-sync/config.json` entry and a `packages/ui` rebuild land in the same
commit, as every icon addition does.

The composer's context ring draws only against a **measured** window. It is
hidden when the resolved card has no `contextTokens` at all, and equally hidden
while the card's window is still the provider's or the user's estimate — that
is, until a turn on that card has reported `usage.promptTokens` (the model
card). §15 rule 7: "No UI presents a derived number as a live measurement." The
renderer's own `?? 16384` (`Shell.tsx:531`) is deleted with it — an invented
default in a live measurement is the same defect twice. The ring appearing after
the first reply on a newly picked model is the visible shape of the rule, not a
glitch.

### The Providers page, read-write for what the user brought

**The page is called Providers, and it owns providers, keys and role
defaults.** It becomes read-write for everything the user brought — a cloud
endpoint, a subscription, a runtime they installed — and stays **read-only about
`hearthd`**. A `hearthd` row says which engine the client is connected to and
how it is doing, and carries no model, quantization, context or load control of
any kind: those belong to the engine's own dashboard, and putting them here
would be a second surface for one machine. Detaching a paired engine is the one
thing an engine row can do, because attaching it was the user's own act. That is
the whole of the read-only rule, and it is why the page can hold a key field at
all.

The page becomes:

- **This device** — this machine's `hearthd` record: model count, status. Not
  editable, not removable.
- **Other computers** — one row per paired remote engine: the machine name, the
  connection status and the model count, and **Detach**, which removes the
  record the user's pick created. Nothing about the models on it is editable
  here either. Plan 03 owns the control that pairs a machine and adds the row,
  and it lands after this page exists.
- **Runtimes on this device or network** — one row per discovered runtime: base
  URL (editable), model count, status, a write-only key field, and a **Context
  window** field that reads "Not set" until the user states one and is only
  consulted for models the runtime does not report a window for. No **Remove**:
  the row is derived, and removing it would only bring it back at the next
  start. Uninstalling the runtime is what removes the row. One line under the
  section says what we do not do: Hearthscale lists and uses another runtime's
  models and never installs, starts, stops or loads anything inside it.
- **Subscriptions** — the `codex` row, always. When the binary is
  found and signed in: the account email and plan. When it is found and signed
  out: "Sign in with `codex login`, then check again" and a **Check again**
  button. When it is not found: "Not found on PATH", a **Choose binary** path
  field and **Check again** — because a daemon launched by launchd, Finder or a
  desktop session does not carry the login shell's PATH, and a signed-in user
  must not be shown an empty section. There is no sign-in button of ours, and no
  **Remove**.
- **Cloud** — one row per `openai-compatible` record: label, base URL, model
  count, a key field that shows only whether a key is set, the Context window
  field, a **Takes tool definitions** toggle, a **Takes images** toggle, and
  **Remove**. With the remote engine rows, these are the rows the user created,
  so they are the rows that can be removed, and `DELETE /provider/:id` refuses
  every other id.
- **Add provider** — a `SettingsButton` opening a row-level form: label, base
  URL, key, context window, takes tool definitions, takes images. It creates an
  `openai-compatible` record and nothing else.
- **Defaults** — two `SettingsSelect`s, the `chat` role and the `utility` role,
  over the merged catalogue **filtered to `kind: 'chat'`**, since both roles drive
  chat completions (role resolution). Cards with no window are listed disabled.
  The `chat` select's first entry is **Automatic**, which clears the preference
  and lets each app's requirement block pick; `utility` has no such entry,
  because the core has no requirement to pick against.

**Who is ever asked for a number** (decided 2026-09-06). The Context window
field, the tool toggle and the image toggle exist only on rows for software the
user brought — Ollama, LM Studio, an OpenAI-compatible endpoint, a subscription —
and someone who installed LM Studio knows what a context window is. The normal
user runs Hearthscale's own engine, whose catalogue reports every window and
every capability, and is never asked for any of the three. That is the honest
form of §1's promise, and §1 is amended to it: Hearthscale never asks anyone to
choose a quantisation or a window for a model it ships, and a person who brings
their own runtime states what that runtime does not report.

Every element comes from `packages/ui` (`SettingsTitle`, `SettingsSection`,
`InfoRow`, `ToggleRow`, `SettingsSelect`, `SettingsButton`, `TextField`,
`HelpTip` all exist). A row's second line is data only, never an explanation;
explanations go behind a `HelpTip`. The provider's own `message` is
rendered as quoted untrusted text, matching §4.4's rule for prose someone else
wrote.

Naming: the subscription row reads "ChatGPT (Codex CLI)" as plain text
describing third-party software the user installed. Our feature is called
**Providers** — it holds providers, keys and defaults rather than a machine, so
it is not called Compute.

### Provider is the twelfth noun, and Model is a declaration

`PLATFORM.md` §2 line 151 sets the **noun budget at eleven** — App, Session,
Entry, Tool, Ask, Grant, Principal, Connector, Event, Skip, Run — and requires
that "every proposal for a twelfth noun first answers: does a sentence in this
document require the runtime to own it?" This plan proposes one, so it answers.

**Provider is a twelfth noun, and the sentence that requires it is §5.2's.**
§5.2 says the `assistant` entry's `inference` field "records the resolved
provider id, so a turn that left the machine through an app-declared cloud
provider says so", and §10 says "The resolved provider id is on every turn before
the first token". A provider id written on a durable entry, before a turn runs,
by the process that runs the turn, cannot be a declaration on an App: the App
does not exist at resolution time for a scheduled turn, an App cannot be trusted
to name where its own bytes went, and §5.2's record must outlive any App being
enabled, disabled or removed. That is the same test a Connector passes and a
`slot` fails — §2's own line reads "A _slot_, a _reader_, a _schedule_, a _panel_
and a _status item_ are declarations on an App" — and it is why this plan deletes
`AppManifest.providers`, the declaration form, and replaces it with a
runtime-owned record. The runtime must own the provider because the runtime is
what discloses it.

**Model is not a noun; it is a card the registry derives.** A `ModelCard` has no
identity across a restart, no durable file of its own, no routes, no consent and
no lifecycle: it is recomputed from a provider's catalogue every time that provider
is probed, and its id is the provider's id plus the engine's. A model id appears
on an entry only inside the `assistant` entry that already names the provider.
So Model sits exactly where `slot` and `reader` sit — derived from something the
runtime owns — and the budget goes from eleven to twelve, not to thirteen.

§2's eleven-noun sentence is one of the statements this plan makes false, and it
is listed as such at the end.

### What is deleted and replaced

| Deleted | Replaced by |
| --- | --- |
| `LoopbackProvider` (`packages/platform/src/inference.ts:30-138`), which implements `InferenceProvider` **and** `ImageProvider` | `HttpProvider`, implementing both the same way, over any base URL |
| `InferencePlane`, `ResolvedModels`, the `providerId` constant, `HEARTHSCALE_CTX` (`packages/platform/src/inference.ts`) | Plan 01 slice 3's resolver, then `ProviderRegistry`, `ProviderRecord`, `ProviderState` on top of it |
| `<data>/inference.json` and its remote-engine reader (`boot.ts:159-194`) | One `hearthd` record per engine in `<data>/providers.json`: this machine's, derived, and one for each paired remote |
| `.catch(() => 16_384)` on the skills budget (`packages/platform/src/apps.ts:742-745`) | `AgentInstance.prompt(sessionId, card)` — the session's resolved window, or a refusal |
| `?? 16384` on the context ring (`Shell.tsx:531`) | The resolved card's window; the ring hides when there is none |
| `AppProvider`, `AppManifest.providers` (`packages/contract/src/app.ts:121-126, 169`), `app.schema.json:181`, the enable-card line that renders it (`settings/pages/App.tsx:434`) | `<data>/providers.json` and the `/provider/*` routes. **The deletion itself is plan 01's**, in its slice 12, which removes `AppModel`, `AppProvider`, `AppManifest.models`/`providers`, both `app.schema.json` entries and both enable-card lines in one commit — the two fields are one manifest change and splitting them across two plans would leave a schema that half-knows its own shape |
| `ProviderDecl`, `cloud_chat` (`server.rs:552-620`), `POST /control/provider/key` (`server.rs:101-119`), and the `cloud:<p>/<m>` catalogue synthesis with `role: "cloud"` (`server.rs:86-97`) | The router in `hearthp`. **Deleted in slice 1**, the same slice that starts merging the engine's catalogue, so no `cloud:` row is ever presented as `location: 'local'` |
| The `plugin:<id>/<model>` synthesis and its `role: "plugin"` rows (`manifest.rs:147-151`), `PluginModelEntry` | **Plan 01's**, which deletes `plugin_extensions`, `enabled_plugins`, `PluginManifestFile` and `PluginModelEntry` in its own slice; this plan's `role` mapping accepts no member outside plan 01's union and breaks loudly on one |
| `ModelInfo` with `role: string`, `location?: 'cloud'` and `toolCallFormat`, and `TierBundle` (`packages/contract/src/control.ts`, mirrored in `contract.rs`) | **Plan 01's** `ModelCatalog` and `CatalogModel` on `GET /control/models`; this plan defines no daemon row and only builds `ModelCard` from theirs |
| `PlatformHello.inference` (`packages/contract/src/platform.ts:540-541`, written at `server.ts:255`) | Per-provider status on `GET /provider` |
| `AppContext.models`, the SDK's `ModelInfo` (`packages/app-sdk/src/index.ts:57-61, 190-194`) | **Plan 01's**, in its slice 12, which deletes `ctx.models` from `packages/app-sdk/src/index.ts` together with §10's sentence. Agent requirements remain; **Direct model operations for apps** (2026-09-15) adds a required, unbuilt access path and does not restore these obsolete types. |
| `CatalogModel.location` and `CatalogModel.provider`, and the `external` merge on `hearthd`'s catalogue document (`01-inference-engine.md`, D6) | The card's `location`, derived in `hearthp` from the resolved host, and the record's own id. A row is a fact about a model; where it runs and who serves it are facts about the record, and a document that stated both would be two sources for one answer. Deleted in slice 1, in the same commit that stops merging anything into that document. |
| `GET /inference/usage` (`server.ts:304`) | Nothing. The route it relayed does not exist. |
| The prose overflow match (`server.ts:1820`, inside the read at `:1809-1822`) | `step.code === 'context_overflow'` |
| The direct engine fetch (`Shell.tsx:322-327`), the `bundle` state (`Shell.tsx:119`), the `bundle` prop (`Shell.tsx:889`) and `SettingsView`'s `bundle` prop into `ProvidersPage` | `GET /inference/models` through `api.ts`, held as `ModelCard[]` |
| `settings/pages/Providers.tsx` in full | The read-write page |
| "runs entirely on this computer" (`backend.js:12` in **Ash's own repository**, not this tree) | A core-owned `turn` layer that names the resolved provider. The persona line is removed in Ash's release; slice 1 verifies against it |

### What this plan assumes, and what it provides

**Assumes from plan 01 (inference engine and models) — the wire.** `hearthd`
serves `GET /control/models`, answering plan 01's `ModelCatalog` document of
`CatalogModel` rows, and `POST /v1/chat/completions`. `GET /control/bundle`,
`TierBundle` and `ModelInfo` are **deleted by plan 01** and this plan neither
uses nor redefines them; the file that defines the engine row is
`packages/contract/src/control.ts` and it is plan 01's. From each row this plan
reads `id`, `name`, `role`, `capabilities.tools`, `capabilities.vision`,
`params` and the window the engine **allocated** —
`instance.contextLength` while a model is loaded, `plannedContextLength`
otherwise — and never `maxContextLength`. `hearthd` reads the session key out of
the request body, per §10; its SSE stream carries `usage` on the final frame;
`contract.rs` mirrors the change in the same release, and the image model's
catalogue row carries `role: "image"`, which is what makes a `kind: 'image'` card
exist and what `create_image` resolves through. Plan 01 deletes `AppModel`,
`AppManifest.models` and the `app:<id>/<model>` namespace with them, deletes the
`plugin:` synthesis, and describes an image with the vision model whenever the
resolved card reports `vision: false`. Plan 01 also owns the relayed download
route: the client-facing path on `hearthp` that starts a pull of a curated row by
relaying to `POST /local/models/pull`, which this plan names and never
reimplements (the candidate rows).

**Assumes from plan 01 — slice 3, which this plan starts from rather than
repeats.** `01-inference-engine.md` slice 3, commit B ("The catalogue, the two
planes and the TypeScript client") rewrites
`packages/platform/src/inference.ts` for the one engine: the catalogue
subscription, `resolve(roleOrId, appId)` with the provider id written per turn,
per-model `contextTokens` corrected by `usage.prompt_tokens`, structured error
codes with the prose match deleted, tool calls executing whatever the finish
reason, `sessionKey`, `HEARTHSCALE_CTX` deleted, `/inference/usage` deleted, and
the renderer's direct fetch of `127.0.0.1:7283` deleted. **Plan 01 owns all of
that**, because it is the engine's own client and the engine's own wire. This
plan starts from a working single-provider resolver and adds only what a second
provider makes necessary: the registry, `<data>/providers.json`, the
`<providerId>/<modelId>` scheme, the merged catalogue, the provider kinds and
their adapters, the per-provider status the codes drive, the picker and the
Providers page. Slice 1 therefore has a hard dependency on plan 01 slice 3, and
this plan's slices never restate a change plan 01 already lists.

**Assumes from plan 01 — that its slice 12's cloud-upstream half is cut.**
`01-inference-engine.md` slice 12 once kept `cloud_chat` proxying, added
`providers.json` and `POST /local/providers/:id/key` on `hearthd` and put
provider rows on the dashboard. That is the second router the router decision
rejects, for the same three reasons slice 8 was cut: two disclosure surfaces, two
key custodies and two answers to where a turn ran. `GET /local/providers`,
`PUT|DELETE /local/providers/:id` and `POST /local/providers/:id/key` are cut with
it and never built, and `hearthd`'s `cloud_chat` is deleted in this plan's slice 1
rather than kept. What survives of 01-12 is its app-facing half — the manifest
deletions — which this plan's slice 3 replaces with the requirement block. The
dashboard may still list a configured provider as a fact about the machine, as it
may list a detected runtime; it does not route to one.

**Assumes from plan 01 — that its slice 8 is cut.** `01-inference-engine.md`
slice 8 ("Ollama and LM Studio") has `hearthd` probe `127.0.0.1:11434` and
`127.0.0.1:1234`, merge their catalogues as `location: "external"` with
`provider: "ollama:local"`, proxy chat to their OpenAI-compatible routes, and
serve `GET /local/runtimes`. That is a second router inside the engine, which is
the one thing the router rule rejects: two routers means two disclosure surfaces, two id
namespaces and two answers to "where did this turn run". This plan's slice 4
does the same discovery in `hearthp`, one hop closer to the log and the consent
model, so plan 01 slice 8 and its `GET /local/runtimes` route are **cut** rather
than built and later deleted. Plan 01's dashboard may still *list* a detected
runtime as a fact about the machine, with the sentence it already carries — it
simply does not route to one. Plan 01's id namespaces `ollama:<model>`,
`lmstudio:<model>` and `cloud:<provider>/<model>` go with it; the merged
catalogue's one scheme is `<providerId>/<modelId>` (the id scheme).

**Assumes from plan 03 (account and device pairing):** nothing for a local
engine — `hearthp` and `hearthd` on one machine find each other on loopback with
no account and no sign-in. For a **remote** engine, plan 03 pairs the machine and
hands this plan an endpoint id and the name the user was shown, which its
control writes as one more `hearthd` record through `POST /provider`. A
first-party cloud provider would need an account-minted key; this plan builds
the record and the custody it would land in, and no more.

**Assumes from plan 04 (Ash and its harness):** that the composer draws the chip
from `turn/started`, and that Ash's manifest carries the requirement block this
plan makes required — `{ kind: 'chat', tools: true, vision: true }`. The persona
sentence is **this plan's**: it deletes the clause "runs entirely on this
computer" in slice 1, because this plan is what makes the clause false, and it
owns the core `turn` layer that replaces the guarantee. Any rewrite of the
persona beyond that deletion, and where Ash's source lives, are plan 04's.

**Provides to plan 01:** `hearthd` sheds the cloud proxy, the provider
declaration reader and the key route — three code paths that are dead today.

**Provides to plan 03:** `ProviderRecord`, the `provider:<id>` keychain
namespace, `POST /provider` as the way a picked engine becomes a row, and
`GET /inference/models` as the one place an entitlement would add a row. A
remote engine is **added** beside the local one rather than swapped for it, so
plan 03 needs no engine-swap route and no rule folding two rows into one.

**Provides to plan 04:** the two card fields `admitTools` reads —
`ModelCard.params`, the parameter count `delegate` is gated on, and
`ModelCard.location`, whose `cloud` value is the hosted mark that makes an absent
count a vendor's silence rather than a gap; and the requirement block, as the
thing Ash's manifest declares instead of naming a model. Absence is a value plan
04 reads rather than a hole it fills. Also the core `turn` prompt layer for a
non-`local` turn, which this plan builds in slice 1 — plan 04 draws no layer of
its own and its persona claims no place. `HEARTHSCALE_CTX` is not among what this
plan provides: it is deleted with the plane it lived in, and the one number
compaction and tool admission read is the resolved card's `contextTokens`,
corrected by the engine's own `usage.promptTokens` after the first turn.

**Provides to plans 07 and 08 (marketplace, settings and UI polish):** the app
settings page's **Model** row — `PUT /inference/app/:appId/model`, the per-app
entry in `providers.json`, and `GET /inference/models`'s `apps` map, which tells
the row whether the current model was chosen or picked automatically. The same
map is what the enable card reads: for an app whose requirement nothing meets,
its entry carries the reason and the candidate rows those two plans offer as a
download. The button under such a row presses the relayed download route plan 01
owns. `candidates` carries only rows this device's engine can pull — a curated
`hearthd/` row in `state: 'absent'` — because a row behind a paired engine is
another machine's disk and a row from a runtime the user brought is another
program's library, so neither is a candidate at all and neither reaches a
surface. Plans 07 and 08 therefore draw a **Download** on every row the answer
carries and test nothing about its id (the candidate rows).

**Provides to plan 05 (permissions):** the `turn/started` disclosure. The
refusal rule for scheduled turns on subscription providers is **built here**, in
slice 7, where the subscription kind exists; plan 05 inherits it as a rule
already in force rather than as work to do.

**Provides to plan 11 (documentation):** the Providers page's new rows and their
ids for the settings search index and the docs anchors — `device`, `computers`,
`runtimes`, `subscriptions`, `cloud`, `add`, `defaults` — replacing the single
`device` row at `11-documentation.md:288`, the `docs-map.json` entry at `:902`
and the help-mark row at `:1017`, all three of which 11-9 rewrites from the page
02-5 shipped rather than from a list held in either plan.
`/docs/models/` can no longer describe how a cloud model an app declares is
marked: no app declares one. What needs explaining instead is the picker, the
disclosure ladder for a non-local turn, and why a card can be listed and
disabled.

## Build order

Slice 1 changes the shape the renderer compiles against, so the client switch
lands in the same slice. There is no slice in which the desktop reads a type that
no longer exists. Every slice that depends on something outside this plan — a
sibling plan's slice, a runtime installed on the machine, a key, an account, a
signature — states it on its Prerequisite line.

**1. The provider registry, the id scheme, the disclosure and the client
switch.** `[agent]`

Goal: one registry, one id scheme, the resolved provider id on every turn, a
turn that says when it is not on this computer, and a desktop that reads the
platform rather than the engine.
Prerequisite: **plan 01 slice 3 has landed** — `packages/platform/src/inference.ts`
already resolves per turn, carries `sessionKey` and `usage`, classifies errors
into codes, and no longer reads `TierBundle`; and `hearthd` serves
`GET /control/models` with `capabilities.tools` on every row (plan 01 slice 3).
Without the second, every local card would have no tool flag and the picker
filter would hide every local model from Ash. Ash itself is installed from its
release rather than bundled, so the verification installs it first.
Changes, platform: `ProviderRegistry`, `ProviderRecord`, `ProviderState` and
`HttpProvider` added in `packages/platform/src/inference.ts`, `LoopbackProvider`
deleted and its `ImageProvider` half carried over; `ModelCard` — `vision` and
`params` included, both read off the engine row — and `ProviderStatus` added to
`packages/contract/src/control.ts`; chat resolution becomes the session's own
model, then `roles.chat` when the user set one, then the highest-`params` chat
card with a window, and `roles.utility` alone is seeded from the engine's first
`utility` row;
`packages/contract/src/platform.ts:400-430` gains
`{ type: 'provider/changed'; provider: string }` and `:540-541` loses
`PlatformHello.inference`, with `server.ts:255` no longer writing it;
`packages/platform/src/boot.ts:159-194` reads `<data>/providers.json`, and
`inference.json` and its reader are deleted, a remote engine becoming one more
`hearthd` record; `GET /inference/models` returns the merged catalogue and stops
relaying; `GET /inference/health` deleted; `server.ts:286`'s relay base URL comes
from the `hearthd` record; `packages/contract/src/platform.ts:402`'s
`turn/started` frame gains `model`, `provider` and `location`, with the Rust
mirror, and `server.ts` writes all three from the resolution it made before the
first model round, together with the resolved id into `assistant.inference`
(1776, 1830, 1859);
`packages/platform/src/apps.ts:742-745`'s `.catch(() => 16_384)` deleted and
`AgentInstance.prompt` takes the resolved card, so `toolBudgetRefusal`
(`server.ts:1961-1988`), `maybeCompact` and `composePrompt` all key on the card
rather than on a plane-level number and no call site is left stranded;
`apps.ts:1012-1016` passes the registry into `imageTool` so registration cannot
fail and resolution happens inside `execute`; the core `turn` prompt layer for
`location !== 'local'`.
Changes, in Ash's own repository: `backend.js:12`'s "runs entirely on this
computer" removed from the persona and a release cut, because plan 04 slice 1
has already moved that file out of this tree.
Changes, `hearthd`: `ProviderDecl`, `cloud_chat` (`server.rs:552-620`),
`POST /control/provider/key` (`server.rs:101-119`) and the `cloud:<p>/<m>`
synthesis (`server.rs:86-97`) deleted **in this slice**, so no proxied cloud row
is ever merged into a catalogue that would present it as `location: 'local'`.
Changes, renderer (plan 01 slice 3 already deleted the direct fetch at
`Shell.tsx:322-327` and pointed the list at the platform; this slice changes what
that list holds): `GET /inference/models` is read through `api.ts` and refetched
on `provider/changed`; the
`bundle` state (`Shell.tsx:119`), the `bundle` prop (`Shell.tsx:889`) and
`SettingsView`'s prop into `ProvidersPage` all become `ModelCard[]`; the
`localModels`/`cloudModels` filters (`Shell.tsx:517-524`) become one list; the
chip (1003-1048) draws its glyph and label from the card and the record, not from
`modelId.split(':')`; `Shell.tsx:531`'s `?? 16384` deleted;
`settings/pages/Providers.tsx:6-11` reads the merged catalogue instead of splitting
ids.
Verify: start the desktop, run a turn in Ash, open the session's JSONL under
`<data>/sessions/<id>/` and read `"inference": "hearthd"` on the assistant entry.
Open a **pre-existing** session whose stored `settings.model` is a bare or
`cloud:` id, send a message, and confirm the refusal names the stale id and
points at the picker; pick a model from the chip and confirm the next turn runs.
Set `roles.chat` in `providers.json` to the small utility model, restart, run a
turn, and confirm the chip names it before the first token and the assistant
entry names it after. Ask Ash to generate an image and confirm the file lands
in the session's `files/`; then stop `hearthd`, restart the desktop, confirm Ash
still starts, start `hearthd`, and confirm image generation works without another
restart. Delete `roles` from `providers.json`, restart, and confirm the turn
runs on the largest chat card the machine has rather than refusing. Stop
`hearthd` with no other provider configured, send a message, and read a refusal
naming that there is no model to run on; start `hearthd`, press Check again, and
confirm `roles.utility` is seeded back into the file and the next turn runs.
Write a second `hearthd` record by hand carrying `remote: { endpointId, name }`,
with the endpoint id read from `GET /control/endpoint` on loopback — this
machine's own engine dialled over iroh, which is how a second engine is exercised
without a second computer — and confirm both engines' models are in the one menu
at once, that a turn on the remote record shows the LAN glyph, and that the
transcript carries the core `turn` layer naming the machine.

**2. Structured failure across providers, and what the log records.** `[agent]`

Goal: an error from any provider is a code with a provider on it, the record's
status follows the turn that just ran, and the durable log records the window and
the provider it used.
Prerequisite: slice 1.
Changes: `packages/contract/src/generation.ts` gains `InferenceError` with
`code` and `provider` (plan 01 slice 3 already landed `sessionKey`, `usage` and
the code-driven overflow path for the one engine);
`packages/agent/src/loop.ts:38-44`'s `finished` step gains
`code?: InferenceErrorCode` and the error path at `loop.ts:113-118` sets it from
an `InferenceError`, which is the only path from an adapter to `server.ts`;
`HttpProvider` classifies non-2xx into `auth`, `rate_limit`, `unavailable`,
`tools_unsupported` and `other`, and the registry updates the raising record's
`status` and `message` and emits `provider/changed`;
`packages/contract/src/platform.ts:207`'s `AssistantEntry` gains
`usage?: { promptTokens, completionTokens }` and `:248`'s `CompactionEntry` gains
`inference: '<providerId>'`, both written by `server.ts`;
`packages/agent/src/compaction.ts` measures the newest stored `promptTokens` plus
an estimate of what the loop appended since, per §15 rule 10, and the stored
count corrects the resolved card's `contextTokens`.
Verify: run a long Ash session on the small utility model until compaction
fires, and confirm the `compaction` entry carries both the utility model and
`inference`. Confirm the assistant entry carries `usage.promptTokens` and that
the composer's ring appears only after that first reply. Then send that session a
transcript long enough to cross the model's real window in one turn — a large
pasted file is enough — and confirm one forced compaction and one retry, with no
prose matching involved. There is no test knob: the window is the model's own.

Built 2026-09-06, slices 1 and 2 together, with these departures from the text
above: the chip's per-provider sections and the two Remix glyphs landed here
rather than in slice 3, as the decisions of 2026-09-05 place them; the stored
`promptTokens` does not correct the card's `contextTokens`, per decision 7, and
compaction measures from it instead; `resolveUtility` answers null rather than
refusing when `roles.utility` is unset, so a chat turn still runs and only
compaction and titling wait; the chip reads "No model" when nothing resolves;
a record that loses its engine keeps its last cards listed and disabled with the
reason, so the user sees which model stopped. The remote-record check needed two
repairs outside this plan: the desktop resolves the iroh worker from the platform
package rather than a bundled copy (`apps/desktop/src/main/index.ts`, and
`iroh.ts` derives the worker's module root from its path), and a remote engine
is dialled with the engine's ALPN, `IROH_ALPN`, not the platform's.

*Found while building, 2026-09-06:* With a remote `hearthd` record dialled over
iroh, the desktop died with an access violation twice when the far end went
away — once when the engine refused the dial, once when the engine process was
killed. The dialer runs `@number0/iroh` in a worker thread, so a crash there is
the whole process's. Plan 01 slice 5, which creates remote records, must move
the dialer into a child process or prove the native module survives a dropped
connection before a record can be created from the product.

*2026-09-06:* The shell refetches the catalogue on `app/enabled`, `app/changed`
and `app/disabled` as well, because `apps` in it names what each installed app
resolves to and an app linked after boot otherwise read "No model".

**3. The app's requirement gates the picker and drives the pick.** `[agent]`

Goal: the picker shows only what the owning app can use, the best card meeting
the app's requirement runs when nobody picked one, and an unknown model is
refused rather than rerouted.
Prerequisite: slice 1.
Changes: `AppManifest.agent.model` becomes required
(`packages/contract/src/app.ts:143`), carrying `kind`, `tools`, `vision` and the
optional `models` list; Ash's manifest declares
`{ "kind": "chat", "tools": true, "vision": true }`;
**`examples/coding-app/app.json:11`
declares the block its `Coder` agent needs**, since canon keeps it as the
reference third-party app (§7, §12) and a required field it does not carry would
leave a shipped example failing its own schema;
`packages/app-sdk/app.schema.json:44-47`
gains the block; `consentedFacts` (`app.ts:306-331`) gains `agent.model`;
the resolver gains the requirement predicate and the ordering behind the
automatic pick, so slice 1's "highest `params`" becomes "the highest `params`
among the cards that meet the block, after the author's own list";
`apps.<appId>` in `providers.json` and `PUT /inference/app/:appId/model` land,
and `GET /inference/models` gains the `apps` map — one entry per installed app,
carrying either the resolved card or the reason and the candidate rows — which
the chip, plan 08's Model row and the enable card all read;
`POST /session/:id/message` validates `body.model` against the merged catalogue
and refuses an image part from an app whose block declares `vision: false`;
the refusal lands for an unresolvable session model, an unresolvable per-app
model and a machine with no card meeting the block;
`PUT /inference/role/:role` lands with `PUT /inference/app/:appId/model`,
validated against the merged catalogue, refused for a card with no window and
refused for a card whose `kind` is not `chat`, with `{ model: null }` on `chat`
clearing the preference; the menu's sections become one per provider, with a
not-`ready` provider's rows visible and disabled, and a `TextField` search above
the sections that appears only when the filtered list exceeds twelve rows and
filters on the model name and the provider label; the two marks land in `packages/ui/src/shell-icons.tsx`,
`packages/ui/scripts/remix-icons.mjs` is run and the regenerated
`packages/ui/src/remix-paths.ts` is committed, with the `CLASSES.md` row, the
`.design-sync/config.json` entry and a `packages/ui` rebuild.
Verify: first, because `consentedFacts` gained a field, confirm that **every
enabled app goes `needs-review` and raises one `manifest.review` ask naming the
new model block on its first run after the slice**, and that approving it
restores the app. That is the intended behaviour and it is the first thing the
slice does on a real data root. Then enable an app whose manifest declares
`{ kind: 'chat', tools: true, vision: false }` and confirm the enable card names
the model block. With two chat models installed, confirm a session that nobody
picked a model for runs on the larger one and that the chip marks that row;
install a model the block excludes and confirm it is absent from the menu
altogether. Install an app declaring `vision: true` on a machine holding no
model that reads images, and confirm its `apps` entry carries the reason and
names the curated row that would meet it rather than an empty list. Set that
app's model by hand through `PUT /inference/app/:appId/model`,
confirm the next turn uses it, clear it with `{ "model": null }`, and confirm the
pick returns. Send `{"model":"nonsense/x"}` on `POST /session/:id/message` through
the drive recipe and confirm a 400 naming the id. Set a session's model, remove
that provider's record by hand, restart, send a message, and read the refusal in
the transcript. With more than twelve cards meeting the block, confirm the search
field appears and narrows the list; with fewer, confirm it is absent.

*2026-09-07:* A changed manifest raises no ask. `needs-review` is a state on
`GET /app`, carrying the addition lines the enable card redraws, and the app is
restored by `POST /app/:id/enable`; there is no `manifest.review` ask kind and
none was added, because the review card already asks the question in the place
the app lives. The addition this slice makes is the one line `model:chat:tools:`.

*2026-09-07:* The `apps` map carries one entry per installed app **that declares
an agent**. An app with no agent runs no turn and states no requirement, so
there is nothing to resolve for it and an entry would have to invent a block;
the `browser` plugin therefore has no entry.

*2026-09-07:* The enable card names the block as one disclosure line — "Runs on
a chat model that takes tool definitions, and sends it the images you attach" —
beside the network, path and capability lines it already draws, since that list
is the card and a fact drawn nowhere is a fact nobody consents to.

*2026-09-07:* `examples/coding-app/app.json` and the scaffolder's manifest
(`tools/create-hearthscale-app/index.mjs`) also gained `"sessions"`, because
`parseAppManifest` requires it beside an `agent` and both shipped manifests
failed that check before this slice, so neither could be installed to carry the
new block.

*2026-09-07:* The two marks, their `.design-sync` entries and the picker's
per-provider sections landed with slices 1 and 2, as the note there records, so
this slice adds no icon and rebuilds nothing. `packages/ui/CLASSES.md` documents
CSS classes and holds no icon rows, so an icon addition writes none.

*2026-09-07:* `app.schema.json` refuses unknown keys and did not know `sessions`,
`projects`, `recommends` or `publishes`, so Ash's own manifest failed the schema
the SDK ships, while it still carried a `connectors` key the contract lost with
the connector slots. The four keys are added and the stale one removed, and the
three shipped manifests (Ash, the coding example, the browser plugin) validate.

**4. Ollama and LM Studio.** `[blocked: Ollama and LM Studio installed and
running on the machine]`

Goal: the two local runtimes appear without configuration.
Prerequisite: Ollama and LM Studio installed and running on the machine, each
with at least one model pulled, and LM Studio with one model loaded so its
effective window is reported. LM Studio must be **0.4.0 or later**, which is the
stated floor.
First step, before any code: call `GET /api/ps` with a model loaded and
`POST /api/show` per model against the installed Ollama and read the two
responses (the fourth unverified item). If a loaded instance's window is
reported, take it as Ollama's effective window exactly as LM Studio's is taken,
and delete in this slice the "listed disabled until the user states one" rule,
the Ollama **Context window** field on the Providers page and the paragraph
under discovery that defends it. Confirm in the same step that
`details.parameter_size` is on every `GET /api/tags` row and `params_string` on
every `GET /api/v1/models` row: a row from a runtime the user brought is not
hosted, so one with no count withholds a strength-gated tool (the parameter
count).
Changes: `ollama` and `lmstudio` kinds in the registry, the probes described
under discovery, the catalogue mappings of the adapter design including `vision`
and the parameter string each runtime states read as a raw count, `location`
derived from the resolved host for both,
derived records recomputed at every daemon start with `overrides` applied, the
Ollama window taken from the override and its cards listed disabled while it is
unset (or from `/api/ps` if the first step finds one), the LM Studio 404
carrying its own "older than 0.4.0" message rather than a bare protocol error,
and a 401 from either runtime setting the record `unauthenticated` with the
message naming LM Studio's Require Authentication setting, with
`PATCH /provider/:id` writing that record's token to `provider:<id>` through the
existing `KeychainSecretStore` (`packages/platform/src/secrets.ts:16`), which is
the same custody every other key uses and needs no code of its own.
Verify: with Ollama running, open Ash's model menu and see an "Ollama" section
listing the installed models — disabled with the missing-window reason if the
first step found no window, usable at once if it did. Set `contextTokens` on the
Ollama record through the Providers row, pick a model, send a message, and
confirm the reply streams and the assistant entry records `"inference": "ollama"`.
Confirm an embedding model from Ollama does not appear for Ash, and that it
cannot be chosen as a role default. Stop Ollama, reopen the menu, and confirm the
section is visible, disabled and carrying the message rather than erroring or
vanishing; then uninstall nothing but move the Ollama binary aside, restart the
daemon, and confirm the section is **gone** rather than left as a broken row.
Repeat with LM Studio on 1234, and confirm its loaded model's window matches the
number LM Studio's own UI shows for the loaded instance, not the model's maximum;
then unload that model, pick it in Ash, send a message, and confirm the first
turn runs on the stated estimate with no ring, and the second turn draws a ring
from the measured count. Change the Ollama base URL to a wrong port on the
Providers page, press **Check again**, read "Not reachable" with the message, and
set it back. Turn on Require Authentication in LM Studio, press **Check again**,
and read `unauthenticated` with that message; paste the token on the row and
confirm the models return and a turn runs.

*Found while building phase 11, 2026-09-08:* **Ollama is not installed on this
machine, so the first step could not be taken and the fourth unverified item
stands.** `GET /api/ps` and `POST /api/show` were not called against a running
Ollama, so nothing here establishes whether a loaded instance reports its
window. The conservative design therefore ships unchanged: Ollama's window is
the record's stated number, its cards are listed disabled until the user states
one, and the **Context window** field on the Ollama row and the paragraph under
discovery that defends it both stay. The `ollama` kind, its `/api/version`
probe, its `/api/tags` plus `/api/show` catalogue and its capability mapping are
built from this plan and the research digest, and no arm of them ran against a
real Ollama. The LM Studio half was verified end to end on LM Studio 0.4.21.

*Found while building phase 11, 2026-09-08:* **A runtime's parameter string is
not on every row.** LM Studio states `params_string: null` on an embedding row —
`text-embedding-nomic-embed-text-v1.5` carries none while `qwen/qwen3-vl-4b`
carries `"4B"` — so the confirmation the first step asks for holds for chat rows
and not for the whole catalogue. That costs nothing: an embedding card is never
a chat card, and the strength gate reads chat cards alone.

*Found while building phase 11, 2026-09-08:* **A 401 names LM Studio's setting
only on an LM Studio row.** The message a runtime's 401 leaves is
"LM Studio's Require Authentication is on. Paste the token from LM Studio's own
settings on this row." on an `lmstudio` record, and the upstream's own words on
an `ollama` one, because naming another program's setting on Ollama's row would
point the user at software that row is not about.

*Found while building phase 11, 2026-09-08:* **The Require Authentication arm
could not be turned on.** LM Studio 0.4.21 exposes that setting in neither
`lms server start` nor `.lmstudio/.internal/http-server-config.json`, and this
session cannot drive its window, so the arm ran against a scratch endpoint that
demands a bearer and proxies to LM Studio: the row read `unauthenticated` with
the message above, the pasted token went to `provider:lmstudio`, the models
returned and a turn ran. LM Studio's own switch is still unexercised.

*Found while building phase 11, 2026-09-08:* **A failed probe keeps the last
probe's cards**, as an engine record's lost stream already does, because "the
section is visible, disabled and carrying the message rather than erroring or
vanishing" is only true of a row that still has rows to draw. `PATCH` and
**Check again** still drop them first, since a base URL that moved points at
another library.

*Found while building phase 11, 2026-09-08:* **The ring's measured-window rule
is not built, so its half of this verification could not be read.** The
composer's ring draws from `ModelCard.contextTokens` alone
(`ChatView.tsx:1007-1023`), so it appears on the first turn of a card whose
window is the user's estimate, and nothing writes a turn's `usage.promptTokens`
back onto the card. What this slice did confirm is the runtime's own half: the
first turn ran on the stated 6000, both turns reported a real `usage`, and the
probe after LM Studio's just-in-time load read the loaded instance's 8192 onto
the card. The rule and the card correction belong to the picker section and
slice 2's change list, and both are unbuilt.

**5. The Providers page becomes read-write.** `[agent]`

Goal: the user can add, check and remove a provider and set the role defaults.
Prerequisite: slice 1. The page draws whatever `GET /provider` answers, so the
Runtimes and Subscriptions sections are empty until slices 4 and 7 derive those
records and need no change when they arrive.
Changes: `settings/pages/Providers.tsx` rewritten, subscribing to
`provider/changed`; `GET|POST|PATCH|DELETE /provider` and
`POST /provider/:id/check` added, with the two `SettingsSelect`s over the role
route slice 3 already built; the settings search index (`settings/search.ts`)
gains the new rows; `catalogSeq` bumps on provider changes.
Verify: open Settings → Providers, add a record through **Add provider** pointed
at a port nothing listens on, press **Check again**, and read "Not reachable"
with the message. Confirm **Remove** appears on that row and on no derived row,
and that the **This device** row carries no editable field at all. Change the
chat role default to the small utility model, open a new session and confirm the
chip shows it before the first token, and confirm the Defaults selects list no
embedding model.

*Found while building phase 10, 2026-09-08:* five facts the routes table and the
page design left open. **`POST /provider` mints the id and its body carries
none** — a slug of the label for `openai-compatible`, `hearthd-<endpointId8>`
for a paired machine — because the id names the keychain account and every card
the record serves, so a client cannot be the one to choose it. **`ProviderStatus`
carries the fields `PATCH` edits** (`baseUrl`, `contextTokens`, `tools`,
`vision`, `binPath`); without them the page cannot draw a field's current value,
and a row would show an empty box over a record that states something.
**An `openai-compatible` record is probed by one `GET <baseUrl>/models`**, which
is what gives `POST /provider/:id/check` something to check; that probe raises no
cards, so a ready row of that kind reads "0 models" until slice 6 builds the
adapter that turns the list into cards. **`PUT /inference/role/:role` emits
`provider/changed` too**, naming the record whose card the role now points at:
the model chip draws from the catalogue that write changes, and the event is the
only thing that refetches it. **`TextField` is an `hs-app` control** — its
`--panel2`, `--line2` and `--fg` tokens are not on `.hs-shell` — so the shell's
settings pages state an input's style themselves, as `Connectors.tsx` and
`Appearance.tsx` already do; every other element on the page comes from
`packages/ui`.

**6. Cloud providers by API key.** `[blocked: a working API key for one
OpenAI-compatible endpoint]`

Goal: a user-configured OpenAI-compatible endpoint works end to end.
Prerequisite: **Simon supplies a working API key for one OpenAI-compatible
endpoint** — an account, a key and the money behind it are not an agent's to
obtain. The disclosure copy this slice would have needed is already in slice 1.
Changes: `openai-compatible` kind; the key written to `provider:<id>` through
`KeychainSecretStore`; `location` derived from the record's host like every other
kind, so a loopback base URL is `local`; `tools_unsupported` refusing a turn
without editing the record; the record's `vision` behind a **Takes images**
toggle on the Add form and the row; `packages/platform/src/model-table.ts`, the
maintained parameter counts, consulted for a card this kind serves; the key
written to `provider:<id>` through `KeychainSecretStore`, as slice 4 already does
for a runtime. Plan 01 slice 12 has already removed the app-declared provider
fields — `AppProvider`, `AppManifest.providers`, `app.schema.json:181` and the
enable-card line at `settings/pages/App.tsx:434` — so nothing of that set is
deleted twice.
Verify: add a provider with a real key on the Providers page, pick one of its
models in Ash, send a message. Confirm the chip shows the cloud glyph and the
provider label before the first token, the reply streams, the assistant entry
records the provider id, and the transcript carries the core `turn` layer naming
the provider. Add a second record pointed at a loopback OpenAI-compatible server
(llama.cpp on `http://127.0.0.1:8080/v1` is enough) and confirm its cards read
`local`, draw the laptop glyph and raise **no** non-local `turn` layer. Set
**Takes tool definitions** on an endpoint that rejects them, send a message, and
confirm the turn is refused with the upstream's words, the Providers row shows
the same message, and the toggle is still as the user left it. Point the record
at a model the maintained table carries and confirm its card reports the count;
point it at one the table does not carry and confirm the card reports none.
Remove the provider and confirm the keychain entry is gone (Credential Manager).

*Found while building phase 11, 2026-09-08:* **No cloud account exists on this
machine, so no arm ran against a vendor.** What stood in for one is this
machine's own engine, which serves the OpenAI-compatible routes behind a bearer
token: a record pointed at `http://127.0.0.1:7283/v1` with that token wrote it
to `provider:local-router`, raised four cards from `GET /models`, and streamed a
turn that the entry records as `"inference": "local-router"`. Every field a
vendor would have reported — the window, the two toggles, the count — comes from
the record and the table either way, so the adapter is exercised whole; what is
untested is one vendor's own dialect of error body and nothing else.

*Found while building phase 11, 2026-09-08:* **A 400 on a request that carried
tool definitions is what raises `tools_unsupported`.** The endpoint answers in
its own vocabulary, so the status carries the classification where the body does
not: `context_length_exceeded` in the body gives `context_overflow`, 401 and 403
give `upstream_auth`, 429 gives `upstream_rate_limit`, 5xx gives
`upstream_unavailable`, and a 400 on a request that carried `tools` gives
`tools_unsupported`. Nothing the user typed is edited by any of them, so a 400
that was really a wrong model id costs only the wording of a refusal that would
have happened anyway.

*Found while building phase 11, 2026-09-08:* **A record's own words reach its row
even when its status does not move.** `tools_unsupported` leaves the record
`ready`, so the `provider/changed` event now fires on a changed `message` as
well as a changed status; without it the page would draw the user's claim with
no answer beside it.

*Found while building phase 11, 2026-09-08:* **`location` is read from the base
URL's host for every kind that has one**, which is what makes the loopback arm
of this slice differ from the cloud arm. One scratch endpoint registered twice —
once by a host name and once by `127.0.0.1` — proved the whole rule in one pass:
the first record's cards read `cloud`, drew the cloud mark and raised the core
`turn` layer naming the provider; the second's read `local`, drew the laptop
mark and raised none.

**7. Codex, text only.** `[blocked: the codex CLI installed and signed in]`

Goal: a ChatGPT subscription answers a turn.
Prerequisite: the `codex` CLI installed on the machine and signed in through
`codex login`, which is the user's own act and never ours. One account, the
user's own `~/.codex`, and no `CODEX_HOME` of ours.
First step, before any code: run `codex app-server generate-json-schema` on the
machine and read the three inferred items out of it — the turn method names, the
input item shape a turn accepts, and the thread's cancel or interrupt method.
Changes: `CodexProvider`; types generated from that schema and vendored under
`packages/platform/src/codex/`; the binary resolved through
`overrides.codex.binPath` or PATH, with the not-found row and its **Choose
binary** field; `account/read` drives the Providers row; every approval request
denied with its reason; abort sending the thread's cancel method and closing the
thread while the child survives; **a scheduled or heartbeat turn on a
subscription card refused with the reason in words** — the origin is already
distinguishable at `server.ts:1486` and `runScheduled` at `server.ts:1885-1916`
— and `tools: false` on Codex cards, so Ash (which declares `tools: true`) does
**not** list them until slice 8; `vision` and `params` on a Codex card come from
the maintained model table, and a model the table does not carry has neither; the
absent count is what admits a strength-gated capability on it (the parameter
count).
Verify: run `codex login` by hand, open Settings → Providers, confirm the row
shows the account email and plan. Sign out with `codex logout`, press Check
again, confirm the row reads "Sign in with `codex login`". Rename the binary out
of PATH, press Check again, confirm the row reads "Not found on PATH", set the
path in **Choose binary**, and confirm the row recovers. Create a scratch app
manifest declaring `{ kind: 'chat', tools: false }`, run a turn on a Codex model,
confirm the reply streams and the entry records `"inference": "codex"`. Press
stop mid-stream and confirm the turn ends and the next turn still works on the
same child. Point a schedule at that session and confirm the scheduled turn is
refused in words rather than run.

*Found while building phase 11, 2026-09-08:* the three inferred items, read out
of `codex app-server generate-json-schema --out <dir>` on codex-cli 0.153.4 (the
command takes `--out` and writes one file per type, plus `v1/` and `v2/`
subfolders). **The turn methods are `turn/start`, `turn/steer` and
`turn/interrupt`**, and a thread is opened with `thread/start`. **A turn's
`input` is `UserInput[]` and carries the user's side only** — `text`, `image`,
`localImage`, `audio`, `localAudio`, `skill`, `mention` — so it cannot hold a
system prompt, a prior assistant message or a tool result. The rest of a model
view has two other homes, and both were verified against the live binary: the
system prompt is `thread/start`'s `developerInstructions`, and every message
before the newest goes through **`thread/inject_items`**, whose `items` are
"raw Responses API items to append to the thread's model-visible history" —
`{ type: 'message', role, content: [{ type: 'input_text' | 'output_text', text }] }`.
A turn started that way answered from the injected history, so a Codex turn does
take a full model view and the slice stands. **The cancel method is
`turn/interrupt { threadId, turnId }`**; the thread is then closed with
`thread/unsubscribe { threadId }` and the child survives. Streaming is
`item/agentMessage/delta { delta }`, the turn ends on `turn/completed` carrying
`turn.status` and a `TurnError` whose `codexErrorInfo` is the closed set the
adapter maps to `InferenceErrorCode`, and `thread/tokenUsage/updated` carries
`last.inputTokens`.

*Found while building phase 11, 2026-09-08:* **the Windows binary rule needs one
more step than the adapter design states.** Node refuses to spawn a `.cmd` or
`.bat` without a shell — it raises `EINVAL` — so resolving `codex` against
`PATHEXT` and spawning the resolved absolute path is not enough on Windows,
where the npm install puts `codex.cmd` on PATH. The resolved absolute path is
run under `%ComSpec% /d /s /c`, which is still an absolute path and still not
`shell: true`: nothing is looked up by name and no argument is parsed by a
shell. On macOS and Linux the resolved path is spawned directly, as stated.

*Found while building phase 11, 2026-09-08:* `model/list` **does** report
`inputModalities` (`["text","image"]` on every current row), which the adapter
design assumed a hosted list never carries. The maintained model table stays the
source for a Codex card's `vision`, as decided; the finding is recorded because
it is a vendor-published fact a later slice could read instead of maintaining.

*Found while building phase 11, 2026-09-08:* a Codex card states
`vision: false` outright rather than reading the maintained table's `vision`.
The adapter maps a model view onto text input items only, so a card that
claimed to read images would be handed content parts it cannot send. That is
what the model table's own paragraph already implies — "no `vision`, which costs
a card nothing, because an image is described before the turn instead" — and it
is what makes this slice text-only. `params` still comes from the table, and no
current Codex model id is in it, so no Codex card carries a count.

*Found while building phase 11, 2026-09-08:* the Providers page section
describes the Subscriptions row without a **Context window** field, while the
adapter design says "a Codex card's window is the record's stated
`contextTokens` and the row on the Providers page asks for it". Without the
field every Codex card states no window and is never offered, so the row carries
the same **Context window** field the runtime and cloud rows carry.

**8. The subscription tool bridge.** `[blocked: the codex CLI installed and signed in]`

Goal: a subscription model can call Hearthscale's tools, so Ash can use it.
Prerequisite: slice 7, and the user signed in through `codex login`.
First step, before any code: confirm from `codex app-server generate-json-schema`
on Simon's machine that a thread accepts an MCP server configuration. If it does
not, the slice stops and Codex stays text-only.
Changes: a stdio MCP **server** in `packages/platform` over the existing
`@modelcontextprotocol/sdk` dependency, exposing exactly the turn's tool set;
every call routed into `gateFor` so consent, grants, the deny-read set and the
sandbox all apply unchanged; Codex's own `exec` and `apply_patch` approvals
still denied; Codex cards gain `tools: true`.
Verify: in Ash on a Codex model, ask it to read a file. Confirm the consent
card appears in the transcript with the resolved absolute path, that Allow
returns the content, and that Deny returns a refusal the model works with. Ask
it to run a shell command and confirm the Hearthscale `bash` tool runs it under
the sandbox, not Codex's own executor.

*Found while building phase 11, 2026-09-08:* **a thread does take an MCP server
configuration, so the slice stands.** `thread/start` carries `config`, an
object the schema types as free-form (`"additionalProperties": true`), which the
CLI overlays on `~/.codex/config.toml` for that thread alone; `mcp_servers` in it
is honoured. Against codex-cli 0.153.4 a server named there started
(`mcpServer/startupStatus/updated` reached `ready`), its tools were registered
on the thread (`mcpServerStatus/list { threadId }` listed them by name), a
client call through `mcpServer/tool/call` reached the process, and a turn's own
model called them. `config/read` answers with the whole configuration document,
including the `mcp_servers` and `plugins` tables the user's own file fills, so
the adapter can name every one of them.

*Found while building phase 11, 2026-09-08:* **the shape of the bridge.** The
MCP server is `packages/platform/host/codex-bridge.cjs`, a host entry beside
`app-host.cjs`, started by the Codex child with `process.execPath` and threaded
to the platform as `PlatformOptions.codexBridgePath` because bundlers move
files. It holds no tools: `packages/platform/src/codex/bridge.ts` opens one
loopback listener per subscription and mints a token per turn, the child is
given both in its environment, and it asks the platform for the turn's tool
definitions and hands every call back. **A call closes the model call rather
than being answered inside it**, which is what keeps the gate in one place: the
adapter yields it to the agent loop as `delta.toolCalls` with
`finishReason: 'tool_calls'` and returns, the loop gates and runs it exactly as
for every other provider, and the request that carries the `tool` message back
settles the waiting call and reads on down the same Codex turn. So the consent
card, the grant, the deny-read ask, the sandbox, the transcript's tool rows and
the authority log are the ones already built, and none of them knows a
subscription is on the other side. A turn's surface is gone when the turn ends,
and anything still waiting is refused.

*Found while building phase 11, 2026-09-08:* **the bridge does not use
`@modelcontextprotocol/sdk`.** A host entry is plain CommonJS with no import
beyond Node core, as `app-host.cjs` states, because it must start unchanged from
the bundled daemon, the dev runner and the Electron main process — and in a
packaged build `packages/platform/host` is copied out beside the archive with no
resolvable `node_modules`. The server half of MCP that a tool surface needs is
`initialize`, `ping`, `tools/list` and `tools/call` over newline-delimited
JSON-RPC, which is the whole file. The dependency stays where it is already
used: `connectors.ts`, the client half.

*Found while building phase 11, 2026-09-08:* **denying the vendor's approvals is
not enough to make its process execute nothing, and not enough for the bridge to
be used at all.** The user's own `~/.codex` carries MCP servers and plugins, and
the CLI carries its own shells; with them present the model reached for
PowerShell and its `node_repl` server, and when those were refused it asked the
user to paste the file rather than calling a tool of ours. So each thread's
`config` also switches off every MCP server and every plugin `config/read`
names, `apps._default`, and the vendor features that let its process act on this
machine — `shell_tool`, `unified_exec`, `view_image`, `hooks`, `browser_use` and
its two companions, `computer_use`, `in_app_local_automation`. The approval
denials stay as the backstop for anything a later version adds. With the shells
gone the same model called the bridge's tools on the same prompt.

*Found while building phase 11, 2026-09-08:* **a tool call on the bridge is put
to the client as `mcpServer/elicitation/request`**, whose `_meta` names it
(`codex_approval_kind: "mcp_tool_call"`), and refusing it blocks the call before
it reaches the gate. `approvalPolicy`'s granular form does not stop it. So the
adapter answers that one request with `accept` when `serverName` is the bridge's
and `decline` otherwise: the call it names has already been gated by
Hearthscale, and asking a second time in the vendor's own words is the wrong
question in the wrong place.

*Found while building phase 11, 2026-09-08:* **the system prompt is the thread's
`baseInstructions`, not its `developerInstructions`**, which corrects the note
beside slice 7. As developer instructions it sits under the vendor's own
coding-agent prompt, and the model answered out of that prompt — "outside the
workspace", "from this sandbox" — instead of using the tools it held. The agent
running is Hearthscale's, so its prompt is the thread's base prompt, and the
four blocks the vendor prepends of its own accord are off with it:
`include_environment_context`, `include_permissions_instructions`,
`include_collaboration_mode_instructions` and `include_apps_instructions`. Each
thread also runs in an empty directory of the platform's own making rather than
the OS temp path, so nothing of the user's is under the agent's cwd.

*Found while building phase 11, 2026-09-08:* **a session that ran tools carries
them into its next turn as Responses API items.** `thread/inject_items` takes
`function_call` and `function_call_output` beside `message`, so an assistant
message with `toolCalls` and the `tool` message answering it inject in the
vocabulary the history is already in; without that a second turn on a session
that used a tool could not start at all.

*Found while building phase 11, 2026-09-08:* **a read raises a consent card only
inside the deny-read set.** A path outside the app's granted root is refused by
the file kit itself ("… is outside the granted root …") and never reaches an
ask, and a path inside it is read silently, which is the skip. So this slice's
first arm ran against `~/.aws`, a deny-read root: the card carried the resolved
absolute path with `denyRead: true`, Allow returned the file's text and the
model answered from it, and Deny left `The user did not consent to this call.`,
which the model worked with by asking the user for consent rather than stopping.

*Found while building phase 11, 2026-09-08:* **`model/list` offers a model the
account may not run.** Part-way through this slice every turn on
`codex/gpt-5.4-mini` began ending with a 400 and the upstream's own words — "The
'gpt-5.4-mini' model is not supported when using Codex with a ChatGPT account" —
while `model/list` went on listing the row and `gpt-5.5` went on answering. The
turn ends visibly with that sentence on the assistant entry, which is what plan
01 slice 3's structured errors already do, so nothing here is a defect; the fact
worth recording is that a subscription's catalogue is what the CLI offers, not
what the account may run, and no probe of ours can tell the two apart.

*Found while building phase 11, 2026-09-08:* **the model reaches for the file
tools on a vague prompt and needs a direct one for the shell.** "Run the shell
command `ls -la`" was answered with "I can't run shell commands in this chat"
although `bash` was registered on the thread, while "Use your bash tool to run:
ls -la" called it at once. The call ran under Hearthscale's sandbox — the
listing is owned by `srt-sandbox` — with the consent row `by: sandbox`, which is
the quiet-sandbox rule, and the reluctance is the model's own rather than
anything the bridge does.

## Open questions for Simon

**None.** The three this plan carried on 2026-09-05 and the two raised on its
revisions are decided, all on 2026-09-06.

**What an app declares:** a requirement, never a model — the block, the
predicate and the automatic pick are stated with it, `ctx.models` and the
app-declared model and provider are deleted, and the user's per-app override
lives on the app's settings page. **How far the picker reverses "they do not
pick models":** a switch, a cross-app preference and a per-app override, and only
a person who brought their own runtime is ever asked for a window or a
capability. **The private per-turn MCP server:** an adapter and a named
exception, not the shelved inward tier, so slice 8 ships and Ash can run on a
subscription. **A model whose vendor publishes no parameter count:** on a hosted
card the absent count qualifies for `delegate` and for every other strength-gated
capability, because the silence is the vendor's rather than a figure we failed to
read; the maintained table leaves the closed vendors null and carries no class
mark of ours. **An app whose requirement nothing on this
machine meets:** the matcher returns the reason and the candidate rows, the
enable card offers a curated row this device's engine serves as a download
through the relayed download route plan 01 owns, and a turn's refusal is
unchanged.

## What the older documents say that this plan supersedes

Each line is a statement in one of the three older documents that this plan
makes false, with where it sits. Nothing here proposes replacement wording.

**`docs/archive/PLATFORM.md` §1.**

- Line 84, the disclosure ladder: "An app-declared cloud provider: opt-in,
  marked in the model list and on every turn." No app declares a provider; a
  user configures one.
- Lines 31-32, the opening promise: "They do not pick models, quantizations or
  context sizes; they install one app and it works." There is a picker, the
  cross-app preference and the per-app model are the user's, and a person who
  brings a runtime that reports no window states one. What stays true, and what
  §1 is amended to, is that nobody is asked about a model Hearthscale ships.

**`docs/archive/PLATFORM.md` §2.**

- Line 151: "The **noun budget is eleven**: App, Session, Entry, Tool, Ask,
  Grant, Principal, Connector, Event, Skip, Run." Provider is a twelfth, and §2's
  own twelfth-noun test is answered above.

**`docs/archive/PLATFORM.md` §5.2.** The `assistant` entry's field list carries no
`usage`, and the `compaction` entry's carries no `inference`. This plan writes
both, so the lists are short by one field each.

**`docs/archive/PLATFORM.md` §6.3.**

- Line 768, the Inference row: "`GET /inference/health`, `GET /inference/models`,
  `GET /inference/usage` (relayed from `hearthd`, §10)." Two of the three are
  deleted and the third is served from the core's registry rather than relayed,
  and a Providers group of five routes joins the table.
- Line 773: "About 55 routes. Growth happens under `/app/<id>/…`, never in the
  core table." The core table grows by one group, for a noun the runtime owns.

**`docs/archive/PLATFORM.md` §7.2.**

- Line 943, the manifest table: "`models`, `providers` — as the inference
  contract defines." Both are deleted from the manifest: an app declares no
  provider and brings no model.
- Line 925, the `agent` row: "`{ name, description? }`". It gains a required
  `model` block of `{ kind, tools, vision, models? }` — a requirement, not a
  model — and that block is a consented fact.
- Line 1339: "`models` and `providers` are manifest declarations the inference
  plane resolves, and a key travels from a paired surface to the inference
  machine's keychain without passing through the app." A provider key is the
  platform's, in its own keychain namespace, and never reaches `hearthd`.

**`docs/archive/PLATFORM.md` §8.** Lines 1606-1610: "MCP is the outward boundary only…
An inward tools-only MCP tier stays shelved with a named trigger: the first app
whose author cannot write TypeScript." Slice 8 runs one inward MCP server, as a
per-turn adapter reachable only by the child the core spawned, exposing that
turn's tools and gone when it ends. §8 records it as one named exception with
that confinement written down (decided 2026-09-06), and the shelved tier keeps
its trigger.

**`docs/archive/PLATFORM.md` §10.**

- Line 1717: "Apps reach models through `ctx.models` and nothing else. There is
  no provider registration API." `ctx.models` is deleted, so apps reach models
  through their agent; and providers are registered, by the user, in settings.
- Line 1721: "**The core holds one `InferenceProvider` per configured inference
  client**… that becomes the core-owned model list on `GET /hello` and the
  relayed `GET /inference/*` routes." It holds a registry of records and merges
  their catalogues; the model list is its own route, not `GET /hello`, and it
  relays nothing.
- Line 1756: "**App-declared cloud providers** are declarations; the key travels
  from any paired surface to the inference machine's keychain over a write-only
  route the inference project owns… provider models carry `location: 'cloud'`."
  All three clauses go: no app declaration, no key on the inference machine, and
  `location` derived from the resolved host rather than declared.
- Line 1767: "The core names a role and never an engine, a file or a slot." The
  core names a provider and a model on every turn, before the first token.
- Line 2174, in §14's open list: "the router taxonomy — the inference project's,
  with the router app." The taxonomy is decided here, in the core: five provider
  kinds, three model kinds, two roles.

**`docs/archive/DESKTOP.md`.** Line 245: "The `Providers` page stays read-only." It is
read-write for the providers the user brought, and read-only only for the
`hearthd` rows.

**`docs/SOMEDAY.md`.** Line 183, under Inference: "**detecting and tunneling
existing runtimes** (Ollama, LM Studio) rather than shipping our own engine" is
listed as deferred. Detection ships in slice 4; tunnelling was never the design,
and the engine still ships.

## Deferred

- **The Claude subscription as a provider.** A `claude` kind driven through
  `@anthropic-ai/claude-agent-sdk`, which spawns the user's own unmodified
  `claude` binary with `disableAllHooks`, `allowedTools: []`, `mcpServers: {}`,
  `strictMcpConfig` and `ENABLE_CLAUDEAI_MCP_SERVERS: "false"` as session
  options, `CLAUDE_CONFIG_DIR` and never `HOME`, a probe session whose prompt
  never yields so the handshake reports the account without an API request, and
  a model table maintained in our source because Anthropic publishes none. It is
  one kind, one adapter and one dependency on top of what slices 7 and 8 build.
  Trigger: Simon accepts Anthropic's Commercial Terms of Service, which is his
  signature and not an engineering step.
- **A first-party Hearthscale cloud endpoint.** Trigger: pricing decided and
  plan 03's account able to mint a key. The record shape and the custody exist
  after slice 6; nothing else is needed. **The enable card is where it would be
  offered**: an app whose requirement no row on this machine meets already draws
  the candidate rows the matcher returned, so a hosted row of ours joins that
  list beside a download and needs no redesign.
- **Per-model options** (reasoning effort, service tier, thinking budget).
  Trigger: a user asks for a reasoning level, or a shipped model's default effort
  is visibly wrong. Cards would gain a small descriptor list; today every model
  runs on its own default.
- **Refreshing the maintained model table from a URL**, the way T3's
  `model-manifest.json` is, so a new cloud model or a published parameter count
  arrives without a release. Trigger: the table visibly going stale between
  releases. It also means phoning home, which §1's "no telemetry, ever" makes a
  decision rather than a detail.
- **Multiple accounts per subscription provider.** A personal and a work ChatGPT
  account as two rows, isolated by a `CODEX_HOME` per record. Trigger: a user
  with two accounts asks, accepting that Hearthscale then owns a directory
  holding someone else's tokens.
- **Non-chat model kinds beyond image.** `embedding` is canon's, decided with
  the first memory work; `audio` and `video` have no app. Trigger: the first app
  that declares the kind. The card and the manifest already carry the field, so
  nothing is retrofitted — only a route and a tool are added.
- **Anthropic as a plain API key.** Its Messages API is not OpenAI-shaped, so it
  needs its own adapter. Trigger: a user with an Anthropic key and no
  subscription asks. OpenAI's own API is already reachable as an
  `openai-compatible` record with no extra code.
- **Load settings for a runtime that is not ours** (context length, GPU offload,
  flash attention on an Ollama or an LM Studio install). Trigger: a user asks
  Hearthscale to set one, accepting that 02-4's read-only reading of those
  runtimes ends there. Our own engine's load settings are not this item: 01-6
  builds them.
- **The router as an app.** §10 calls it the completeness test. Role resolution
  stays in the core either way; the app only classifies, and nothing in this
  launch needs one. Trigger: an author who wants to classify turns differently
  than the core's role defaults do. `sessions.spawn` is not the trigger — 04-8
  ships it inside this plan set, so it is a capability the item can use rather
  than a thing it waits for.

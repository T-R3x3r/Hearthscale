# 02 — Cloud, subscriptions and the model picker

Planned 2026-09-05. Branch `feat/greenfield`. Nothing here is canon until it is
written into `docs/PLATFORM.md` or `docs/DESKTOP.md` with a date, per
`AGENTS.md:210-215`.

## The ask

> lay the groundwork for a cloud solution for inference, i think this should wire directly into hearthp so it can be used together with hearthd local inference, i think we need an internal router/switch then which combines the two endpoints so users can easily switch between cloud input and local input.

> also i would like to build in support to use your Ai subscription such as codex or claude (with claude it may be more difficult since they have strict TOS) but codex should for sure be possible to use, this again should use the separate input so that in theory in the model picker we can switch between all out local models from hearthd, cloud models, ai subscriptions and maybe even also ollama and lmstudio endpoints. that may be the best Solution, our model picker just shows anything that is possible on the device and ofc gated by the type of model that app needs (a chat agent needs chat completion while a music app needs a different kind of endpoint codex doesnt have, you get the idea).

## Where we stand

Drawn from `_research/codebase-providers-agent.md`, `_research/codebase-canon-digest.md`,
`_research/codebase-desktop-shell.md`, and direct reads of the repository.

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

**Overflow is detected by prose.** `server.ts:1813` runs
`/context size|exceed_context/i.test(step.error)`. §10 says "Context overflow is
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
§14 open: "Pricing numbers, legal, the trademark check"; "the router taxonomy".

**One dependency already present that this plan uses.**
`packages/platform/package.json:17` carries `@modelcontextprotocol/sdk ^1.30.0`,
which ships both the client and the server halves.

## What we copy, and from whom

| Source | Licence | What we take | Verified? |
| --- | --- | --- | --- |
| T3 Code, `apps/server/src/provider/*` (`https://github.com/pingdotgg/t3code`, read locally at `C:\Users\Bebob\AppData\Local\t3code-src`) | **Licence not established.** Read for design only; nothing is copied | The posture: **spawn the vendor binary, never own the credential.** The `ServerProviderModel` field set. The picker grouped by configured instance rather than by vendor. A posture and a field set, no code | Source verified by reading it; the licence is not, so no line of it may land in ours |
| `openai/codex`, `codex-rs/app-server-protocol` (`https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol`) | Apache-2.0 | The JSON-RPC-over-stdio method names and shapes: `initialize` / `initialized`, `account/read`, `account/login/*` (which we do **not** call), `model/list` with cursor paging, the item and approval type unions. We generate or vendor types from `codex app-server generate-json-schema` on the machine, not from a hand transcription. | The handshake, `account/read`, `account/rateLimits/read`, `account/usage/read`, `model/list`, `skills/list` and `config/read` are verified. **The turn methods are not** — see the inferred paragraph below |
| Anthropic, `code.claude.com/docs/en/legal-and-compliance` (`https://code.claude.com/docs/en/legal-and-compliance`) | terms, not code | The exact shape a compliant integration must have: unmodified binary, `CLAUDE_CONFIG_DIR` and never `HOME`, no OAuth flow of ours, no credential storage, no intermediating usage, plain-text naming only. | Verified verbatim in the digest |
| Ollama, `docs/api.md` (`https://github.com/ollama/ollama/blob/main/docs/api.md`) | MIT | `GET /api/version` as the liveness probe, `GET /api/tags` for the library, `POST /api/show` for `capabilities` (the only way to learn tool support), and `/v1/chat/completions` for traffic. Honour `OLLAMA_HOST`. | Verified |
| LM Studio, `lmstudio-js` (`https://github.com/lmstudio-ai/lmstudio-js`) and the REST docs | MIT for the SDK and CLI; docs prose is not reusable | `GET /api/v1/models` alone, for `max_context_length`, `capabilities.vision`, `capabilities.trained_for_tool_use`, `type` and `loaded_instances[].config.context_length`; `Authorization: Bearer` when the user enabled Require Authentication. **We adapt, we do not vendor.** | Verified. `GET /api/v1/models` is **LM Studio 0.4.0 or later**; that is the stated floor, and an older install answers 404 with its own message (D-7) |
| Anthropic, `@anthropic-ai/claude-agent-sdk` (`https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk`) | Anthropic's SDK licence, used as a dependency | The session options T3's probe uses — `disableAllHooks`, `allowedTools: []`, `mcpServers: {}`, `strictMcpConfig`, `ENABLE_CLAUDEAI_MCP_SERVERS: "false"` — and the never-yielding prompt that completes the local handshake without an API request. It is a **new dependency of `packages/platform`**, the only one this plan adds | The option names are verified in the digest as Agent SDK options, not CLI flags |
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
   methods. D-7 names `thread/start` and `turn/create` as the likely pair; the
   schema decides.
2. **What a turn accepts as input.** Nothing verified shows that a Codex turn
   takes a full model view — a system prompt, prior assistant messages carrying
   tool calls, and `tool` results. Codex supplies its own instructions and emits
   item-typed content rather than one text stream. The mapping from a
   Hearthscale model view onto Codex's input items is stated in D-7 as a
   proposal and is confirmed or replaced from the schema.
3. **That a thread accepts a per-turn MCP server configuration.** The digest
   confirms MCP-related approval types (`mcp_elicitation_approval`) and an
   `mcp.status.updated` event, which implies MCP support, but the configuration
   path is not quoted.
4. **Whether Ollama reports a context window at all.** The digest's `/api/ps`
   sample carries `expires_at` and `size_vram` and no window, and lists
   `POST /api/show` as returning `model_info` and `capabilities` without
   quoting `model_info`'s contents. That sample does not prove the negative,
   and D-7 currently builds a visible rule on it: every Ollama row ships
   disabled until the user types a number. So slice 4 opens by calling
   `GET /api/ps` with a model loaded and `POST /api/show` per model against the
   Ollama installed on Simon's machine, and reading the two responses.
   - If `/api/ps` reports the loaded instance's window, that is Ollama's
     effective value and it is used exactly as LM Studio's
     `loaded_instances[0].config.context_length` is. The "listed disabled until
     the user states one" rule, the Ollama **Context window** field in D-16 and
     the paragraph in D-14 that defends it are all deleted in the same change.
   - If only `/api/show` reports `model_info.<arch>.context_length`, that is the
     weights' trained maximum and not the allocation, so it is not the window,
     the same way LM Studio's `max_context_length` is not; the stated-number
     rule stands.
   - If neither reports one, the stated-number rule stands unchanged.

If (1) or (2) does not hold, slice 7 stops and Codex is not a provider at
launch. If (3) does not hold, slice 8 stops and Codex stays text-only. (4)
never stops a slice; it decides which of two rules slice 4 builds.

## Design

### D-1. The router lives in `hearthp`, and `hearthd` is one provider among several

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
plane. Stated as a canon change below.

### D-2. Provider kinds are a closed union of six

```ts
type ProviderKind =
  | 'hearthd'             // the local engine, always present, never removable
  | 'ollama'              // a local Ollama endpoint
  | 'lmstudio'            // a local LM Studio endpoint
  | 'openai-compatible'   // any base URL plus an API key
  | 'codex'               // a ChatGPT subscription through `codex app-server`
  | 'claude';             // a Claude subscription through the unmodified `claude` binary
```

There is no `hearthscale-cloud` kind. Rule 2 forbids a stub for a capability
nothing calls, and pricing is an open area. **The groundwork Simon asked for is
the registry itself**: a first-party cloud offering, when it exists, is one more
record of kind `openai-compatible` whose base URL is ours and whose key an
account mints. That is the whole seam, and it costs nothing to leave empty.

Open questions 1 and 2 can remove `codex` or `claude`. The number written into
canon is the number that survives Simon's answers: six with both, five with one,
four with neither.

### D-3. One id scheme in the catalog, the log and the UI

`<providerId>/<modelId>`. `providerId` matches `^[a-z0-9][a-z0-9-]*$`; the model
id is everything after the first slash and may itself contain slashes and
colons. Examples: `hearthd/qwen3-4b`, `ollama/llama3.2:latest`,
`lmstudio/google/gemma-4-26b-a4b`, `codex/gpt-5.6-sol`,
`openrouter/anthropic/claude-sonnet-5`.

Deleted and replaced: `hearthd`'s `cloud:<provider>/<model>` synthesis, and the
practice of splitting a display name out of an id in the UI
(`Shell.tsx:1042`, `Providers.tsx:6-11`). The provider's display label comes
from its record; nothing parses an id for presentation.

`hearthd`'s own internal namespaces stay `hearthd`'s: an app-declared model
appears as `hearthd/app:<appId>/<model>`, matching §10's "namespaced
`app:<id>/<model>`, never router targets". Plan 01 owns whether `AppModel`
survives at all — it is a dead path today.

**One carve-out, stated rather than hidden.** `GET /v1/models` and
`POST /v1/chat/completions` keep relaying `hearthd`'s bare ids byte for byte.
§6.3 calls them "the local model endpoint for any program that speaks the
OpenAI API", and that surface is `hearthd`'s catalog, not the router's: a
program pointed at it is talking to the local engine and must see the engine's
own ids. So the rule is "one scheme in the merged catalog, the durable log and
every Hearthscale surface; the OpenAI-compatible endpoint stays `hearthd`'s own
namespace", and the canon change below says exactly that.

### D-4. The model card, and the engine's own row

Two types, on two wires, and neither pretends to be the other — but only one of
them is this plan's to define.

**The engine row is plan 01's, and this plan does not define one.**
`01-inference-engine.md` deletes `GET /control/bundle`, `TierBundle` and
`ModelInfo` and replaces them with `GET /control/models` answering one
`ModelCatalog` document of `CatalogModel` rows (its D6 and its delete table:
"`contract/src/control.ts`: `TierBundle`, `DownloadProgress`,
`ModelStatus.progress` | `ModelCatalog` and `CatalogModel`"). `CatalogModel`
already carries every field this plan reads: `id`, `name`, `role`,
`contextLength`, `capabilities.tools`, `capabilities.vision`, `state` and
`reason`. Defining a second engine row here would be the compatibility shim
rule 3 forbids, so there is none: the file that defines the engine row is
`packages/contract/src/control.ts` and it belongs to plan 01.

What this plan needs from that row, and what plan 01 must therefore keep:
`contextLength` is the window the engine **allocated**, not the weights' trained
maximum; `capabilities.tools` is a boolean the engine reports rather than a
prompt-side protocol name; and `role` is a closed union whose members this plan
maps in D-7. Plan 01 deletes `toolCallFormat` for the same reason this plan
would have — two declarations, no reader — and deletes the `plugin_extensions`
and `PluginManifestFile` paths that synthesise rows outside that union.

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
   *  kind: `127.0.0.1`, `::1` and `localhost` give `local`, any other host
   *  gives `lan`. `codex` and `claude` have no host — the binary reaches the
   *  vendor — so their cards are `cloud` as a property of the kind.
   *  Recomputed whenever a base URL changes. */
  location: 'local' | 'lan' | 'cloud';
  /** The effective window, in tokens. Absent when neither the provider nor
   *  the record states one; a card with no window is never offered.
   *  Corrected to the engine's own `usage.promptTokens` once a turn has run
   *  on this card. */
  contextTokens?: number;
  /** Whether the model accepts request-side tool definitions. */
  tools: boolean;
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

`vision` and `minContext` are gone for the same reason: `bundled/chat/app.json`
declares neither, so nothing reads them.

**`roles` is not on the card.** Only `hearthd` reports a role, so a `roles` array
on a card would be empty for every kind but one, and a user who set `roles.chat`
to an Ollama model would contradict it. The card carries `kind`; the user's
`roles` map in `providers.json` carries the choice, and `PUT /inference/role/:role`
enforces `kind: 'chat'` on both roles. D-8 needs nothing more.

**`state` is not on the card either.** The `provider/changed` event of D-13 fires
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
the catalog's claim" both require. That matters most where a runtime loads on
demand: LM Studio's JIT loading means a probe of a not-yet-loaded model sees no
instance, so the first turn is budgeted from the user's stated number and the
second from the engine's. Until a card has a measured value the composer's ring
draws nothing at all (D-15), because §15 rule 7 forbids presenting a derived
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

### D-5. The provider record and where it is stored

**The file holds only what a user authored. Everything else is derived at every
daemon start.** `hearthd` is always present, Ollama and LM Studio are probed on
their well-known ports, and a subscription's binary is looked for on PATH — none
of those three needs writing down, because the next start recomputes them. What
cannot be recomputed is what the user typed: an `openai-compatible` record, an
override on a derived record, and the role defaults. So `<data>/providers.json`,
owned by `hearthp`, is:

```jsonc
{
  // Records the user created. Only `openai-compatible` ones can be created.
  "providers": [
    { "id": "openrouter", "kind": "openai-compatible",
      "label": "OpenRouter", "baseUrl": "https://openrouter.ai/api/v1",
      "contextTokens": 200000, "tools": true }
  ],
  // Overrides on derived records, keyed by the derived id. Every field optional.
  "overrides": {
    "ollama":   { "contextTokens": 32768 },
    "lmstudio": { "baseUrl": "http://192.168.1.40:1234" },
    "hearthd":  { "remote": { "endpointId": "…" } },
    "codex":    { "binPath": "/opt/homebrew/bin/codex" }
  },
  "roles": { "chat": "hearthd/qwen3-4b", "utility": "hearthd/qwen3-0.6b" }
}
```

```ts
interface ProviderRecord {
  id: string;
  kind: ProviderKind;
  /** False for every record the user created; true for `hearthd`, a probed
   *  runtime and a subscription binary. A derived record is not in the file,
   *  is recomputed at every daemon start, and cannot be removed. */
  derived: boolean;
  label?: string;
  baseUrl?: string;
  /** The window every card from this provider takes when the provider itself
   *  reports none. Stated by the user; never invented. */
  contextTokens?: number;
  /** Only `openai-compatible`: whether its models take request-side tool
   *  definitions. Stated on the Add form; the endpoint cannot say. */
  tools?: boolean;
  /** Only `hearthd`: an engine on another machine, dialled over iroh. */
  remote?: { endpointId: string; relayUrl?: string; directAddresses?: string[]; alpn?: string };
  /** Only `codex` and `claude`: an absolute path to the binary, for a daemon
   *  that did not inherit the login shell's PATH. */
  binPath?: string;
}
```

Three things follow, and each closes a hole a persisted record would have left.
A runtime the user uninstalls leaves **nothing** behind — no permanently broken
row, no stale `not-installed` record to explain. `DELETE /provider/:id` means
one thing and always works: it removes a record the user created. And a record
the user never made cannot be deleted, so the Providers page offers **Remove**
on exactly the rows `DELETE` accepts, which is what D-16 draws.

**Where `roles` comes from.** The first time the `hearthd` probe succeeds and
`roles` is absent from the file, the registry writes it from the engine's own
catalog: the first `role: 'chat'` row becomes `roles.chat`, the first
`role: 'utility'` row becomes `roles.utility`. After that the file is the user's
alone and nothing rewrites it. If that probe never succeeds the file is written
without `roles`, and a turn refuses with the reason in words rather than guessing
(D-8). One seeding rule, one file, no resolution branch behind it — and the rule
keys on the probe, not on a "has this been seeded" flag, so deleting `roles`
while `hearthd` is reachable re-seeds it on the next start. That is the seeding
rule working, and it is why the refusal path is verified with `hearthd` stopped.

**Keys are never in the file, and there is no `keyRef`.** A key goes to the
existing keychain store (`packages/platform/src/secrets.ts`,
`KeychainSecretStore`, already namespaced by data root) under the account name
`provider:<id>` — derived from the record's id, because storing a value the file
can compute is two sources for one fact. That store needs no code change, only a
caller. A key is written once and never read back out of a route.

**The `hearthd` record is derived and not removable.** It is the local engine. It
is also where the remote engine lives: `<data>/inference.json` is deleted and its
`remote` block moves into `overrides.hearthd`, so one file holds provider
configuration. When `remote` is set the registry dials it over iroh exactly as
`boot.ts:159-194` does today and hands the proxy's loopback URL to the adapter;
the cards it serves carry `location: 'lan'`, because the bytes leave this
computer for another machine the user owns, and the chip and the pre-turn layer
must both say so.

**Subscription records are derived and are never added by hand.** There is no
base URL and no key to type, so the Add provider form cannot make one. Instead
the registry looks for each subscription kind's binary at daemon start — on PATH,
or at `overrides.<id>.binPath` when the user set one — and derives one record per
kind either way. When the binary is found the row carries the account state
(D-7). When it is not found the row is present, reads "Not found on PATH" and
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
inside the `tools.image` RPC, and `bundled/chat/backend.js:29` calls
`await ctx.tools.image()` unguarded inside `activate`. So the registration must
never fail: `imageTool(this.options.inference.provider)` becomes
`imageTool(registry)`, the tool holds the registry rather than a resolved
provider, and the resolution happens inside `execute` — the `image` member of the
record serving the first `kind: 'image'` card, in `roles`-independent catalog
order. `hearthd` is the only kind that serves one today. A machine whose
`hearthd` probe has not yet succeeded therefore starts Chat normally, and starts
generating images the moment `hearthd` answers, because nothing was composed once
at boot. When no image card exists the one tool call fails with "no image model
is available" and the turn continues; §7.9 already allows a core tool to fail
with a named error, and D-5's own rule stands — it never throws into a boot path.

### D-6. The common request, stream and tool-call shape

`InferenceProvider.complete(request, signal): AsyncIterable<ChatCompletionChunk>`
stays. Every provider maps into it.

**Plan 01 lands most of this shape for one provider; this plan generalises it to
many.** `01-inference-engine.md` slice 4 owns `sessionKey` on the request,
`usage` on the final chunk with `stream_options: { include_usage: true }`,
structured error codes with the prose match at `server.ts:1813` deleted, tool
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
  | 'context_overflow'    // read at server.ts:1815; drives compact-and-retry-once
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
claim rather than a provider's report (D-7).

**No code edits a value the user typed.** `contextTokens` and `tools` are stated
inputs — "Stated by the user; never invented" in D-5 — and §15 rule 5 says "A
tool's own claims never decide policy for anything arriving from outside". An
upstream 400 is exactly something arriving from outside, and the same 400 comes
back from a wrong base URL and from a wrong model id, so treating it as proof
about tool support would silently flip a toggle for the wrong reason. So
`tools_unsupported` refuses the turn with the reason in words, writes the
upstream's text into the record's `message`, and leaves `tools` as the user set
it. The Providers row then shows the user's claim and the endpoint's answer side
by side, and the user clears the toggle.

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

- `server.ts:1813`'s prose match is replaced by `step.code === 'context_overflow'`.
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
  `contextTokens` (D-4), so the second turn on a JIT-loaded LM Studio model is
  budgeted from the engine rather than from the user's estimate.
- A provider's status stops being a guess: the code that ended a turn updates the
  record, so the Providers page and the picker agree with what just happened.

### D-7. Adapters: one HTTP family, two process families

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

Catalog per kind:

| Kind | Catalog call | `contextTokens` | `tools` | `location` |
| --- | --- | --- | --- | --- |
| `hearthd` | `GET /control/models` (plan 01's catalog document) | `CatalogModel.contextLength` — the window the engine allocated | `CatalogModel.capabilities.tools` | from the resolved host: `local`, or `lan` when `overrides.hearthd.remote` is set |
| `ollama` | `GET /api/tags`, then `POST /api/show` per model cached by digest | **the record's `contextTokens`**, unless the fourth unverified item lands a reported window | `capabilities` contains `"tools"` | from the base URL host |
| `lmstudio` | `GET /api/v1/models` (LM Studio 0.4.0 or later) | `loaded_instances[0].config.context_length` when an instance is loaded, else the record's `contextTokens` | `capabilities.trained_for_tool_use` | from the base URL host |
| `openai-compatible` | `GET /v1/models` | the record's `contextTokens` | the record's `tools` | from the base URL host |

**Why the catalog's claim is never the window.** LM Studio's
`max_context_length` is what the weights support (262144 in the sample) while
the loaded instance's `config.context_length` is what was actually allocated
(4096 in the same sample); a session budgeted at the first number against the
second overflows on the first long turn. LM Studio also loads on demand: with
JIT on — the default — `/api/v1/models` lists every downloaded model and
`loaded_instances` is empty until the first request, so the common first turn is
budgeted from the user's stated number against whatever LM Studio then
allocated. That is why the measured `usage.promptTokens` is the authority from
the second turn on (D-4) and the `context_overflow` compact-and-retry path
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
`/v1/models`: two catalog shapes for one runtime is the compatibility branch
rule 3 forbids. A 404 on the probe therefore gets its own message rather than a
bare protocol error — "This LM Studio is older than 0.4.0. Update it, or add it
by hand as an OpenAI-compatible provider." — which is the same reasoning that
keeps `not-installed` separate from `error`.

**Why `openai-compatible` states its tool support.** `GET /v1/models` reports
neither a window nor tool support. Claiming `tools: true` for an endpoint that
reports nothing is the same invented default this plan rejects for
`toolCallFormat: 'generic'` — and it is worse, because D-12 filters the picker on
that field, so a model that takes no request-side tool definitions would be
offered to Chat. Both numbers are fields on the Add provider form. When an
endpoint rejects a request carrying `tools` anyway, the adapter raises
`InferenceError { code: 'tools_unsupported' }` and the turn is refused with the
upstream's own words; the record keeps the value the user typed and shows the
contradiction on its row (D-6).

`kind` mapping: Ollama `capabilities` containing `"embedding"` gives
`kind: 'embedding'`; LM Studio's v1 `type` is `"llm" | "embedding"`, so
`"embedding"` gives `kind: 'embedding'`; `hearthd`'s `CatalogModel.role` of
`"image"` gives `kind: 'image'` and `"embedding"` gives `kind: 'embedding'`.
Everything else is `chat`. `hearthd` serves no other role after plan 01: today's
`role: "cloud"` rows (`server.rs:86-97`) and `role: "plugin"` rows
(`manifest.rs:147-151`) are both deleted, the first by this plan's slice 1 and
the second by plan 01, which removes `plugin_extensions`, `enabled_plugins`,
`PluginManifestFile` and `PluginModelEntry` outright. The `app:<id>/<model>`
namespace D-3 names is plan 01's to produce; this plan only prefixes it,
`hearthd/app:<id>/<model>`. No mapping accepts a role outside the union, and a
row carrying one is a contract violation that breaks loudly rather than being
mapped to `chat`.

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
it. That is T3's posture and it is the whole legal mitigation.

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

**Both process providers share one failure design.**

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
- **Binary resolution, and the two ways it fails.** On Windows, `codex` and
  `claude` install as `.cmd` shims and `child_process.spawn` cannot start a
  `.cmd` without the extension or a shell; the rule is to resolve the name
  against `PATHEXT` and spawn the resolved absolute path, never a bare name and
  never `shell: true`. On macOS and Linux the failure is the opposite one: a
  daemon started by launchd, Finder or a desktop session inherits a minimal PATH,
  so a binary under `/opt/homebrew/bin`, `~/.local/bin` or an nvm prefix is not
  found although it works in the user's terminal. Both resolve the same way —
  `overrides.<id>.binPath` wins when set, PATH is searched otherwise, and the
  row says which of the two states it is in (D-5). The same resolution answers
  "is it installed" for the derived-record rule.

**`ClaudeProvider`** — the same posture, driven through
**`@anthropic-ai/claude-agent-sdk`**, which spawns the user's own unmodified
`claude` binary. That is a deliberate naming: `disableAllHooks`,
`allowedTools: []`, `mcpServers: {}`, `strictMcpConfig` and
`ENABLE_CLAUDEAI_MCP_SERVERS: "false"` are **Agent SDK session options, not
flags of the CLI**, so a plan that names them and spawns the bare binary would
describe two different integrations at once. The alternative — speaking the
CLI's own stream protocol ourselves — is undescribed work against an
unpublished wire, which rule 5 rejects while a published client exists. The SDK
is the one dependency this plan adds, and slice 9 names it.

The rest is unchanged from T3's shape: `CLAUDE_CONFIG_DIR` and never `HOME`
(overriding `HOME` moves the macOS keychain lookup and the binary reports "Not
logged in"), a probe session with a never-yielding prompt so the handshake
returns `init.account` and no API request is made, and the model list as a
maintained table in our source because Anthropic publishes none.

The choice is legally material and open question 2 turns on it. Anthropic's
terms carve out "an end user signing in to the **unmodified Claude Code
binary**", which the SDK does; the same page also says developers "including
those using the Agent SDK, should use API key authentication". Both sentences
apply to slice 9 at once, and only Simon can weigh them.

### D-8. Role resolution, and what compaction runs on

Two roles, `chat` and `utility`, unchanged from canon. Resolution for a session
turn is two steps and no branch beneath them:

1. **The session's newest `settings.model` entry**, when the session has one. If
   that id names no card in the merged catalog, or names a card with no window,
   **the turn is refused** — `assistant { stop: 'refused' }` with the reason in
   words: "The model this session uses, `ollama/llama3.2`, is not available:
   Ollama is not reachable. Pick another model." It is never rerouted. A user who
   chose a local model and then closed Ollama must not have the next message run
   on a cloud provider because a role default happened to name one; a silent swap
   is exactly the fallback rule 3 forbids, and D-10 already says so for scheduled
   turns.
2. **Otherwise `roles.chat` from `<data>/providers.json`.** If `roles.chat` is
   absent, or names no card, the turn is refused the same way, pointing at
   Settings → Providers → Defaults.

There is no third step, because D-5's seeding rule fills `roles` the first time
the `hearthd` probe succeeds. A "first `hearthd` card" branch beneath a seeded
file would be unreachable, which rule 2 forbids.

`utility` resolves by the same two steps against `roles.utility`.

**Both roles accept only `kind: 'chat'` cards.** `roles.chat` drives every
session turn and `roles.utility` drives compaction and titling, and both are
chat completions; an `embedding` or `image` card named as a role default would
fail every turn it resolved. So `PUT /inference/role/:role` refuses a card whose
`kind` is not `chat`, and D-16's two `SettingsSelect`s list only chat cards. The
`kind` filter is the route's, not the picker's, so a hand-edited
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

`POST /session/:id/message` **validates `body.model` against the merged catalog**
before writing the `settings` entry (closing the hole at `server.ts:435-441`); an
unknown id is a 400 naming the id.

Compaction and titling run on the resolved
`utility` model, which is local by default. The `compaction` entry gains
`inference: '<providerId>'` beside its existing `model`, so a summary that left
the machine says so. This answers the privacy question honestly instead of
hiding it: the derived work runs where the user's setting puts it, and the log
records it.

### D-9. Where a turn runs is known before it runs

`runSessionTurn` resolves the model and the provider **once**, before the first
model round, and hands both to `runTurn`. Three consequences:

- `assistant.inference` is written with the resolved provider id, not a
  constant. Finding 1 closes.
- The `turn/started` event carries `{ sessionId, model, provider, location }`,
  so the composer can draw the chip before the first token. §10's sentence
  becomes true.
- When `location !== 'local'` the core appends one `turn` prompt layer:
  "This turn runs on <provider label>, which is not this computer. Anything the
  tools read is sent to it." The chat app's static persona loses "runs entirely
  on this computer" — it is false under any non-local provider
  (`bundled/chat/backend.js:11`).

**The disclosure lands in slice 1, not with the first cloud key.** A non-`local`
turn is reachable the moment the registry exists: a `hearthd` record with
`remote` set serves `location: 'lan'` cards from slice 1, and an off-box Ollama
does the same from slice 4. Shipping the layer with slice 6 would leave five
slices in which a turn leaves the machine and says nothing, which is the exact
defect §5.2 and §10 name. So the core `turn` layer and the deletion of the
persona's false clause are both in slice 1.

**Ownership of the persona sentence, stated once.** This plan deletes the clause
"runs entirely on this computer" from `bundled/chat/backend.js:11`, because this
plan is what makes it false, and it owns the core `turn` layer that replaces the
guarantee with a per-turn statement. `04-ash-agent-harness.md` owns any rewrite
of the persona beyond that deletion. This plan assumes nothing from plan 04 about
the persona; it assumes only that the composer draws the chip from `turn/started`.

### D-10. No tool narrowing by location

A cloud or subscription model gets the same tool set as a local one.

Reasoning: §2 rule 1 separates capacity from authority, and §10 states the brake
plainly — "Role resolution is automatic and does not consider what a turn will
read; the disclosure before the turn is the user's brake." A per-location tool
tier is a third authority state in a consent model canon deliberately made
two-state with one skip (§4.4). The disclosure ladder in §1 already covers this
rung: "opt-in, marked in the model list and on every turn." Location-based tool
tiers go to `SOMEDAY.md` with a trigger.

One exception, and it is a refusal rather than a narrowing: **a scheduled or
heartbeat turn never runs on a subscription provider.** Anthropic's terms say
"Advertised usage limits for Pro and Max plans assume ordinary, individual usage",
and OpenAI's auth docs say API keys are the recommended default for automation.
A scheduled turn whose session model is a subscription card is refused with
`assistant { stop: 'refused' }` and the reason in words, matching §4.5's
precedent that an unattended ask refuses rather than waits. It is never silently
rerouted; a silent swap is exactly the fallback rule 3 forbids.

### D-11. `ctx.models` is deleted

`AppContext.models` and the SDK's own `ModelInfo` (`app-sdk/src/index.ts:57-61,
190-194`) are declared and unimplemented. Under rule 2 they are either built or
removed. They are removed.

An app reaches models through its agent, which the core drives and discloses;
image generation reaches a model through the core `create_image` tool, which §7.9
already says raises no card and which D-5 resolves through the registry. An app
calling a model outside a session has no
entry to record it in, so it would break §5.2's per-turn disclosure. Building it
for a hypothetical caller is the speculative abstraction rule 5 forbids.

§10's sentence "Apps reach models through `ctx.models` and nothing else" is
amended below.

### D-12. The app declares what kind of model it needs

`AppManifest.agent` gains a required `model` block:

```ts
agent?: {
  name: string;
  description?: string;
  model: {
    kind: ModelKind;        // 'chat' for every app that exists today
    tools: boolean;         // does the agent need request-side tool definitions
  };
}
```

Two fields, because two are all a provider can answer. `vision` and `minContext`
would be declarations nothing reads: `bundled/chat/app.json` is the only agent
manifest and it needs neither, and a `minContext` that "cards reporting 0 are
never excluded by this" is unreliable wherever it is finally read. Rule 2 forbids
the stub; rule 5 forbids the speculative abstraction.

`bundled/chat/app.json` gains `"model": { "kind": "chat", "tools": true }`. It is
required, not defaulted — an invented default here would silently offer a music
app a chat model. `packages/app-sdk/app.schema.json` gains it in the same change,
because §7.2 says "The SDK ships `app.schema.json`, so `"$schema"` gives
autocomplete and inline errors before the app runs", and a schema that does not
know a required field is a schema that lies.

The picker for a session shows only cards satisfying the owning app's block.
This is Simon's gate: a chat agent sees chat-completion models, and an app that
needs tools does not see a model that cannot take them. It is one predicate over
the card, not a capability negotiation.

`consentedFacts` (`app.ts:306-331`) gains `agent.model`, so an app that changes
what it asks of a model re-asks on the enable card.

### D-13. Routes on `hearthp`

All authenticated like every other route (§2 rule 4). Keys go in and never come
out.

**One wire shape for a provider, used by both routes that report one.**
`ProviderState` (D-5) holds live `InferenceProvider` and `ImageProvider` objects
and cannot cross a wire, so the wire shape is its own type and it is defined
once:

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
| `GET /inference/models` | `{ providers: ProviderStatus[]; models: ModelCard[]; roles: { chat, utility } }` — the merged catalog. No longer a relay to the engine. |
| `GET /provider` | `ProviderStatus[]`. The same rows the catalog carries, without the models. |
| `POST /provider` | `{ id, kind, label?, baseUrl?, key?, contextTokens?, tools? }` → creates a record, writes the key to `provider:<id>`, probes once, returns the status. The Add form sends `kind: 'openai-compatible'` and an id slugged from the label; a subscription record is never created here (D-5). |
| `PATCH /provider/:id` | `{ label?, baseUrl?, key?, contextTokens?, tools?, binPath?, remote? }`. One route for both: on a record the user created it edits the record, and on a derived record it writes `overrides.<id>`. Changing `baseUrl` recomputes `location` on every card the record serves. This is how the user states an Ollama window, moves LM Studio to another host, or points at a binary PATH does not carry. |
| `DELETE /provider/:id` | Removes the record and deletes the keychain entry. **Refused for every derived record** — `hearthd`, a probed runtime and a subscription binary — because the next daemon start would derive it again and the user would be pressing a button that does nothing. |
| `POST /provider/:id/check` | Re-probes now; returns the record's `ProviderStatus`. |
| `PUT /inference/role/:role` | `{ model }` sets a role default; validated against the merged catalog, refused for a card with no window, and refused for a card whose `kind` is not `chat` (D-8). |

Deleted: `GET /inference/usage` (it relays to `/control/usage`, which `hearthd`
does not serve) and **`GET /inference/health` outright**. Nothing in
`apps/desktop/src` or `packages/platform/src` reads either, and per-provider
status is `GET /provider`'s answer, so keeping a second route with the same
content is the dead code rule 2 forbids. Both are struck from §6.3 below.
`GET /v1/models` and `POST /v1/chat/completions` keep relaying to `hearthd`
unchanged, per D-3's stated carve-out; the base URL they relay to comes from the
`hearthd` record in the registry, replacing `options.inference.provider.baseUrl`
(`server.ts:283`).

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
it.** A catalog is refetched at daemon start, when the Providers page opens,
when **Check again** is pressed, and when a turn on that provider ends with a
code that changes its status. It is **not** polled. A model pulled in Ollama
mid-session therefore appears at the next of those four moments and not before,
which is honest and cheap; polling a runtime we do not own, for a list that
changes when the user does something in another program, buys freshness the user
can get by opening the page.

### D-14. Discovery of local runtimes

At daemon start and when the Providers page opens: `GET /api/version` on
`http://127.0.0.1:11434` (honouring `OLLAMA_HOST`) and `GET /api/v1/models` on
`http://127.0.0.1:1234`, each with a 500 ms timeout. **No port scanning.** A
refused connection means "not installed" and shows nothing.

A discovered local runtime is listed and usable at once, with no enabling click.
Nothing leaves the machine: it is the user's own software, the user's own
weights, on loopback, and §2 rule 2's logic for silent reads applies exactly. A
**cloud** provider is never discovered — it is added by hand with a base URL and
a key. A **subscription** is never discovered as an endpoint either; its binary
is looked for at `overrides.<id>.binPath` or on PATH, and a row is derived either
way (D-5). Open question 4 can reverse the "at once": if Simon wants an enabling
click, the derived record gains an `enabled` flag written to `overrides` and the
Providers row grows a toggle. Slice 4 builds whichever answer he gives.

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
`127.0.0.1`, `::1` and `localhost` give `local`; any other host gives `lan`. The
rule does not branch on kind, because a kind is not a place: an
`openai-compatible` record pointed at `http://127.0.0.1:8080/v1` — the llama.cpp
endpoint the research names — is `local` and must not claim the bytes left, and
an `ollama` record pointed at `https://ollama.example.com` is not `local` and
must not claim they stayed. A `hearthd` record with `remote` set gives `lan`,
because the bytes reach another machine the user owns.

Only `codex` and `claude` give `cloud`, and they give it as a property of the
kind rather than of a host: there is no base URL at all, the child binary reaches
the vendor, and every card those records serve leaves the machine. That is the
one place the rule reads a kind, and it reads it because the kind genuinely has
no host.

`location` is recomputed whenever `PATCH /provider/:id` changes a base URL, so a
user who points their Ollama record at a machine down the hall gets the LAN
glyph, the LAN section and the pre-turn disclosure without doing anything else.
The Providers section that holds them is called **Runtimes on this device or
network**, so a loopback Ollama is not described as being on the network.

### D-15. The picker

The chip stays where it is (`Shell.tsx:1003-1048`, the chat header). Four
changes:

1. The model list comes from `GET /inference/models` through `api.ts` with the
   platform token, refetched on the `provider/changed` event of D-13. The direct
   fetch at `Shell.tsx:322-327` is deleted. A remote engine no longer hides the
   chip.
2. The glyph and the tooltip come from the card's `location` and the provider's
   `label`, never from splitting an id.
3. The menu has one `MSection` per provider, in a fixed order: this device,
   then network runtimes, then subscriptions, then cloud. Each row shows the
   model name. A provider that is not `ready` keeps its rows visible and
   disabled, with the record's `message` under the section heading.
4. Rows are filtered by the owning app's `agent.model` block. A search field
   appears above the sections when the filtered list exceeds twelve rows.

No residency mark. `provider/changed` fires on a provider's own state, never on
a model loading inside a runtime we do not own, and the catalog is re-probed at
four named moments rather than polled (D-13), so a mark drawn from the last probe
would be stale, and §15 rule 7 forbids a UI that "presents a derived number as a
live measurement". §10 already names the right mechanism — `model/residency` on
the event stream — and it is unimplemented; the mark is deferred with that as its
trigger.

Icons: `LaptopGlyph` and `CloudGlyph` exist (`shell-icons.tsx:133-135`). Two new
marks are needed for the network-runtime and subscription sections, picked on
remixicon.com and never drawn. `server-line` and `account-circle-line` both exist
in the vendored `remixicon` package and are the proposal, but which mark carries
a meaning is a visual choice and Simon confirms the pair before the slice starts.
Each lands as a `remix('role', 'name')` call in
`packages/ui/src/shell-icons.tsx` with its `@category` tag; then
`packages/ui/scripts/remix-icons.mjs` is run, which scrapes those calls and
rewrites `packages/ui/src/remix-paths.ts` with the 24-unit paths — that file
carries the path data and is never edited by hand, so a name added without
running the script draws nothing. A `packages/ui/CLASSES.md` row, a
`.design-sync/config.json` entry and a `packages/ui` rebuild land in the same
commit, per `DESKTOP.md` §2.

The composer's context ring draws only against a **measured** window. It is
hidden when the resolved card has no `contextTokens` at all, and equally hidden
while the card's window is still the provider's or the user's estimate — that is,
until a turn on that card has reported `usage.promptTokens` (D-4). §15 rule 7:
"No UI presents a derived number as a live measurement." The renderer's own
`?? 16384` (`Shell.tsx:531`) is deleted with it — an invented default in a live
measurement is the same defect twice. The ring appearing after the first reply
on a newly picked model is the visible shape of the rule, not a glitch.

### D-16. The Providers page becomes read-write

`DESKTOP.md` line 245 says it stays read-only. That reverses. The page becomes:

- **This device** — the `hearthd` record: model count, status, not removable.
- **Runtimes on this device or network** — one row per discovered runtime: base
  URL (editable), model count, status, a write-only key field, and a **Context
  window** field that reads "Not set" until the user states one and is only
  consulted for models the runtime does not report a window for. No **Remove**:
  the row is derived, and removing it would only bring it back at the next
  start. Uninstalling the runtime is what removes the row.
- **Subscriptions** — one row per subscription kind, always. When the binary is
  found and signed in: the account email and plan. When it is found and signed
  out: "Sign in with `codex login`, then check again" and a **Check again**
  button. When it is not found: "Not found on PATH", a **Choose binary** path
  field and **Check again** — because a daemon launched by launchd, Finder or a
  desktop session does not carry the login shell's PATH, and a signed-in user
  must not be shown an empty section. There is no sign-in button of ours, and no
  **Remove**.
- **Cloud** — one row per `openai-compatible` record: label, base URL, model
  count, a key field that shows only whether a key is set, the Context window
  field, a **Takes tool definitions** toggle, and **Remove**. These are the only
  rows the user created, so they are the only rows that can be removed, and
  `DELETE /provider/:id` refuses every other id.
- **Add provider** — a `SettingsButton` opening a row-level form: label, base
  URL, key, context window, takes tool definitions. It creates an
  `openai-compatible` record and nothing else.
- **Defaults** — two `SettingsSelect`s, the `chat` role and the `utility` role,
  over the merged catalog **filtered to `kind: 'chat'`**, since both roles drive
  chat completions (D-8). Cards with no window are listed disabled.

Every element comes from `packages/ui` (`SettingsTitle`, `SettingsSection`,
`InfoRow`, `ToggleRow`, `SettingsSelect`, `SettingsButton`, `TextField`,
`HelpTip` all exist). A row's second line is data only, never an explanation
(D1); explanations go behind a `HelpTip`. The provider's own `message` is
rendered as quoted untrusted text, matching §4.4's rule for prose someone else
wrote.

Naming: the subscription rows read "ChatGPT (Codex CLI)" and "Claude Code" as
plain text describing third-party software. Anthropic's terms forbid "Claude
Code" or "Anthropic" in our product, feature or company **name or logo**; a
plain-text row naming the binary a user installed is expressly allowed. Our
feature is called Providers.

### D-17. Provider is the twelfth noun, and Model is a declaration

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
no lifecycle: it is recomputed from a provider's catalog every time that provider
is probed, and its id is the provider's id plus the engine's. A model id appears
on an entry only inside the `assistant` entry that already names the provider.
So Model sits exactly where `slot` and `reader` sit — derived from something the
runtime owns — and the budget goes from eleven to twelve, not to thirteen.

The canon change below states the twelfth noun explicitly, because §2 is canon
and a decision in neither plan is not decided.

### What is deleted and replaced

| Deleted | Replaced by |
| --- | --- |
| `LoopbackProvider` (`packages/platform/src/inference.ts:30-138`), which implements `InferenceProvider` **and** `ImageProvider` | `HttpProvider`, implementing both the same way, over any base URL |
| `InferencePlane`, `ResolvedModels`, the `providerId` constant, `HEARTHSCALE_CTX` (`packages/platform/src/inference.ts`) | Plan 01 slice 3's resolver, then `ProviderRegistry`, `ProviderRecord`, `ProviderState` on top of it |
| `<data>/inference.json` and its remote-engine reader (`boot.ts:159-194`) | `overrides.hearthd.remote` in `<data>/providers.json` |
| `.catch(() => 16_384)` on the skills budget (`packages/platform/src/apps.ts:742-745`) | `AgentInstance.prompt(sessionId, card)` — the session's resolved window, or a refusal |
| `?? 16384` on the context ring (`Shell.tsx:531`) | The resolved card's window; the ring hides when there is none |
| `AppProvider`, `AppManifest.providers` (`packages/contract/src/app.ts:121-126, 169`), `app.schema.json:181`, the enable-card line that renders it (`settings/pages/App.tsx:433`) | `<data>/providers.json` and the `/provider/*` routes |
| `ProviderDecl`, `cloud_chat` (`server.rs:552-620`), `POST /control/provider/key` (`server.rs:101-119`), and the `cloud:<p>/<m>` catalog synthesis with `role: "cloud"` (`server.rs:86-97`) | The router in `hearthp`. **Deleted in slice 1**, the same slice that starts merging the engine's catalog, so no `cloud:` row is ever presented as `location: 'local'` |
| The `plugin:<id>/<model>` synthesis and its `role: "plugin"` rows (`manifest.rs:147-151`), `PluginModelEntry` | **Plan 01's**, which deletes `plugin_extensions`, `enabled_plugins`, `PluginManifestFile` and `PluginModelEntry` in its own slice; this plan's `role` mapping accepts no member outside plan 01's union and breaks loudly on one |
| `ModelInfo` with `role: string`, `location?: 'cloud'` and `toolCallFormat`, and `TierBundle` (`packages/contract/src/control.ts`, mirrored in `contract.rs`) | **Plan 01's** `ModelCatalog` and `CatalogModel` on `GET /control/models`; this plan defines no daemon row and only builds `ModelCard` from theirs |
| `PlatformHello.inference` (`packages/contract/src/platform.ts:540-541`, written at `server.ts:255`) | Per-provider status on `GET /provider` |
| `AppContext.models`, the SDK's `ModelInfo` (`packages/app-sdk/src/index.ts:57-61, 190-194`) | Nothing. Apps reach models through their agent. |
| `GET /inference/usage` (`server.ts:304`) | Nothing. The route it relayed does not exist. |
| The prose overflow match (`server.ts:1813`) | `step.code === 'context_overflow'` |
| The direct engine fetch (`Shell.tsx:322-327`), the `bundle` state (`Shell.tsx:119`), the `bundle` prop (`Shell.tsx:889`) and `SettingsView`'s `bundle` prop into `ProvidersPage` | `GET /inference/models` through `api.ts`, held as `ModelCard[]` |
| `settings/pages/Providers.tsx` in full | The read-write page |
| "runs entirely on this computer" (`bundled/chat/backend.js:11`) | A core-owned `turn` layer that names the resolved provider |

### What this plan assumes, and what it provides

**Assumes from plan 01 (inference engine and models) — the wire.** `hearthd`
serves `GET /control/models`, answering plan 01's D6 `ModelCatalog` document of
`CatalogModel` rows, and `POST /v1/chat/completions`. `GET /control/bundle`,
`TierBundle` and `ModelInfo` are **deleted by plan 01** and this plan neither
uses nor redefines them; the file that defines the engine row is
`packages/contract/src/control.ts` and it is plan 01's. From each row this plan
reads `id`, `name`, `role`, `contextLength` and `capabilities.tools`, and it
needs `contextLength` to be the window the engine **allocated** rather than the
weights' trained maximum. `hearthd` reads the session key out of the request
body, per §10; its SSE stream carries `usage` on the final frame; `contract.rs`
mirrors the change in the same release. Plan 01 owns the `app:<id>/<model>`
namespace and `AppModel`'s fate, and deletes the `plugin:` synthesis.

**Assumes from plan 01 — slice 4, which this plan starts from rather than
repeats.** `01-inference-engine.md` slice 4 ("The TypeScript client") rewrites
`packages/platform/src/inference.ts` for the one engine: the catalog
subscription, `resolve(roleOrId, appId)` with the provider id written per turn,
per-model `contextTokens` corrected by `usage.prompt_tokens`, structured error
codes with the prose match deleted, tool calls executing whatever the finish
reason, `sessionKey`, `HEARTHSCALE_CTX` deleted, `/inference/usage` deleted, and
the renderer's direct fetch of `127.0.0.1:7283` deleted. **Plan 01 owns all of
that**, because it is the engine's own client and the engine's own wire. This
plan starts from a working single-provider resolver and adds only what a second
provider makes necessary: the registry, `<data>/providers.json`, the
`<providerId>/<modelId>` scheme, the merged catalog, the provider kinds and
their adapters, the per-provider status the codes drive, the picker and the
Providers page. Slice 1 therefore has a hard dependency on plan 01 slice 3, and
this plan's slices never restate a change plan 01 already lists.

**Assumes from plan 01 — that its slice 8 is cut.** `01-inference-engine.md`
slice 8 ("Ollama and LM Studio") has `hearthd` probe `127.0.0.1:11434` and
`127.0.0.1:1234`, merge their catalogues as `location: "external"` with
`provider: "ollama:local"`, proxy chat to their OpenAI-compatible routes, and
serve `GET /local/runtimes`. That is a second router inside the engine, which is
the one thing D-1 rejects: two routers means two disclosure surfaces, two id
namespaces and two answers to "where did this turn run". This plan's slice 4
does the same discovery in `hearthp`, one hop closer to the log and the consent
model, so plan 01 slice 8 and its `GET /local/runtimes` route are **cut** rather
than built and later deleted. Plan 01's dashboard may still *list* a detected
runtime as a fact about the machine, with the sentence it already carries — it
simply does not route to one. Plan 01's D6 id namespaces `ollama:<model>`,
`lmstudio:<model>` and `cloud:<provider>/<model>` go with it; the merged
catalog's one scheme is `<providerId>/<modelId>` (D-3).

**Assumes from plan 03 (account and device pairing):** nothing at launch. A
first-party cloud provider would need an account-minted key; this plan builds
the record and the custody it would land in, and no more.

**Assumes from plan 04 (the chat agent):** that the composer draws the chip from
`turn/started`, and nothing else. The persona sentence is **this plan's**: it
deletes the clause "runs entirely on this computer" from
`bundled/chat/backend.js:11` in slice 1, because this plan is what makes the
clause false, and it owns the core `turn` layer that replaces the guarantee. Any
rewrite of the persona beyond that deletion is plan 04's (D-9).

**Provides to plan 01:** `hearthd` sheds the cloud proxy, the provider
declaration reader and the key route — three code paths that are dead today.

**Provides to plan 03:** `ProviderRecord`, the `provider:<id>` keychain
namespace, and `GET /inference/models` as the one place an entitlement would
add a row.

**Provides to plan 05 (permissions):** the `turn/started` disclosure. The
refusal rule for scheduled turns on subscription providers is **built here**, in
slice 7, where the first subscription kind exists; plan 05 inherits it as a rule
already in force rather than as work to do.

**Provides to plan 11 (documentation):** the Providers page's new rows and their
ids for the settings search index and the docs anchors — `device`, `runtimes`,
`subscriptions`, `cloud`, `add`, `defaults` — replacing the single `device` row
plan 11 anchors on (`11-documentation.md:118, 363`). `/docs/models/` can no
longer explain "why there is no model picker" (`11-documentation.md:298, 429`):
there is one, and what needs explaining instead is the picker, the disclosure
ladder for a non-local turn, and why a card can be listed and disabled.

## Build order

Slice 1 changes the shape the renderer compiles against, so the client switch
lands in the same slice. There is no slice in which the desktop reads a type that
no longer exists. Every slice that depends on something outside this plan — a
sibling plan's slice, a runtime installed on the machine, a key, an account, a
signature — states it on its Prerequisite line.

**1. The provider registry, the id scheme, the disclosure and the client
switch.** `[needs Simon]`

Goal: one registry, one id scheme, the resolved provider id on every turn, a
turn that says when it is not on this computer, and a desktop that reads the
platform rather than the engine.
Prerequisite: **plan 01 slice 3 has landed** — `packages/platform/src/inference.ts`
already resolves per turn, carries `sessionKey` and `usage`, classifies errors
into codes, and no longer reads `TierBundle`; and `hearthd` serves
`GET /control/models` with `capabilities.tools` on every row (plan 01 slice 3).
Without the second, every local card would have no tool flag and D-12's picker
filter would hide every local model from Chat.
Needs Simon: two sentences of user-visible copy — the core `turn` layer's
wording for a non-local turn, and the sentence that replaces the chat persona's
deleted clause. Everything else in the slice is `[agent]`.
Changes, platform: `ProviderRegistry`, `ProviderRecord`, `ProviderState` and
`HttpProvider` added in `packages/platform/src/inference.ts`, `LoopbackProvider`
deleted and its `ImageProvider` half carried over; `ModelCard` and
`ProviderStatus` added to `packages/contract/src/control.ts`;
`packages/contract/src/platform.ts:400-430` gains
`{ type: 'provider/changed'; provider: string }` and `:540-541` loses
`PlatformHello.inference`, with `server.ts:255` no longer writing it;
`packages/platform/src/boot.ts:159-194` reads `<data>/providers.json`, and
`inference.json` and its reader are deleted with `remote` moved into
`overrides.hearthd`; `GET /inference/models` returns the merged catalog and stops
relaying; `GET /inference/health` deleted; `server.ts:283`'s relay base URL comes
from the `hearthd` record; `server.ts` writes the resolved id into
`assistant.inference` (1776, 1830, 1859) and into `turn/started`;
`packages/platform/src/apps.ts:742-745`'s `.catch(() => 16_384)` deleted and
`AgentInstance.prompt` takes the resolved card, so `toolBudgetRefusal`
(`server.ts:1961-1988`), `maybeCompact` and `composePrompt` all key on the card
rather than on a plane-level number and no call site is left stranded;
`apps.ts:1012-1016` passes the registry into `imageTool` so registration cannot
fail and resolution happens inside `execute`; the core `turn` prompt layer for
`location !== 'local'`; `bundled/chat/backend.js:11`'s "runs entirely on this
computer" deleted.
Changes, `hearthd`: `ProviderDecl`, `cloud_chat` (`server.rs:552-620`),
`POST /control/provider/key` (`server.rs:101-119`) and the `cloud:<p>/<m>`
synthesis (`server.rs:86-97`) deleted **in this slice**, so no proxied cloud row
is ever merged into a catalog that would present it as `location: 'local'`.
Changes, renderer (plan 01 slice 3 already deleted the direct fetch at
`Shell.tsx:322-327` and pointed the list at the platform; this slice changes what
that list holds): `GET /inference/models` is read through `api.ts` and refetched
on `provider/changed`; the
`bundle` state (`Shell.tsx:119`), the `bundle` prop (`Shell.tsx:889`) and
`SettingsView`'s prop into `ProvidersPage` all become `ModelCard[]`; the
`localModels`/`cloudModels` filters (`Shell.tsx:517-524`) become one list; the
chip (1003-1048) draws its glyph and label from the card and the record, not from
`modelId.split(':')`; `Shell.tsx:531`'s `?? 16384` deleted;
`settings/pages/Providers.tsx:6-11` reads the merged catalog instead of splitting
ids.
Verify: start the desktop, run a turn in Chat, open the session's JSONL under
`<data>/sessions/<id>/` and read `"inference": "hearthd"` on the assistant entry.
Open a **pre-existing** session whose stored `settings.model` is a bare or
`cloud:` id, send a message, and confirm the refusal names the stale id and
points at the picker; pick a model from the chip and confirm the next turn runs.
Set `roles.chat` in `providers.json` to the small utility model, restart, run a
turn, and confirm the chip names it before the first token and the assistant
entry names it after. Ask Chat to generate an image and confirm the file lands
in the session's `files/`; then stop `hearthd`, restart the desktop, confirm Chat
still starts, start `hearthd`, and confirm image generation works without another
restart. Stop `hearthd`, delete `roles` from `providers.json`, restart, send a
message, and read a refusal that names Settings → Providers → Defaults; start
`hearthd`, press Check again, and confirm `roles` is seeded back into the file
and the next turn runs. Point `overrides.hearthd.remote` at a second machine, run
a turn, and confirm the chip shows the LAN glyph and the transcript carries the
core `turn` layer naming the machine.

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
Verify: run a long Chat session on the small utility model until compaction
fires, and confirm the `compaction` entry carries both the utility model and
`inference`. Confirm the assistant entry carries `usage.promptTokens` and that
the composer's ring appears only after that first reply. Then send that session a
transcript long enough to cross the model's real window in one turn — a large
pasted file is enough — and confirm one forced compaction and one retry, with no
prose matching involved. There is no test knob: the window is the model's own.

**3. The merged catalog gates the picker.** `[needs Simon]`

Goal: the picker shows only what the owning app can use, and an unknown model is
refused rather than rerouted.
Prerequisite: slice 1.
Needs Simon: the two new Remix Icon marks (`server-line` and
`account-circle-line` are the proposal) are a visual choice, and this slice draws
them. Everything else in the slice is `[agent]`.
Changes: `AppManifest.agent.model` becomes required; `bundled/chat/app.json`
declares `{ "kind": "chat", "tools": true }`; **`examples/coding-app/app.json:11`
declares the block its `Coder` agent needs**, since canon keeps it as the
reference third-party app (§7, §12) and a required field it does not carry would
leave a shipped example failing its own schema; `packages/app-sdk/app.schema.json`
gains the block; `consentedFacts` (`app.ts:306-331`) gains `agent.model`;
`POST /session/:id/message` validates `body.model` against the merged catalog;
D-8's refusal lands for an unresolvable session model and an absent role default,
and `PUT /inference/role/:role` refuses a card that is not `kind: 'chat'`; the
menu's sections become one per provider, with a not-`ready` provider's rows
visible and disabled; the two marks land in `packages/ui/src/shell-icons.tsx`,
`packages/ui/scripts/remix-icons.mjs` is run and the regenerated
`packages/ui/src/remix-paths.ts` is committed, with the `CLASSES.md` row, the
`.design-sync/config.json` entry and a `packages/ui` rebuild.
Verify: first, because `consentedFacts` gained a field, confirm that **every
enabled app goes `needs-review` and raises one `manifest.review` ask naming the
new model block on its first run after the slice**, and that approving it
restores the app. That is the intended behaviour and it is the first thing the
slice does on a real data root. Then enable an app whose manifest declares
`{ kind: 'chat', tools: true }` and confirm the enable card names the model
block. Send `{"model":"nonsense/x"}` on `POST /session/:id/message` through the
drive recipe and confirm a 400 naming the id. Set a session's model, remove that
provider's record by hand, restart, send a message, and read the refusal in the
transcript.

**4. Ollama and LM Studio.** `[needs Simon]`

Goal: the two local runtimes appear without configuration.
Prerequisite: Ollama and LM Studio installed and running on the machine, each
with at least one model pulled, and LM Studio with one model loaded so its
effective window is reported. LM Studio must be **0.4.0 or later**, which is the
stated floor.
Needs Simon: open question 4 — whether a discovered runtime is usable at once or
needs one enabling click. The answer decides whether the derived record carries
an `enabled` flag in `overrides`, whether the Providers row grows a toggle, and
what the picker contains, and all three are built in this slice.
First step, before any code: call `GET /api/ps` with a model loaded and
`POST /api/show` per model against the installed Ollama and read the two
responses (the fourth unverified item). If a loaded instance's window is
reported, take it as Ollama's effective window exactly as LM Studio's is taken,
and delete in this slice the "listed disabled until the user states one" rule,
the Ollama **Context window** field in D-16 and the paragraph in D-14 that
defends it.
Changes: `ollama` and `lmstudio` kinds in the registry, the probes of D-14, the
catalog mappings of D-7, `location` derived from the resolved host for both,
derived records recomputed at every daemon start with `overrides` applied, the
Ollama window taken from the override and its cards listed disabled while it is
unset (or from `/api/ps` if the first step finds one), and the LM Studio 404
carrying its own "older than 0.4.0" message rather than a bare protocol error.
Verify: with Ollama running, open Chat's model menu and see an "Ollama" section
listing the installed models — disabled with the missing-window reason if the
first step found no window, usable at once if it did. Set `contextTokens` on the
Ollama record through the Providers row, pick a model, send a message, and
confirm the reply streams and the assistant entry records `"inference": "ollama"`.
Confirm an embedding model from Ollama does not appear for Chat, and that it
cannot be chosen as a role default. Stop Ollama, reopen the menu, and confirm the
section is visible, disabled and carrying the message rather than erroring or
vanishing; then uninstall nothing but move the Ollama binary aside, restart the
daemon, and confirm the section is **gone** rather than left as a broken row.
Repeat with LM Studio on 1234, and confirm its loaded model's window matches the
number LM Studio's own UI shows for the loaded instance, not the model's maximum;
then unload that model, pick it in Chat, send a message, and confirm the first
turn runs on the stated estimate with no ring, and the second turn draws a ring
from the measured count.

**5. The Providers page becomes read-write.** `[needs Simon]`

Goal: the user can add, check and remove a provider and set the role defaults.
Prerequisite: slice 4, because the verification edits an Ollama record.
Needs Simon: this reverses `DESKTOP.md` line 245 and needs a design judgement on
the page's sections and copy, plus the answer to open question 3.
Changes: `settings/pages/Providers.tsx` rewritten, subscribing to
`provider/changed`; `GET|POST|PATCH|DELETE /provider`, `POST /provider/:id/check`
and `PUT /inference/role/:role` added; the settings search index
(`settings/search.ts`) gains the new rows; `catalogSeq` bumps on provider
changes.
Verify: open Settings → Providers, change the Ollama base URL to a wrong port,
press Check again, read "Not reachable" with the message. Set it back. Confirm
**Remove** appears on no row yet, since no record has been created by hand.
Change the chat role default to an Ollama model, open a new session and confirm
the chip shows it before the first token, and confirm the Defaults selects list
no embedding model.

**6. Cloud providers by API key.** `[needs Simon]`

Goal: a user-configured OpenAI-compatible endpoint works end to end.
Prerequisite: **Simon supplies a working API key for one OpenAI-compatible
endpoint** — an account, a key and the money behind it are not an agent's to
obtain. The disclosure copy this slice would have needed is already in slice 1.
Changes: `openai-compatible` kind; the key written to `provider:<id>` through
`KeychainSecretStore`; `location` derived from the record's host like every other
kind, so a loopback base URL is `local`; `tools_unsupported` refusing a turn
without editing the record; the `AppProvider` type, `AppManifest.providers`,
`app.schema.json:181` and the enable-card line at `settings/pages/App.tsx:433`
deleted.
Verify: add a provider with a real key on the Providers page, pick one of its
models in Chat, send a message. Confirm the chip shows the cloud glyph and the
provider label before the first token, the reply streams, the assistant entry
records the provider id, and the transcript carries the core `turn` layer naming
the provider. Add a second record pointed at a loopback OpenAI-compatible server
(llama.cpp on `http://127.0.0.1:8080/v1` is enough) and confirm its cards read
`local`, draw the laptop glyph and raise **no** non-local `turn` layer. Set
**Takes tool definitions** on an endpoint that rejects them, send a message, and
confirm the turn is refused with the upstream's words, the Providers row shows
the same message, and the toggle is still as the user left it. Remove the
provider and confirm the keychain entry is gone (Credential Manager).

**7. Codex, text only.** `[needs Simon]`

Goal: a ChatGPT subscription answers a turn.
Needs Simon: open question 1 — whether we accept OpenAI's silence as permission —
and open question 7, one account per subscription or many, which decides whether
the record gains a `home` field and whether `CODEX_HOME` is set at all.
Blocked on nothing else; the user must be signed in through `codex login`.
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
— and `tools: false` on Codex cards, so Chat (which declares `tools: true`) does
**not** list them until slice 8.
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

**8. The subscription tool bridge.** `[needs Simon]`

Goal: a subscription model can call Hearthscale's tools, so Chat can use it.
Prerequisite: slice 7, and the user signed in through `codex login`.
Needs Simon: open question 5 — whether a private per-turn inward MCP server
fires the shelved inward-MCP tier or is an adapter outside it.
First step, before any code: confirm from `codex app-server generate-json-schema`
on Simon's machine that a thread accepts an MCP server configuration. If it does
not, the slice stops and Codex stays text-only.
Changes: a stdio MCP **server** in `packages/platform` over the existing
`@modelcontextprotocol/sdk` dependency, exposing exactly the turn's tool set;
every call routed into `gateFor` so consent, grants, the deny-read set and the
sandbox all apply unchanged; Codex's own `exec` and `apply_patch` approvals
still denied; Codex cards gain `tools: true`.
Verify: in Chat on a Codex model, ask it to read a file. Confirm the consent
card appears in the transcript with the resolved absolute path, that Allow
returns the content, and that Deny returns a refusal the model works with. Ask
it to run a shell command and confirm the Hearthscale `bash` tool runs it under
the sandbox, not Codex's own executor.

**9. The Claude Code provider.** `[blocked: Anthropic Commercial Terms acceptance]`

Goal: a Claude subscription answers a turn under Anthropic's published rules.
Blocked: Anthropic's terms require agreeing to the Commercial Terms of Service
before a product runs Claude Code. That is Simon's signature, not an engineering
step.
Changes: **`@anthropic-ai/claude-agent-sdk` added to
`packages/platform/package.json`** — the one dependency this plan adds, and the
thing that spawns the user's unmodified `claude` binary; `ClaudeProvider` per
D-7, with the session options (`disableAllHooks`, `allowedTools: []`,
`mcpServers: {}`, `strictMcpConfig`, `ENABLE_CLAUDEAI_MCP_SERVERS: "false"`) set
on the SDK session rather than passed as CLI flags, and `CLAUDE_CONFIG_DIR`
never `HOME`; the binary resolved and its not-found row as in slice 7; a
maintained model table in our source; the naming rule enforced (plain text only,
no mark, no logo, "Claude" absent from our feature names).
Verify: sign in with `claude` by hand, open Settings → Providers, confirm the
row shows the account email and subscription type from the init handshake and
that no API request was made (no token charge). Run a turn in Chat and confirm
disclosure and streaming behave as in slice 6.

## Open questions for Simon

1. **Do we accept OpenAI's silence as permission to drive a ChatGPT subscription
   through `codex app-server`?**
   Why it matters: the app-server is a published, stable third-party API used by
   JetBrains and Xcode, and the CLI is Apache-2.0 with forks explicitly welcome
   — but OpenAI's Terms of Use also forbid "any automated or programmatic method
   to extract data or Output from the Services… except as permitted through the
   API", and OpenAI has never written the permissive sentence Anthropic wrote.
   Recommended default: ship it, with three constraints that make it the same
   thing JetBrains does — we never run a login flow, we never read or write
   `auth.json`, and a subscription provider never runs a scheduled turn.
   If he decides otherwise: slices 7 and 8 are cut, `codex` leaves the kind
   union, and subscription support at launch means Claude only (which is itself
   blocked) or nothing.

2. **Do we accept Anthropic's Commercial Terms of Service so the Claude Code
   provider can ship, knowing slice 9 drives the Agent SDK?**
   Why it matters: Anthropic's published rules allow an end user to sign in to
   the **unmodified** Claude Code binary inside another product, but only under
   the Commercial Terms, only without modifying the binary, only with each user
   on their own credentials, and never with "Claude Code" or "Anthropic" in our
   name or logo. Slice 9 reaches that binary through
   `@anthropic-ai/claude-agent-sdk` (D-7), and the **same page** says developers
   "including those using the Agent SDK, should use API key authentication".
   Both sentences apply to us at once: the carve-out is written for the binary,
   the caution is written for the SDK, and the SDK is how a program drives the
   binary. Anthropic has also already cut off one third-party harness once, and
   announced then paused a billing change that would move Agent SDK usage off
   the subscription.
   Recommended default: build slice 9 last and ship it only after Simon accepts
   the terms; the economics are provisional either way.
   If he decides otherwise: `claude` leaves the kind union and Anthropic is
   reachable only as an API key through a future `openai-compatible`-style
   adapter, which is a different piece of work.

3. **How far does the picker reverse "they do not pick models" — and who
   answers a token count?**
   Why it matters: `PLATFORM.md` §1's first paragraph is a product promise, and
   a picker is the most visible thing in this plan. Three readings: a switch
   only (the default is always resolved for you), a switch plus role defaults in
   settings, or a full per-app model configuration. **And there is a second half
   nobody has answered.** §1's promise includes "context sizes are never a user
   choice", but D-7 makes a context size a required user input on the Ollama
   row, the `openai-compatible` row and the Codex row, and D-16 puts a **Context
   window** field and a **Takes tool definitions** toggle on the Add form. A
   user who "knows nothing about AI" cannot answer either. That is honest for a
   user who brought their own runtime and dishonest as a general promise.
   Recommended default: switch plus role defaults, and amend §1 to say what is
   true — Hearthscale never asks a user to choose a quantization or a window for
   a model it ships, and a user who brings their own runtime states what that
   runtime does not report. The scope of the ask shrinks with slice 4's first
   step: if Ollama reports a window, the field is left only on
   `openai-compatible` and subscription rows, which only an expert adds anyway.
   If he decides otherwise: "switch only" drops the Defaults section from slice
   5 and keeps `roles` a file-only setting; "per-app configuration" adds a model
   field to every app's settings page and a precedence rule, and is a new
   surface in `DESKTOP.md`. If the §1 promise is to stand unamended, the Context
   window field cannot exist and every provider that reports no window is
   unusable rather than user-configurable.

4. **Is a discovered Ollama or LM Studio usable at once, or does it need one
   enabling click?** _Blocks slice 4, which is why that slice is
   `[needs Simon]`._
   Why it matters: it decides whether a user with forty Ollama models suddenly
   sees forty rows, and whether "nothing leaves the machine unless the user made
   it so" is read to cover loopback reads of the user's own software. It also
   decides a field: an enabling click means `overrides.<id>.enabled`, a toggle
   on the Providers row, and a picker that filters on it.
   Recommended default: usable at once. It is loopback, it is the user's own
   weights, nothing leaves the machine, and §2 rule 2's silent-read logic applies
   exactly. The picker groups by provider, so the rows are contained.
   If he decides otherwise: the record is written with `enabled: false` and the
   Providers page grows a toggle per discovered runtime — one extra field and one
   extra row control.

5. **Does a private, per-turn inward MCP server fire the shelved inward-MCP
   tier?**
   Why it matters: §8 says "MCP is the outward boundary only… An inward
   tools-only MCP tier stays shelved with a named trigger: the first app whose
   author cannot write TypeScript", and `SOMEDAY.md` gates an inbound server on
   the store and a stability decision. Slice 8 needs an inward server, but it is
   a stdio adapter reachable only by the child we spawned, exposing only that
   turn's tools, with no stable public tool names.
   Recommended default: treat it as an adapter, not a tier. Record it in
   `PLATFORM.md` §8 as one named exception with its confinement stated, and leave
   the SOMEDAY entry unfired.
   If he decides otherwise: slice 8 does not ship, Codex stays text-only, and
   Chat cannot use a subscription at launch.

6. **Does the first-party cloud offering graduate from `SOMEDAY.md` at launch?**
   _Blocks nothing. No slice builds a first-party endpoint, so a "no" changes
   not one line; the question exists so the omission is a decision rather than
   an oversight._
   Why it matters: `SOMEDAY.md` says "strictly opt-in and visibly separate if it
   ever exists, because it strays from the core promise", and pricing is an open
   area. This plan builds the seam and stops.
   Recommended default: it does not graduate. The registry is the groundwork; a
   first-party endpoint is one more `openai-compatible` record whenever pricing
   is decided, and it costs no code today.
   If he decides otherwise: §1's disclosure ladder gains a fifth rung, the
   SOMEDAY entry moves into §10, and plan 03 must mint the key.

7. **One account per subscription provider, or many?** _Blocks slice 7, beside
   question 1._
   Why it matters: T3 routes on an instance id precisely so a user can hold a
   personal and a work ChatGPT account, and it "cannot be retrofitted cheaply
   once threads persist a driver kind as their routing key". Our ids are already
   per-record, so many accounts costs a `CODEX_HOME` per record and nothing else
   — but it also means Hearthscale creates and owns a credential directory,
   which is the one thing this design otherwise never does.
   Recommended default: one account, the user's own `~/.codex` and
   `~/.claude`, no `CODEX_HOME` override. We never own a credential directory.
   If he decides otherwise: the record gains a `home` field, the Providers page
   gains an Add account row per subscription kind, and we accept custody of a
   directory that holds someone else's tokens.

## Canon changes

### `docs/PLATFORM.md` §10 Inference

**Amend**, first paragraph. Replace:

> Apps reach models through `ctx.models` and nothing else. There is no provider registration API: an app registering an inference upstream would mix the planes and void per-turn disclosure.

with:

> Apps reach models through their agent and nothing else: an agent names a role or a model id and the core resolves it. There is no app-facing model API and no app-declared provider — an app registering an inference upstream would mix the planes and void per-turn disclosure. Providers are the user's, configured in settings and held by the core.

**Amend** the bullet beginning "**The core holds one `InferenceProvider` per configured inference client**". Replace with:

> **The core holds a provider registry**, one record per configured provider, and merges their catalogs into one model list. `hearthd` is one record and is always present. The other kinds are a local Ollama endpoint, a local LM Studio endpoint, any OpenAI-compatible base URL with a key, and a subscription agent the user already signed into. Every model carries a globally unique id, `<providerId>/<modelId>`; nothing parses an id for presentation. The merged list is served on `GET /inference/models`, so the client is a pure platform client even when `hearthd` is remote.

**Replace** the bullet beginning "**App-declared models are second-class on purpose**" with:

> **App-declared models are second-class on purpose**: served by `hearthd` as `hearthd/app:<id>/<model>`, never router targets, requested only by the declaring app, sha256-verified by `hearthd`'s downloader, counted by its residency planner. **App-declared cloud providers are deleted.** A provider is a user setting: its record lives in `<data>/providers.json` and its key in the platform keychain under `provider:<id>`, written once through an authenticated route and never read back. `hearthd` proxies no cloud upstream and holds no provider key.

**Amend** the bullet beginning "**The router, split.**". It reads "Role resolution is the core's; the residency plan and the prompt cache are `hearthd`'s. **The core names a role and never an engine, a file or a slot.**" After this plan the core does name an engine, on every turn: D-8 makes the session's newest `settings.model` the first resolution step and D-15 gives the user a picker over every provider's models. Replace the first two sentences with:

> **The router, split.** Role resolution and provider selection are both the core's; the residency plan and the prompt cache are `hearthd`'s. The core names a provider and a model, and never a file, an engine slot or a residency plan. A user picks a model or leaves the role default alone; either way the core resolves once, before the first token, and records what it chose.

**Add** to the same section:

> **Model cards state capability, never authority.** A card carries `id` (`<providerId>/<modelId>`), `provider`, `name`, `kind` (`chat`, `embedding`, `image` — the three an installed provider can report today), `location` (`local`, `lan`, `cloud`), `contextTokens` and `tools`. It carries no `vision` and no `roles`: an app declares in its manifest the kind and the tool support its agent needs, the picker shows only cards that satisfy it, and the role defaults are the user's, in the core's own provider file. A card whose provider reports no window takes the window the user stated for that provider; a card that still has none is listed **disabled**, with the reason in words, and no role may name it. Once a turn has run on a card, the engine's own `usage.promptTokens` replaces the stated number and is what budgets key on. No surface draws a context figure it did not measure.

> **A scheduled or heartbeat turn never runs on a subscription provider.** Both vendors' terms describe subscription access as ordinary, individual use and name API keys as the path for automation, so an unattended turn on a subscription card is refused with the reason in words rather than rerouted.

> **A subscription is an agent, not an endpoint.** The one compliant shape is to spawn the vendor's unmodified binary, let the user complete the vendor's own sign-in outside our product, and read the result. Hearthscale runs no vendor OAuth flow, stores no vendor token, and reads no vendor credential file. The vendor agent executes nothing: every approval it requests is answered by Hearthscale's own consent ladder, and its own executors are denied.

**Add** to §10 or §8, as the named exception:

> **One inward MCP server exists and it is an adapter.** A subscription agent that cannot take request-side tool definitions is handed the turn's tool set over a private stdio MCP server the core spawns for that turn alone. It is reachable only by the child process the core started, it exposes only that turn's tools, its names are not public API, and every call runs through the ordinary gate. This is not the inward tools-only tier of §8, which stays shelved.

### `docs/PLATFORM.md` §2

**Amend** the noun budget (line 151). It reads "The **noun budget is eleven**: App, Session, Entry, Tool, Ask, Grant, Principal, Connector, Event, Skip, Run." Replace with:

> The **noun budget is twelve**: App, Session, Entry, Tool, Ask, Grant, Principal, Connector, Event, Skip, Run, Provider. A Provider is one configured place a turn can run: the local engine, a runtime on this device or network, an OpenAI-compatible endpoint, or a subscription agent the user already signed into. It is the runtime's because §5.2 requires the resolved provider id on every `assistant` entry before the first token, and a record written by the process that runs the turn, outliving any App being enabled or removed, cannot be a declaration on an App. A _model card_ is derived from a Provider's catalog and is not a noun, the same way a _slot_ and a _reader_ are not.

### `docs/PLATFORM.md` §1

**Amend** the sentence "They do not pick models, quantizations or context sizes; they install one app and it works." to:

> They need not pick models: one app installs and works, and the core resolves every role. Hearthscale never asks anyone to choose a quantization or a context size for a model it ships. A user who brings other providers — their own Ollama, an API key, a subscription they already pay for — may switch, and the picker shows exactly what this device can reach; where such a runtime reports no context window, the person who installed it states one, because the alternative is a number we invented.

That second sentence is the honest form and it is deliberately narrower than the one it replaces: open question 3 asks whether Simon wants the narrower promise or wants the Context window field to disappear and an unreporting provider to be simply unusable.

**Amend** the disclosure ladder rung "An app-declared cloud provider: opt-in, marked in the model list and on every turn." to:

> A user-configured cloud provider or subscription: opt-in, added by hand, marked in the model list, named on the turn before the first token, and recorded on every assistant entry.

### `docs/PLATFORM.md` §5.2

**Add** to the `assistant` entry description: `usage?: { promptTokens, completionTokens }` — the engine's own count, which is what budgets measure. **Add** to the `compaction` entry: `inference: '<resolved provider id>'`.

### `docs/PLATFORM.md` §6.3 Routes

**Replace** the Inference row. It reads `GET /inference/health`, `GET /inference/models`, `GET /inference/usage` (relayed from `hearthd`, §10). All three stop being relays: `/inference/usage` relays to a route `hearthd` does not serve and is deleted, `/inference/health` is deleted because `GET /provider` answers the same question per provider and nothing reads it, and `/inference/models` is served from the registry's merged catalog. **Add** a Providers row. The two rows become:

> | Inference | `GET /inference/models`, `PUT /inference/role/:role` — served from the core's provider registry, never relayed (§10) |
> | Providers | `GET /provider`, `POST /provider`, `PATCH /provider/:id`, `DELETE /provider/:id`, `POST /provider/:id/check` (§10) |

**Amend** the sentence "About 55 routes. Growth happens under `/app/<id>/…`, never in the core table." This plan is the first growth outside `/app/<id>/…`, so the rule is restated rather than quietly broken:

> About 60 routes. Growth happens under `/app/<id>/…`. The core table grows only for a noun the runtime owns, and each such group is argued against the noun budget in §2 before it is added.

`PlatformHello.inference` is deleted with them, and that needs no canon amendment: §6.2 states the handshake as `{ api, instanceId, endpointId }` and never mentions an inference field, so the boolean exists only in `packages/contract/src/platform.ts:540-541`. With a registry of many providers one boolean is a fact about one record, and per-provider status is `GET /provider`'s.

### `docs/PLATFORM.md` §6.4 Events

**Add** `provider/changed` to the server-scope row, beside `app/changed`, `grant/changed` and `connector/status`. It fires on any provider add, edit, removal, override or status change, and it is what a surface refetches the merged catalog on. `catalogSeq` still bumps for a reconnecting client, as §6.4 already says, but it is not the refresh mechanism: no client polls it.

**Amend** the `turn/started` row to carry `{ sessionId, model, provider, location }`, so a composer can draw the chip before the first token, which is what §10's "the resolved provider id is on every turn before the first token" requires of a surface rather than only of the log.

### `docs/PLATFORM.md` §7.2 manifest table

**Delete** the `providers` row. **Amend** the `agent` row to require a `model` block of exactly `{ kind, tools }`, both required, and add it to the consented facts. There is no `vision` and no `minContext`: nothing reads either, and a declaration nothing reads is the stub rule 2 forbids.

### `docs/PLATFORM.md` §14 Open

**Strike** "the router taxonomy — the inference project's, with the router app": the taxonomy is decided here. The counts follow open questions 1 and 2 — **six provider kinds with both subscription kinds, five with one, four with neither; three model kinds; two roles** — so the number written into §14 is the number Simon's answers leave standing. **Leave** pricing and legal open, and **add** two named legal questions: whether we accept OpenAI's unstated position on driving a ChatGPT subscription from a third-party client, and whether we accept Anthropic's Commercial Terms of Service knowing the integration runs through the Agent SDK.

### `docs/DESKTOP.md` §1

**Amend** the Slice 2 sentence "The `Providers` page stays read-only." to a new dated decision:

> **D19. The Providers page is read-write (decided 2026-09-05).** It lists this device, discovered local runtimes, subscriptions and cloud providers, and it can add a provider, edit a base URL, enter a key, remove a provider, re-check one, and set the chat and utility role defaults. A key is write-only: the row shows whether one is set and never its value. A provider's own message is rendered as quoted untrusted text. The page never runs a vendor sign-in: a subscription row says which command the user runs and offers **Check again**.

**Add**:

> **D20. The model chip lists everything the device can reach (decided 2026-09-05).** The chip reads the merged catalog from the platform, never the inference daemon directly. Its menu has one section per provider — this device, then network runtimes, then subscriptions, then cloud — filtered by the kind and capabilities the owning app declares. A search field appears above the sections beyond twelve rows. The glyph and the label come from the provider record; nothing is parsed out of a model id. The context ring hides when the resolved model reports no window.

### `docs/SOMEDAY.md`

**Retire** the Inference entry "detecting and tunneling existing runtimes (Ollama, LM Studio) rather than shipping our own engine" — detection ships here; tunnelling was never the design.

**Leave unfired** "A first-party cloud model offering inside the bundle", and add a note that the seam now exists: it is one `openai-compatible` record whenever pricing is decided.

**Add** three entries:

> **Model options per model.** Reasoning effort, service tier, thinking budget and the other per-model knobs, declared as data by the provider and rendered by the shell as selects and toggles. _Trigger:_ a user asks for a reasoning level, or a shipped model's default effort is visibly wrong.

> **Location-based tool tiers.** Narrowing which tools a non-local model may hold, so a turn that reads files can be kept off a third party. _Trigger:_ a real complaint that the pre-turn disclosure was not enough of a brake.

> **More than one account per subscription provider.** A personal and a work ChatGPT account as two rows in the picker, isolated by `CODEX_HOME`. _Trigger:_ a user with two accounts asks, accepting that Hearthscale then owns a credential directory.

## Deferred

- **A first-party Hearthscale cloud endpoint.** Trigger: pricing decided and
  plan 03's account able to mint a key. The record shape and the custody exist
  after slice 6; nothing else is needed.
- **Per-model options** (reasoning effort, service tier, thinking budget).
  Trigger: as in the SOMEDAY entry above. Cards would gain a small descriptor
  list; today every model runs on its own default.
- **A remote model manifest** deciding current against legacy models, T3's
  `model-manifest.json` refreshed from a URL. Trigger: a shipped model list
  visibly going stale between releases. It also means phoning home, which §1's
  "no telemetry, ever" makes a decision rather than a detail.
- **Multiple accounts per subscription provider.** Trigger: as above.
- **Non-chat model kinds beyond image.** `embedding` is canon's, decided with
  the first memory work; `audio` and `video` have no app. Trigger: the first app
  that declares the kind. The card and the manifest already carry the field, so
  nothing is retrofitted — only a route and a tool are added.
- **Location-based tool narrowing.** Trigger: as in the SOMEDAY entry.
- **Anthropic and OpenAI as plain API keys under `openai-compatible`.**
  Anthropic's Messages API is not OpenAI-shaped, so it needs its own adapter.
  Trigger: a user with an Anthropic key and no subscription asks. OpenAI's own
  API is already reachable as an `openai-compatible` record with no extra code.
- **Load settings for local runtimes** (context length, GPU offload, flash
  attention). Trigger: plan 01 decides them; they belong to the engine, not the
  router.
- **The router as an app.** §10 calls it the completeness test, and it needs
  `sessions.spawn`, which §13 lists as declared and not implemented. Role
  resolution stays in the core either way; the app only classifies. Trigger:
  `sessions.spawn` shipping.

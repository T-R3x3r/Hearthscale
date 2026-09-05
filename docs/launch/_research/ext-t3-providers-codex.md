# T3 Code providers, Codex app-server, and "bring your own subscription"

Research digest for the Hearthscale launch plan. Date: 2026-09-05.

Local source read and verified: `C:\Users\Bebob\AppData\Local\t3code-src`
(T3 Code, the `pingdotgg/t3code` monorepo). Everything in sections 1 to 8 is
verified against that source. Sections 9 to 12 are web research, with the
primary sources named. Inference is marked as such.

---

## 1. The provider model in one page

T3 Code has five built-in *drivers*, listed in
`apps/server/src/provider/builtInDrivers.ts`:

```
BUILT_IN_DRIVERS = [CodexDriver, ClaudeDriver, CursorDriver, GrokDriver, OpenCodeDriver]
```

A driver is a plain value, not a service. `apps/server/src/provider/ProviderDriver.ts`:

```ts
interface ProviderDriver<Config, R = never> {
  driverKind: ProviderDriverKind            // "codex" | "claudeAgent" | "cursor" | "grok" | "opencode"
  metadata: { displayName: string; supportsMultipleInstances?: boolean }
  configSchema: Schema.Codec<Config, unknown>
  defaultConfig: () => Config
  create: (input) => Effect<ProviderInstance, ProviderDriverError, R | Scope>
}
interface ProviderInstance {
  instanceId, driverKind, continuationIdentity, displayName, accentColor, enabled,
  snapshot,        // ServerProviderShape - live status/model/skill snapshot
  adapter,         // session/turn/approval runtime
  textGeneration,  // commit messages, PR bodies, thread titles
}
```

Key design decision worth copying: **the routing key is `instanceId`, not the
driver kind.** A user may configure two Codex instances (`codex`, `codex_work`)
with different `CODEX_HOME` values, that is, two different ChatGPT accounts.
They appear as two separate rails in the model picker. The only singleton
Effect service is `ProviderInstanceRegistry`, which owns
`Map<InstanceId, ProviderInstance>`. Per-driver Context tags are deliberately
avoided, because a tag is one value per runtime and many instances are needed.

Failure policy: a driver `create` that fails becomes an "unavailable shadow
snapshot", never a crash. A driver "MUST NOT throw defects".

## 2. `ServerProvider` - the snapshot every driver must produce

`packages/contracts/src/server.ts`:

```ts
ServerProviderState      = "ready" | "warning" | "error" | "disabled"
ServerProviderAuthStatus = "authenticated" | "unauthenticated" | "unknown"
ServerProviderAuth  = { status, type?, label?, email? }
ServerProviderModel = { slug, name, shortName?, subProvider?, isCustom,
                        isDefault?, isLegacy?, capabilities: ModelCapabilities | null }
ServerProvider = {
  instanceId, driver, displayName?, accentColor?, badgeLabel?,
  continuation?: { groupKey }, showInteractionModeToggle?, requiresNewThreadForModelChange?,
  enabled, installed, version, status, auth, checkedAt, message?,
  availability?: "available" | "unavailable", unavailableReason?,
  models[], slashCommands[], skills[], versionAdvisory?, updateState?
}
```

`ModelCapabilities` (`packages/contracts/src/model.ts`) is deliberately tiny:

```ts
ModelCapabilities = { optionDescriptors?: ProviderOptionDescriptor[] }
ProviderOptionDescriptor =
  | { id, label, description?, type: "select",
      options: {id,label,description?,isDefault?}[], currentValue?, promptInjectedValues? }
  | { id, label, description?, type: "boolean", currentValue? }
```

Capabilities are not a fixed enum (vision / tools / json). They are a **generic
list of per-model knobs the UI renders as dropdowns and toggles**. Codex maps
`reasoningEffort` and `serviceTier`; Claude maps `effort`, `fastMode`,
`contextWindow`; OpenCode maps `variant` and `agent`. `promptInjectedValues`
marks option values that are injected into the prompt text instead of sent as a
parameter (Claude's `ultrathink`).

Selections are stored as `ProviderOptionSelections = Array<{id, value}>`, with a
decoder that still reads the old object form `{ effort: "max", fastMode: true }`
and rewrites it on the next save.

## 3. Codex: how a ChatGPT subscription is used

### 3.1 Transport

`packages/effect-codex-app-server` is a **generated** JSON-RPC-over-stdio client
for `codex app-server`. The generator
(`packages/effect-codex-app-server/scripts/generate.ts`) downloads the JSON
Schema files that OpenAI publishes in the Codex repository:

```
https://api.github.com/repos/openai/codex/contents/codex-rs/app-server-protocol
UPSTREAM_REF = "678157acaa819d5510adfe359abb5d0392cfe461"
```

and emits `_generated/schema.gen.ts` (43k lines), `meta.gen.ts` (method tables)
and `namespaces.gen.ts`. Verified against GitHub: that directory exists and
contains `schema/json` (one file per message type, plus
`codex_app_server_protocol.v2.schemas.json`), `schema/typescript`, and
`schema/precomputed`. The Codex repository is **Apache-2.0**.

The CLI can also emit the schema for the exact version installed:

```
codex app-server generate-ts
codex app-server generate-json-schema
codex app-server generate-ts --experimental
```

Spawn (`CodexProvider.probeCodexAppServerProvider`):

```
codex app-server [extra launch args]      env: CODEX_HOME=<expanded home path>
```

`~` is expanded manually: `child_process.spawn` does not shell-expand, and a
literal `~` makes codex fail with "CODEX_HOME points to '~/.codex_work', but
that path does not exist".

Framing is newline-delimited JSON, one message per line, on stdin/stdout. There
is also an experimental WebSocket listener
(`codex app-server --listen ws://127.0.0.1:4500`) with bounded queues that
returns RPC error `-32001` when busy.

Handshake:

```jsonc
--> {"id":1,"method":"initialize","params":{
      "clientInfo":{"name":"t3code_desktop","title":"T3 Code Desktop","version":"<pkg version>"},
      "capabilities":{"experimentalApi":true,
                      "optOutNotificationMethods":["item/agentMessage/delta"]}}}
<-- {"id":1,"result":{"userAgent":"codex_cli_rs/0.66.0 ...","codexHome":"...", ...}}
--> {"method":"initialized","params":{}}     // notification, no id
```

Requests before the handshake finishes get a "Not initialized" error. The CLI
version is scraped out of `userAgent` with `/\/([^\s]+)/`.
`optOutNotificationMethods` lets a client suppress token-level delta streams -
useful when the host renders whole items rather than characters.

### 3.2 Sign-in with a ChatGPT account

The protocol has a full login state machine (method table in `meta.gen.ts`):

* `account/login/start` - params are a tagged union
  (`ClientRequest__LoginAccountParams`):
  * `{ type: "apiKey", apiKey }`
  * `{ type: "chatgpt", appBrand?: "codex"|"chatgpt", codexStreamlinedLogin?, useHostedLoginSuccessPage? }`
  * `{ type: "chatgptDeviceCode" }`
  * `{ type: "chatgptAuthTokens", accessToken, chatgptAccountId, chatgptPlanType? }`
    - schema annotation: *"[UNSTABLE] FOR OPENAI INTERNAL USE ONLY - DO NOT USE.
    The access token must contain the same scopes that Codex-managed ChatGPT
    auth tokens have."*
  * `{ type: "amazonBedrock", apiKey, region }` - *"[UNSTABLE]"*
* Response `V2LoginAccountResponse`:
  * chatgpt gives `{ type: "chatgpt", authUrl, loginId }`; `authUrl` is
    annotated "URL the client should open in a browser to initiate the OAuth
    flow"
  * chatgptDeviceCode gives `{ type: "chatgptDeviceCode", loginId, userCode, verificationUrl }`
* `account/login/cancel` `{ loginId }` gives `{ status: "canceled" | "notFound" }`
* Notification `account/login/completed` gives `{ success, loginId?, error? }`
* `account/logout`, `account/read`, `account/rateLimits/read`,
  `account/usage/read`, `account/rateLimitResetCredit/consume`, and a
  **server-to-client request** `account/chatgptAuthTokens/refresh` (the
  app-server asks the *client* to refresh tokens).
* `config/read` exposes `forced_login_method: "chatgpt" | "api"` for enterprise
  policy.

State machine for a desktop host:

```
idle --account/login/start{type:"chatgpt"}--> pending{loginId, authUrl}
pending --open authUrl in system browser--> waiting
waiting --notification account/login/completed{success:true}--> re-read account/read --> authenticated
waiting --notification account/login/completed{success:false,error}--> show error, back to idle
waiting --user cancels--> account/login/cancel{loginId} --> idle
```

**T3 Code does not use `account/login/start`.** Verified by grep: the only hit
for those method names outside the generated files is the generator itself. When
`account/read` returns `{account: null, requiresOpenaiAuth: true}` the snapshot
becomes `status:"error"` with the message:

> "Codex CLI is not authenticated. Run `codex login` and try again."

T3 delegates sign-in to the vendor CLI and only *reads* the result.

### 3.3 Where the tokens live

Not in T3. Per OpenAI's Codex auth docs (`learn.chatgpt.com/docs/auth`, formerly
`developers.openai.com/codex/auth`), the credential store is chosen by
`cli_auth_credentials_store`:

* `file` - `auth.json` under `CODEX_HOME` (default `~/.codex`)
* `keyring` - the operating system credential store
* `auto` - keyring first, `auth.json` as the fallback

The docs warn: "treat `~/.codex/auth.json` like a password: it contains access
tokens." The browser flow uses a localhost callback on **port 1455**; a device
code flow exists for headless machines.

T3 isolates accounts by pointing `CODEX_HOME` at a different directory per
instance (`CodexHomeLayout.ts`, `materializeCodexShadowHome`). Claude is
isolated the same way but with `CLAUDE_CONFIG_DIR`, with an explicit comment
that overriding `HOME` breaks the macOS keychain lookup:

```
// Isolate this instance's config via CLAUDE_CONFIG_DIR rather than HOME.
// Overriding HOME also relocates the macOS login keychain lookup
// ($HOME/Library/Keychains), so the spawned CLI can't find its stored
// OAuth credentials and reports "Not logged in".
```

### 3.4 Reading the account

`account/read` gives `V2GetAccountResponse`:

```ts
{ account?: | { type:"apiKey" }
            | { type:"chatgpt", email: string|null, planType: PlanType }
            | { type:"amazonBedrock", usesCodexManagedCredentials?: boolean }
            | null,
  requiresOpenaiAuth: boolean }

PlanType = "free"|"go"|"plus"|"pro"|"prolite"|"team"
         |"self_serve_business_prolite"|"self_serve_business_usage_based"|"business"
         |"ent26"|"enterprise_cbp_automation"|"enterprise_cbp_usage_based"|"enterprise"
         |"edu"|"edu_plus"|"edu_pro"|"unknown"
```

T3 maps that to the auth label shown in settings ("ChatGPT Plus Subscription",
"ChatGPT Pro 20x Subscription" for `pro`, "ChatGPT Pro 5x Subscription" for
`prolite`), and `auth.email` for the account row. Decision table
(`accountProbeStatus`):

| condition | status | auth.status |
|---|---|---|
| `account` present | `ready` | `authenticated` (+ type, label, email) |
| `account` null and `requiresOpenaiAuth` | `error` | `unauthenticated` |
| `account` null and not required | `ready` | `unknown` |

### 3.5 Listing models

`model/list` is cursor-paginated:

```ts
do {
  const res = await request("model/list", cursor ? { cursor } : {});
  models.push(...res.data.map(toServerProviderModel));
  cursor = res.nextCursor;
} while (cursor)
```

Each `V2ModelListResponse__Model` carries `model` (slug), `displayName`,
`isDefault`, `supportedReasoningEfforts[]`, `defaultReasoningEffort`,
`serviceTiers[]` (or the older `additionalSpeedTiers[]`), `defaultServiceTier`.
T3 maps that into two `optionDescriptors` and prettifies the name (`gpt` to
`GPT`, capitalize after each dash). Reasoning effort labels come from a fixed
map: none, minimal, low, medium, high, xhigh ("Extra High"), max, ultra.
Service tiers always get a synthetic `default` choice labelled "Standard".

Post-processing:

* `applyPreferredCodexDefaultModel` - T3 overrides Codex's own `isDefault` with
  its own list `PREFERRED_DEFAULT_CODEX_MODELS = ["gpt-5.6-sol","gpt-5.6-terra"]`.
* `appendCustomCodexModels` - user-typed slugs from settings are appended with
  `isCustom: true`, borrowing the capabilities of the first real model.
* `applyModelManifest` - see section 5.

`skills/list { cwds: [cwd] }` is fetched in the same round trip (concurrently
with `model/list`) and mapped to `ServerProviderSkill[]`. The whole probe is
wrapped in `Effect.timeoutOption(10_000 ms)` (`AUTH_PROBE_TIMEOUT_MS`), and a
spawn failure is distinguished from a protocol failure so the UI can say "Codex
CLI (`codex`) was not found on PATH" instead of a generic error.

## 4. Claude: how a Claude subscription is used

`apps/server/src/provider/Layers/ClaudeProvider.ts`. Two differences from Codex:

1. **The model list is a hard-coded catalog in T3's own source**, not fetched.
   Slugs seen: `claude-fable-5`, `claude-opus-5`, `claude-opus-4-8`,
   `claude-opus-4-7`, `claude-opus-4-6`, `claude-opus-4-5`, `claude-sonnet-5`,
   `claude-haiku-4-5`. Options: `effort`
   (low/medium/high/xhigh/max/ultracode/ultrathink, with
   `promptInjectedValues:["ultrathink"]`), `fastMode` (boolean), `contextWindow`
   (200k / 1M, with the comment "Claude Code selects the 1M variant explicitly:
   `claude-opus-5[1m]`").
2. **Auth is probed by starting a Claude Agent SDK session that never sends a
   prompt.** The comment is the design note worth copying:

   > We pass a never-yielding AsyncIterable as the prompt so that no user
   > message is ever written to the subprocess stdin. This means the Claude
   > Code subprocess completes its local initialization IPC (returning account
   > info and slash commands) but never starts an API request to Anthropic.

   The probe reads `init.account = { email, subscriptionType, tokenSource, apiProvider }`
   and `init.commands`, then aborts. It sets `disableAllHooks: true`,
   `allowedTools: []`, `mcpServers: {}`, `strictMcpConfig: true`,
   `ENABLE_CLAUDEAI_MCP_SERVERS: "false"` so the health check, which fires every
   few minutes, has no side effects and costs no tokens.

   `subscriptionType` values recognised: `claude_max`, `claude_max_5x`,
   `claude_max_20x`, `claude_enterprise`, `claude_team`, `claude_pro`,
   `claude_free`. A `tokenSource` of `anthropic_auth_token` normalises to
   `apiKey`. `apiProvider` distinguishes `firstParty` from `bedrock`.

Again: **no sign-in flow inside T3**. T3 reads what the `claude` binary already
stored.

## 5. The model manifest - legacy against current, updated without a release

`apps/server/src/provider/ModelManifest.ts` and `model-manifest.json`:

```json
{ "version": 1,
  "currentModels": {
    "codex": ["gpt-5.6-luna","gpt-5.6-terra","gpt-5.6-sol",
              "gpt-daybreak-blue-latest","gpt-daybreak-red-latest"],
    "claudeAgent": ["claude-fable-5","claude-opus-5","claude-sonnet-5"] } }
```

Refreshed at runtime from
`https://raw.githubusercontent.com/pingdotgg/t3code/main/apps/server/src/provider/model-manifest.json`,
TTL 1 h, retry floor 5 min after a failure, fetch timeout 10 s. Precedence:
**remote, then the on-disk cache of the last successful fetch, then the bundled
copy**. A failed fetch never fails a provider check; classification always reads
the in-memory copy, so the probe never waits on the network - the refresh is
forked into the service scope, not the instance scope. Gated by the same
`enableProviderUpdateChecks` setting as CLI update checks, because the setting
is about phoning home, not about discarding data already held.

Anything not in `currentModels[driverKind]` is flagged `isLegacy: true`, which
the picker hides behind a collapsed section. A driver kind absent from the map
has no legacy concept. `isCustom` models are never reclassified.

Guard for clock skew: a `fetchedAtMs` in the future is treated as expired,
because the disk cache crosses restarts and monotonic time cannot cover it.

This is the cheapest possible answer to "a new model shipped and our UI calls it
legacy": a commit to `main`, not a release.

## 6. The model picker

`apps/web/src/components/chat/ModelPickerContent.tsx` (840 lines) plus
`ModelPickerSidebar.tsx` (239 lines).

* Input is `modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ModelEsque[]>`
  and `instanceEntries: ProviderInstanceEntry[]`.
* **Grouping is a left icon rail, one button per configured instance**, plus a
  "Favorites" pseudo-rail at the top when the user has any. Selecting a rail
  filters the flat list to that instance. There is no provider header inside the
  list; the rail is the grouping. Each rail button carries the instance's
  `accentColor` and a tooltip built from its status
  (`"Codex Personal - Unavailable. <message>"`).
* Everything is flattened once into `ModelPickerItem[]` carrying
  `{slug, name, shortName?, subProvider?, instanceId, driverKind,
  instanceDisplayName, instanceAccentColor?, continuationGroupKey?, isLegacy?,
  isUnavailable?}` so a row renders without a second lookup.
* Search (`modelPickerSearch.ts`) is tokenized fuzzy scoring over name,
  shortName, subProvider, driverKind and provider display name. **While
  searching, the rail selection is ignored** and results span every instance;
  only `lockedProvider` still applies. Ties break on favourite first, then
  locale compare of the combined search text.
* `lockedProvider` and `lockedContinuationGroupKey`: when you edit an
  already-sent message you cannot change driver kind, but you can still switch
  between instances of the same kind. Non-matching rails stay visible but move
  to the end and go disabled.
* Legacy models are split into a collapsible section per instance, auto-expanded
  when the currently selected model is itself legacy.
* Favourites are keyed `${instanceId}:${slug}`; the old driver-kind key form
  (`codex:gpt-5`) still resolves, because the default instance id equals the
  driver slug.
* Number-key jump shortcuts are assigned by walking the visible, non-disabled
  rows in order.
* Only instances that pass `isProviderInstancePickerReady` are listed, with one
  exception: an OpenCode instance may keep showing the *currently selected*
  model even when it is `isUnavailable`, so a thread does not lose its model.

## 7. Normalising streaming and tool calls

`packages/contracts/src/providerRuntime.ts` defines one canonical event
vocabulary that every driver maps into. `ProviderRuntimeEventBase`:

```ts
{ eventId, provider, providerInstanceId?, threadId, createdAt,
  turnId?, itemId?, requestId?,
  providerRefs?: { providerTurnId?, providerItemId?, providerRequestId? },
  raw?: { source, method?, messageType?, payload } }
```

`raw.source` is a closed union that names every upstream dialect, so the
original payload is always recoverable for debugging:

```
"codex.app-server.notification" | "codex.app-server.request" | "codex.eventmsg"
| "claude.sdk.message" | "claude.sdk.permission" | "codex.sdk.thread-event"
| "opencode.sdk.event" | "acp.jsonrpc" | `acp.${string}.extension`
```

Event types (about 55) include `session.*`, `thread.*`,
`turn.started/completed/aborted`, `turn.plan.updated`, `turn.diff.updated`,
`item.started/updated/completed`, `content.delta`, `request.opened/resolved`,
`user-input.requested/resolved`, `task.*`, `hook.*`, `tool.progress`,
`tool.summary`, `auth.status`, `account.updated`, `account.rate-limits.updated`,
`mcp.status.updated`, `model.rerouted`, `runtime.warning`, `runtime.error`.

Canonical item types:

```
user_message | assistant_message | reasoning | plan
| command_execution | file_change | mcp_tool_call | dynamic_tool_call
| collab_agent_tool_call | web_search | image_view      (= TOOL_LIFECYCLE_ITEM_TYPES)
| review_entered | review_exited | context_compaction | error | unknown
```

Item status is `inProgress | completed | failed | declined`, so a declined
approval is a first-class terminal state, not an error.

Canonical approval and request types:

```
command_execution_approval | file_read_approval | file_change_approval
| apply_patch_approval | exec_command_approval | mcp_elicitation_approval
| tool_user_input | dynamic_tool_call | auth_tokens_refresh | unknown
```

Streaming is one event, `content.delta`, discriminated by
`RuntimeContentStreamKind` in `{assistant_text, reasoning_text,
reasoning_summary_text, plan_text, command_output, file_change_output,
unknown}` - not a per-provider delta event.

`ProviderRuntimeIngestion.ts` (2094 lines) is the consumer. It folds the event
stream into orchestration messages, keyed by
`providerTurnKey = "${threadId}:${turnId}"` and
`providerTaskKey = "${threadId}:${taskId}"`, and keeps `AssistantSegmentState`
(`baseKey`, `nextSegmentIndex`, `activeMessageId`) so an assistant message
splits into segments around tool calls. When a task title is missing from the
in-memory cache after a restart, it is recovered by scanning persisted
`task.started` / `task.progress` activities backwards.

## 8. OpenCode: the "many upstream providers" case

`OpenCodeProvider.ts` talks to an OpenCode server (spawned, or an external URL
with an optional `serverPassword`) and flattens its provider list:

```ts
slug        = `${provider.id}/${model.id}`   // "openai/gpt-5", "anthropic/claude-..."
subProvider = provider.name                   // secondary label in the picker
capabilities.optionDescriptors = [ variant?, agent? ]
```

Only providers in `providerList.connected` are listed. `auth.status` is
`authenticated` when `connected.length > 0`, else `unknown`, with the message
"N upstream providers connected through OpenCode". This is how T3 reaches
Ollama, LM Studio and OpenRouter indirectly. **T3 itself has no Ollama or LM
Studio code**: grep for `11434`, `ollama` and `lmstudio` finds nothing outside
unrelated test fixtures.

`packages/effect-acp` is the same generated-client pattern for the Agent Client
Protocol (ACP v0.11.3, `PROTOCOL_VERSION = 1`), used for the Cursor and Grok
drivers. Its generator downloads GitHub *release assets*:

```
https://github.com/agentclientprotocol/agent-client-protocol/releases/download/<tag>/schema.unstable.json
                                                                              .../meta.unstable.json
```

Relevant ACP shapes for a picker:

```ts
AGENT_METHODS  = { initialize, authenticate, logout, session/new, session/load,
                   session/prompt, session/cancel, session/close, session/fork,
                   session/list, session/resume, session/set_mode,
                   session/set_model, session/set_config_option }
CLIENT_METHODS = { fs/read_text_file, fs/write_text_file, session/update,
                   session/request_permission, session/elicitation,
                   terminal/create, terminal/output, terminal/kill,
                   terminal/wait_for_exit, terminal/release }

// initialize response
authMethods?: AuthMethod[]
AuthMethod = { id, name, description?, _meta? }                            // agent handles it itself (default)
           | { type:"env_var", id, name, vars: AuthEnvVar[], link? }       // UNSTABLE
           | { type:"terminal", id, name, args?, env? }                    // UNSTABLE - client runs a TUI
// session/new response, UNSTABLE
models?: SessionModelState = { availableModels: {modelId,name,description?}[], currentModelId }
```

That `AuthMethod` union is exactly the vocabulary Hearthscale would need if it
wants a generic "sign in to this agent" affordance: either the agent does it
itself, or it asks for environment variables, or it wants an interactive
terminal.

---

## 9. Is using a ChatGPT subscription through the Codex app-server permitted?

**Position: allowed in practice, not blessed in writing.** Distinguish three
facts.

1. **The app-server is a deliberately public, stable API for third-party
   clients.** OpenAI's own account of it says the App Server "now powers every
   Codex experience, including the CLI, the VS Code extension, the web app, the
   macOS desktop app, and third-party IDE integrations from JetBrains and
   Apple's Xcode, through a single, stable API", and OpenAI publishes JSON
   Schema and TypeScript generators so anyone can build bindings. Partners such
   as Xcode "decouple release cycles by keeping the client stable while pointing
   to a newer App Server binary".
   (`https://openai.com/index/unlocking-the-codex-harness/`, summarised via
   `https://www.infoq.com/news/2026/02/opanai-codex-app-server`.)
2. **The Codex CLI is Apache-2.0 and forks are explicitly welcome.** In
   `openai/codex` discussion #8338, an OpenAI maintainer wrote: "The codex CLI
   sources are licensed under a permissive Apache license, and you're welcome to
   fork the repo and make modifications to suit your own needs." The same
   maintainer did *not* answer the follow-up question of whether driving it
   programmatically with a ChatGPT subscription conflicts with the Terms of Use.
   That question remains formally unanswered.
   (`https://github.com/openai/codex/discussions/8338`)
3. **The Terms of Use contain a general anti-automation clause.** OpenAI's Terms
   of Use prohibit using "any automated or programmatic method to extract data
   or Output from the Services", "except as permitted through the API". Codex
   auth docs also say plainly that "API keys are still the recommended default
   for automation", and that enterprises should use Codex access tokens for
   non-interactive workflows. Signing in with ChatGPT means "the ChatGPT Terms
   of Use and Privacy Policy apply", and usage bills against the ChatGPT plan
   allowance. (`https://openai.com/policies/row-terms-of-use/`,
   `https://learn.chatgpt.com/docs/auth`,
   `https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan`)

Reading these together: a desktop app that spawns the **unmodified** `codex`
binary, lets the *user* complete OpenAI's own OAuth flow, never touches
`auth.json`, and drives interactive turns the user initiated, is doing what
JetBrains and Xcode do. There is no published OpenAI statement that forbids it,
and there is a published statement that the app-server exists for exactly this.
The risk is that OpenAI has never written the permissive sentence that Anthropic
has (see below), so the posture could change. Inference, not verified fact.

The single strongest mitigation is the one T3 already uses: **never implement
the login yourself**. `account/login/start` exists and would work, but sending
the user to `codex login` (or opening the `authUrl` the app-server hands back,
which is OpenAI's own page) keeps every credential inside OpenAI's binary.

## 10. Anthropic: verified, and the owner's expectation is correct

Anthropic *has* written the rules down, at
`https://code.claude.com/docs/en/legal-and-compliance`. Verbatim:

> **OAuth authentication** is intended exclusively for purchasers of Claude
> Free, Pro, Max, Team, and Enterprise subscription plans and is designed to
> support ordinary use of Claude Code and other native Anthropic applications.

> **Developers** building products or services that interact with Claude's
> capabilities, including those using the Agent SDK, should use API key
> authentication ... **Anthropic does not permit third-party developers to offer
> Claude.ai login into their own applications, or to route requests through
> Free, Pro, or Max plan credentials on behalf of their users. Moreover,
> developers may not collect, store, or intermediate Claude.ai credentials or
> session tokens - sign-in to a Claude account must complete through
> Anthropic's own flow.**

> Anthropic reserves the right to take measures to enforce these restrictions
> and may do so without prior notice.

But the same page carves out precisely the T3 pattern:

> Nor does it prevent an end user from signing in to the **unmodified Claude
> Code binary** with their own Claude subscription, including where a platform
> hosts Claude Code as described under *Can customers offer Claude Code in their
> products?*

And that section's conditions:

> Unless we've mutually agreed otherwise, preinstalling or running Claude Code
> in your products or services (e.g. in hosted sandboxes or other agent
> infrastructure) requires agreeing to our Commercial Terms of Service and
> complying with the conditions below:
> * **The Claude Code binary must not be modified.** ... customers may not
>   remove, disable, or restrict any authentication method built into it.
> * **Customers may not pay for, resell, or intermediate Claude usage on their
>   end users' behalf.** Each end user must authenticate with their own
>   Anthropic API key, Claude subscription plan credentials, or 3P inference
>   provider credential.

Plus a trademark rule: you may say in plain text that your product runs Claude
Code, but you may not put "Claude Code" or "Anthropic" in your product, feature
or company name or logo.

So the shape of a compliant Hearthscale integration is fixed and known:

* Do **not** implement a Claude OAuth flow, do not read or copy
  `~/.claude/.credentials.json` or the macOS keychain item, do not proxy.
* Spawn the user's own unmodified `claude` binary (or the Agent SDK against it),
  isolate config with `CLAUDE_CONFIG_DIR` only, never with `HOME`.
* Tell the user to run `claude` and sign in there. Read the result through the
  init handshake, as T3 does.
* Accept the Commercial Terms of Service, and keep the naming plain text.

Note also: "Advertised usage limits for Pro and Max plans assume ordinary,
individual usage of Claude Code and the Agent SDK." A background scheduler that
hammers the subscription is outside "ordinary, individual usage".

**Billing timeline, which planners must not get wrong.** Anthropic announced
that from 15 June 2026 Agent SDK, `claude -p`, GitHub Actions and third-party
app usage would move to a separate monthly "Agent SDK credit" ($20 Pro / $100
Max 5x / $200 Max 20x, charged at API rates once exhausted). **That change was
paused on 15 June 2026 and is not in effect.** Anthropic's help centre now
reads: "We're pausing the changes to Claude Agent SDK usage described below. For
now, nothing has changed: Claude Agent SDK, `claude -p`, and third-party app
usage still draw from your subscription's usage limits", and "When we have an
update, we'll share it before anything takes effect."
(`https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan`,
`https://zed.dev/blog/anthropic-subscription-changes`.) Treat the economics of
"Claude on subscription" as provisional.

Earlier enforcement is real history: server-side checks began rejecting
subscription OAuth tokens used outside Claude Code around 9 January 2026, and
the OpenClaw harness was cut off in February 2026 before being reinstated with
conditions. Any design that stores an Anthropic OAuth token is a design that has
already been broken once.

## 11. How the neighbours do it

* **Zed** treats every agent as an external ACP process. Agents are installed
  from an ACP registry or configured by hand as `agent_servers` entries with
  `command`, `args`, `env`. "Each external agent manages its own credentials
  independently"; Zed states that "Zed LLM provider API keys saved in the local
  keychain are not automatically the same as an External Agent's credentials".
  Sign-in happens *inside the agent thread* with `/login`. When Anthropic
  announced the credit split, Zed's own advice was to run Anthropic's official
  CLI in a terminal inside Zed, or to switch agent.
  (`https://zed.dev/docs/ai/external-agents`)
* **OpenCode** does not maintain a model directory. It uses the AI SDK plus
  **models.dev** for 75+ providers. Subscription sign-in is `/connect`, which
  opens a browser: "Anthropic > Claude Pro/Max" and "OpenAI > ChatGPT Plus/Pro".
  The Anthropic path is a built-in plugin (`opencode-anthropic-auth`), and there
  is a visible ecosystem of community plugins that reuse existing Claude Code
  credentials - which is exactly the pattern Anthropic's terms forbid.
  (`https://opencode.ai/docs/providers/`)
* **Cline** ships a "Claude Code" provider: you pick it in
  Settings > API Configuration and give the path to the CLI (just `claude`
  works). Cline shells out to the CLI, so the subscription covers the usage and
  Cline never sees a token. Same shape as T3.

The pattern across all three: **spawn the vendor's binary, let the vendor own
the credential**. Nobody who wants to stay compliant implements the OAuth flow.

## 12. Detecting local Ollama and LM Studio

Nothing in T3 does this, so this is from the vendors' own docs.

**Ollama** - default `http://127.0.0.1:11434`, overridable with `OLLAMA_HOST`.
No auth by default.

* Cheapest liveness probe: `GET /api/version` -> `{"version":"0.5.1"}`.
* `GET /api/tags` lists installed models:

```json
{ "models": [ {
    "name": "llama3.2:latest", "model": "llama3.2:latest",
    "modified_at": "2025-05-04T17:37:44.706015396-07:00",
    "size": 2019393189, "digest": "a80c4f17acd5...",
    "details": { "parent_model": "", "format": "gguf", "family": "llama",
                 "families": ["llama"], "parameter_size": "3.2B",
                 "quantization_level": "Q4_K_M" } } ] }
```

* `GET /api/ps` lists models resident in memory, adding `expires_at` and
  `size_vram` - the field you want to show "loaded" in a picker.
* `POST /api/show {model}` returns `capabilities`, a string array such as
  `["completion","vision"]`; `"tools"` and `"thinking"` also appear. This is the
  only way to know whether a local model can tool-call. It is one request per
  model, so cache it by digest.
* `GET /v1/models` is the OpenAI-compatible shim, and returns far less.

**LM Studio** - default `http://127.0.0.1:1234`. The server must be started
(`lms server start`, or headless mode). Newer builds support an API token, so
send `Authorization: Bearer $LM_API_TOKEN` when configured.

* Legacy but widely present, LM Studio 0.3.6+: `GET /api/v0/models`

```json
{ "object": "list", "data": [
  { "id": "meta-llama-3.1-8b-instruct", "object": "model", "type": "llm",
    "publisher": "lmstudio-community", "arch": "llama",
    "compatibility_type": "gguf", "quantization": "Q4_K_M",
    "state": "not-loaded", "max_context_length": 131072 } ] }
```

  `type` is `llm | vlm | embeddings`; `state` is `loaded | not-loaded`.
  `GET /api/v0/models/{id}` returns the single record.
* Current, LM Studio 0.4.0+: `GET /api/v1/models`, which is much richer and maps
  directly onto a capability-aware picker:

```json
{ "models": [ {
  "type": "llm", "publisher": "google", "key": "google/gemma-4-26b-a4b",
  "display_name": "Gemma 4 26B A4B", "architecture": "gemma4",
  "quantization": { "name": "Q4_K_M", "bits_per_weight": 4 },
  "size_bytes": 17990911801, "params_string": "26B-A4B",
  "loaded_instances": [ { "id": "google/gemma-4-26b-a4b",
      "config": { "context_length": 4096, "eval_batch_size": 512,
                  "parallel": 4, "flash_attention": true,
                  "num_experts": 8, "offload_kv_cache_to_gpu": true } } ],
  "max_context_length": 262144, "format": "gguf",
  "capabilities": { "vision": true, "trained_for_tool_use": true,
                    "reasoning": { "allowed_options": ["off","on"], "default": "on" } },
  "variants": ["google/gemma-4-26b-a4b@q4_k_m"],
  "selected_variant": "google/gemma-4-26b-a4b@q4_k_m" } ] }
```

  `capabilities.reasoning.allowed_options` is literally a
  `ProviderOptionDescriptor` of type `select`; `trained_for_tool_use` is the
  tool-calling flag; `loaded_instances` is non-empty exactly when the model is
  resident. `POST /api/v1/models/load` and `/unload` let a host warm a model
  before the first turn. LM Studio 0.4.1 also added an Anthropic-compatible
  `POST /v1/messages`.
* OpenAI-compatible `GET /v1/models` also exists, and is the lowest common
  denominator.

Discovery strategy that all three tools converge on: **no port scanning.** Probe
the two well-known ports with a short timeout (250 to 500 ms) at settings-open
and at app start, let the user override the base URL, and treat a connection
refusal as "not installed" rather than an error. OpenCode's docs describe manual
`baseURL` configuration as the primary path
(`http://localhost:11434/v1`, `http://127.0.0.1:1234/v1`,
`http://127.0.0.1:8080/v1` for llama.cpp), with Ollama able to write its own
OpenCode config.

---

## Recommendation for Hearthscale

* **Copy T3's posture, not its plumbing: spawn the vendor CLI, never own the
  credential.** For Codex, spawn `codex app-server` with a per-instance
  `CODEX_HOME`, call `initialize` / `initialized` / `account/read`, and when
  `requiresOpenaiAuth` is true tell the user to run `codex login`. For Claude,
  spawn the unmodified `claude` binary with `CLAUDE_CONFIG_DIR` (never `HOME`)
  and read the init handshake with a never-yielding prompt. This is the only
  shape Anthropic's published terms permit, and it is the lowest-risk reading of
  OpenAI's. It is also the least code.
* **Generate the Codex client from OpenAI's published JSON Schema rather than
  hand-writing types.** `codex-rs/app-server-protocol/schema/json` in the
  Apache-2.0 `openai/codex` repository, or `codex app-server
  generate-json-schema` from the installed binary, which pins the schema to the
  version actually on the machine. Vendor the generated file, refresh it on a
  release cadence.
* **Adopt the three-part model contract wholesale**: `ServerProviderModel`
  (`slug`, `name`, `subProvider?`, `isCustom`, `isDefault?`, `isLegacy?`), a
  `ModelCapabilities` that is nothing more than a list of select/boolean
  `optionDescriptors`, and a remote `model-manifest.json` that decides
  current-against-legacy. That trio is why T3 can add a model without a release,
  and it maps one-to-one onto Codex `supportedReasoningEfforts`, LM Studio
  `capabilities.reasoning.allowed_options`, and Ollama `capabilities`.
* **Group the picker by instance, not by vendor.** One icon rail per configured
  account, favourites pinned first, search that ignores the rail and spans
  everything, legacy models behind a collapsed section. Two ChatGPT accounts
  must be two rails.
* **For local models, probe 11434 and 1234 with a short timeout; never scan
  ports.** Prefer LM Studio `/api/v1/models` (falling back to `/api/v0/models`,
  then `/v1/models`) and Ollama `/api/tags` plus `/api/ps`, with `/api/show`
  cached by digest to learn tool-calling. Both are strictly local HTTP with no
  terms-of-service exposure, so they are the safe default surface to ship first.
* **Normalise every provider into one event vocabulary before it reaches the
  UI**, with the raw payload retained under a tagged `source`. Copy the split
  between canonical item types, canonical approval types, and a single
  `content.delta` discriminated by stream kind. It is what makes hearthd, Codex
  and Claude interchangeable behind one transcript.

## Open questions

* **Do we ship a Claude Code integration at all?** It requires agreeing to
  Anthropic's Commercial Terms of Service, forbids any use of "Claude Code" or
  "Anthropic" in the product name or logo, and Anthropic has already paused and
  un-paused a billing change that would have made subscription-backed agent use
  much more expensive. The alternative is Anthropic API keys only.
* **Do we accept OpenAI's silence as permission?** OpenAI has never published
  the sentence Anthropic published. Are we comfortable shipping a paid product
  whose headline feature ("use your ChatGPT Plus") rests on an unanswered
  question in a GitHub discussion, or do we want to ask OpenAI first?
* **Which is the default, subscription or API key?** Subscription is the better
  demo and the worse business surface (their limits, their enforcement, no
  contract). API key is boring, contractual, and works for background and
  scheduled work where "ordinary, individual usage" does not apply.
* **Do we require the vendor CLIs to be installed, or bundle them?** Bundling
  Claude Code is explicitly allowed under the Commercial Terms if unmodified,
  but it makes us responsible for its updates and its sandbox behaviour.
  Requiring the user to install it is simpler and keeps the "unmodified" promise
  self-evident.
* **How many accounts per provider do we support at launch?** Multi-instance
  (two ChatGPT accounts, personal and work) is a genuine differentiator, costs a
  `CODEX_HOME` per instance and an `instanceId` routing key everywhere, and
  cannot be retrofitted cheaply once threads persist a driver kind as their
  routing key.
* **Where does the model manifest live, and who edits it?** A raw
  githubusercontent file on the release branch is the cheapest option and leaks
  a repository URL into every client. A path on our own domain costs an endpoint
  and keeps the repository private.

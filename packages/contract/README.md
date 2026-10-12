# @hearthscale/contract — the shared contracts

The shapes every program implements against, and the rules both sides of a
shape must apply alike: the inference contract between `hearthd` (Rust) and
its requesters, the platform's session API between `hearthp` (Rust) and
every surface, the app manifest, what an app's backend reaches through its
`ctx`, the view bridge, the Marketplace's entries and the usage events.

## Generated: the platform's types

`src/platform.ts` holds every type of the platform half: the session log's
entries, the authority log, the event stream, the routes' bodies and
answers, the app manifest and its record, the models, the jobs, the
Marketplace's catalogue, what a backend sends and reads through `ctx`, and
what a window learns of a view it hosts. It is generated, not written:
the Rust types of the `contract` crate in `apps/platform/contract`
(`serde` and `schemars`) are the source, and

```
cd apps/platform/scripts && npm install && npm run contract
```

turns them into it. The crate's `emit` writes one JSON Schema document in
which every root type and every type it references is one named
definition (`target/contract/contract.schema.json`), and
json-schema-to-typescript compiles that document once, each definition one
exported type of the same name. Two Rust types of one name fail the emit,
and a TypeScript name that is not a definition's fails the compile. A Rust
type that mirrors a type of the inference half names it with `tsType`,
and the file imports that type from `control.ts`. The command formats the
file with the repository's own prettier and its configuration, so
`pnpm format` leaves it as it is. The same command writes
`apps/landing/public/app.schema.json`, the manifest's schema the site
publishes for an editor's completion: the schema the platform checks every
manifest against, with its `$id` and title; and
`apps/api/src/routes/market.components.json`, `MarketEntry` and every type
it references as the api's `/openapi.json` serves them, under
`components.schemas`.

`npm run contract:check` generates the files in memory and exits 1,
naming each committed file that differs. Run it after a change to a type
of the `contract` crate, and commit what `npm run contract` writes with
the change.

## Hand-written: what JSON Schema cannot carry

- **Control** (`src/control.ts`), **model settings**
  (`src/model-settings.ts`), **model tasks** (`src/model-tasks.ts`),
  **reports** (`src/reports.ts`) and the constants of `src/index.ts`: the
  inference half, mirrored by hand in `apps/inference` (see Rules). The
  first-party API for what the OpenAI shape cannot say: the handshake,
  health and engine state, the catalogue with each model's publisher
  identity, download progress, the error codes, the render jobs, the
  runtime spec, the installation plans, the saved model settings, the Hub
  task vocabulary and the performance reports.
- **Session** (`src/session.ts`): the values and words beside the
  platform's types: `PLATFORM_API`, the bound on a daemon's close, the
  names of the levels, the words of a load, a read and the bypass warning,
  and `isTreeEntry`.
- **Manifest** (`src/manifest.ts`): the manifest's rules in TypeScript, for
  the Marketplace's scan in `apps/api` and the store: the zod parser
  (`parseManifest`), the package problems a build reports
  (`packageProblems`), the consent facts a listing publishes
  (`consentFacts`, `declaredFacts`), the kind an `app.json` makes
  (`manifestKind`, `connectorServer`), `networkCovers`, `serverBuiltin`,
  `serverExportRefusal`, the core-tool names and the lists the parser and
  the store read.
- **Market** (`src/market.ts`): the assets a catalogue may list, the
  archive caps, the theme manifest's parser and the theme lint.
- **View** (`src/view.ts`): the view bridge a view and the desktop's host
  speak, beyond MCP Apps, under OpenAI's `openai/*` names where those exist
  and `hearthscale/*` for the rest: the display modes, the host context, the
  host slots, the web page of a tab and the methods gated by `uses`. The
  platform types it names, such as `OpenedFile`, `ResourceWriteResult`,
  `Session`, `Job`, `Room` and the terminal and repository shapes, come from
  `platform.ts`.
- **Schemas** (`src/schemas.ts`): the JSON Schema checks of tool inputs and
  outputs on Ajv: whether a schema compiles, which the package problems
  use, and what a value breaks in words.
- **File kinds** (`src/file-kinds.ts`): the kinds of file named by
  extension, one table for the client: the media type a file is served and
  uploaded under, and whether a copy may open in the system's own app. It
  is also the package's second entry, `@hearthscale/contract/file-kinds`.
- **Compaction** (`src/compaction.ts`): the model's view of a branch under
  compaction, which the transcript marks. It mirrors
  `apps/platform/harness/src/projection.rs` by hand, so a change to the
  rule or its constants changes both files in the same commit.
- **Telemetry** (`src/telemetry.ts`): the usage events, as zod schemas the
  api checks every event with: the desktop's and the Server's events, the
  api's own, the envelope of one event, the batch of
  `POST /api/telemetry` and its answer, and the numbers every sender
  shares (the queue cap, the send period and its backoff, the batch size,
  the sent events kept), and the Server's state that `/local/telemetry`
  answers. The desktop imports it as it is; the Server's events, the
  envelope, the batch, the answer, the numbers and the state are mirrored
  by hand in `apps/inference/hearthd`, as the reports are. A change to an
  event changes every side that sends it in the same commit.

These are values and functions, which a JSON Schema document cannot carry,
and the inference half, which `hearthd` owns.

## The manifest's rules live twice

The `Manifest` type and every part of it come from Rust. The rules that
check a manifest live in two places, for two runtimes: the Rust `apps`
crate checks every manifest the platform reads and every package
`hearthscale pack` builds, and `src/manifest.ts` checks every package the
Marketplace's scan reads, because the scan runs in `apps/api`, a
TypeScript service, and the desktop reads `manifestKind` and
`networkCovers`. The theme manifest's rules live the same way: in
`hearthscale pack` and in `src/market.ts`. Three things keep each pair
equal:

- `exactly<T>()` binds each zod schema to its generated type, so `tsc`
  fails when the parser accepts a field, a value or a shape the Rust type
  does not hold, or misses one it holds.
- The Rust crates word every problem as the TypeScript parser does, in its
  order (`apps/platform/apps/src/issues.rs`, `hearthp/src/cli/theme.rs`),
  and the integration tests `05-apps` and `16-cli` assert those words.
- A change to a rule changes both sides in the same commit.

One protocol, two transports: loopback HTTP on one machine, the identical
protocol over an iroh stream between paired devices. Requesters must not know
the difference.

## Apps: surfaces, settings, MCP servers

- An app's UI is its `surfaces`: a `view` (a package file or a `ui://`
  resource of one of its `mcp` servers), which may reserve slots for the
  chat the shell draws for the app's own agent, or a `web` page. Its
  `placements` say where it shows: `rail` (one surface per app), `tab`
  (the launcher), `inline` (a view under the result of each of the app's
  tools whose `view` names it) and `modal` (a view over its app's tile,
  which a view of the app opens). A tool's `view` names a view surface
  placed `inline`, the one form of a result's view; with `rail`, `tab`
  or `modal` beside `inline`, the view may also move into a tab or over
  the chat (`ViewSize` `fullscreen`).
  The manifest names no sidebar; an app draws its own inside its panel.
- `opens` makes a view the opener of file extensions. The view gets
  `FileInput` and reads, watches and writes the file through
  `resources/read`, `resources/subscribe` and `openai/resources/write`
  with an ETag; it never sees the path, which only the app's MCP server
  gets, as `_meta['openai/resource'].path`. A change of the file reaches
  the window that hosts a subscribed view as `view.resource.updated`.
- `settings` is a JSON Schema object with a `default` per setting, and
  optional groups. The platform stores the values (`GET` and
  `PATCH /apps/:id/settings`, event `settings.changed`) and gives them to
  views as the host context key `hearthscale/settings` and to the backend
  as `ctx.settings` (`settings.get` and the `settings.changed` event on the
  channel). A settings button is `POST /apps/:id/settings/tools/:tool`, a
  quick action `POST /apps/:id/quick-actions/:index`; both answer
  `AppCallResult`.
- `mentions.tool` answers the composer's `@` list (`MentionSearch` in,
  `MentionResult` out, `GET /mentions?q=`); a picked item rides the
  message as a `mention` part, which the model reads fenced with its app
  and its address. `mentions:<tool>` is a consent fact: once the person
  accepted it, the search they start by typing `@` runs at every level,
  and what its body asks for (hosts, commands, other tools) keeps its own
  rules.
- `POST /opens` (`FileOpenRequest`) answers the view surface whose `opens`
  names a file's extension and the `OpenedFile` it receives (`FileOpen`);
  `POST /opens/link` checks a `hearthscale://open` link (`LinkOpen`).
- A declared tool without `visibility` serves the app's agents and its
  views alike; the capability bus lists it to other apps only when
  `capabilities.tools` offers it. A tool with `visibility: ["app"]`
  serves the app's views and the host's calls for them (settings
  buttons, quick actions, mentions, a surface's `tool`); no agent sees
  it. A click inside a view that fills its tab
  runs such a tool its app declares inside its accepted consent fact
  (`toolFact`), at every level. A result's `meta` reaches the view only. A
  tool the host calls may carry an MCP name with a dot when the app has
  `mcp` servers.
- `store`, `events`, `models` and `jobs` in `uses` gate the backend's
  namespaces and the view extensions alike: without the entry, neither
  reaches them.
- An MCP server's form request (the standard `elicitation/create` or
  OpenAI's `openai/elicitation/create`) is an `elicitation` card:
  `facts.text` is the server's message, `facts.schema` the form, and the
  answer `{ allow: true, option: 'yes', content }` sends the values, which
  must fit the schema; `allow: false` declines, and a card nobody answers
  cancels. It grants nothing and shows at every level. A resource a field
  offers with `_meta["openai/preview"]` previews through
  `POST /asks/:id/previews` (`AskPreviewRequest`), which runs the server's
  tool as the person's act or reads its resource.
- An MCP tool's `_meta.ui.visibility` is the catalogue entry's
  `visibility`, with the same rule: a tool without `model` reaches no
  agent, and a tool without `app` reaches neither a view nor the host's
  calls for the app's screens.
- An MCP tool result whose tool names `_meta.ui.resourceUri` carries
  `view: { app: <app or connector id>, id: <the ui:// address> }`, and the
  result's `_meta` as `meta`. A view route's path carries a `ui://` id
  percent-encoded.
- `environment.network` covers the backend, the views and the web
  surfaces; `*` alone covers every host. Every host, every `permissions`
  entry and every remote `mcp` address is a consent fact.
- `manifestKind`: a surface placed in the `rail` or a `tab` makes an
  app, and surfaces placed only `inline` or `modal` do not; MCP servers
  and nothing else
  (beside the fields that name and list the package and its
  `environment`) make a connector; the rest is a headless app. A
  connector brings one server (`connectorServer`). The kind is the
  Marketplace listing's `kind`, which the installer checks against the
  package, and it decides the install: an app or a headless app goes to
  the apps, a connector to the connector supervisor. A theme keeps its
  own `manifest.json`. A headless app offers its tools and skills only to
  the apps it is attached to (every app with an agent, until the person
  detaches it); an app's offers reach every app.
- A bundled MCP server loads the Node built-ins of `SERVER_BUILTINS`
  alone, each by its bare name or with `node:`. `serverBuiltin` reads a
  specifier as the platform's runtime does (`apps/platform/jshost`,
  `servers/modules.rs`, whose list of Node's built-ins it mirrors) and
  answers the runtime's words for any other built-in, and
  `serverExportRefusal` the runtime's words for a name a module of it does
  not give; the scan shows both as `hearthscale pack` does.
- The rail shows an app by the one surface it places in the rail. The
  manifest (`api` 6) has no `contributes`: a backend's ask kinds are
  `asks`, and the file formats it reads for the read tool are `formats`.

## Views

A view speaks MCP Apps through `@modelcontextprotocol/ext-apps`, and the
wire names of OpenAI's MCP extensions wherever those name something, so a
view written for ChatGPT runs unchanged: `openai/modelContext`,
`openai/message`, `openai/title`, `openai/resource`,
`openai/resources/write`, `openai/files/open` and `openai/deepLink`. The
host adds context chips (`ui/update-model-context`, each block a removable
chip that rides the next message as a `context` part), `ui/message` with
`openai/message` (`target`, `send`), `sampling`, `ui/download-file`,
sandbox permissions and the CSP of `environment.network`, and the
`hearthscale/ui/*` methods: modal, widget state, the tab's name, file
picks and uploads.
`hearthscale/*` names only what OpenAI's extensions have no name for. The
`hearthscale/*` extensions (`VIEW_EXTENSIONS`; each method's entry in
`VIEW_EXTENSION_METHODS`) and `openai/files/open` answer only views whose
app names them in `uses`. A view acts as its app: it reads and changes its
app's own conversations, projects, store and terminals, and its terminal
lines go at the app's level. An act that sends the person's words,
deletes, or opens something on screen needs a click inside the view. A view is `inline`, a
`tab` or a `modal`; a tab and a modal are the MCP Apps `fullscreen`, and the
host offers no `pip`.

## Workspace

A window reports its tiles with `PUT /workspace` (`WorkspaceReport`) each
time they change; the platform frames each report as `workspace.changed`.
The harness tells the agent, in one fenced block with the source
`workspace` in the turn block, which apps are open in which tile of the
window that shows the conversation, which tab is in front in each, which
tile has focus, and which tab is the conversation itself, with the tools
those apps and the headless apps offer an agent that has `tool_call`. A
turn carries the block only when those apps or their tools changed since
the last block, and `turn.started` keeps it, so later requests send it
after the same message. The agent's `workspace_open` reaches that window
alone as `workspace.open`.

## Rules

- The contract is **versioned** (`CONTRACT_VERSION`) and changes **loudly**:
  a peer on another major is told so, never left to fail as if it had never
  connected. From the public launch on, required fields are never added to
  existing messages; before it, both sides change in the same commit and
  the major stays. A required field added to a hello message makes every
  device on the previous build report as never connected, recoverable only
  by reinstall.
- The Rust types in `apps/inference/hearthd/src/contract.rs` mirror the
  inference half of this package by hand: `control.ts` and the constants of
  `index.ts`. The model settings, the plans, the runtime spec, the render
  jobs, the Hub tasks, the reports and the Server's half of the usage
  events (`telemetry.ts`) are mirrored where the Server uses them, in
  `load.rs`, `model_settings.rs`, `music.rs`, `plans.rs`, `engines.rs`
  (`EngineSpec`), `render.rs`, `model_tasks.rs`, `reports.rs` and
  `telemetry.rs`. The platform speaks the same half from its own copy: the
  constants and the handshake in `apps/platform/models/src/hearthd.rs`, the
  render jobs in `models/src/jobs.rs`, and the catalogue's shapes in
  `apps/platform/contract/src/models.rs`. Change every side in the same
  commit.
- The values and words of the hand-written platform half have Rust copies
  where the platform uses them: `PLATFORM_API` in the `contract` crate, the
  bound on a daemon's close in `hearthp/src/boot.rs`, the load words and the
  bypass warning in the CLI, the compaction rule in
  `harness/src/projection.rs` and the media types in `toolkit/src/kinds.rs`.
  Change both in the same commit.
- `src/platform.ts` is never edited by hand: a platform type changes in the
  `contract` crate, and `npm run contract` writes the file again.
- `@hearthscale/contract/file-kinds` is the file-kinds module alone. The
  client imports its values from there and only types from the package
  root, so a bundle of the client, the window's preload among them, takes
  no validator with it. Types from the root are erased and cost nothing.

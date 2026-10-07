# @hearthscale/contract — the shared contracts

The shapes every program implements against, and the rules both sides of a
shape must apply alike: the inference contract between `hearthd` (Rust) and
its requesters, the session API's wire vocabulary between the platform and
every surface, the app manifest, the app channel, the view bridge and the
Marketplace's entries.

- **Control** (`src/control.ts`) — the first-party API for what the OpenAI
  shape cannot say: the handshake, health and engine state, the catalogue
  with each model's publisher identity, capability flags, Hub tasks, window
  and residency, download progress, the error codes, the render jobs, the
  runtime spec and the installation plans. The platform forwards catalogue
  identity into model cards without guessing publisher artwork from
  architecture or a display name.
- **Model settings** (`src/model-settings.ts`) — saved load, generation, prompt,
  image, audio and music defaults, their resolved values, and runtime option support.
  The Server editor and daemon use the same field names and validation bounds.
- **Model tasks** (`src/model-tasks.ts`) — the Hugging Face Hub task
  vocabulary, a label and a modality per task.
- **Session** (`src/session.ts`) — the session API's vocabulary:
  `PLATFORM_API`, the discovery file, principals and origins, the error
  codes, attachments and the `GET /hello` payload, the authority log's acts,
  the app record, the model cards and roles, the completion shapes, the
  session and its entries, the session events a surface posts. Node-free, so
  browser renderers import it directly.
- **Events** (`src/events.ts`) — the frames of the platform's one event
  stream.
- **Manifest** (`src/manifest.ts`) — the app contract: the manifest schema
  (`parseManifest`), the package problems a build reports, the consent facts
  a listing publishes, the core-tool names, the kind an `app.json` makes.
- **Workspace** (`src/workspace.ts`) — what a window reports with
  `PUT /workspace`, and the open an agent's `workspace_open` asks of it.
- **Channel** (`src/channel.ts`) — the app channel: the methods an app's host
  calls on the core, the methods the core calls on a host, and the events the
  core sends it.
- **View** (`src/view.ts`) — the view bridge: what a view and its host say
  beyond MCP Apps, under OpenAI's `openai/*` names where those exist and
  `hearthscale/*` for the rest, the display modes, and the host slots a
  view reserves for the shell's chat, composer, cards and live terminal.
- **Schemas** (`src/schemas.ts`) — the JSON Schema checks of tool inputs and
  outputs, on Ajv: whether a schema compiles, which the package problems
  use, and what a value breaks in words, which the platform answers a call
  with.
- **Market** (`src/market.ts`) — the Marketplace's entries, the archive caps
  and the theme lint.
- **File kinds** (`src/file-kinds.ts`) — the kinds of file named by
  extension, one table for the client and the daemon: the media type a file
  is served and uploaded under, and whether a copy may open in the system's
  own app. It is also the package's second entry,
  `@hearthscale/contract/file-kinds`.
- **Compaction** (`src/compaction.ts`) — the model's view of a branch under
  compaction, one rule for the daemon that builds it and the transcript
  that marks it.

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
  message as a `MentionPart`, which the model reads fenced with its app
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
  answers the runtime's words for any other built-in, which the scan and
  `pack` in both CLIs show.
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
chip that rides the next message as a `ContextPart`), `ui/message` with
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
tile has focus, and which tab is the conversation itself. The agent's
`workspace_open` reaches that window alone as `workspace.open`.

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
  `index.ts`. The model settings, the plans, the runtime spec and the render
  jobs are mirrored where the Server uses them, in `load.rs`,
  `model_settings.rs`, `music.rs`, `plans.rs`, `state.rs` and `render.rs`.
  Change both sides in the same commit.
- The `contract` crate of `apps/platform` holds the platform types its
  crates use: the session log's `Entry`, the authority log, grants,
  levels, the attachment, `/hello`, the discovery file, the error shape
  and assets. `npm run contract` in `apps/platform/scripts` turns them
  into TypeScript and prints every difference from the types here; run it
  after a change to either side.
- `@hearthscale/contract/file-kinds` is the file-kinds module alone. The
  client imports its values from there and only types from the package
  root, so a bundle of the client, the window's preload among them, takes
  no validator with it. Types from the root are erased and cost nothing.

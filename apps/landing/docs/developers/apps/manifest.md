---
title: Manifest reference
description: Declare your app's identity, environment, surfaces, agents, tools and requested access in app.json.
---

Every app needs `app.json` with `id`, `name`, `version`, `api` and `description`.
Other fields depend on the features used. Unknown fields are rejected.
`hearthscale dev` and `hearthscale pack` validate the manifest.

Add `"$schema": "https://hearthscale.com/app.schema.json"` for editor completion.
The `Manifest` type is available from `@hearthscale/app`.

## Identity fields {#identity}

| Field         | Required | Value                                                                                                                                             |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | yes      | Lowercase letters, digits and dashes, starting with a letter or digit; no underscore. Keep it unchanged. It must match the installed folder name. |
| `name`        | yes      | The name users see.                                                                                                                               |
| `version`     | yes      | Your version string, such as `1.2.0`. A release tag must match it exactly.                                                                        |
| `api`         | yes      | The app API major the app targets: `7`. A manifest for another major is refused.                                                                  |
| `hearthscale` | no       | The lowest Hearthscale version the app runs on, such as `0.4.0`. See [Require a newer Hearthscale](#hearthscale).                                 |
| `description` | yes      | One or two sentences about the app.                                                                                                               |
| `icon`        | listing  | `icon.svg`, `icon.png` or a file under `assets/`.                                                                                                 |
| `license`     | listing  | The licence the app is released under, such as `MIT`.                                                                                             |
| `categories`  | listing  | One to three [categories](/docs/developers/publish/packaging#app).                                                                                |
| `payment`     | listing  | `free`, `optional` or `paid`.                                                                                                                     |
| `author`      | no       | Your name or your organisation's.                                                                                                                 |

**Listing** fields are required only for Marketplace publication. An icon can
be one path or `{ "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }`.
Use a dark glyph for the light theme and a light glyph for the dark theme.

## Require a newer Hearthscale (`hearthscale`) {#hearthscale}

Set `hearthscale` when your app uses something a newer Hearthscale added,
such as a core tool, a surface command or a manifest field. Write the
version as three numbers:

```json
"api": 7,
"hearthscale": "0.4.0",
```

A Hearthscale older than that version refuses the app and names the
version it needs. Hearthscale 0.3 and earlier refuse the manifest, since they do not
know the field. The Marketplace gives each user the newest
release of your app that their Hearthscale runs, so users of an older
version keep your earlier release until they update. Hearthscale checks the
version for Marketplace installs and updates, app folders in the data root
and connectors added from a folder. A dev-link is not checked. See
[Require a newer Hearthscale](/docs/developers/publish#hearthscale).

## Package kinds {#the-packages-kind}

- A `rail` or `tab` surface makes an app visible in the workspace.
- `mcp` with only identity and environment fields makes a connector.
- Other packages are headless apps, including those with only inline or modal views.

## Environment (`environment`) {#environment}

Required for backends, packaged views, web surfaces and bundled MCP servers.
An app with only remote `ui://` views may declare one to name the hosts they
reach; any other app may not. Declaring `tools` requires a backend.

| Field      | Value                                                                                                                                                                 |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`     | Required. `process`: a separate environment on this device. The schema also accepts `vm`, which Hearthscale does not implement. Apps that declare it are unavailable. |
| `network`  | The hosts the app reaches: its backend, its views, its web pages and its bundled MCP servers. Absent, none.                                                           |
| `listen`   | The ports of this device the backend takes connections on, from 1024 to 65535, except 7283, 11434 and 1234. Needs `lifetime: service`. Absent, none.                  |
| `lifetime` | `service`: the backend keeps running with no view and no call. Absent, the backend stops after a minute idle.                                                         |

Network entries accept `host`, `host:port`, `*.host` (excluding the host itself),
or `*` alone. See [Environments](/docs/developers/apps/environment) and
[Take connections](/docs/developers/apps/environment#listen).

## Surfaces (`surfaces`) {#surfaces}

| Field          | Value                                                                                                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Required. Lowercase letters, digits and dashes, starting with a letter or digit. Must be unique in the app.                                                                                                                                                                                                         |
| `kind`         | Required. `view`: your document in a sandboxed frame. `web`: a web page with browser storage that only this app uses.                                                                                                                                                                                               |
| `title`        | Required. The surface's name in its tab and in the launcher. The title of the rail surface also names the rail button.                                                                                                                                                                                              |
| `icon`         | The icon in its tab and launcher row, in the same forms as `icon` above. Absent, the app icon.                                                                                                                                                                                                                      |
| `entry`        | Required. For a view: a module in the package, such as `views/inbox.js`, or a `ui://` address one of the app's MCP servers serves. For a web page: an `https:` address, or `http:` on this device, whose host `environment.network` covers.                                                                         |
| `placements`   | Required. Where it shows: `rail`, `tab`, `inline`, `modal`, `overlay` over other programs, which needs `desktop.overlay` in `uses`, or `popover` at the tray icon. A web page takes only `rail` and `tab`. At most one surface of an app takes the rail. See [Surfaces](/docs/developers/apps/surfaces#placements). |
| `tool`         | View only. The tool Hearthscale calls when the view opens, with `{}` or the file it opens. Its result is the view's first tool result. It must be a tool the app's views may call.                                                                                                                                  |
| `opens`        | View only. The file extensions it opens instead of the system's default app, such as `[".stl"]`, and `https:` and `http:` for a browser. Needs the `tab` placement.                                                                                                                                                 |
| `shows`        | View only. `file`, `change` or both: what the view shows at an address when the user opens a file a turn changed. Needs the `rail` or `tab` placement. See [Changed files](/docs/developers/apps/files#changed).                                                                                                    |
| `quickActions` | `[{ title, tool, args? }]`: items in the rail button's menu. Needs the `rail` placement, and a tool the app's views may call.                                                                                                                                                                                       |
| `storage`      | Web page only. `{ key: value }`: local storage the page finds set on the origin of `entry` each time it loads. See [Web pages](/docs/developers/views/web#storage).                                                                                                                                                 |

See [Surfaces](/docs/developers/apps/surfaces) for examples.

## Agents (`agent`, `agents`) {#agents}

| Field    | Value                                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------- |
| `agent`  | The app's default agent. Your views display its conversations in a `chat` slot.                                      |
| `agents` | Additional named agents, `{ "<name>": { … } }`, for helpers and for conversations another app starts. Needs `agent`. |

Named agent keys use lowercase letters, digits and dashes, starting with a
letter or digit. Each agent accepts:

| Field         | Value                                                                                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Required. The agent's name.                                                                                                                                                                                                     |
| `description` | What the agent is for, up to 300 characters. The default agent reads it to pick a named agent for a helper.                                                                                                                     |
| `model`       | Required. Model requirements: `kind` is required; `tools`, `vision`, `recommend`, `sampling` and `reasoning` are optional. See [Give your app an agent](/docs/developers/apps/agent).                                           |
| `prompt`      | Instruction files in the package, in load order, such as `["prompt/system.md"]`.                                                                                                                                                |
| `compaction`  | `{ focus }`: what a summary of a long conversation must preserve. `focus` is required and contains 1 to 2,000 characters.                                                                                                       |
| `skills`      | Folders of skills it reads, such as `["skills"]`.                                                                                                                                                                               |
| `tools`       | The tools it gets, by name: core tools and the tools your app declares. List every tool explicitly except `finish` and `memory`, which are added through `result` and `roots`.                                                  |
| `roots`       | The well-known folders it works in: `home`, `workspace`, `memory`. Naming `memory` also gives it the `memory` tool and a memory store. See [Roots](/docs/developers/apps/roots).                                                |
| `budget`      | `{ tokens?, rounds? }`: token and model-request limits shared by a turn and its helpers. Each limit must be a positive integer. The next message starts with the full budget. See [Budget](/docs/developers/apps/agent#budget). |
| `projects`    | `true` lets users file the default agent's conversations into projects. Only the default agent takes it.                                                                                                                        |
| `result`      | An object schema: the typed answer a conversation of this agent returns through `finish` when a helper's parent or an app started it. See [Result](/docs/developers/apps/agent#result).                                         |

## Models the app runs itself (`models`) {#models-the-app-runs-itself}

Declare models used outside agent conversations, for example:

```json
"models": { "image": { "required": true, "tasks": ["text-to-image"] } }
```

Each key is a kind word, such as `chat`, `image`, `video`, `music`, `speech`,
`transcription`, `separation`, `upscale`, `diarization`, `embedding`,
`rerank`, or any kind a runtime adds: a lowercase letter, then lowercase
letters, digits and dashes.
Each requires a `required` boolean and gets a settings row. Required models
appear on the enable card and listing. `tasks`, one or more Hugging Face
task words, such as `text-to-image`, names what the kind's model must do:
only a model whose card states every one of them suits the app. `input` names
the setting that holds the name of the microphone for a transcription model. `recommend` names
the tool that says which models you
[recommend](/docs/developers/apps/models#recommend). See
[Run models](/docs/developers/apps/models#declare-the-kinds-the-app-runs).

## Tools the backend implements (`tools`) {#tools}

Each declared tool needs a matching backend function and an `environment`.

| Field         | Value                                                                                                                                                                                                                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Required. 1 to 64 letters, digits, `_` or `-`. Unique in the app, and never a core tool's name.                                                                                                                                                                                                                              |
| `title`       | Required. The label in the transcript and on a card. A call keeps the title and the icon it ran with.                                                                                                                                                                                                                        |
| `description` | Required. What the model reads to decide when to call the tool.                                                                                                                                                                                                                                                              |
| `input`       | Required. The JSON Schema of its input. Hearthscale checks every call against it before the function runs.                                                                                                                                                                                                                   |
| `output`      | The object schema of its structured result. A tool that declares it returns one object that matches.                                                                                                                                                                                                                         |
| `mutating`    | Required. `true` if the tool changes anything.                                                                                                                                                                                                                                                                               |
| `outbound`    | Required. `true` if the tool sends data off this device.                                                                                                                                                                                                                                                                     |
| `timeoutMs`   | A positive integer in milliseconds. Limits how long a call may run, excluding time spent waiting for the user on a card. Defaults to 120,000 ms (120 seconds).                                                                                                                                                               |
| `view`        | The id of the view that renders its result: a view surface placed `inline`. See [Views under a result](/docs/developers/views/display#result).                                                                                                                                                                               |
| `icon`        | The tool's mark in the transcript: one of the [transcript icons](#chat-icons).                                                                                                                                                                                                                                               |
| `visibility`  | Who may call it. `["app"]`: only the app's views, so no agent sees it and no other app is offered it. `["model"]`: only agents. `["person"]`: only a call a person's press or key started, with no agent on its way. Absent, agents and the app's views. See [Tools for your views](/docs/developers/apps/tools#visibility). |

See [Build a tool](/docs/developers/apps/tools).

## MCP servers (`mcp`) {#mcp-servers}

| Entry             | Value                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{ entry, env? }` | A `.js`, `.cjs` or `.mjs` file in the package, run in the app's environment. `env` names the environment variables it reads, in upper case. Each one is a secret of the app.                                                                                                                                                                                                         |
| `{ url, oauth? }` | A remote server over Streamable HTTP: an `https:` address, or `http:` on this device. The enable card lists the address for the user to approve. `oauth` names the sign-in of a server that publishes no OAuth metadata: `clientId`, `endpoints` (`token`, with `authorization` or `device`) and `scopes`. See [Connect a remote server](/docs/developers/apps/mcp#a-remote-server). |

Tools, resources and `ui://` views belong to the app.
See [MCP servers](/docs/developers/apps/mcp).

## Tools, skills and events for other apps (`capabilities`) {#what-the-app-offers-other-apps}

| Field    | Value                                                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tools`  | Names from `tools`, or names the app's MCP servers give their tools. Other apps call them as `<id>_<name>`. A tool that only the app's views may call cannot be offered. An offered tool's `view` shows under its result in the caller's conversation. |
| `skills` | Folders of skills that other apps' agents may read.                                                                                                                                                                                                    |
| `events` | `{ name, description, data }`: the events the backend publishes with `ctx.events.publish`, `data` the JSON Schema of what each carries. Other apps hear them through an `event` trigger. Needs an `environment`.                                       |

See [Share tools](/docs/developers/apps/capabilities).

## Triggers (`triggers`) {#triggers}

The events that start the app's backend, each with a `name` and a `kind`:
`hotkey`, `tray`, `time`, `folder`, `device-in-use`, `program`, `device`,
`system`, `event` (another app's event) or `inbound`. Each is a line of the
enable card. See
[Triggers](/docs/developers/apps/triggers) for the fields of each kind.

## Platform APIs (`uses`) {#what-the-backend-and-the-views-call}

Undeclared namespaces are unavailable to backends and views.

| Value                   | Gives the backend                                                                                                                                                      | Gives the views                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `sessions`              | `ctx.sessions`: the app's conversations and the ones it started.                                                                                                       | `hearthscale/sessions/*`: conversations and projects. |
| `sessions.create`       | With `sessions`, allows creating conversations in other apps with an agent. Also provides `ctx.projects`.                                                              |                                                       |
| `store`                 | `ctx.store`, the app's JSON values.                                                                                                                                    | `hearthscale/store/*`, the same values.               |
| `events`                | `ctx.events`: events to the app's views, or into a conversation.                                                                                                       | `hearthscale/events/event` notifications.             |
| `roots`                 | `ctx.roots`: asks for folders and files, which `ctx.fs` then reaches.                                                                                                  | `hearthscale/roots/*`, `fs/*` and `vcs/*`.            |
| `db`                    | `ctx.db`: the app's SQLite database. See [Keep records in a database](/docs/developers/apps/storage#database).                                                         | `hearthscale/db/*`, the same database.                |
| `net.ask`               | `ctx.net.ask`: asks the user to let the backend reach a server they name. See [Reach a server the user names](/docs/developers/apps/environment#hosts-the-user-names). |                                                       |
| `models`                | `ctx.models`: completions, live transcription, the models the user can run, and models to find and install.                                                            | `hearthscale/models/*` and MCP sampling.              |
| `jobs`                  | `ctx.jobs`: jobs of every kind but chat, such as pictures, video, music, stems, speech, transcriptions and embeddings.                                                 | `hearthscale/jobs/*`.                                 |
| `peers`                 | `ctx.peers`: the app's rooms on other devices.                                                                                                                         | `hearthscale/peers/*`.                                |
| `index`                 | `ctx.index`: the app's documents in the device's file index, and search over them and the files of the places the app may read.                                        | `hearthscale/index/search`, the same search.          |
| `capture.microphone`    | `ctx.capture`: the microphone of the person's device.                                                                                                                  |                                                       |
| `capture.system-sound`  | `ctx.capture`: the sound the device plays.                                                                                                                             |                                                       |
| `capture.program-sound` | `ctx.capture`: the sound one program plays.                                                                                                                            |                                                       |
| `capture.screen`        | `ctx.capture`: pictures of a screen.                                                                                                                                   |                                                       |
| `capture.window`        | `ctx.capture`: pictures of one window of another program, and the list of windows.                                                                                     |                                                       |
| `capture.camera`        | `ctx.capture`: pictures of the camera.                                                                                                                                 |                                                       |
| `desktop.context`       | `ctx.desktop`: what other programs show.                                                                                                                               |                                                       |
| `desktop.around`        | `ctx.desktop.around`: the text around the cursor in the program in front.                                                                                              |                                                       |
| `desktop.actions`       | `ctx.desktop`: typing into other programs.                                                                                                                             |                                                       |
| `desktop.overlay`       | `ctx.overlay`: notes, and views placed in `overlay`, over other programs.                                                                                              |                                                       |
| `input.controller`      | `ctx.controllers`: the user's game controllers, also while other programs have the focus, and their rumble.                                                            |                                                       |
| `system.state`          | `ctx.system`: the idle time, the lock, the power, the network, the displays and the colour scheme of the user's device, and its media keys.                            |                                                       |
| `terminals`             |                                                                                                                                                                        | `hearthscale/terminals/*`: the user's shell.          |
| `files.open`            |                                                                                                                                                                        | `openai/files/open`.                                  |
| `surfaces.open`         | `ctx.surfaces.show` for another app's surface, and the files it hands that app.                                                                                        | `hearthscale/surfaces/open`.                          |
| `secrets`               | `ctx.secrets`, in the system keychain.                                                                                                                                 |                                                       |
| `notifications`         | `ctx.notify`, `ctx.notifications`.                                                                                                                                     |                                                       |
| `readers`               | `ctx.readers`: file formats for every app's `read` tool.                                                                                                               |                                                       |
| `exec`                  | `ctx.exec`: programs in the sandbox.                                                                                                                                   |                                                       |
| `catalogue`             | `ctx.capabilities`: the tools other apps offer.                                                                                                                        |                                                       |
| `surface`               | `ctx.surface`: commands to the app's web page.                                                                                                                         |                                                       |

Core agent tools, `ctx.assets`, `ctx.apps`, `ctx.settings`, `ctx.ask`,
`ctx.surfaces` for the app's own surfaces and basic view UI methods need no
entry. `ctx.events.publish` follows `capabilities.events`, and `ctx.skills`
an `agent`. `assets.import` from the `data` mount needs no entry, and from
a folder the user granted it needs `roots`; `ctx.net` follows
`environment.network` and `environment.listen`. See
[Permissions](/docs/developers/apps/permissions).

## Settings, the @ list and sample prompts {#settings-the-list-and-examples}

| Field      | Value                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings` | `{ schema, layout? }`: the settings Hearthscale stores for the app and shows on its settings page. See [Settings](/docs/developers/apps/settings).                                 |
| `mentions` | `{ tool }`: the tool that fills the composer's `@` list with the app's items. It must be a tool the app's views may call. See [Mentions](/docs/developers/apps/settings#mentions). |
| `examples` | Sample prompts, like OpenAI's `defaultPrompt`, which `hearthscale import` carries over. The app's Marketplace page shows them under **Try asking**.                                |

## Devices, questions, file formats and accounts {#devices-asks-and-formats}

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `permissions` | The devices the app's views and web pages may use: `camera`, `microphone`, `geolocation`, `clipboard-write`. See [Devices](/docs/developers/views/context#devices). A view's families of devices, each with its filters: `device.hid`, `device.usb`, `device.serial`, `device.bluetooth`, `device.midi`. See [Open devices from a view](/docs/developers/views/devices). |
| `asks`        | `[{ kind, title }]`: the kinds of question `ctx.ask` may put to the user. See [Asks at every level](/docs/developers/apps/permissions#asks-at-every-level).                                                                                                                                                                                                              |
| `formats`     | `[{ id, extensions }]`: file formats the backend reads to text through `ctx.readers`, for the `read` tool.                                                                                                                                                                                                                                                               |
| `accounts`    | `[{ provider, scopes?, purpose }]`: the kinds of the user's accounts the backend reads through `ctx.accounts`. See [Use the user's accounts](/docs/developers/apps/accounts).                                                                                                                                                                                            |
| `providers`   | Kinds of account the package adds, each with the package's id or an id that starts with it. See [Add a kind of account](/docs/developers/apps/accounts#providers).                                                                                                                                                                                                       |

Users can share a reader with other apps under **File readers** in settings.
Hearthscale handles PDF itself and ignores `.pdf` claims. It also reads Word,
Excel, OpenDocument spreadsheet and PowerPoint files, and shows PNG, JPEG, GIF
and WebP files to the model as pictures. A reader you register for one of
their extensions takes the place of the built-in reading.

## Recommended packages and introduction cards {#other-packages}

| Field        | Value                                                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `recommends` | Ids of listed packages the app works with. When the user installs the app from the Marketplace, they get a switch for each. |
| `onboarding` | Cards that introduce the app. See [Introduce the app](#onboarding).                                                         |

## Introduce the app (`onboarding`) {#onboarding}

Cards appear the first time the user opens the enabled app, and for a headless
app as soon as the user enables it. They show after
Hearthscale's own welcome, once the user finishes or closes it. **Done** saves
their version; increase it to show them again. Unfinished cards reappear the
next time the user opens the app after a restart. Users can reopen them with
**Show introduction** in the app's settings. To word the cards, see
[The introduction](/docs/developers/views/design#introduction).

| Field     | Value                                                                                    |
| --------- | ---------------------------------------------------------------------------------------- |
| `version` | Required. A positive integer. Increase it to show the cards again.                       |
| `cards`   | Required. One or more cards, in the order they show. Each card accepts the fields below. |

| Card field | Value                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`    | Required. The card's heading.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `text`     | A paragraph under the heading.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `image`    | A picture from your package: `icon.svg`, `icon.png` or a file under `assets/`. If the package does not hold the file, the build stops.                                                                                                                                                                                                                                                                                          |
| `rows`     | Rows with three required fields, `{ icon, title, text }`, where `icon` is one of the [transcript icons](#chat-icons).                                                                                                                                                                                                                                                                                                           |
| `download` | A model the user can download from the card: a Hugging Face file, or the best model of a kind. As [every model installed for your app](/docs/developers/apps/models#effective), it becomes the app's model of its kind once ready, if `models` or your agent names that kind and the app has none. A best model that this device already holds becomes the app's model in the same way when the user finishes the introduction. |

A Hugging Face file takes the
fields [`ctx.models.install`](/docs/developers/apps/models#install) takes for
one, without `server`. It installs on this device's Server for your app when
the user clicks **Download** on the card, with no other card, and the card
shows its progress. If the Server cannot install the file, the card shows the
Server's reason.

```json title="app.json"
"download": { "kind": "image", "repo": "<owner>/<name>", "file": "<file>.gguf" }
```

To offer the model recommended for the user's device, name the kind alone. If your manifest
names a [`recommend`](/docs/developers/apps/models#recommend) tool for the kind, the
card shows the first model the tool returns. Otherwise the card shows the first
[recommended model](/docs/developers/apps/models#recommended), and where there is
none, the first result of a search. The model is found when the card opens.

```json title="app.json"
"download": { "best": "transcription" }
```

## Transcript icons {#chat-icons}

Tool and onboarding-row icons accept: `agent`, `alert`, `back`, `brain`,
`camera`, `check`, `chevron-down`, `click`, `clock`, `code`, `compact`,
`connector`, `eye`, `globe`, `hammer`, `image`, `keyboard`, `lightbulb`, `music`,
`pen`, `question`, `scroll`, `search`, `speech`, `terminal`, `transcript`,
`view`, `x`. Tools without an icon use the app icon.

---
title: Manifest reference
description: Declare your app's identity, environment, surfaces, agents, tools and requested access in app.json.
---

Every app package has an `app.json` manifest at its root. The manifest tells Hearthscale what to show and what the app asks to do, before any of its code runs. `hearthscale dev` and `hearthscale pack` check it and stop with a list of the problems they find.

The five required fields are `id`, `name`, `version`, `api` and `description`. Other fields are optional at the top level; some become required when your app uses a feature, as described below. Omit features your app doesn't use. An unknown field is refused, as in `Unrecognized key: "colour"`.

```json
{ "$schema": "https://hearthscale.com/app.schema.json" }
```

Set `$schema` to enable completion in your editor. For TypeScript, install `@hearthscale/app` and import its `Manifest` type:

```sh
npm install --save-dev @hearthscale/app
```

The schema and the type are both generated from the types Hearthscale checks every manifest against.

## Identity fields {#identity}

| Field         | Required | Value                                                                                                                                             |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | yes      | Lowercase letters, digits and dashes, starting with a letter or digit; no underscore. Keep it unchanged. It must match the installed folder name. |
| `name`        | yes      | The name users see.                                                                                                                               |
| `version`     | yes      | Your version string, such as `1.2.0`. A release tag must match it exactly.                                                                        |
| `api`         | yes      | The app API major the app targets: `6`. A manifest for another major is refused.                                                                  |
| `description` | yes      | One or two sentences about the app.                                                                                                               |
| `icon`        | listing  | `icon.svg`, `icon.png` or a file under `assets/`.                                                                                                 |
| `license`     | listing  | The licence the app is released under, such as `MIT`.                                                                                             |
| `categories`  | listing  | One to three [categories](/docs/developers/publish/packaging#app).                                                                                |
| `payment`     | listing  | `free`, `optional` or `paid`.                                                                                                                     |
| `author`      | no       | Your name or your organisation's.                                                                                                                 |

Fields marked **listing** are optional for a local app and required for a [Marketplace listing](/docs/developers/publish).

```json
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

Give one icon file for both colour schemes, or one file per scheme. The `light` file shows on the light scheme, so put a dark glyph in `light` and a white one in `dark`. See [the rail icon](/docs/developers/views/kit#the-rail-icon) for how to draw it.

## Package kinds {#the-packages-kind}

Hearthscale determines the package kind from its manifest:

- With a surface placed in the `rail` or a `tab`, it is an **app**. A surface placed in the `rail` gives it a rail button.
- With `mcp` and no other fields beside the identity fields and `environment`, it is a **connector**, which brings one MCP server. See [Build a connector](/docs/developers/extensions/connectors).
- Anything else is a **headless app**. Its tools, skills and agents serve the apps it is attached to. Views placed only `inline` or in a `modal` keep it headless. See [Build a headless app](/docs/developers/extensions/headless).

## Environment (`environment`) {#environment}

`environment` declares where the app's code runs.

- A package with a backend, a view in the package, a web surface or a bundled MCP server needs one.
- A package with none of these must not have one.
- A package with `tools` needs one for the backend that implements them.

| Field      | Value                                                                                                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`     | Required. `process`: a separate environment on this computer. The schema also accepts `vm`, which Hearthscale does not implement. Apps that declare it are unavailable. |
| `network`  | The hosts the app reaches: its backend, its views, its web pages and its bundled MCP servers. Absent, none.                                                             |
| `lifetime` | `service`: the backend keeps running with no view and no call. Absent, the backend stops after a minute idle.                                                           |

A `network` entry takes one of these forms:

- `api.example.com`: that host, on any port.
- `example.com:8443`: that host, on that port only.
- `*.example.com`: the hosts under `example.com`, but not `example.com` itself.
- `*`, alone in the list: every host.

See [Environments](/docs/developers/apps/environment) and [the network of a view](/docs/developers/views/context).

## Surfaces (`surfaces`) {#surfaces}

`surfaces` declares what the app shows: in the rail, in tabs, under tool results and in modals.

```json
"surfaces": [
  { "id": "inbox", "kind": "view", "title": "Inbox", "entry": "views/inbox.js", "placements": ["rail", "tab"] },
  { "id": "site", "kind": "web", "title": "Site", "entry": "https://example.com/", "placements": ["tab"] }
]
```

| Field          | Value                                                                                                                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Required. Lowercase letters, digits and dashes, starting with a letter or digit. Must be unique in the app.                                                                                                                                   |
| `kind`         | Required. `view`: your document in a sandboxed frame. `web`: a web page with browser storage that only this app uses.                                                                                                                         |
| `title`        | Required. The surface's name in its tab and in the launcher. The title of the rail surface also names the rail button.                                                                                                                        |
| `icon`         | The icon in its tab and launcher row, in the same forms as `icon` above. Absent, the app icon.                                                                                                                                                |
| `entry`        | Required. For a view: a module in the package, such as `views/inbox.js`, or a `ui://` address one of the app's MCP servers serves. For a web page: an `https:` address, or `http:` on this computer, whose host `environment.network` covers. |
| `placements`   | Required. Where it shows: `rail`, `tab`, `inline`, `modal`. A web page takes only `rail` and `tab`. At most one surface of an app takes the rail.                                                                                             |
| `tool`         | View only. The tool Hearthscale calls when the view opens, with `{}` or the file it opens. Its result is the view's first tool result. It must be a tool the app's views may call.                                                            |
| `opens`        | View only. The file extensions it opens instead of the system's default app, such as `[".stl"]`, and `https:` and `http:` for a browser. Needs the `tab` placement.                                                                           |
| `shows`        | View only. `file`, `change` or both: what the view shows at an address when the user opens a file a turn changed. Needs the `rail` or `tab` placement. See [Changed files](/docs/developers/apps/files#changed).                              |
| `quickActions` | `[{ title, tool, args? }]`: items in the rail button's menu. Needs the `rail` placement, and a tool the app's views may call.                                                                                                                 |
| `storage`      | Web page only. `{ key: value }`: local storage the page finds set on the origin of `entry` each time it loads. See [Web pages](/docs/developers/views/web#storage).                                                                           |

See [Surfaces](/docs/developers/apps/surfaces).

## Agents (`agent`, `agents`) {#agents}

| Field    | Value                                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------- |
| `agent`  | The app's default agent. Your views display its conversations in a `chat` slot.                                      |
| `agents` | Additional named agents, `{ "<name>": { … } }`, for helpers and for conversations another app starts. Needs `agent`. |

A key of `agents` is lowercase letters, digits and dashes, and starts with a letter or a digit, such as `researcher` or `code-review`. A helper call or another app selects the agent by this key.

Each agent block takes these fields:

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

```json
"models": { "image": { "required": true } }
```

`models` declares the kinds of model the app uses outside its agent's conversations:

- `chat` for the completions its backend and its views ask for
- `image`, `music`, `speech`, `transcription` or `embedding` for jobs

`required: true` says the app does not work without a model of that kind. The enable card and the Marketplace then say it needs one. Each model entry must include the boolean `required`. Each declared kind gets a row on the app's settings page. See [Run models](/docs/developers/apps/models).

## Tools the backend implements (`tools`) {#tools}

`tools` declares every tool the backend implements. The manifest defines the schema and effects; the backend exports the function.

| Field         | Value                                                                                                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Required. 1 to 64 letters, digits, `_` or `-`. Unique in the app, and never a core tool's name.                                                                                                                   |
| `title`       | Required. The label in the transcript and on a card. A call keeps the title and the icon it ran with.                                                                                                             |
| `description` | Required. What the model reads to decide when to call the tool.                                                                                                                                                   |
| `input`       | Required. The JSON Schema of its input. Hearthscale checks every call against it before the function runs.                                                                                                        |
| `output`      | The object schema of its structured result. A tool that declares it returns one object that matches.                                                                                                              |
| `mutating`    | Required. `true` if the tool changes anything.                                                                                                                                                                    |
| `outbound`    | Required. `true` if the tool sends data off this computer.                                                                                                                                                        |
| `timeoutMs`   | A positive integer in milliseconds. Limits how long a call may run, excluding time spent waiting for the user on a card. Defaults to 120,000 ms (120 seconds).                                                    |
| `view`        | The id of the view that renders its result: a view surface placed `inline`. See [Views under a result](/docs/developers/views/display#result).                                                                    |
| `icon`        | The tool's mark in the transcript: one of the [transcript icons](#chat-icons).                                                                                                                                    |
| `visibility`  | Who may call it. `["app"]`: only the app's views, so no agent sees it and no other app is offered it. `["model"]`: only agents. Absent, both. See [Tools for your views](/docs/developers/apps/tools#visibility). |

A package with `tools` needs a `backend.js` and an `environment`. See [Build a tool](/docs/developers/apps/tools).

## MCP servers (`mcp`) {#mcp-servers}

```json
"mcp": [{ "entry": "dist/server.mjs", "env": ["API_KEY"] }, { "url": "https://mcp.example.com/mcp" }]
```

`mcp` lists the MCP servers the app brings. Their tools, `ui://` views and resources belong to the app.

| Entry             | Value                                                                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ entry, env? }` | A `.js`, `.cjs` or `.mjs` file in the package, run in the app's environment. `env` names the environment variables it reads, in upper case. Each one is a secret of the app. |
| `{ url }`         | A remote server over Streamable HTTP: an `https:` address, or `http:` on this computer. The enable card lists the address for the user to approve.                           |

See [MCP servers](/docs/developers/apps/mcp).

## Tools and skills for other apps (`capabilities`) {#what-the-app-offers-other-apps}

`capabilities` names the tools and skills your app shares with other apps' agents. See [Share tools with other apps](/docs/developers/apps/capabilities).

| Field    | Value                                                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tools`  | Names from `tools`, or names the app's MCP servers give their tools. Other apps call them as `<id>_<name>`. A tool that only the app's views may call cannot be offered. An offered tool's `view` shows under its result in the caller's conversation. |
| `skills` | Folders of skills that other apps' agents may read.                                                                                                                                                                                                    |

## Platform APIs (`uses`) {#what-the-backend-and-the-views-call}

`uses` lists the platform namespaces your app needs. A namespace you omit is unavailable through the backend's `ctx` and the view bridge.

| Value             | Gives the backend                                                                                         | Gives the views                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `sessions`        | `ctx.sessions`: the app's conversations and the ones it started.                                          | `hearthscale/sessions/*`: conversations and projects. |
| `sessions.create` | With `sessions`, allows creating conversations in other apps with an agent. Also provides `ctx.projects`. |                                                       |
| `store`           | `ctx.store`, the app's JSON values.                                                                       | `hearthscale/store/*`, the same values.               |
| `events`          | `ctx.events`: events to the app's views, or into a conversation.                                          | `hearthscale/events/event` notifications.             |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders.                                                            | `hearthscale/roots/*`, `fs/*` and `vcs/*`.            |
| `models`          | `ctx.models`: completions and which model runs each kind.                                                 | `hearthscale/models/*` and MCP sampling.              |
| `jobs`            | `ctx.jobs`: picture, music, speech, transcription and embedding jobs.                                     | `hearthscale/jobs/*`.                                 |
| `peers`           | `ctx.peers`: the app's rooms on other computers.                                                          | `hearthscale/peers/*`.                                |
| `terminals`       |                                                                                                           | `hearthscale/terminals/*`: the user's shell.          |
| `files.open`      |                                                                                                           | `openai/files/open`.                                  |
| `surfaces.open`   |                                                                                                           | `hearthscale/surfaces/open`.                          |
| `secrets`         | `ctx.secrets`, in the system keychain.                                                                    |                                                       |
| `oauth`           | `ctx.oauth`: sign-ins to the app's services.                                                              |                                                       |
| `notifications`   | `ctx.notify`.                                                                                             |                                                       |
| `readers`         | `ctx.readers`: file formats for every app's `read` tool.                                                  |                                                       |
| `exec`            | `ctx.exec`: programs in the sandbox.                                                                      |                                                       |
| `catalogue`       | `ctx.capabilities`: the tools other apps offer.                                                           |                                                       |
| `surface`         | `ctx.surface`: commands to the app's web page.                                                            |                                                       |

An agent's core tools need no entry. Neither do `ctx.assets`, `ctx.apps`, `ctx.settings` or `ctx.ask`, except that `ctx.assets.import` needs `roots`. View UI methods for slots, tab titles, modals, widget state and embedded web pages need no entry. `ctx.net` comes with `environment.network`, not with `uses`. See [Permissions](/docs/developers/apps/permissions#declare-namespaces).

## Settings, the @ list and sample prompts {#settings-the-list-and-examples}

| Field      | Value                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings` | `{ schema, layout? }`: the settings Hearthscale stores for the app and shows on its settings page. See [Settings](/docs/developers/apps/settings).                                 |
| `mentions` | `{ tool }`: the tool that fills the composer's `@` list with the app's items. It must be a tool the app's views may call. See [Mentions](/docs/developers/apps/settings#mentions). |
| `examples` | Sample prompts, like OpenAI's `defaultPrompt`, which `hearthscale import` carries over. The app's Marketplace page shows them under **Try asking**.                                |

## Devices, questions and file formats {#devices-asks-and-formats}

| Field         | Value                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `permissions` | The devices the app's views and web pages may use: `camera`, `microphone`, `geolocation`, `clipboard-write`. See [Devices](/docs/developers/views/context#devices). |
| `asks`        | `[{ kind, title }]`: the kinds of question `ctx.ask` may put to the user. See [Asks at every level](/docs/developers/apps/permissions#asks-at-every-level).         |
| `formats`     | `[{ id, extensions }]`: file formats the backend reads to text through `ctx.readers`, for the `read` tool.                                                          |

Another app's agent uses a format once the user switches it on for every app, under **File readers** on the app's settings page. Hearthscale reads `.pdf` itself and ignores a claim on it.

## Recommended packages and introduction cards {#other-packages}

| Field        | Value                                                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `recommends` | Ids of listed packages the app works with. When the user installs the app from the Marketplace, they get a switch for each. |
| `onboarding` | Cards that introduce the app. See [Introduce the app](#onboarding).                                                         |

## Introduce the app (`onboarding`) {#onboarding}

`onboarding` declares a short set of cards that Hearthscale shows after the user enables your app.

```json
"onboarding": {
  "version": 1,
  "cards": [
    {
      "title": "Plan your week",
      "text": "Tell Planner what you have to do, and it fits the work around your meetings.",
      "image": "assets/intro-week.png"
    },
    {
      "title": "Before you start",
      "rows": [
        { "icon": "clock", "title": "Your calendar", "text": "Planner reads the events you share." },
        { "icon": "brain", "title": "A chat model", "text": "Planner thinks on this computer." }
      ],
      "download": "hearthscale/qwen3-4b"
    }
  ]
}
```

- When the user clicks **Done** on the last card, Hearthscale records the onboarding version. Increase `version` to show the cards again, for example to introduce a feature in a later release.
- If the user closes the cards before finishing, they appear again the next time Hearthscale starts.
- **Show introduction** on the app's settings page opens the cards at any time.

| Field     | Value                                                                                    |
| --------- | ---------------------------------------------------------------------------------------- |
| `version` | Required. A positive integer. Increase it to show the cards again.                       |
| `cards`   | Required. One or more cards, in the order they show. Each card accepts the fields below. |

| Card field | Value                                                                                                                                                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`    | Required. The card's heading.                                                                                                                                                                                                     |
| `text`     | A paragraph under the heading.                                                                                                                                                                                                    |
| `image`    | A picture from your package: `icon.svg`, `icon.png` or a file under `assets/`. If the package does not hold the file, the build stops.                                                                                            |
| `rows`     | Rows with three required fields, `{ icon, title, text }`, where `icon` is one of the [transcript icons](#chat-icons).                                                                                                             |
| `download` | A model the user can download from the card, by the id this computer's Server lists it under, such as `hearthscale/qwen3-4b`. If the Server does not offer it, the card shows "This computer's engine does not offer this model." |

## Transcript icons {#chat-icons}

A tool's `icon` and an onboarding row's `icon` take one of these names: `agent`, `alert`, `back`, `brain`, `camera`, `check`, `chevron-down`, `click`, `clock`, `code`, `compact`, `connector`, `eye`, `globe`, `hammer`, `image`, `keyboard`, `lightbulb`, `music`, `pen`, `question`, `scroll`, `search`, `speech`, `terminal`, `transcript`, `view`, `x`. A tool with no `icon` shows the app icon.

---
title: The app manifest
description: Every field of app.json, and what each one declares.
---

Every package holds `app.json` at its root. The manifest tells Hearthscale what to show and what the app asks to do before any of its code runs. `hearthscale dev` and `hearthscale pack` check it and stop with a list of the problems they find. Every field beyond the five required ones is absent by default, and absence means none; an unknown field is refused.

For completion in your editor, point `$schema` at `https://hearthscale.com/app.schema.json`. The TypeScript type is `Manifest` in `@hearthscale/app`, which you install with `npm install --save-dev @hearthscale/app`, and both it and the schema are generated from the types the platform checks every manifest against.

## Identity

| Field         | Required | Value                                                                                       |
| ------------- | -------- | ------------------------------------------------------------------------------------------- |
| `id`          | yes      | Lowercase letters, digits and dashes, no underscore. Never changes; equals the folder name. |
| `name`        | yes      | The name people see.                                                                        |
| `version`     | yes      | Your version string, such as `1.2.0`. A release tag must match it exactly.                  |
| `api`         | yes      | The app API major the app targets: `6`. A manifest for another major is refused.            |
| `description` | yes      | One or two sentences about the app.                                                         |
| `icon`        | listing  | `icon.svg`, `icon.png` or a file under `assets/`.                                           |
| `license`     | listing  | The licence the app is released under, such as `MIT`.                                       |
| `categories`  | listing  | One to three [categories](/docs/developers/publish/packaging#app).                          |
| `payment`     | listing  | `free`, `optional` or `paid`.                                                               |
| `author`      | no       | Your name or your organisation's.                                                           |

Fields marked **listing** are optional for a local app and required for a [Marketplace listing](/docs/developers/publish).

Give one icon file and it is shown in both colour schemes, or one file per scheme. The **light** file is shown on the light scheme, so a dark glyph goes in `light` and a white one in `dark`. See [the rail icon](/docs/developers/views/kit#the-rail-icon) for how to draw it.

```json
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

## The package's kind

The fields a manifest holds decide what the package is:

- With a surface placed in the `rail` or a `tab`, it is an **app**. A surface placed in the `rail` gives it a rail button.
- With `mcp` and nothing else beside the fields of identity and `environment`, it is a **connector**, which brings one MCP server. See [Build a connector](/docs/developers/extensions/connectors).
- Anything else is a **headless app**: its tools, skills and agents serve the apps it is attached to. Views it places only `inline` or in a `modal` keep it headless. See [Build a headless app](/docs/developers/extensions/headless).

## Environment

`environment` declares where the app's code runs. A package with a backend, a view in the package, a web surface or a bundled MCP server needs one; a package with none of them must not have one, and a package with `tools` needs one for the backend that implements them.

| Field      | Value                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`     | `process`: an environment of its own on this computer. The schema also takes `vm`, which Hearthscale does not run: an app that names it is unavailable.                                                                                                                                         |
| `network`  | The hosts the app reaches: its backend, its views, its web pages and its bundled MCP servers. `api.example.com` on any port, `*.example.com` for the hosts under `example.com` but not `example.com` itself, `example.com:8443` for that port alone, or `*` alone for every host. Absent, none. |
| `lifetime` | `service`: the backend keeps running with no view and no call. Absent, it stops after a minute idle.                                                                                                                                                                                            |

See [Environments](/docs/developers/apps/environment) and [the network of a view](/docs/developers/views/context).

## Surfaces

`surfaces` declares what the app shows: in the rail, in tabs, under tool results and in modals.

```json
"surfaces": [
  { "id": "inbox", "kind": "view", "title": "Inbox", "entry": "views/inbox.js", "placements": ["rail", "tab"] },
  { "id": "site", "kind": "web", "title": "Site", "entry": "https://example.com/", "placements": ["tab"] }
]
```

| Field          | Value                                                                                                                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Lowercase letters, digits and dashes; unique in the app.                                                                                                                                                                            |
| `kind`         | `view`: a document of yours in a sandboxed frame. `web`: a web page on the app's own browser storage.                                                                                                                               |
| `title`        | The surface's name in its tab and in the launcher. The rail surface's title also names the app's rail button.                                                                                                                       |
| `icon`         | The mark of its tab and launcher row, as `icon` above; absent, the app's icon.                                                                                                                                                      |
| `entry`        | For a view, a module in the package, such as `views/inbox.js`, or a `ui://` address one of the app's MCP servers serves. For a web page, an `https:` address, or `http:` on this computer, whose host `environment.network` covers. |
| `placements`   | Where it shows: `rail`, `tab`, `inline`, `modal`; a web page takes only `rail` and `tab`. One surface of an app at most takes the rail.                                                                                             |
| `tool`         | A view only: the tool Hearthscale calls when the view opens, with `{}` or the file it opens, whose result is the view's first tool result; a tool the app's views may call.                                                         |
| `opens`        | A view only: the file extensions it opens in place of the system's own app, such as `[".stl"]`, and `https:` and `http:` for a browser. Needs the `tab` placement.                                                                  |
| `shows`        | A view only: `file`, `change` or both, what the view shows at an address when the person opens a file a turn changed. Needs the `rail` or `tab` placement. See [Changed files](/docs/developers/apps/files#changed).                |
| `quickActions` | `[{ title, tool, args? }]`: entries of the rail button's menu. Needs the `rail` placement, and a tool the app's views may call.                                                                                                     |
| `storage`      | A web page only: `{ key: value }`, local storage the page finds set on the origin of `entry` each time it loads. See [Web pages](/docs/developers/views/web#storage).                                                               |

See [Surfaces](/docs/developers/apps/surfaces).

## Agents

| Field    | Value                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------- |
| `agent`  | The app's default assistant, which a `chat` slot of its views draws.                                                |
| `agents` | Named agents beside it, `{ "<name>": { … } }`, for helpers and for conversations another app starts. Needs `agent`. |

A key of `agents` is lowercase letters, digits and dashes, and starts with a letter or a digit, such as `researcher` or `code-review`. It is the name a helper call or another app uses to pick the agent.

Each agent block:

| Field         | Value                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`        | The agent's name.                                                                                                                                                                          |
| `description` | What the agent is for, up to 300 characters. The default agent reads it to pick a named agent for a helper.                                                                                |
| `model`       | What it needs of a model: `kind`, `tools`, `vision`, `recommend`, `sampling`, `reasoning`. See [Compose the agent](/docs/developers/apps/agent).                                           |
| `prompt`      | Files of the package, in order, that make its instructions, such as `["prompt/system.md"]`.                                                                                                |
| `compaction`  | `{ focus }`: what a summary of a long conversation must keep.                                                                                                                              |
| `skills`      | Folders of skills it reads, such as `["skills"]`.                                                                                                                                          |
| `tools`       | The tools it gets: core tools by name, and the app's own tools by name. An agent gets no tool it does not name. It never names `finish` or `memory`, which come with `result` and `roots`. |
| `roots`       | The well-known folders it works in: `home`, `workspace`, `memory`. Naming `memory` also gives it the `memory` tool with a memory store. See [Roots](/docs/developers/apps/roots).          |
| `budget`      | `{ tokens?, rounds? }`: the most one turn and its helpers may spend together; the next message starts with the full budget. See [Budget](/docs/developers/apps/agent#budget).              |
| `projects`    | `true` to let people file the default agent's conversations into projects. Only the default agent takes it.                                                                                |
| `result`      | An object schema: the typed answer a conversation of this agent gives through `finish` when a helper's parent or an app started it. See [Result](/docs/developers/apps/agent#result).      |

## Models the app runs itself

`models` declares the kinds of model the app itself uses outside its agent's conversations: `chat` for the completions its backend and its views ask for, and `image`, `music`, `speech`, `transcription` or `embedding` for jobs:

```json
"models": { "image": { "required": true } }
```

`required: true` says the app does not work without a model of that kind; the enable card and the Marketplace say it needs one. Each declared kind gets a row on the app's settings page. See [Run models](/docs/developers/apps/models).

## Tools

`tools` declares every tool the backend implements. The manifest holds the schema and the effects; the backend exports the body.

| Field         | Value                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`        | 1 to 64 letters, digits, `_` or `-`. Unique in the app; never a core tool's name.                                                                                                                                        |
| `title`       | The label in the transcript and on a card. A call keeps the title and the icon it ran with.                                                                                                                              |
| `description` | What the model reads to decide when to call it.                                                                                                                                                                          |
| `input`       | The JSON Schema of its input; every call is checked against it before the body runs.                                                                                                                                     |
| `output`      | The object schema of its structured result; a body that declares it answers one object that matches.                                                                                                                     |
| `mutating`    | `true` if it changes anything.                                                                                                                                                                                           |
| `outbound`    | `true` if it sends data off this computer.                                                                                                                                                                               |
| `timeoutMs`   | How long a call may run, not counting the time a card waits for the person. The default is 120 seconds.                                                                                                                  |
| `view`        | The id of the view that renders its result: a view surface placed `inline`. See [Views under a result](/docs/developers/views/display#result).                                                                           |
| `icon`        | The tool's mark in the transcript: one of the [transcript icons](#chat-icons).                                                                                                                                           |
| `visibility`  | Who may call it: `["app"]`, the app's own views alone, which no agent sees and no other app is offered; `["model"]`, agents alone. Without it, both. See [Tools for your views](/docs/developers/apps/tools#visibility). |

A package with `tools` needs a `backend.js` and an `environment`. See [Build useful tools](/docs/developers/apps/tools).

## MCP servers

`mcp` lists the MCP servers the app brings. Their tools, `ui://` views and resources are the app's own.

```json
"mcp": [{ "entry": "dist/server.mjs", "env": ["API_KEY"] }, { "url": "https://mcp.example.com/mcp" }]
```

| Entry             | Value                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ entry, env? }` | A `.js`, `.cjs` or `.mjs` file of the package, run in the app's environment. `env` names the environment variables it reads, in upper case, each a secret of the app. |
| `{ url }`         | A remote server over Streamable HTTP: an `https:` address, or `http:` on this computer. The address is a consent fact.                                                |

See [MCP servers](/docs/developers/apps/mcp).

## What the app offers other apps

`capabilities` names what other apps' agents find on the [capability bus](/docs/developers/apps/capabilities).

| Field    | Value                                                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tools`  | Names from `tools`, or names the app's MCP servers give their tools, that other apps may call, as `<id>_<name>`. A tool only the app's views may call cannot be offered. An offered tool's `view` shows under its result in the caller's conversation. |
| `skills` | Folders of skills other apps' agents may read.                                                                                                                                                                                                         |

## What the backend and the views call

`uses` lists the parts of the platform the app calls. A part not listed is absent from the backend's `ctx` and refused to its views.

| Value             | Gives the backend                                                     | Gives the views                                       |
| ----------------- | --------------------------------------------------------------------- | ----------------------------------------------------- |
| `sessions`        | `ctx.sessions`: the app's conversations and the ones it started.      | `hearthscale/sessions/*`: conversations and projects. |
| `sessions.create` | Conversations in other apps with an agent, and `ctx.projects`.        |                                                       |
| `store`           | `ctx.store`, the app's JSON values.                                   | `hearthscale/store/*`, the same values.               |
| `events`          | `ctx.events`: events to the app's views, or into a conversation.      | `hearthscale/events/event` notifications.             |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders.                        | `hearthscale/roots/*`, `fs/*` and `vcs/*`.            |
| `models`          | `ctx.models`: completions and which model runs each kind.             | `hearthscale/models/*` and MCP sampling.              |
| `jobs`            | `ctx.jobs`: picture, music, speech, transcription and embedding jobs. | `hearthscale/jobs/*`.                                 |
| `peers`           | `ctx.peers`: the app's rooms on other computers.                      | `hearthscale/peers/*`.                                |
| `terminals`       |                                                                       | `hearthscale/terminals/*`: the person's shell.        |
| `files.open`      |                                                                       | `openai/files/open`.                                  |
| `surfaces.open`   |                                                                       | `hearthscale/surfaces/open`.                          |
| `secrets`         | `ctx.secrets`, in the system keychain.                                |                                                       |
| `oauth`           | `ctx.oauth`: sign-ins to services of the app's own.                   |                                                       |
| `notifications`   | `ctx.notify`.                                                         |                                                       |
| `readers`         | `ctx.readers`: file formats for every app's `read` tool.              |                                                       |
| `exec`            | `ctx.exec`: programs in the sandbox.                                  |                                                       |
| `catalogue`       | `ctx.capabilities`: the capability bus.                               |                                                       |
| `surface`         | `ctx.surface`: commands to the app's web page.                        |                                                       |

An agent's core tools need no entry, and `ctx.net` comes with `environment.network`, not with `uses`. See [permissions](/docs/developers/apps/permissions#declare-namespaces).

## Settings, the @ list and examples

| Field      | Value                                                                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings` | `{ schema, layout? }`: the settings Hearthscale stores for the app and shows on its settings page. See [Settings](/docs/developers/apps/settings).                     |
| `mentions` | `{ tool }`: the tool that answers the composer's `@` list with the app's items, one the app's views may call. See [Mentions](/docs/developers/apps/settings#mentions). |
| `examples` | Sample prompts, as OpenAI's `defaultPrompt`, which `hearthscale import` carries over. The app's Marketplace page shows them under **Try asking**.                      |

## Devices, asks and formats

| Field         | Value                                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `permissions` | The devices the app's views and web pages may use: `camera`, `microphone`, `geolocation`, `clipboard-write`. See [Devices](/docs/developers/views/context#devices).                                                                                                                                     |
| `asks`        | `[{ kind, title }]`: the kinds of question `ctx.ask` may put to the person. See [Asks at every level](/docs/developers/apps/permissions#asks-at-every-level).                                                                                                                                           |
| `formats`     | `[{ id, extensions }]`: file formats the backend reads to text through `ctx.readers`, for the `read` tool. Another app's agent uses a format once the person switches it on for every app under **File readers** on the app's settings page. Hearthscale reads `.pdf` itself and ignores a claim on it. |

## Other packages

| Field        | Value                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `recommends` | Ids of listed packages the app works with. Installing the app from the Marketplace offers them, one switch each. |
| `onboarding` | Cards that introduce the app. See [An introduction](#onboarding).                                                |

## An introduction {#onboarding}

`onboarding` declares a short sequence of cards that Hearthscale shows after the person enables your app. When they reach the end and press **Done**, the cards stay closed until you raise `version`, so you can introduce a new feature in a later release. When they close the cards early, the cards come back at the next start of Hearthscale. The app's settings page has **Show introduction**, which opens them at any time.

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

| Field     | Value                                                                        |
| --------- | ---------------------------------------------------------------------------- |
| `version` | A positive whole number. Raise it to show the cards again.                   |
| `cards`   | One or more cards, in the order they show. Each card takes the fields below. |

| Card field | Value                                                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`    | Required. The card's heading.                                                                                                                                                             |
| `text`     | A paragraph under the heading.                                                                                                                                                            |
| `image`    | A picture from your package: `icon.svg`, `icon.png` or a file under `assets/`. A file the package does not hold stops the build.                                                          |
| `rows`     | Short lines, each `{ icon, title, text }`, where `icon` is one of the [transcript icons](#chat-icons).                                                                                    |
| `download` | A model the person can download from the card, by the id this computer's Server lists it under, such as `hearthscale/qwen3-4b`. A model the Server does not offer shows as not available. |

## Transcript icons {#chat-icons}

A tool's `icon` and an onboarding row's `icon` name one of these marks: `agent`, `alert`, `back`, `brain`, `camera`, `check`, `chevron-down`, `click`, `clock`, `code`, `compact`, `connector`, `eye`, `globe`, `hammer`, `image`, `keyboard`, `lightbulb`, `music`, `pen`, `question`, `scroll`, `search`, `speech`, `terminal`, `transcript`, `view`, `x`. A tool with no `icon` shows its app's icon.

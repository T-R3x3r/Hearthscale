---
title: The app manifest
description: Every field of app.json, and what each one declares.
---

Every app folder contains `app.json`. The manifest tells Hearthscale what to show and what the app asks to do before its code runs. `hearthscale dev` and `hearthscale pack` check it and stop with a list of the problems they find. Every field beyond the five required ones is absent by default, and absence means none; an unknown field is refused.

For completion in your editor, point `$schema` at `https://hearthscale.com/app.schema.json`. The TypeScript types are in `packages/contract/src/manifest.ts` of your checkout, and the schema is generated from the same parser.

## Identity

| Field         | Required | Value                                                                                       |
| ------------- | -------- | ------------------------------------------------------------------------------------------- |
| `id`          | yes      | Lowercase letters, digits and dashes, no underscore. Never changes; equals the folder name. |
| `name`        | yes      | The name people see.                                                                        |
| `version`     | yes      | Your version string, such as `1.2.0`. A release tag must match it exactly.                  |
| `api`         | yes      | The app API major the app targets: `4`. A manifest for an earlier major is refused.         |
| `description` | yes      | One or two sentences about the app.                                                         |
| `icon`        | listing  | `icon.svg`, `icon.png` or a file under `assets/`.                                           |
| `license`     | listing  | The licence the app is released under, such as `MIT`.                                       |
| `categories`  | listing  | One to three [categories](/docs/developers/publish/packaging#app).                          |
| `payment`     | listing  | `free`, `optional` or `paid`.                                                               |
| `author`      | no       | Your name or your organisation's.                                                           |

Fields marked **listing** are optional for a local app and required for a [Marketplace listing](/docs/developers/publish).

Give one icon file and it is shown in both colour schemes, or one file per scheme. The **light** file is shown on the light scheme, so a dark glyph goes in `light` and a white one in `dark`:

```json
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

## Environment

`environment` declares where the backend and the views run. A package with a `backend.js` or with views needs one; a package with neither must not have one.

| Field      | Value                                                                                                            |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `kind`     | `process`: a process of its own on this computer. `vm` names a later kind that no release runs yet.              |
| `network`  | The hosts the backend may reach, such as `api.example.com`, `*.example.com` or `example.com:8443`. Absent, none. |
| `lifetime` | `service`: the backend keeps running with no window and no call. Absent, it stops after a minute idle.           |

See [Environments](/docs/developers/apps/environment).

## Agents

| Field    | Value                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------- |
| `agent`  | The app's default assistant, drawn in the app's conversations.                                                 |
| `agents` | Named agents beside it, `{ "<name>": { … } }`, for helpers and for sessions another app starts. Needs `agent`. |

Each agent block:

| Field        | Value                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | The agent's name.                                                                                                                                                                     |
| `model`      | What it needs of a model: `kind`, `tools`, `vision`, `recommend`, `sampling`, `reasoning`. See [Compose the agent](/docs/developers/apps/agent).                                      |
| `prompt`     | Files under `prompt/`, in order, that make its instructions.                                                                                                                          |
| `compaction` | `{ focus }`: what a summary of a long conversation must keep.                                                                                                                         |
| `skills`     | Folders of skills it reads, such as `["skills"]`.                                                                                                                                     |
| `tools`      | The tools it gets: core tools by name, and the app's own tools by name. An agent gets no tool it does not name.                                                                       |
| `roots`      | The well-known folders it works in: `home`, `workspace`, `memory`. Naming `memory` also gives it the `memory` tool in a project. See [Roots](/docs/developers/apps/roots).            |
| `budget`     | `{ tokens?, rounds? }`: the most a turn may spend.                                                                                                                                    |
| `projects`   | `true` to let people file the default agent's conversations into projects.                                                                                                            |
| `result`     | An object schema: the typed answer a conversation of this agent gives through `finish` when a helper's parent or an app started it. See [Result](/docs/developers/apps/agent#result). |

## Models the app runs itself

`models` declares the kinds of model the app itself uses outside its agent's conversations: `chat` for the completions its backend asks for, and `image`, `music`, `speech`, `transcription` or `embedding` for jobs:

```json
"models": { "image": { "required": true, "recommend": ["stable-diffusion-3.5-medium"] } }
```

`required: true` says the app does not work without a model of that kind; the enable card and the Marketplace say it needs one. Each declared kind gets a model picker in the window's header and a row on the app's settings page. See [Run models](/docs/developers/apps/models).

## Tools

`tools` declares every tool the backend implements, own and offered alike. The manifest holds the schema and the effects; the backend exports the body.

| Field         | Value                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| `name`        | 1 to 64 letters, digits, `_` or `-`. Unique in the app; never a core tool's name.                       |
| `title`       | The label in the transcript.                                                                            |
| `description` | What the model reads to decide when to call it.                                                         |
| `input`       | The JSON Schema of its input; every call is checked against it before the body runs.                    |
| `output`      | The object schema of its structured result; a body that declares it answers one object that matches.    |
| `mutating`    | `true` if it changes anything.                                                                          |
| `outbound`    | `true` if it sends data off this computer.                                                              |
| `timeoutMs`   | How long a call may run, not counting the time a card waits for the person. The default is 120 seconds. |
| `view`        | The id of a declared view that renders its result.                                                      |
| `icon`        | The tool's mark in the transcript: one of the [transcript icons](#chat-icons).                          |

See [Build useful tools](/docs/developers/apps/tools).

## What the app offers other apps

`capabilities` names what other apps' agents find on the [capability bus](/docs/developers/apps/capabilities). A plugin's offered tools reach only the apps it is attached to; an app with a main view offers its tools to every app.

| Field    | Value                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------- |
| `tools`  | Names from `tools` that other apps may call, as `<id>_<name>`.                                                |
| `views`  | `[{ id, title, entry, sizes }]`: pages that render a tool's result. See [Views](/docs/developers/apps/views). |
| `skills` | Folders of skills other apps' agents may read.                                                                |

## What the app draws

`contributes` declares every surface the app adds. Code binds an implementation to a declared id; it cannot add surfaces at runtime.

| Field        | Value                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `main`       | `{ kind, title }`. `chat`: Hearthscale draws the conversation. `own`: your `ui.js` draws the view. Absent, the package is a plugin.                                                                                            |
| `panels`     | `[{ id, title, icon?, instances? }]`. `icon` is a picture from the package, `icon.svg`, `icon.png` or a file under `assets/`, shown beside the title; absent, the app's icon shows. `instances: "many"` opens one tab per key. |
| `corePanels` | The built-in panels the app's window offers: `files`, `diff`, `terminal`, `browser`. The window offers only the ones named; absent, none.                                                                                      |
| `asks`       | `[{ kind, title }]`: the kinds of question `ctx.ask` may put to the person.                                                                                                                                                    |
| `formats`    | `[{ id, extensions }]`: file formats the app reads for every app's `read` tool, through `ctx.readers`.                                                                                                                         |

The right panel's launcher lists the app's own panels, the core panels it names, and under **From other apps** the panels of the plugins attached to it. See [Build a page](/docs/developers/apps/ui).

## Plugins

A package with no `contributes.main` is a plugin: it has no window of its own, and it shows under **Plugins** in Settings. An enabled plugin is attached to every enabled app with an agent until the person switches it off on that app's settings page. An attached app's agent gets the tools the plugin offers, and the app's window gets the plugin's panels; one switch changes both. A call from an app the plugin is not attached to is refused, in words the agent can pass on. See [Build a plugin](/docs/developers/extensions/plugins).

## What the backend calls

`uses` lists the namespaces the backend calls; a namespace not listed is absent from `ctx`. The values are `sessions`, `sessions.create`, `secrets`, `notifications`, `readers`, `roots`, `exec`, `catalogue`, `oauth` and `surface`. See [permissions](/docs/developers/apps/permissions).

## Other packages

| Field        | Value                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `recommends` | Ids of listed packages the app works with. Installing the app from the Marketplace offers them, one switch each.                                             |
| `onboarding` | `{ version, cards }`: cards shown once after the app is enabled, and again when `version` rises. A card has `title`, `text`, `image`, `rows` and `download`. |

## Transcript icons {#chat-icons}

A tool's `icon` and an onboarding row's `icon` name one of these marks: `agent`, `alert`, `back`, `brain`, `camera`, `check`, `chevron-down`, `click`, `clock`, `code`, `compact`, `connector`, `eye`, `globe`, `hammer`, `image`, `keyboard`, `lightbulb`, `music`, `pen`, `question`, `scroll`, `search`, `speech`, `terminal`, `transcript`, `view`, `x`. A tool with no `icon` shows its app's icon.

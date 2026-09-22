---
title: The app manifest
description: Every field of app.json, and what each one declares.
---

Every app folder contains `app.json`. The manifest tells Hearthscale what to show and what the app asks to do before its code runs. `hearthscale dev` and `hearthscale pack` check it and stop with the first problem they find.

For completion in your editor, point `$schema` at `packages/app-sdk/app.schema.json` in your checkout. The TypeScript types are in `packages/contract/src/app.ts`.

## Identity

| Field         | Required | Value                                                                        |
| ------------- | -------- | ---------------------------------------------------------------------------- |
| `id`          | yes      | Lowercase letters, digits and dashes. Never changes; equals the folder name. |
| `name`        | yes      | The name people see.                                                         |
| `version`     | yes      | Your version string, such as `1.2.0`. A release tag must match it exactly.   |
| `api`         | yes      | The platform API major the app targets: `1`.                                 |
| `disclosures` | yes      | Network hosts and outside paths. See [below](#disclosures).                  |
| `description` | listing  | One or two sentences about the app.                                          |
| `icon`        | listing  | `icon.svg`, `icon.png` or a file under `assets/`.                            |
| `license`     | listing  | The licence the app is released under, such as `MIT`.                        |
| `categories`  | listing  | One to three [categories](/docs/developers/publish/packaging#app).           |
| `payment`     | listing  | `free`, `optional` or `paid`.                                                |
| `author`      | no       | Your name or your organisation's.                                            |
| `homepage`    | no       | A web address for the app.                                                   |

Fields marked **listing** are optional for a local app and required for a [Marketplace listing](/docs/developers/publish).

Give one icon file and it is shown in both colour schemes, or one file per scheme. The **light** file is shown on the light scheme, so a dark glyph goes in `light` and a white one in `dark`:

```json
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

## Agent and conversations

| Field      | Value                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------ |
| `agent`    | `{ name, description?, model }`: the app's assistant. Requires `sessions`.                       |
| `sessions` | `many` for a list of conversations, `one` for exactly one. Absent, the app has no conversations. |
| `projects` | `true` to let people group conversations into project folders. Requires `sessions: "many"`.      |

`agent.model` states what the agent needs of a model, never a model the person must have: `kind` (`chat`, `embedding` or `image`), `tools` (whether it sends tool definitions), `vision` (whether it sends images) and optionally `models`, names the app runs well on, as a preference. An agent that has tools, or a `tools.*` capability, must set `tools: true`. See [Compose the agent](/docs/developers/apps/agent).

## Tools

`tools` declares every tool the backend registers. Registration adds the argument schema and the code; the manifest holds what the person agrees to.

| Field         | Value                                                                            |
| ------------- | -------------------------------------------------------------------------------- |
| `name`        | 1 to 64 letters, digits, `_` or `-`. Unique in the app.                          |
| `title`       | The label in the transcript.                                                     |
| `description` | What the model reads to decide when to call it.                                  |
| `mutating`    | `true` if it changes anything.                                                   |
| `outbound`    | `true` if it sends data off this computer.                                       |
| `timeoutMs`   | How long a call may run. The default is 120 seconds.                             |
| `minParams`   | The smallest model, in parameters, the tool is offered to, such as `4000000000`. |
| `icon`        | The tool's mark in the transcript: one of the [transcript icons](#chat-icons).   |

See [Build useful tools](/docs/developers/apps/tools).

## What the app draws

`contributes` declares every surface the app adds. Code binds an implementation to a declared ID; it cannot add surfaces at runtime.

| Field        | Value                                                                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`       | `{ title, kind }`. `core-session`: Hearthscale draws the conversation. `own`: your `ui.js` draws the view. `markdown`: your backend returns Markdown. |
| `panels`     | `[{ id, title, instances?, offersTo? }]`. `instances: "many"` opens one tab per key. `offersTo` lets people place the panel in other apps.            |
| `corePanels` | Built-in panels the app shows: `files`, `diff`, `terminal`, `browser`.                                                                                |
| `askKinds`   | `[{ kind, title }]`: the kinds of question `ctx.ask` may put to the person.                                                                           |
| `schedules`  | `[{ id, spec, prompt, title?, timezone?, session?, catchUp? }]`: prompts that run on a cron `spec`, in a `new` or `named` conversation.               |
| `heartbeat`  | `{ every, prompt }`: a prompt for each idle conversation, every `30m`, `2h` or similar.                                                               |

See [Build views and panels](/docs/developers/apps/ui).

## Capabilities and disclosures {#disclosures}

| Field                              | Value                                                                                                                                   |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `uses`                             | The SDK capabilities the app calls. A capability not listed is absent from `ctx`. See [permissions](/docs/developers/apps/permissions). |
| `disclosures.network`              | Hosts the app talks to, such as `api.example.com`, or `*.example.com` for a domain and its subdomains.                                  |
| `disclosures.pathsOutsideDataRoot` | Files and folders outside Hearthscale's data the app reads, such as `~/Documents/Reading`.                                              |
| `sandbox`                          | `own` if the app brings its own sandbox for commands. It requires `exec`, and every tool then asks.                                     |

Both disclosure arrays are required, even when they are empty.

## Other apps and extensions

| Field        | Value                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `publishes`  | `{ connector: "id" }`: other apps can attach the declared tools as a connector. See [plugins](/docs/developers/extensions/plugins). |
| `recommends` | Connector IDs the app works with. Enabling the app attaches each one that is installed and switched on.                             |
| `extends`    | `{ "<app id>": data }`: a block for another app, which that app defines and reads with `ctx.extensions()`.                          |
| `formats`    | `[{ id, title, extensions?, magic? }]`: file formats the app can read for every app, through `ctx.readers`.                         |
| `inference`  | The models the app runs itself, by slot. See [Run models](/docs/developers/apps/models).                                            |
| `onboarding` | `{ version, cards }`: cards shown once after the app is enabled, and again when `version` rises.                                    |

## Transcript icons {#chat-icons}

A tool's `icon` and an onboarding row's `icon` name one of these marks: `alert`, `back`, `brain`, `camera`, `check`, `chevron-down`, `click`, `clock`, `code`, `eye`, `globe`, `hammer`, `image`, `keyboard`, `pen`, `scroll`, `search`, `terminal`, `wrench`, `x`.

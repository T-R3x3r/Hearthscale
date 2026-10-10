---
title: How apps work
description: The files in an app, when its code runs, and what it may touch.
---

An app is a folder. Hearthscale reads its manifest before any of its code runs, shows the person what the app asks for, and starts the code only once the app is enabled.

## The folder

| File                   | Role                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `app.json`             | The [manifest](/docs/developers/apps/manifest). Required.                                                     |
| `backend.js`           | The backend: the bodies of the tools the manifest declares. Write it as `backend.ts` if you like.             |
| `views/`               | The modules of the app's [views](/docs/developers/views), each one bundled file.                              |
| `prompt/`              | The agent's instructions, in the files the manifest names.                                                    |
| `skills/`              | Skills the app's agent reads, one folder each.                                                                |
| `icon.svg`, `icon.png` | The app's icon.                                                                                               |
| `assets/`              | Pictures the manifest names, such as icons per colour scheme, surface icons and onboarding pictures.          |
| The server's folder    | A bundled [MCP server](/docs/developers/apps/mcp), such as `dist/`, with the files it reads beside its entry. |

Every part is optional but the manifest. An app whose tools all come from an MCP server needs no backend, and an agent with no tools of its own needs no backend either. A headless app has no rail button and no tab: its views show under its tool results, and over the chat when they also take the `modal` placement.

A package carries these files and nothing else: `hearthscale pack` takes the manifest, the bundled backend, `prompt/`, `skills/`, `views/`, `assets/` and the icons, and beside them the entry of each view and the folder of each bundled server that the manifest names. So keep the agent's prompt files under `prompt/` and its skills under `skills/`.

## From folder to running app

A new folder in the platform's `apps` folder is **found**: it is listed but nothing runs. Its settings page shows everything the app would be allowed to do, and enabling it records those facts. When the folder asks for something else after the page showed it, the enable is refused, so the person enables only what they saw. An app installed from the Marketplace is enabled at install, because the store showed the same list first. Once enabled, an app with a surface placed in the `rail` gets its button in the rail.

:::figure{caption="The enable card lists what the manifest asks for, in plain words, before any code runs."}
![The settings page of Scratch board, not enabled: what it would be allowed, such as running code in its pages, keeping its own data and running its tool when you type @, an Enable Scratch board button, and the environment it would run in.](/docs/images/dev-enable-card.jpg)
:::

An update that asks for more puts the app in **needs review** and stops it until the person accepts the additions. An update that asks for the same or less applies at once. Titles, descriptions and surfaces are not part of the consent; these are the **consent facts**:

- the environment's kind, each network host and its lifetime
- each `uses` entry
- what each agent needs of a model, the roots it names and the core tools it names
- each model kind the app runs itself, and whether it is required
- each tool's name, with its `mutating` and `outbound`
- each tool offered to other apps, and the files of the skills it offers, so an edit to an offered skill needs review
- each device in `permissions`, the address of each remote MCP server, and the tool that answers the `@` list
- each `recommends` entry, each format extension and each ask kind

An app whose environment cannot enforce what the manifest relies on is **unavailable** with the reason, and so is an app whose environment is `vm`, which Hearthscale does not run. An app that crashes three times in five minutes is **quarantined** until the person enables it again on its settings page or Hearthscale restarts; an app you link with `hearthscale dev` is never quarantined.

## The backend

The backend runs in the app's [environment](/docs/developers/apps/environment): an isolated JavaScript engine of its own, started the first time the app is needed, with no Node built-ins and no way out but `ctx`. Hearthscale calls `activate(ctx)` when the backend exports one; it has 5 seconds. A backend with no call in flight stops after a minute idle and starts again on the next need; a `service` starts when the app is enabled and when Hearthscale starts, and keeps running.

Everything the backend reaches goes through `ctx`: files inside its mounts, the app's store and secrets, sessions, models, jobs, rooms and the other apps' capabilities. See [the backend API](/docs/developers/reference/context).

When Hearthscale stops the backend, for example because the app is disabled or updated or the backend was idle, `ctx.signal` aborts, and then `deactivate` runs if the app exports one. See [Stop cleanly](/docs/developers/apps/storage#stop-cleanly).

## The views

The app's screens are [views](/docs/developers/views): modules that run in sandboxed frames of the desktop window, apart from Hearthscale's own window and from every other app. A view reaches the platform only through the MCP Apps bridge, and each extension of the bridge that reaches the platform, a `hearthscale/*` method or `openai/files/open`, only when the manifest's `uses` names it. It never sees a token or a credential. Where it needs a conversation, a composer, the approval cards or the person's terminal, it leaves a [slot](/docs/developers/views/slots), and Hearthscale draws the part there.

## MCP servers

An app can bring [MCP servers](/docs/developers/apps/mcp), bundled in the package or remote. Their tools are the app's tools, their `ui://` views the app's views, and a bundled server runs in the same environment as the backend, with a confined part of Node.

## API versions

`api` in the manifest is the app API major the app was built for. This release is API **6**. A manifest built for another major is refused wherever it is read: `hearthscale dev` and `hearthscale pack` stop with the words that the app has to be rebuilt or, for a newer major, needs a newer Hearthscale, and Hearthscale lists an installed one as not usable, with the words to update the app or, for a newer major, Hearthscale.

---
title: How apps work
description: What an app folder holds, when Hearthscale runs its code, and what the user agrees to first.
---

An app is a folder with a manifest, `app.json`. Hearthscale reads the manifest before it runs any code, shows the user what the app asks for, and starts the code only after the user enables the app.

## Files in an app folder {#the-folder}

| File                   | What it holds                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `app.json`             | The [manifest](/docs/developers/apps/manifest). Required.                                                      |
| `backend.js`           | The backend: the functions of the tools the manifest declares. You can write it as `backend.ts`.               |
| `views/`               | The modules of the app's [views](/docs/developers/views), one bundled file each.                               |
| `prompt/`              | The agent's instructions, in the files the manifest names.                                                     |
| `skills/`              | Skills the app's agent reads, one folder each.                                                                 |
| `icon.svg`, `icon.png` | The app icon.                                                                                                  |
| `assets/`              | Pictures the manifest names, such as an icon for each colour scheme, surface icons and onboarding pictures.    |
| The server's folder    | A bundled [MCP server](/docs/developers/apps/mcp), such as `dist/`, with the files it reads next to its entry. |

Only the manifest is required. An app whose tools all come from an MCP server needs no backend. An agent that uses only Hearthscale's core tools needs no backend either. A headless app has no rail button and no tab. Its views show under its tool results, and over the chat when they also take the `modal` placement.

`hearthscale pack` puts only these files in a package: the manifest, the bundled backend, `prompt/`, `skills/`, `views/`, `assets/` and the icons, and the entry of each view and the folder of each bundled server that the manifest names. Keep the agent's prompt files in `prompt/` and its skills in `skills/`.

## Enable an app {#from-folder-to-running-app}

When a new folder appears in Hearthscale's `apps` folder, the app is **found** (**Not enabled** in Settings). Hearthscale lists it and runs nothing. The app's settings page lists everything the app would be allowed to do. When the user enables the app, Hearthscale records that list.

If the folder asks for something else after the page showed it, Hearthscale refuses the enable with `<name> changed since its card was shown. Check what it would allow, and enable it again.` So the user enables only what they saw.

An app installed from the Marketplace is enabled at install, because the user saw the same list in the Marketplace first. After the enable, an app with a surface placed in the `rail` gets a rail button.

:::figure{caption="The enable card lists what the manifest asks for, in plain words, before any code runs."}
![The settings page of Scratch board, not enabled: what it would be allowed, such as running code in its pages, keeping its own data and running its tool when you type @, an Enable Scratch board button, and the environment it would run in.](/docs/images/dev-enable-card.jpg)
:::

## What your app asks for

Each item the enable card lists is a **consent fact**. The card shows them under **Would allow** (**Agreed to** once the app is enabled), and the Marketplace entry carries them as `facts`. Titles, descriptions and surfaces are not consent facts. These are:

- the environment kind, each network host and the lifetime
- each `uses` entry
- for each agent: what it needs of a model, the roots it names and the core tools it names
- each model kind the app runs itself, and whether it is required
- each tool's name, with its `mutating` and `outbound` flags
- each tool offered to other apps, and the files of the skills the app offers, so an edit to an offered skill needs review
- each device in `permissions`, the address of each remote MCP server, and the tool that fills the `@` list
- each `recommends` entry, each format extension and each ask kind

If an update asks for more, Hearthscale puts the app in **needs review** and stops it until the user accepts the additions. If an update asks for the same or less, it applies at once.

## When an app cannot run

- If the app's environment cannot enforce what the manifest relies on, the app is **unavailable**, with the reason.
- An app whose environment is `vm` is unavailable too, because Hearthscale does not run that kind.
- If an app crashes three times in five minutes, Hearthscale **quarantines** it. It stays quarantined until the user enables it again on the app's settings page, or until Hearthscale restarts. An app you link with `hearthscale dev` is never quarantined.

## When the backend runs {#the-backend}

The backend runs in the app's [environment](/docs/developers/apps/environment), in an isolated JavaScript engine. It has no Node built-ins and reaches nothing except through `ctx`. Hearthscale starts it the first time the app is needed.

- If the backend exports `activate(ctx)`, Hearthscale calls it. `activate` has 5 seconds to finish.
- Hearthscale stops the backend after a minute with no call in flight, and starts it again when it is needed.
- A backend with `lifetime: "service"` starts when the app is enabled and when Hearthscale starts, and keeps running.

The backend reaches everything through `ctx`: files in its mounts, the app's store and secrets, conversations, models, jobs, rooms and the tools other apps offer. See [the backend API](/docs/developers/reference/context).

Hearthscale stops the backend in several cases, such as when the app is disabled or updated, or when the backend was idle. Then `ctx.signal` aborts, and Hearthscale calls `deactivate` if the backend exports it. See [Stop cleanly](/docs/developers/apps/storage#stop-cleanly).

## How views run {#the-views}

The app's screens are [views](/docs/developers/views). A view is a module that runs in a sandboxed frame in the desktop window, apart from Hearthscale's window and from every other app.

- A view reaches Hearthscale only through the MCP Apps bridge.
- Each bridge extension that reaches Hearthscale, a `hearthscale/*` method or `openai/files/open`, works only when the manifest's `uses` names it.
- A view never sees a token or a credential.
- For a conversation, a composer, the approval cards or the user's terminal, the view leaves a [slot](/docs/developers/views/slots), and Hearthscale draws that part there.

## MCP servers in an app {#mcp-servers}

An app can bring [MCP servers](/docs/developers/apps/mcp), bundled in the package or remote. Their tools are the app's tools, and their `ui://` views are the app's views. A bundled server runs in the same environment as the backend, with a limited part of Node.

## App API versions {#api-versions}

```json
"api": 6
```

`api` is the major version of the app API that the app was built for. This release is API **6**. Hearthscale refuses a manifest built for another major wherever it reads one:

- `hearthscale dev` and `hearthscale pack` stop with `"api" must be 6, the api of this Hearthscale; an app built for an earlier api has to be rebuilt, and one built for a later api needs a newer Hearthscale`.
- An installed app shows as **Not usable**, with a reason such as `this app was built for an older Hearthscale (api 5); update the app`. For a newer major, the reason reads like `this app needs a newer Hearthscale (api 7); update Hearthscale`.

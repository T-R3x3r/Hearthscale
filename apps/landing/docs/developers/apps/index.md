---
title: How apps work
description: Learn how apps are packaged, enabled and run in Hearthscale.
---

An app is a folder with a manifest, `app.json`. Hearthscale reads the manifest before it runs any code, shows the user what the app asks for, and starts the code only after the user enables the app.

## Files in an app folder {#the-folder}

| File                   | Contents                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `app.json`             | The [manifest](/docs/developers/apps/manifest). Required.                                                      |
| `backend.js`           | The backend functions that implement the tools declared in the manifest. You can write it as `backend.ts`.     |
| `views/`               | The app's [view](/docs/developers/views) modules, each bundled into one file.                                  |
| `prompt/`              | The agent's instructions, in the files the manifest names.                                                     |
| `skills/`              | Skills the app's agent reads, one folder each.                                                                 |
| `icon.svg`, `icon.png` | The app icon.                                                                                                  |
| `assets/`              | Pictures the manifest names, such as an icon for each colour scheme, surface icons and onboarding pictures.    |
| MCP server folder      | A bundled [MCP server](/docs/developers/apps/mcp), such as `dist/`, with the files it reads next to its entry. |

Only the manifest is required. An app whose tools all come from an MCP server needs no backend. An agent that uses only Hearthscale's core tools needs no backend either. A headless app has no rail button and no tab. Its views show under its tool results, and over the chat when they also take the `modal` placement.

`hearthscale pack` puts only these files in a package: the manifest, the bundled backend, `prompt/`, `skills/`, `views/`, `assets/` and the icons, plus any view entry files and bundled server folders named in the manifest. Keep the agent's prompt files in `prompt/` and its skills in `skills/`.

## Enable an app {#from-folder-to-running-app}

When you add a folder to the platform's `apps` folder, Hearthscale lists the app as **Not enabled** (the `found` state). It doesn't run the app's code. The app's settings page lists everything the app would be allowed to do. When the user enables the app, Hearthscale records that list.

If the requested access changes after the user opens the settings page, Hearthscale refuses to enable the app with `<name> changed since its card was shown. Check what it would allow, and enable it again.` This ensures the user approves the access they reviewed.

An app installed from the Marketplace is enabled at install, because the user saw the same list in the Marketplace first. Once enabled, an app with a surface placed in the `rail` gets a rail button.

:::figure{caption="The enable card lists what the manifest asks for, in plain words, before any code runs."}
![The settings page of Scratch board, not enabled: what it would be allowed, such as running code in its pages, keeping its own data and running its tool when you type @, an Enable Scratch board button, and the environment it would run in.](/docs/images/dev-enable-card.jpg)
:::

## What your app asks for

The enable card lists the app's requested access under **Would allow**, or **Agreed to** once enabled. Hearthscale records each item as a consent fact, and the Marketplace entry exposes the list as `facts`. Titles, descriptions and surfaces are not part of this list. It includes:

- the environment kind, each network host and the lifetime
- each `uses` entry
- each agent's model requirements, roots and core tools
- each model kind the app runs itself, and whether it is required
- each tool's name, with its `mutating` and `outbound` flags
- each tool shared with other apps, and the files of shared skills, so changing a shared skill requires review
- each device in `permissions`, the address of each remote MCP server, and the tool that fills the `@` list
- each `recommends` entry, each format extension and each ask kind

An update that requests additional access puts the app in the `needs-review` state and stops it until the user accepts the additions. Updates that request the same or less access apply immediately.

## When an app cannot run

- If the app's environment cannot enforce what the manifest relies on, the app is **unavailable**, with the reason.
- An app whose environment is `vm` is unavailable too, because Hearthscale does not run that kind.
- If an app crashes three times in five minutes, Hearthscale **quarantines** it. It stays quarantined until the user enables it again on the app's settings page, or until Hearthscale restarts. An app you link with `hearthscale dev` is never quarantined.

## When the backend runs {#the-backend}

The backend runs in the app's [environment](/docs/developers/apps/environment), in an isolated JavaScript engine. It has no Node built-ins. It accesses platform services through `ctx`. Hearthscale starts it the first time the app is needed.

- If the backend exports `activate(ctx)`, Hearthscale calls it. `activate` has 5 seconds to finish.
- Hearthscale stops the backend after a minute with no call in flight, and starts it again when it is needed.
- A backend with `lifetime: "service"` starts when the app is enabled and when Hearthscale starts, and keeps running.

Through `ctx`, the backend can access files in its mounts, the app's store and secrets, conversations, models, jobs, rooms and the tools other apps offer. See [the backend API](/docs/developers/reference/context).

Hearthscale stops the backend in several cases, such as when the app is disabled or updated, or when the backend was idle. Then `ctx.signal` aborts, and Hearthscale calls `deactivate` if the backend exports it. See [Stop cleanly](/docs/developers/apps/storage#stop-cleanly).

## How views run {#the-views}

The app's screens are [views](/docs/developers/views). A view is a module that runs in a sandboxed frame in the desktop window, apart from Hearthscale's window and from every other app.

- A view reaches Hearthscale only through the MCP Apps bridge.
- Bridge extensions that access platform services, such as `hearthscale/store/*` and `openai/files/open`, require the corresponding entry in `uses`. UI methods for slots, tab titles and modals don't require an entry.
- A view never sees a token or a credential.
- For a conversation, a composer, the approval cards or the user's terminal, the view leaves a [slot](/docs/developers/views/slots), and Hearthscale draws that part there.

## MCP servers in an app {#mcp-servers}

An app can bring [MCP servers](/docs/developers/apps/mcp), bundled in the package or remote. Their tools are the app's tools, and their `ui://` views are the app's views. A bundled server runs in the same environment as the backend, with a limited set of Node APIs.

## App API versions {#api-versions}

```json
"api": 6
```

`api` is the major version of the app API your app targets. This release is API **6**. Hearthscale refuses a manifest built for another major wherever it reads one:

- `hearthscale dev` and `hearthscale pack` stop with `"api" must be 6, the api of this Hearthscale; an app built for an earlier api has to be rebuilt, and one built for a later api needs a newer Hearthscale`.
- An installed app shows as **Not usable**, with a reason such as `this app was built for an older Hearthscale (api 5); update the app`. For a newer major, the reason is, for example `this app needs a newer Hearthscale (api 7); update Hearthscale`.

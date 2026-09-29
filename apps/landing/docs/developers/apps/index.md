---
title: How apps work
description: The files in an app, when its code runs, and what it may touch.
---

An app is a folder. Hearthscale reads its manifest before any of its code runs, shows the person what the app asks for, and starts the code only once the app is enabled.

## The folder

| File                   | Role                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `app.json`             | The [manifest](/docs/developers/apps/manifest). Required.                             |
| `backend.js`           | The backend: a CommonJS module that exports the tool bodies and the private handlers. |
| `ui.js`, `ui.css`      | The page: an ES module whose default export receives the realm's client.              |
| `prompt/`              | The agent's prompt files, named by the manifest.                                      |
| `skills/`              | Skills the app's agent reads, one folder each.                                        |
| `views/`               | The entries of the [views](/docs/developers/apps/views) the manifest declares.        |
| `icon.svg`, `icon.png` | The app's icon.                                                                       |
| `assets/`              | Pictures and other files the app serves, such as a second icon.                       |

The file names are fixed; no manifest field points at an entry file. Both halves are optional: a plugin with no panels and an app whose main view Hearthscale draws need no `ui.js`. An agent with no tools of its own needs no backend at all. During development you can write `backend.ts` and `ui.tsx` instead, and `hearthscale dev` bundles them.

## From folder to running app

A new folder in the platform's `apps` folder is **found**: it is listed but nothing runs. Its settings page shows everything the app would be allowed to do, and enabling it records those facts. An app installed from the Marketplace is enabled at install, because the store showed the same list first.

:::figure{caption="The enable card lists what the manifest asks for, in plain words, before any code runs."}
![The settings page of Weather desk, not enabled: what it would be allowed, such as talking to api.open-meteo.com, an Enable Weather desk button, and the environment it would run in.](/docs/images/dev-enable-card.jpg)
:::

An update that asks for more puts the app in **needs review** and stops it until the person accepts the additions. An update that asks for the same or less applies at once. Titles and descriptions are not part of the consent; these are the **consent facts**:

- the environment's kind, its network hosts and its lifetime
- each `uses` entry
- what each agent needs of a model, the roots it names and the core tools it names
- each model kind the app runs itself, and whether it is required
- each tool's name, with its `mutating` and `outbound`
- each tool, view and skill folder offered to other apps, and the files of the offered skills, so an edit to an offered skill needs review
- each `recommends` entry, each format extension and each ask kind

An app whose environment cannot enforce what the manifest relies on is **unavailable** with the reason. An app that crashes three times in five minutes is **quarantined** until the person enables it again on its settings page or Hearthscale restarts.

## The backend

The backend runs in the app's [environment](/docs/developers/apps/environment): a process of its own, started the first time the app is needed, with its own [`data` folder](/docs/developers/apps/storage#data), the folders the person granted and the hosts the manifest names, and nothing else. Hearthscale calls `activate(ctx)` when the backend exports one; it has 5 seconds. A backend with no realm open and no call in flight stops after a minute idle and starts again on the next need; a `service` starts when the app is enabled and when Hearthscale starts, and keeps running.

Everything the backend reaches goes through `ctx`: files inside its mounts, the app's store and secrets, sessions, models, jobs, the other apps' capabilities. See [the backend API](/docs/developers/reference/context).

When Hearthscale stops the backend, for example because the app is disabled or updated or the backend was idle, its process gets a moment to stop: `ctx.signal` aborts, and then `deactivate` runs if the app exports one. See [Stop cleanly](/docs/developers/apps/storage#stop-cleanly).

## The page

`ui.js` runs in the app's realm, a `<webview>` guest apart from Hearthscale's window and from every other app. It reaches its backend and its own data only through the client it receives; it never sees a token or a credential. See [Build a page](/docs/developers/apps/ui).

## API versions

`api` in the manifest is the app API major the app was built for. This release is API **4**. A manifest built for an earlier major is refused wherever it is read, with the words that it has to be rebuilt.

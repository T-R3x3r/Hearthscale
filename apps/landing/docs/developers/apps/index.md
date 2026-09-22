---
title: How apps work
description: The files in an app, when its code runs, and what it may touch.
---

An app is a folder. Hearthscale reads its manifest before any of its code runs, shows the person what the app asks for, and starts the code only once the app is enabled.

## The folder

| File                   | Role                                                                      |
| ---------------------- | ------------------------------------------------------------------------- |
| `app.json`             | The [manifest](/docs/developers/apps/manifest). Required.                 |
| `backend.js`           | The backend: a CommonJS module that exports `defineApp({ activate })`.    |
| `ui.js`, `ui.css`      | The interface: an ES module whose default export receives an `AppClient`. |
| `skills/`              | Skills the app's agent can read, one folder each.                         |
| `icon.svg`, `icon.png` | The app's icon.                                                           |
| `assets/`              | Pictures and other files the app serves, such as a second icon.           |

The file names are fixed; no manifest field points at an entry file. Both halves are optional: a plugin has only a backend, and an app whose main view Hearthscale draws needs no `ui.js`. During development you can write `backend.ts` and `ui.tsx` instead, and `hearthscale dev` bundles them.

## From folder to running app

A new folder in the platform's `apps` folder is **found**: it is listed but nothing runs. Its settings page shows everything the app would be allowed to do, and enabling it records those facts. An app installed from the Marketplace is enabled at install, because the store showed the same list first.

:::figure{caption="The enable card lists what the manifest asks for, in plain words, before any code runs."}
![The settings page of a Reading list app that is not enabled, with Would allow listing network access, a folder, notifications, secrets, the model it needs and two tools, and an Enable button.](/docs/images/dev-enable-card.jpg)
:::

An update that asks for more puts the app in **needs review** and stops it until the person accepts the additions. An update that asks for the same or less applies at once. Titles and descriptions are not part of the consent; these are:

- `uses`, `disclosures`, `recommends`, `publishes`, `formats`, `extends` and `sandbox`
- what the agent needs of a model
- each tool's name, with its `mutating`, `outbound` and `grantable`
- declared schedules, the heartbeat and the models of each inference slot

An app that crashes three times in five minutes is **quarantined** until the person restarts it.

## The backend process

The backend runs in a Node process of its own, started the first time the app is needed: a conversation turn, a call from its interface, or another app using its tools. Hearthscale calls `activate(ctx)`, which must finish within 5 seconds. Register your tools and agent there, and start slower work in `ctx.onReady`.

The process runs under Node's permission model:

- It can read its own folder, its data folder and the folders the person granted it.
- It can write only its data folder, `ctx.app.dataDir`.
- It cannot start programs unless the manifest's `uses` includes `exec`, load native addons without `addons`, or start worker threads without `worker`.
- Its environment holds only `HEARTHSCALE_APP_ID`, `PATH`, `HOME`, `USERPROFILE`, `SYSTEMROOT`, `TEMP` and `TMP`.

Everything else goes through `ctx`: files the person picked, the app's store and secrets, sessions, schedules and models. See [the backend API](/docs/developers/reference/context).

When the app is disabled or updated, its process gets 2 seconds to stop: `ctx.signal` aborts, the `ctx.onDispose` handlers run, and then `deactivate`.

## The interface

`ui.js` runs in the app's own web view, apart from Hearthscale's window and from every other app. It reaches its backend and its own data only through the `AppClient` it receives; it never sees a token or a credential. See [Build views and panels](/docs/developers/apps/ui).

## API versions

`api` in the manifest is the platform API major the app was built for. This release is API **1**. A platform on another major refuses the app and says which side needs updating.

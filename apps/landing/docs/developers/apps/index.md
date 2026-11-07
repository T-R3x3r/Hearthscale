---
title: How apps work
description: Learn how apps are packaged, enabled and run in Hearthscale.
---

An app is a folder with `app.json`. Hearthscale reads the manifest and asks
the user to approve access before running code.

## Words in these pages {#words}

| Word      | What it means                                                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| window    | The Hearthscale desktop window on the computer the user works at. It shows your views and the cards, and it can run on another computer than the platform.                                                   |
| card      | A request the user answers in the window, such as the enable card or an install card. A model's entry in `ctx.models.list` is its [model card](/docs/developers/apps/models#declare-the-kinds-the-app-runs). |
| kind word | The word for what a model does, such as `chat`, `image` or `separation`.                                                                                                                                     |
| room      | Copies of your app on several computers that send each other messages. See [Rooms](/docs/developers/apps/peers).                                                                                             |

## Files in an app folder {#the-folder}

| File                   | Contents                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `app.json`             | The [manifest](/docs/developers/apps/manifest). Required.                                                      |
| `backend.js`           | The backend functions that implement the tools declared in the manifest. You can write it as `backend.ts`.     |
| `views/`               | The app's [view](/docs/developers/views) modules, each bundled into one file.                                  |
| `prompt/`              | The agent's instructions, in the files the manifest names.                                                     |
| `skills/`              | Skills the app's agent reads, one folder each.                                                                 |
| `icon.svg`, `icon.png` | The app icon.                                                                                                  |
| `assets/`              | Pictures the manifest names, such as surface icons, and the files your views read, such as sounds or data.     |
| MCP server folder      | A bundled [MCP server](/docs/developers/apps/mcp), such as `dist/`, with the files it reads next to its entry. |

Only the manifest is required. Apps using MCP tools or only core agent tools
need no backend. Headless apps have no rail or tab surface, though they can
show result views, modals, views over other programs and a view at the tray
icon.

Packaging includes the manifest, bundled backend, `prompt/`, `skills/`,
`views/`, `assets/`, icons and manifest-named view entries and server folders.
Keep prompts and skills in their named folders.

## Enable an app {#from-folder-to-running-app}

Adding an app folder discovers it as **Not enabled** (`found`). The user
reviews **Access** in app settings and enables it. If access changed
after the card was shown, they must review it again.

Marketplace installation includes this review and enables the app. Enabled
apps with rail surfaces receive rail buttons.

:::figure{caption="The enable card lists what the manifest asks for, in plain words, before any code runs."}
![The settings page of Scratch board, not enabled: what it would be allowed, such as running code in its pages, keeping its own data and running its tool when you type @, an Enable Scratch board button, and the environment it would run in.](/docs/images/dev-enable-card.jpg)
:::

## What your app asks for

Consent facts appear under **Access** in app settings, and as `facts` on
Marketplace entries. They cover:

- Environment, hosts, lifetime and `uses`.
- Agent requirements, roots and core tools; direct model requirements.
- Tools and their effects; shared tools, events and shared skill contents.
- Accounts and the kinds of account a package adds; triggers.
- Devices, view permissions, remote MCP addresses, mentions,
  recommendations, formats and asks.

Titles, descriptions and surfaces are not consent facts. Added access stops
the app in `needs-review` until accepted. Same or reduced access applies immediately.

## When an app cannot run

Unsupported environment requirements make an app unavailable with a reason.
This includes the unimplemented `vm` kind. Three crashes in five minutes
quarantine an app until re-enabled or Hearthscale restarts. Development-linked
apps are exempt.

## When the backend runs {#the-backend}

Backends use isolated JavaScript engines and platform APIs through `ctx`,
without Node built-ins. They start on demand; activation has five seconds.
Idle backends stop after one minute. Service backends start on enablement
and daemon startup.

See [Environments](/docs/developers/apps/environment), the
[backend API](/docs/developers/reference/context) and
[shutdown handling](/docs/developers/apps/storage#stop-cleanly).

## How views run {#the-views}

[Views](/docs/developers/views) run in sandboxed desktop frames and use the MCP
Apps bridge. Platform APIs require corresponding `uses` entries; layout APIs
do not. Views receive no platform credential. Hearthscale draws conversations,
composers, cards and the user's terminal in [slots](/docs/developers/views/slots).

## MCP servers in an app {#mcp-servers}

[Bundled or remote servers](/docs/developers/apps/mcp) provide tools and
`ui://` views. Bundled servers share the app's environment and receive limited Node APIs.

## App API versions {#api-versions}

```json
"api": 7
```

This release uses API **7**. Development, packaging and installation reject
other majors. Older apps must be rebuilt; apps targeting a newer major need
a newer Hearthscale. Installed incompatible apps show **Not usable** with a reason.

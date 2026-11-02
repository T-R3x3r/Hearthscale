---
title: Set up your environment
description: Install Hearthscale, start its daemon for app links, and add the SDK packages.
---

You build apps with the Hearthscale you already have installed. It includes the `hearthscale` command. To link an app while you work on it, start Hearthscale's daemon yourself with `--dev`, then open Hearthscale. The SDK packages are on npm.

## What you need

- **Hearthscale for Windows**: see [Install Hearthscale](/docs/app/start/install). The installer adds the `hearthscale` command to your user `PATH`. Open a new terminal after the install to use it.
- **Node.js** with npm, for the SDK packages and to bundle views.
- **A model**: use the [Server](/docs/server/start/install) that Hearthscale starts, or add a provider in **Settings → Providers**.

:::callout{type="info" title="On Linux"}
Hearthscale for Linux is an AppImage and doesn't add a `hearthscale` command to your `PATH`. These guides use Hearthscale for Windows.
:::

## Start the daemon for development

::::steps
:::step

### Quit Hearthscale

Quit Hearthscale from its tray icon. Closing the window leaves it running. When Hearthscale starts its own daemon, it can't link apps in development.
:::
:::step

### Start the daemon {#start-it}

```powershell
hearthscale serve --dev
```

```text
hearthp listening on 127.0.0.1:58125
data root C:\Users\you\AppData\Local\Hearthscale\platform
```

Leave the terminal open. To stop the daemon, run `hearthscale stop` in another terminal.
:::
:::step

### Open Hearthscale

Start Hearthscale from the Start menu. It connects to the daemon you started. If Hearthscale opened on its own when you signed in, quit it and do these steps again.
:::
::::

:::callout{type="info" title="Your own data"}
By default, the daemon uses Hearthscale's [data folder](/docs/developers/start/workflow#data). To keep your development data apart, set `HEARTHSCALE_DATA_ROOT` to another folder before you run `hearthscale serve --dev`. Use the same value in every shell where you run `hearthscale`. Start Hearthscale from that shell too, so it uses the same folder: `& "$env:LOCALAPPDATA\Programs\Hearthscale\Hearthscale.exe"`.
:::

## Add the SDK packages

Your first app needs neither package. Add them for editor types and React components:

| Package               | What it gives you                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@hearthscale/app`    | Types for the manifest, the backend's `ctx`, the view bridge and the slots. Type imports are removed from the build.                                             |
| `@hearthscale/app-ui` | The [UI kit](/docs/developers/views/kit): React components for the `hs-*` classes, the tokens and the Remix Icon font. You bundle the components into your view. |

```sh
npm install --save-dev @hearthscale/app
npm install @hearthscale/app-ui
```

See [Draw with React](/docs/developers/views/kit#draw-with-react) for the rest of the setup.

## Check your setup {#check-it}

With the daemon running:

```sh
hearthscale doctor
```

```text
daemon http://127.0.0.1:58125: api 3, seq 0, 0 running
fence: enforced, keychain blocked, port blocked, Enforced through a sandbox account, file permissions and a network fence: a fenced command cannot read the keychain or reach Hearthscale, and each one reaches the hosts it started with and those allowed while it runs, and the folders given to any of them until their app or conversation is removed. Apps run their own programs inside it too.
attachment 2af1bc38-19f2-4c30-b588-8b1376bbe005: commands true
environment process: files true, network true, children true, listen true
provider hearthd: hearthd, ready, 20 cards
chat: recommended (Qwen3 4B)
…
utility: recommended (Qwen3 4B)
engine hearthd 0.2.3: llama.cpp b12024 running, …; log C:\Users\you\AppData\Local\Hearthscale\inference\logs\hearthd.log
```

`api 3` is the version of the session API, which Hearthscale and the `hearthscale` command use. Apps use version `6` of the app API. The `commands true` attachment is the Hearthscale window.

If you see `no daemon is running`, start the daemon with the same `HEARTHSCALE_DATA_ROOT` as your shell. Continue with [Build your first app](/docs/developers/start/first-app).

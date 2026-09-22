---
title: Set up your environment
description: Get a source checkout, run the development desktop and add the hearthscale command.
---

You build and test extensions against the development desktop: the Hearthscale desktop app, run from a source checkout. The checkout also holds the SDK packages your code imports and the `hearthscale` command that links, packs and publishes your work.

## What you need

- **Git** and **Node.js 22.13** or later.
- **pnpm 11**. Install it with `npm install -g pnpm@11`.
- **A model.** Local models come from [Hearthscale Server](/docs/server/start/install), which must be running before you start the desktop. You can also add a provider under **Settings → Providers** once the desktop is open.

## Run the development desktop

::::steps
:::step

### Get the source

```sh
git clone https://github.com/T-R3x3r/Hearthscale.git
cd Hearthscale
pnpm install
```

:::
:::step

### Quit Hearthscale if it is installed

Quit it from its tray icon; closing the window leaves it running. An installed Hearthscale refuses development links, and the development desktop would connect to it instead of starting its own platform.
:::
:::step

### Start it

```sh
pnpm --filter @hearthscale/desktop dev
```

The first start takes a minute: it downloads Electron and builds the design system. The window opens when it is ready, and connects to the Server that is running on this computer. Leave the command running while you work.
:::
::::

:::callout{type="info" title="Your own data"}
The development desktop uses the same data folder as an installed Hearthscale, with your conversations, apps and settings. Apps you link during development are gone after it restarts; nothing else is reset.
:::

## Add the hearthscale command

The checkout runs the `hearthscale` command from its source. Make a shortcut to it in your shell profile, so that it works from any folder:

```sh tab="macOS and Linux"
alias hearthscale="node $HOME/Hearthscale/apps/hearthp/bin/hearthscale.mjs"
```

```powershell tab="Windows"
function hearthscale { node "$HOME\Hearthscale\apps\hearthp\bin\hearthscale.mjs" @args }
```

Change the path if your checkout is somewhere else. An installed Hearthscale puts a `hearthscale` command of its own on your PATH, but that one cannot build apps; the shortcut takes its place in your shell.

## Check it

With the desktop running, run:

```sh
hearthscale doctor
```

It prints the platform the desktop started, the providers and Server it sees, and one line for every app:

```text
daemon http://127.0.0.1:59912 · api 1 · seq 4037
provider hearthd · hearthd · ready · 15 models
schedules@0.3.3 · api 1 · enabled · uses scheduler,scheduler.all · ~391 tokens of own tool definitions
```

If it says `no running daemon was found`, the desktop is not running. You are ready to [build your first app](/docs/developers/start/first-app).

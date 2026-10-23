---
title: Set up your environment
description: Get a source checkout, run the development desktop, and add the hearthscale command and the SDK packages.
---

Run Hearthscale from source to develop apps. The development desktop starts `hearthp` with `--dev`, which allows app links. The same executable provides the `hearthscale` CLI. SDK packages come from npm.

## What you need

- **Git** and **Node.js 22.13** or later.
- **pnpm 11**: `npm install -g pnpm@11`.
- **Rust** from [rustup](https://rustup.rs). On Windows, install the Visual Studio C++ build tools when prompted.
- **A model**: start [Hearthscale Server](/docs/server/start/install) before the desktop, or add a provider in **Settings → Providers**.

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

Quit from the tray icon; closing the window leaves it running. Otherwise the development desktop attaches to the installed daemon, which refuses development links.
:::
:::step

### Start the development desktop {#start-it}

```sh
pnpm --filter @hearthscale/desktop dev
```

This builds the design system, UI kit and daemon, then opens the desktop. The first run also downloads Electron and takes several minutes to compile the daemon. Leave the command running.
:::
::::

:::callout{type="info" title="Your own data"}
Development uses the installed app's data folder by default. To keep it separate, set `HEARTHSCALE_DATA_ROOT` to another folder before starting. Use the same value in every shell where you run `hearthscale`.
:::

## Run the daemon without a window

From the checkout root, build the UI kit and its dependencies:

```sh
pnpm --filter @hearthscale/app-ui... build
```

Run `cargo build --release` in `apps/platform`, then start the daemon from the checkout root:

```sh
apps/platform/target/release/hearthp serve --dev
```

A desktop opened later attaches to this daemon.

## Add the hearthscale command

Add an alias or function to your shell profile, adjusting the checkout path:

```sh tab="macOS and Linux"
alias hearthscale="$HOME/Hearthscale/apps/platform/target/release/hearthp"
```

```powershell tab="Windows"
function hearthscale { & "$HOME\Hearthscale\apps\platform\target\release\hearthp.exe" @args }
```

On Windows, this takes precedence over an installed `hearthscale` command on your `PATH`.

:::callout{type="warn" title="Stop running commands before rebuilding on Windows"}
Windows cannot replace `hearthp.exe` while it runs. Before restarting the development desktop, press **Ctrl+C** to stop `hearthscale dev` and any daemon you started yourself. Otherwise the build fails with `Access is denied`.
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

With the desktop running:

```sh
hearthscale doctor
```

```text
daemon http://127.0.0.1:63499: api 3, seq 3009, 0 running
fence: enforced, keychain blocked, port blocked, Enforced through a sandbox account, file permissions and a network fence: a fenced command cannot read the keychain or reach Hearthscale, and each one reaches the hosts it started with and those allowed while it runs, and the folders given to any of them until their app or conversation is removed. Apps run their own programs inside it too.
attachment 439347e4-3966-49b7-aac3-6d2bf43b2150: commands true
environment process: files true, network true, children true, listen true
ash@5.1.0: enabled, available
provider hearthd: hearthd, ready, 20 cards
chat: recommended (Qwen3 4B)
…
utility: recommended (Qwen3 0.6B)
engine hearthd 0.1.0: llama.cpp prism-b10709-9a9394a running; log C:\Users\you\AppData\Local\Hearthscale\inference\logs\hearthd.log
```

`api 3` is the session API major version, used by the desktop and CLI. Apps use app API major `6`.

If you see `no daemon is running`, start the desktop or daemon with the same `HEARTHSCALE_DATA_ROOT` as your shell. Continue with [Build your first app](/docs/developers/start/first-app).

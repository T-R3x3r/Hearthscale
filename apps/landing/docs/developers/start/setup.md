---
title: Set up your environment
description: Get a source checkout, run the development desktop, and add the hearthscale command and the SDK packages.
---

You build and test extensions against the development desktop: the Hearthscale desktop app, run from a source checkout. The desktop starts the platform daemon, `hearthp`, in development mode, and only a daemon in development mode takes a linked app. The checkout also builds the `hearthscale` command that links, packs and publishes your work. The packages your code imports come from npm.

## What you need

- **Git** and **Node.js 22.13** or later.
- **pnpm 11**. Install it with `npm install -g pnpm@11`.
- **Rust**, installed with [rustup](https://rustup.rs). The daemon is a Rust program that the development desktop compiles. On Windows, rustup also asks for the Visual Studio C++ build tools.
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

Quit it from its tray icon; closing the window leaves it running. An installed Hearthscale runs a daemon that refuses development links, and the development desktop would attach to that daemon instead of starting its own.
:::
:::step

### Start it

```sh
pnpm --filter @hearthscale/desktop dev
```

The first start takes a while: it downloads Electron, builds the design system and compiles the daemon, which takes several minutes the first time and seconds after that. The window opens when it is ready, and connects to the Server running on this computer. Leave the command running while you work.
:::
::::

:::callout{type="info" title="Your own data"}
The development desktop uses the same data folder as an installed Hearthscale, with your conversations, apps and settings. Set `HEARTHSCALE_DATA_ROOT` to a folder of your own before starting it to keep development apart from your own work. Set it also in every shell where you run `hearthscale`, which finds the daemon through that folder.
:::

To run the daemon without a window, for example on a machine you reach over SSH, build it with `cargo build --release` in `apps/platform` and run `apps/platform/target/release/hearthp serve --dev` in the checkout instead. The desktop attaches to a daemon that is already running.

## Add the hearthscale command

The `hearthscale` command is the daemon's own program, which the development desktop builds in your checkout. Make a shortcut to it in your shell profile, so that it works from any folder:

```sh tab="macOS and Linux"
alias hearthscale="$HOME/Hearthscale/apps/platform/target/release/hearthp"
```

```powershell tab="Windows"
function hearthscale { & "$HOME\Hearthscale\apps\platform\target\release\hearthp.exe" @args }
```

Change the path if your checkout is somewhere else. On Windows, an installed Hearthscale puts a `hearthscale` command of its own on your PATH; the shortcut takes its place in your shell, so the command you run is the build of the daemon you develop against.

:::callout{type="warn" title="On Windows, stop the command before the desktop starts again"}
Each start of the development desktop builds `hearthp.exe` again, and Windows does not let a program be replaced while it runs. Stop `hearthscale dev`, and a daemon you started yourself, with Ctrl+C before you start the desktop again. Otherwise the start fails with `failed to remove file … hearthp.exe` and `Access is denied`.
:::

## Add the SDK packages

Two packages on npm help you write an app. Your first app needs neither, since Hearthscale brings the platform your code calls and loads the UI kit's styles into every view, but they give your editor the types and your React views their parts:

| Package               | What it gives you                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@hearthscale/app`    | The types of the manifest, the backend's `ctx`, the view bridge and the slots. It holds types only, and the build turns an import of it into nothing.        |
| `@hearthscale/app-ui` | The [UI kit](/docs/developers/views/kit): React parts that draw the `hs-*` classes, the tokens and the Remix Icon font. You bundle the parts into your view. |

Install them in your app's folder when you need them; [Draw with React](/docs/developers/views/kit#draw-with-react) shows the rest of a React view's setup:

```sh
npm install --save-dev @hearthscale/app
npm install @hearthscale/app-ui
```

## Check it

With the desktop running, run:

```sh
hearthscale doctor
```

It prints the daemon, the sandbox, the attached windows, the environment, every app with its state, the providers, the model each kind of work runs on, and the local engine:

```text
daemon http://127.0.0.1:63499: api 3, seq 3009, 0 running
fence: enforced, keychain blocked, port blocked, Enforced through a sandbox account, file permissions and a network fence: a fenced command cannot read the keychain or reach Hearthscale, and each one reaches the hosts it started with and those allowed while it runs, and the folders given to any of them until their app or conversation is removed. Apps run their own programs inside it too.
attachment 439347e4-3966-49b7-aac3-6d2bf43b2150: commands true
environment process: files true, network true, children true, listen false
ash@5.1.0: enabled, available
provider hearthd: hearthd, ready, 20 cards
chat: automatic (Qwen3 4B)
…
utility: automatic (Qwen3 4B)
engine hearthd 0.1.0: llama.cpp prism-b10709-9a9394a running; log C:\Users\you\AppData\Local\Hearthscale\inference\logs\hearthd.log
```

`api 3` is the major of the session API the desktop and the CLI speak; apps are built against the app API, `6`.

If it says `no daemon is running`, the desktop is not running. You are ready to [build your first app](/docs/developers/start/first-app).

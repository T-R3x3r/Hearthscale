---
title: Set up your environment
description: Get a source checkout, run the development desktop, and add the hearthscale command and the SDK packages.
---

Use the development desktop to build and try your apps. This is the Hearthscale desktop app running from a source checkout. It starts the platform daemon, `hearthp`, in development mode. Only a daemon in development mode accepts a linked app. The checkout also builds the `hearthscale` command, which links, packs and publishes your work. The packages your code imports come from npm.

## What you need

- **Git** and **Node.js 22.13** or later.
- **pnpm 11**. Install it with `npm install -g pnpm@11`.
- **Rust**, installed with [rustup](https://rustup.rs). The daemon is a Rust program, and the development desktop compiles it. On Windows, rustup also asks for the Visual Studio C++ build tools.
- **A model.** Local models come from [Hearthscale Server](/docs/server/start/install), which must be running before you start the desktop. You can also add a provider under **Settings → Providers** when the desktop is open.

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

Quit it from its tray icon. Closing the window leaves it running. An installed Hearthscale runs a daemon that refuses development links, and the development desktop would attach to that daemon instead of starting its own.
:::
:::step

### Start the development desktop {#start-it}

```sh
pnpm --filter @hearthscale/desktop dev
```

Each start builds the design system, the UI kit and the daemon. The first start also downloads Electron. Compiling the daemon takes several minutes the first time and seconds on later starts. The desktop then opens and connects to the Server running on this computer. Leave the command running while you work.
:::
::::

:::callout{type="info" title="Your own data"}
The development desktop uses the same data folder as an installed Hearthscale, with your conversations, apps and settings. To keep development apart from your own work, set `HEARTHSCALE_DATA_ROOT` to another folder before you start it. Set it also in every shell where you run `hearthscale`: the command finds the daemon through that folder.
:::

## Run the daemon without a window

To work without a desktop window, for example over SSH, run the daemon on its own. First build the UI kit and its dependencies from the checkout root:

```sh
pnpm --filter @hearthscale/app-ui... build
```

Then run `cargo build --release` in `apps/platform`. From the checkout root, start the daemon:

```sh
apps/platform/target/release/hearthp serve --dev
```

If you open the desktop later, it attaches to the running daemon.

## Add the hearthscale command

The `hearthscale` command uses the same executable as the daemon, which the development desktop builds in your checkout. To run it from any folder, add a shortcut to your shell profile:

```sh tab="macOS and Linux"
alias hearthscale="$HOME/Hearthscale/apps/platform/target/release/hearthp"
```

```powershell tab="Windows"
function hearthscale { & "$HOME\Hearthscale\apps\platform\target\release\hearthp.exe" @args }
```

Change the path if your checkout is in another folder. On Windows, an installed Hearthscale puts a `hearthscale` command on your `PATH`. The shortcut takes precedence in your shell, so you run the build of the daemon you develop against.

:::callout{type="warn" title="On Windows, stop the command before the desktop starts again"}
Each start of the development desktop builds `hearthp.exe` again, and Windows cannot replace a program while it runs. Before you start the desktop again, press **Ctrl+C** to stop `hearthscale dev` and any daemon you started yourself. Otherwise the start fails with `failed to remove file … hearthp.exe` and `Access is denied`.
:::

## Add the SDK packages

Two npm packages help you write an app. Your first app needs neither: Hearthscale provides the API your code calls and loads the UI kit's styles into every view of your package. The packages give your editor the types and your React views their components.

| Package               | What it gives you                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@hearthscale/app`    | Types for the manifest, the backend's `ctx`, the view bridge and the slots. Type imports are removed from the build.                                             |
| `@hearthscale/app-ui` | The [UI kit](/docs/developers/views/kit): React components for the `hs-*` classes, the tokens and the Remix Icon font. You bundle the components into your view. |

Install them in your app's folder when you need them. [Draw with React](/docs/developers/views/kit#draw-with-react) shows the rest of a React view's setup.

```sh
npm install --save-dev @hearthscale/app
npm install @hearthscale/app-ui
```

## Check your setup {#check-it}

With the desktop running, run:

```sh
hearthscale doctor
```

It prints the daemon, the sandbox, the attached windows, the environment, every app with its state, the providers, the model for each kind of work, and the local engine:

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

`api 3` is the major version of the session API, which the desktop and the command line use. Apps are built against major `6` of the app API.

If it prints `no daemon is running`, start the development desktop or daemon with the same `HEARTHSCALE_DATA_ROOT` as your shell. Once the command connects, you're ready to [build your first app](/docs/developers/start/first-app).

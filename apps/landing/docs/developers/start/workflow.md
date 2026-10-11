---
title: Develop and debug
description: Link your app while you work on it, find its errors, and read its log.
---

Run `hearthscale dev` to build your app and link it to the running daemon. The command watches your source folder and rebuilds the linked app each time you save.

## What `hearthscale dev` builds {#what-the-link-does}

The command copies your app into a build folder in your temp directory, never into your project, and links that copy. It builds these files and nothing else:

| In your folder                            | In the build                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `app.json`                                | Checked, then copied. A broken manifest stops the build.                                |
| `backend.ts`, or `backend.js`             | Bundled with esbuild, with everything it imports, into one ES module, `backend.js`.     |
| `views/`, `prompt/`, `skills/`, `assets/` | Copied as they are, with everything inside.                                             |
| `icon.svg`, `icon.png`                    | Copied.                                                                                 |
| The files `app.json` names                | Its icons and view entries are copied. A bundled MCP server's entry is copied as below. |

A bundled MCP server's entry is copied with the folder that holds it, such as `dist/`, when that folder is not your app's folder. The `package.json` nearest above the entry is copied too. Its `type` decides how a `.js` entry loads.

The backend runs in Hearthscale's built-in JavaScript engine, not in Node, so its bundle must hold everything it runs. Import npm packages written in plain JavaScript, and esbuild bundles them. `@hearthscale/app` holds types only, and the build turns it into an empty module. An import of a Node built-in, such as `node:fs`, fails the build with esbuild's error, `Could not resolve "node:fs"`. To run a program, declare `exec` in `uses` and call [`ctx.exec.run`](/docs/developers/apps/environment#running-programs).

Views are copied, never bundled. Build each view into one module under `views/` first, as [Build a view](/docs/developers/views#write-the-entry) explains. A bundled MCP server is copied with its folder, so build it before you link too.

## When a change takes effect

Saving any file in the folder, including files under `node_modules` or `.git`, rebuilds the linked app. The next conversation turn or tool call starts a fresh backend from the new build. A view that is already open keeps what it loaded. Close its tab and open it again to load the new module.

A linked app is enabled immediately and isn't quarantined if it crashes. A daemon started with `--dev` restores the link after a restart.

:::figure{caption="Settings shows a linked app's state and approved access."}
![The settings page of Hello Hearthscale: its chat model, Information with State Enabled, Kind App, the linked build and approved access, and its permission level.](/docs/images/dev-app-settings.jpg)
:::

## Find errors {#where-problems-show}

| Problem                                                             | Where you see it                                                                                                                                                                                      |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An invalid `app.json`                                               | The terminal. On the first build the command stops: fix the file and run it again. On a later save it prints `build failed` and keeps watching.                                                       |
| A TypeScript or bundling error                                      | The terminal, from esbuild. On the first build the command stops. On a later save it prints `build failed` and keeps watching.                                                                        |
| `activate` throws or takes longer than 5 seconds                    | The call that started the backend fails with `<app name> did not start: <reason>`. In a conversation that is the tool call, and the model reads the message. The log has an `activation failed` line. |
| A declared tool with no function, or a function with no declaration | The same: activation fails with the tool's name.                                                                                                                                                      |
| A tool throws                                                       | The tool result in the transcript. The model reads the message and can react to it.                                                                                                                   |
| `console` calls in the backend                                      | The log. `console.log`, `console.info` and `console.debug` write `INFO` lines, and `console.warn` and `console.error` write `ERROR` lines.                                                            |
| A view stays empty, or a request it sends fails                     | The view's console, in the desktop's developer tools: see [Debug a view](#views). A refused request rejects with `MCP error <code>: ` and Hearthscale's reason.                                       |
| A bundled MCP server fails                                          | The log, under the app's id, with each line the server wrote to its standard error.                                                                                                                   |

## Read the log

`hearthscale logs` follows the daemon's log. Pass an app's ID to see only its log lines:

```sh
hearthscale logs hello-hearthscale
```

```text
2026-10-09T21:30:20.316Z INFO  [app:hello-hearthscale] host started (pid 43528)
2026-10-09T21:30:22.997Z INFO  [app:hello-hearthscale] host stopped: update
2026-10-09T21:32:50.885Z ERROR [app:hello-hearthscale] activation failed: the manifest declares the tool "greet" and backend.js exports no body for it
```

The command prints the current day's log in UTC, then follows the file until you press **Ctrl+C**. You can read logs without a running daemon.

Write your own lines with `ctx.log(level, message)`. The level is `debug`, `info`, `warn` or `error`, and `debug` lines show as `INFO`. Keep secrets and personal data out of the log.

## Debug a view {#views}

A view runs in a frame of the desktop's window, so its errors and `console` lines show in the desktop's developer tools. Start the development desktop with a debugging port:

```sh
pnpm --filter @hearthscale/desktop dev --remoteDebuggingPort 9222
```

1. Open `chrome://inspect` in Chrome or Edge. The first time, add `localhost:9222` under **Configure**.
2. Find your view. Each open view is listed as a frame, `hs-view://proxy.<app id>.view/sandbox.html?view=<surface id>`. Choose **inspect**.
3. In the console's context list, pick the view's document, `view.html` on `hs-view://<app id>.view`. Now you can read its errors and run code in it.

Use the port only for development. Any program on this computer can control a window through it.

## Check the daemon and every app {#check-everything-at-once}

`hearthscale doctor` reports the daemon's status: the attached windows, the environment and what it enforces, every app with its state, the providers, the model for each kind of work, and the local engine.

```text
daemon http://127.0.0.1:63499: api 3, seq 3009, 0 running
fence: enforced, keychain blocked, port blocked, …
environment process: files true, network true, children true, listen false
ash@5.1.0: enabled, available
hello-hearthscale@0.1.0: enabled, available
provider hearthd: hearthd, ready, 20 cards
chat: automatic (Qwen3 4B)
…
```

An app that is not available shows the reason at the end of its line.

## Where Hearthscale keeps its data {#data}

The daemon keeps its data in one folder:

| System  | Platform data folder                                 |
| ------- | ---------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\platform`                |
| macOS   | `~/Library/Application Support/Hearthscale/platform` |
| Linux   | `~/.local/share/hearthscale/platform`                |

On Linux, the folder is under `XDG_DATA_HOME` when you set it. Inside the folder:

- `apps/<id>` holds installed apps.
- `skills/` holds your own skills.
- `logs/` holds one log file a day, in a folder for each month.

Set `HEARTHSCALE_DATA_ROOT` to use a different data folder. Use the same value in every shell where you run `hearthscale`, so the command can find that daemon.

Next: [how apps work](/docs/developers/apps), [the manifest](/docs/developers/apps/manifest), or [the command reference](/docs/developers/reference/cli).

---
title: Develop and debug
description: How the development link works, where errors show, and how to read the log.
---

`hearthscale dev` is the whole development loop: it builds your folder, links the build into the running daemon, and does both again every time you save.

## What the link does

The command copies your app into a build folder in your temp directory, never into your project, and links that copy. It builds these files and nothing else:

| In your folder                            | In the build                                                                                                                                                                                                                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.json`                                | Checked, then copied. A broken manifest stops the build.                                                                                                                                                                                                                    |
| `backend.ts`, or `backend.js`             | Bundled with esbuild, with everything it imports, into one ES module, `backend.js`.                                                                                                                                                                                         |
| `views/`, `prompt/`, `skills/`, `assets/` | Copied with everything inside, as they are.                                                                                                                                                                                                                                 |
| `icon.svg`, `icon.png`                    | Copied.                                                                                                                                                                                                                                                                     |
| The files `app.json` names                | Its icons and view entries are copied. A bundled MCP server's entry is copied with the folder that holds it, such as `dist/`, when that folder is not your app's folder itself, and with the `package.json` nearest above it, whose `type` decides how a `.js` entry loads. |

The backend runs in Hearthscale's own JavaScript engine, not in Node, so its bundle must hold everything it runs: import npm packages written in plain JavaScript, and esbuild bundles them. `@hearthscale/app` holds types only, and the build turns it into an empty module. An import of a Node built-in, such as `node:fs`, fails the build with esbuild's words, `Could not resolve "node:fs"`. To run a program, declare `exec` in `uses` and call [`ctx.exec.run`](/docs/developers/apps/environment#running-programs).

Views are copied, never bundled: build each view into one module under `views/` first, as [Build a view](/docs/developers/views#write-the-entry) explains. A bundled MCP server is copied with its folder, so build it before you link as well.

Saving any file in the folder, also one under `node_modules` or `.git`, rebuilds and links again. The next conversation turn or tool call starts a fresh backend from the new build. A view that is already open keeps what it loaded: close its tab and open it again to load the new module.

A linked app is enabled at once and never quarantined for crashing. The link outlives a restart of a daemon started with `--dev`, which links it again at boot.

:::figure{caption="Settings lists a linked app like any other, with its state and what it was agreed to."}
![The settings page of Hello Hearthscale: its chat model, Information with State Enabled, Kind App, the build it is linked from and what it was agreed to, and its permission level.](/docs/images/dev-app-settings.jpg)
:::

## Where problems show

| Problem                                                     | Where you see it                                                                                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An invalid `app.json`                                       | The terminal. On the first build the command stops; fix the file and run it again. On a later save it prints `build failed` and keeps watching.                                                       |
| A TypeScript or bundling error                              | The terminal, from esbuild. On the first build the command stops; on a later save it prints `build failed` and keeps watching.                                                                        |
| `activate` throws or takes longer than 5 seconds            | The call that started the backend fails with `<app name> did not start: <reason>`. In a conversation that is the tool call, and the model reads the message. The log has an `activation failed` line. |
| A declared tool with no body, or a body with no declaration | The same: activation fails with the tool's name.                                                                                                                                                      |
| A tool throws                                               | The tool result in the transcript. The model reads the message and can react to it.                                                                                                                   |
| `console.log` and `console.error` in the backend            | The log, as `INFO` and `ERROR` lines.                                                                                                                                                                 |
| A view that stays empty, or a request it sends that fails   | The view's own console, in the developer tools of the desktop; see [Debug a view](#views). A refused request rejects with Hearthscale's words.                                                        |
| A bundled MCP server that fails                             | The log, under the app's id, with each line the server wrote to its standard error.                                                                                                                   |

## Read the log

`hearthscale logs` follows the daemon's log. Give an app's ID to see only that app:

```sh
hearthscale logs hello-hearthscale
```

```text
2026-10-09T21:30:20.316Z INFO  [app:hello-hearthscale] host started (pid 43528)
2026-10-09T21:30:22.997Z INFO  [app:hello-hearthscale] host stopped: update
2026-10-09T21:32:50.885Z ERROR [app:hello-hearthscale] activation failed: the manifest declares the tool "greet" and backend.js exports no body for it
```

It shows the whole day so far, then follows the file until you press Ctrl-C.

Write your own lines with `ctx.log(level, message)`, where the level is `debug`, `info`, `warn` or `error`. Keep secrets and personal data out of the log.

## Debug a view {#views}

A view runs in a frame of the desktop's window, so its errors and its `console` lines show in the desktop's developer tools. Start the development desktop with a debugging port:

```sh
pnpm --filter @hearthscale/desktop dev --remoteDebuggingPort 9222
```

Open `chrome://inspect` in Chrome or Edge, and add `localhost:9222` under **Configure** once. Each open view is listed as a frame, `hs-view://proxy.<app id>.view/sandbox.html?view=<surface id>`: choose **inspect**, then pick your view's document, `view.html` on `hs-view://<app id>.view`, in the console's context list to read its errors and run code in it. Keep the port for development: anything on this computer can drive a window through it.

## Check everything at once

`hearthscale doctor` lists what the daemon holds: the attached windows, the environment and what it enforces, every app with its state, the providers, the model each kind of work runs on, and the local engine.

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

## Where Hearthscale keeps things {#data}

The platform keeps its data in one folder:

| System  | Platform data folder                                 |
| ------- | ---------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\platform`                |
| macOS   | `~/Library/Application Support/Hearthscale/platform` |
| Linux   | `~/.local/share/hearthscale/platform`                |

Inside it, `apps/<id>` holds installed apps, `skills/` your own skills, and `logs/` one log file a day, in a folder for each month. `HEARTHSCALE_DATA_ROOT` names another folder for a daemon of your own. Set it also in every shell where you run `hearthscale`, which finds the daemon through that folder.

Next: [how apps work](/docs/developers/apps), [the manifest](/docs/developers/apps/manifest), or [the command reference](/docs/developers/reference/cli).

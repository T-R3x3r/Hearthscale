---
title: Develop and debug
description: Link your app while you work on it, find its errors, and read its log.
---

`hearthscale dev` builds your app, links it to the running development daemon and rebuilds on each save.

## What `hearthscale dev` builds {#what-the-link-does}

The command links a build in your temp directory containing these files:

| In your folder                            | In the build                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `app.json`                                | Checked, then copied. A broken manifest stops the build.                                |
| `backend.ts`, or `backend.js`             | Bundled with esbuild, with everything it imports, into one ES module, `backend.js`.     |
| `views/`, `prompt/`, `skills/`, `assets/` | Copied as they are, with everything inside.                                             |
| `icon.svg`, `icon.png`                    | Copied.                                                                                 |
| The files `app.json` names                | Its icons and view entries are copied. A bundled MCP server's entry is copied as below. |

A bundled MCP server is copied with its containing folder, such as `dist/`, or just its entry when it sits beside `app.json`. The nearest parent `package.json` is also copied; its `type` determines how `.js` entries load.

The backend runs without Node built-ins. esbuild bundles your dependencies for the browser platform, so it uses a library's browser build, and the library's `browser` field can replace a Node built-in it imports, as `debug` does for `tty` and `util`. It replaces the type-only `@hearthscale/app` import with an empty module. An import of a built-in that nothing replaces, such as `node:fs`, fails to build. Use [`ctx.exec.run`](/docs/developers/apps/environment#running-programs) to run programs.

Build [views](/docs/developers/views#write-the-entry) and bundled MCP servers before linking: `dev` copies them without bundling.

## When a change takes effect

Saving a file rebuilds the app, except files in hidden folders, such as `.git`, and in `node_modules`. A rebuild that changes no file of the package links nothing again. The next turn or tool call starts the rebuilt backend. Each open view of the app loads again in its place, in a tab, a slot, a modal, an overlay or a popover, on its path and its conversation, with the state it saved last.

`dev` asks for the link in the terminal. When its input is not a terminal, as when an agent runs it, it leaves the question to the card in the desktop window.

Development links are enabled immediately, aren't quarantined after crashes, and are restored when the daemon restarts with `--dev`.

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

Follow all logs with `hearthscale logs`, or filter by app ID:

```sh
hearthscale logs hello-hearthscale
```

```text
2026-10-09T21:30:20.316Z INFO  [app:hello-hearthscale] host started (pid 43528)
2026-10-09T21:30:22.997Z INFO  [app:hello-hearthscale] host stopped: update
2026-10-09T21:32:50.885Z ERROR [app:hello-hearthscale] activation failed: the manifest declares the tool "greet" and backend.js exports no body for it
```

The command prints today's log in UTC and follows it until **Ctrl+C**. It works without a running daemon.

Write logs with `ctx.log(level, message)`: `debug`, `info`, `warn` or `error`. Debug entries display as `INFO`. Keep secrets and personal data out of logs.

## Debug a view {#views}

Start the desktop with a debugging port:

```sh
pnpm --filter @hearthscale/desktop dev --remoteDebuggingPort 9222
```

1. Open `chrome://inspect` in Chrome or Edge. Add `localhost:9222` under **Configure**.
2. Find the frame `hs-view://proxy.<app id>.view/sandbox.html?view=<surface id>` and choose **inspect**.
3. In the console's context list, select `view.html` on `hs-view://<app id>.view` to read errors and run code.

Use this port only for development: any local program can control the window through it.

## Check the daemon and every app {#check-everything-at-once}

Run [`hearthscale doctor`](/docs/developers/reference/cli#doctor) to see daemon, sandbox, app, provider and model status. Unavailable apps show a reason.

## Where Hearthscale keeps its data {#data}

| System  | Platform data folder                                 |
| ------- | ---------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\platform`                |
| macOS   | `~/Library/Application Support/Hearthscale/platform` |
| Linux   | `~/.local/share/hearthscale/platform`                |

On Linux, `XDG_DATA_HOME` overrides the parent folder. Inside the data folder:

- `apps/<id>`: installed apps.
- `skills/`: your skills.
- `logs/`: daily logs grouped by month.

To use another folder, set `HEARTHSCALE_DATA_ROOT` to the same value in every shell running `hearthscale`.

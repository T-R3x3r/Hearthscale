---
title: Develop and debug
description: How the development link works, where errors show, and how to read the log.
---

`hearthscale dev` is the whole development loop: it builds your folder, links the build into the running daemon, and does both again every time you save.

## What the link does

The command copies your app into a build folder in your temp directory, never into your project, and links that copy. It copies these files and nothing else:

| In your folder                            | In the build                                                                                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.json`                                | Checked, then copied. A broken manifest stops the build.                                                                                                                        |
| `backend.ts`, or `backend.js`             | `backend.ts` is bundled with esbuild into `backend.js`.                                                                                                                         |
| `ui.tsx` or `ui.ts`, or `ui.js`           | A TypeScript page is bundled into one ES module, `ui.js`.                                                                                                                       |
| `ui.css`, `icon.svg`, `icon.png`          | Copied.                                                                                                                                                                         |
| `prompt/`, `skills/`, `assets/`, `views/` | Copied with everything inside.                                                                                                                                                  |
| The files `app.json` names                | Its icons and view entries are copied. A bundled MCP server's entry is copied with the folder that holds it, such as `dist/`, when that folder is not your app's folder itself. |

Anything else your code needs must be bundled. Write the backend as `backend.ts` and import npm packages written in plain JavaScript: esbuild bundles them, and only `@hearthscale/app` stays outside. The backend runs under Node's permission model, so it cannot start a process or a worker thread or load a native addon, and a package that does fails when it runs. To run a program, declare `exec` in `uses` and call [`ctx.exec.run`](/docs/developers/apps/environment#running-programs). A plain `backend.js` is copied alone, so it cannot `require` a second file of yours.

Saving any file in the folder, also one under `node_modules` or `.git`, rebuilds and links again. The next conversation turn, tool call or page starts a fresh backend from the new build. A page that is already open keeps what it loaded: open the app again to load a new `ui.js`.

A linked app is enabled at once and never quarantined for crashing. The link outlives a restart of a daemon started with `--dev`, which links it again at boot.

:::figure{caption="Settings → Apps lists a linked app like any other, with its state and what it was agreed to."}
![The settings page of Hello Hearthscale: its chat model, Information with State Enabled, the build it is linked from and what it was agreed to, and its permission level.](/docs/images/dev-app-settings.jpg)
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

## Read the log

`hearthscale logs` follows the daemon's log. Give an app's ID to see only that app:

```sh
hearthscale logs hello-hearthscale
```

```text
2026-09-25T01:38:08.244Z INFO  [app:hello-hearthscale] enabled
2026-09-25T01:40:12.246Z ERROR [app:hello-hearthscale] activation failed: the manifest declares the tool "greet" and backend.js exports no body for it
```

Write your own lines with `ctx.log(level, message)`, where the level is `debug`, `info`, `warn` or `error`. Keep secrets and personal data out of the log.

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

Inside it, `apps/<id>` holds installed apps, `skills/` your own skills, and `logs/` one log file a day. `HEARTHSCALE_DATA_ROOT` names another folder for a daemon of your own. Set it also in every shell where you run `hearthscale`, which finds the daemon through that folder.

Next: [how apps work](/docs/developers/apps), [the manifest](/docs/developers/apps/manifest), or [the command reference](/docs/developers/reference/cli).

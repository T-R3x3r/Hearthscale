---
title: Develop and debug
description: How the development link works, where errors show, and how to read the log.
---

`hearthscale dev` is the whole development loop: it builds your folder, links the build into the running desktop, and does both again every time you save.

## What the link does

The command copies your app into a build folder in your temp directory, never into your project, and links that copy. It copies these files and nothing else:

| In your folder                   | In the build                                             |
| -------------------------------- | -------------------------------------------------------- |
| `app.json`                       | Checked, then copied. A broken manifest stops the build. |
| `backend.ts`, or `backend.js`    | `backend.ts` is bundled with esbuild into `backend.js`.  |
| `ui.tsx` or `ui.ts`, or `ui.js`  | A TypeScript UI is bundled into one ES module, `ui.js`.  |
| `ui.css`, `icon.svg`, `icon.png` | Copied.                                                  |
| `skills/`, `assets/`             | Copied with everything inside.                           |

Anything else your code needs must be bundled. Write the backend as `backend.ts` and import npm packages freely: esbuild bundles them, and only `@hearthscale/app` stays outside. A plain `backend.js` is copied alone, so it cannot `require` a second file of yours.

Saving any file in the folder rebuilds and links again; `node_modules` and `.git` are ignored. The next conversation turn, tool call or view starts a fresh backend from the new build. A view that is already open keeps the page it loaded: close it and open it again to load a new `ui.js`.

A linked app is enabled at once and never quarantined for crashing. The link lasts until the desktop restarts.

:::figure{caption="Settings → Apps lists a linked app like any other, with its state and what it was granted."}
![The settings page of Hello Hearthscale: its model requirement, Information with State Enabled, and Agreed to.](/docs/images/dev-app-settings.jpg)
:::

## Where problems show

| Problem                                          | Where you see it                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| An invalid `app.json`                            | The terminal. The command stops; fix the file and run it again.                                                                |
| A TypeScript or bundling error                   | The terminal, from esbuild. The command stops.                                                                                 |
| `activate` throws or takes longer than 5 seconds | The conversation: the turn fails with `failed to start: …`. The log and the app's page under **Settings → Apps** say the same. |
| A tool throws                                    | The tool result in the transcript. The model reads the message and can react to it.                                            |
| `console.log` and `console.error` in the backend | The log, as `INFO` and `ERROR` lines.                                                                                          |

## Read the log

`hearthscale logs` prints today's log and follows it. Give an app's ID to see only that app:

```sh
hearthscale logs hello-hearthscale
```

```text
2026-09-22T23:00:07.199Z INFO  [app:hello-hearthscale] Greeted Linus
2026-09-22T23:17:12.246Z ERROR [app:hello-hearthscale] failed to start: Cannot read properties of undefined (reading 'theme')
```

Write your own lines with `ctx.log(level, message)`, where the level is `debug`, `info`, `warn` or `error`. Keep secrets and personal data out of the log.

## Check everything at once

`hearthscale doctor` lists what the running desktop sees: its providers, the local Server, and every app and connector with its state, its capabilities and how many tokens its tool definitions cost.

```text
daemon http://127.0.0.1:59912 · api 1 · seq 4037
provider hearthd · hearthd · ready · 15 models
hello-hearthscale@0.1.0 · api 1 · enabled · ~28 tokens of own tool definitions
greeting-tools@0.1.0 · api 1 · enabled · ~28 tokens of own tool definitions
connector greeting-tools · connected · 1 tool · ~51 tokens when bound
```

An app that failed shows `· ERROR` and the reason at the end of its line.

## Where Hearthscale keeps things {#data}

The platform keeps its data in one folder:

| System  | Platform data folder                                 |
| ------- | ---------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\platform`                |
| macOS   | `~/Library/Application Support/Hearthscale/platform` |
| Linux   | `~/.local/share/hearthscale/platform`                |

Inside it, `apps/<id>` holds installed apps, `app-data/<id>` each app's own data, `skills/` your own skills, and `logs/` one log file a day. The development desktop uses the same folder as an installed Hearthscale.

Next: [how apps work](/docs/developers/apps), [the manifest](/docs/developers/apps/manifest), or [the command reference](/docs/developers/reference/cli).

---
title: Command reference
description: Every hearthd command, and how scripts use them.
---

| Command                                                                    | What it does                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `hearthd`                                                                  | Open the [dashboard](/docs/cli/start/dashboard).                   |
| `hearthd run [--setup <address>]`                                          | [Serve](/docs/cli/use/serve) in this terminal.                     |
| `hearthd status`                                                           | What the Server does.                                              |
| `hearthd stop`                                                             | Stop the Server on this computer.                                  |
| `hearthd update [--check]`                                                 | [Install the newest version](/docs/cli/start/install#update).      |
| `hearthd logs [-n N] [--follow]`                                           | The Server's log, in UTC.                                          |
| `hearthd service` `install`, `status`, `uninstall`                         | [Start the Server](/docs/cli/use/serve#service) with your session. |
| `hearthd models` `list`, `search`, `install`, `import`                     | [Find and install models](/docs/cli/use/models).                   |
| `hearthd models` `load`, `unload`, `cancel`, `delete`                      | Load, unload, stop a download, delete.                             |
| `hearthd models folder [<folder>]`                                         | Show the [models folder](/docs/cli/use/models#folder), or move it. |
| `hearthd runtime` `list`, `install`, `remove`, `check`, `update`, `cancel` | [Runtime builds](/docs/cli/use/runtime).                           |
| `hearthd access`, or with `allow`, `refuse`, `revoke` or `manage`          | [Other computers](/docs/cli/use/access).                           |
| `hearthd requests` `list`, `approve`, `deny`, `cancel`, `forget`           | [Install requests](/docs/cli/use/access#requests).                 |
| `hearthd account`, or with `link` or `unlink`                              | [Your Hearthscale account](/docs/cli/use/account).                 |
| `hearthd huggingface`, or with `set` or `clear`                            | The [Hugging Face token](/docs/cli/use/account#token).             |
| `hearthd telemetry`, or with `on`, `off` or `sent`                         | [Usage data](/docs/app/settings/privacy#share-reports).            |
| `hearthd id`                                                               | This Server's endpoint id.                                         |
| `hearthd token`                                                            | The token the [local API](/docs/cli/use/serve#api) asks for.       |
| `hearthd hello`, `hearthd chat --model <id> <prompt>`                      | Check that the Server answers; send one chat prompt.               |

`hearthd <command> --help` explains a command and its options, and `hearthd --version` prints the version.

`hello` and `chat` reach the Server on this computer. With `--node <endpoint id>`, they reach a Server on another computer instead, which must allow this one: `hearthd id --client` prints the id to allow.

## In scripts {#scripts}

- `hearthd status`, `hearthd access`, `models list`, `models search`, `models folder`, `runtime list` and `requests list` take `--json` and print the Server's own data. `telemetry sent` always prints JSON.
- `models install`, `models delete` and `runtime remove` ask first. In a script, add `--yes` (or `-y`): without it, the command stops with an error, because no one can answer. `runtime install` and `runtime update` do not ask.
- A command that picks from a list in a terminal needs the name in a script, such as `hearthd models load hearthscale/qwen3-4b`. A computer in `access` and a request in `requests` can be named by the first characters of their id, as long as only one matches.
- `hearthd` with no command needs a terminal. In a script, use the commands.
- Output to a file or a pipe has no colour and keeps every column whole. `NO_COLOR` turns colour off in a terminal too.
- A command that fails prints the reason and exits with status 1. A command with a wrong option or argument exits with status 2.

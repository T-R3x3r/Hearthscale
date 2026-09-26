---
title: Command reference
description: Every hearthd command, and how scripts use them.
---

| Command                                                          | What it does                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| `hearthd`                                                        | Open the [dashboard](/docs/cli/start/dashboard).                   |
| `hearthd run`                                                    | [Serve](/docs/cli/use/serve) in this terminal.                     |
| `hearthd status`                                                 | What the Server does.                                              |
| `hearthd stop`                                                   | Stop the Server on this computer.                                  |
| `hearthd logs [-n N] [--follow]`                                 | The Server's log, in UTC.                                          |
| `hearthd service` `install`, `status`, `uninstall`               | [Start the Server](/docs/cli/use/serve#service) with your session. |
| `hearthd models` `list`, `search`, `install`, `import`           | [Find and install models](/docs/cli/use/models).                   |
| `hearthd models` `load`, `unload`, `cancel`, `delete`            | Load, unload, stop a download, delete.                             |
| `hearthd runtime` `list`, `install`, `use`, `remove`, `check`    | [Runtime builds](/docs/cli/use/runtime).                           |
| `hearthd access`, or with `allow`, `refuse` or `revoke`          | [Other computers](/docs/cli/use/access).                           |
| `hearthd requests` `list`, `approve`, `deny`, `cancel`, `forget` | [Install requests](/docs/cli/use/access#requests).                 |
| `hearthd account`, or with `link` or `unlink`                    | [Your Hearthscale account](/docs/cli/use/account).                 |
| `hearthd huggingface`, or with `set` or `clear`                  | The [Hugging Face token](/docs/cli/use/account#token).             |
| `hearthd id`                                                     | This Server's endpoint id.                                         |
| `hearthd hello`, `hearthd chat`                                  | Check that the Server answers; send one chat prompt.               |

`hearthd <command> --help` explains a command and its options.

## In scripts {#scripts}

- Every listing takes `--json` and prints the Server's own data.
- A command that downloads or deletes asks first. In a script, add `--yes`.
- A command that picks from a list in a terminal needs the name in a script, such as `hearthd models load hearthscale/qwen3-4b`.
- Output to a file or a pipe has no colour and keeps every column whole. `NO_COLOR` turns colour off in a terminal too.
- A command that fails prints the reason and exits with status 1.

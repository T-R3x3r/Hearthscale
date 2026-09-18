---
title: Command line
description: The hearthscale command that ships with the app, what each of its commands does, and where it runs from.
---

Every install of Hearthscale carries one command, `hearthscale`. It finds
the running platform on this machine and talks to it, so nothing has to be
started first: open a terminal and type.

```sh
hearthscale doctor
```

## Where it lives

::::tabs
:::tab{title="Windows"}
`bin\hearthscale.cmd` under the install folder, `%LOCALAPPDATA%\Programs\Hearthscale`.
The installer puts that folder on your PATH.
:::
:::tab{title="Linux"}
`bin/hearthscale` beside the AppImage's payload. The one-line install puts it
on your PATH; a bare AppImage does not.
:::
::::

## Commands

| Command                                 | What it does                                                             |
| --------------------------------------- | ------------------------------------------------------------------------ |
| `hearthscale doctor`                    | The catalogue: every app's state, its capabilities and its budgets.      |
| `hearthscale logs [app]`                | Tails the platform's log, or one app's lines of it.                      |
| `hearthscale dev [dir]`                 | Dev-links an app folder; rebuilds and re-links it on every change.       |
| `hearthscale pack [dir]`                | Writes an app's distributable folder with its checksum manifest.         |
| `hearthscale connector login <id>`      | Hosts a connector's sign-in on this machine.                             |
| `hearthscale sandbox status`            | What the sandbox on this machine can do.                                 |
| `hearthscale sandbox setup`             | The one elevated step Windows needs before commands run fenced.          |
| `hearthscale fsck`                      | Checks every session log and the index. It repairs nothing.              |

:::callout{type="info" title="Building apps"}
`dev` and `pack` build an app's sources, which needs the [app
toolchain](/docs/app/use/apps). The other commands run from any install.
:::

## Reading the platform

The command reaches the platform through the same door the app uses: the
discovery file names the port, and the keychain holds the token. Nothing is
typed in and nothing is stored twice. If the platform is not running,
`doctor` says so and exits.

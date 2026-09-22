---
title: The hearthscale command
description: Every command of the developer CLI, and what each one prints.
---

`hearthscale` links, packs and publishes extensions, and checks the running platform. Run it from your checkout, as [set up](/docs/developers/start/setup#add-the-hearthscale-command); the commands that build an app need the checkout. It finds the running desktop on its own and takes no options.

| Command                              | What it does                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| `hearthscale dev [folder]`           | Links an app folder into the development desktop and relinks it on every save.      |
| `hearthscale pack [folder]`          | Writes the release zip of an app, plugin or theme, or of every package in a folder. |
| `hearthscale publish [folder]`       | Packs, tags the commit and creates the GitHub release.                              |
| `hearthscale doctor`                 | Lists the platform, its providers, the Server, and every app and connector.         |
| `hearthscale logs [app]`             | Prints today's log and follows it, or only one app's lines.                         |
| `hearthscale fsck`                   | Checks every conversation log and the index. It repairs nothing.                    |
| `hearthscale account [link\|unlink]` | Shows, links or unlinks the Hearthscale account of this computer.                   |
| `hearthscale connector login <id>`   | Signs a connector in from a computer with no desktop window.                        |
| `hearthscale sandbox status\|setup`  | Shows what the sandbox enforces; `setup` runs the one elevated Windows step.        |

`folder` is the current folder when you leave it out. A command that needs the desktop and finds none prints `no running daemon was found`.

## dev

```text
link C:\Users\you\AppData\Local\Temp\hearthscale-build-6ba4c09a
into http://127.0.0.1:59912? [y/N] y
linked hello-hearthscale from C:\Users\you\hello-hearthscale
watching for changes — Ctrl+C stops
rebuilding (backend.js)
linked hello-hearthscale from C:\Users\you\hello-hearthscale
```

It builds the folder into your temp directory, asks once, and links the build. It needs the development desktop: an installed Hearthscale answers `dev-link refused: the daemon was not started with --dev`. See [Develop and debug](/docs/developers/start/workflow).

## pack

```text
imports: @hearthscale/app
packed 2 files into C:\Users\you\greeting-tools-0.1.0.zip
release tag: 0.1.0
facts the listing publishes:
  publishes:greeting-tools
  tool:greet:::
```

It builds the package as `dev` does and writes `<id>-<version>.zip` beside the folder. `imports` lists what the backend requires from outside the zip; `facts` are the permissions the listing will show. A folder with no manifest of its own is packed package by package. See [Package an extension](/docs/developers/publish/packaging).

## publish

It needs the [GitHub CLI](https://cli.github.com/), signed in, and a repository with no uncommitted changes. In order, it:

1. packs the folder;
2. stops if the tag already exists;
3. pushes the current branch to `origin`;
4. tags the commit with the version and pushes the tag;
5. creates the GitHub release with the zips attached.

```text
published https://github.com/you/greeting-tools/releases/tag/0.1.0
the Marketplace reads it within five minutes
```

A zip written inside the repository is an uncommitted change for the next run: add `*.zip` to `.gitignore`.

## logs

Lines look like `2026-09-22T23:00:07.199Z INFO  [app:hello-hearthscale] Greeted Linus`. The source in brackets is `app:<id>` for an app, and `market`, `scheduler` or `account` for the platform's own parts. It follows today's file by UTC date; start it again after midnight UTC.

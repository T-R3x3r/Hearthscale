---
title: The hearthscale command
description: Every command of the CLI, and what each one prints.
---

`hearthscale` is the daemon and its command line in one program. `serve` runs the daemon; every other command is a client of the running daemon, except the ones marked **alone**, which need none: `logs` and `fsck` read the data root themselves, and `pack`, `publish` and `import` work on your folder. Run the build of your checkout, as [set up](/docs/developers/start/setup#add-the-hearthscale-command). The bundler travels beside the program, so the `hearthscale` command of an installed Hearthscale packs, publishes and imports as well; `dev` needs a daemon started with `--dev`.

| Command                                                      | What it does                                                                                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hearthscale serve [--data-root <dir>] [--port <n>] [--dev]` | Runs the daemon on a data root. `--dev` admits development links.                                                                                     |
| `hearthscale stop`                                           | Asks the daemon to close.                                                                                                                             |
| `hearthscale doctor`                                         | The daemon and what it holds: attachments, the environment, every app, the providers, what each kind runs on, the engine.                             |
| `hearthscale authority`                                      | Prints the authority log, one line per act with the answering principal, then follows it until Ctrl-C.                                                |
| `hearthscale model role <kind> [card]`                       | Shows what a kind runs on and the cards of that kind, or sets its role.                                                                               |
| `hearthscale level [app] [level] [--confirm]`                | Shows the permission levels, or one app's, or sets one. See [level](#level).                                                                          |
| `hearthscale account [link\|unlink\|cancel]`                 | Shows, links or unlinks the Hearthscale account of this computer; `cancel` stops a link that waits for approval.                                      |
| `hearthscale connector login <id>`                           | Signs a connector in from a computer with no desktop window. See [connector login](#connector-login).                                                 |
| `hearthscale chat <text>`                                    | One completion on the chat model this computer runs, streamed to the terminal.                                                                        |
| `hearthscale dev [folder]`                                   | Links an app folder into the daemon and relinks it on every save.                                                                                     |
| `hearthscale logs [app]`                                     | Follows the daemon's log, or only the lines of one app or connector, by its id. **Alone.**                                                            |
| `hearthscale pack [folder]`                                  | Writes the release zips of an app, a headless app, a connector, a theme, or of every package in a folder. **Alone.**                                  |
| `hearthscale publish [folder]`                               | Packs, tags the commit and creates the GitHub release. **Alone.**                                                                                     |
| `hearthscale import <folder>`                                | Writes the `app.json` of a ChatGPT app's folder and lists what it could not carry. See [Port an OpenAI app](/docs/developers/start/port). **Alone.**  |
| `hearthscale sandbox status\|setup`                          | Shows what the sandbox enforces, from the running daemon, or by its own checks when none runs. `setup` runs the one elevated Windows step, **alone**. |
| `hearthscale fsck`                                           | Checks and repairs a data root while no daemon runs it. **Alone.**                                                                                    |

`folder` is the current folder when you leave it out. `HEARTHSCALE_DATA_ROOT` names the data root every command uses. A command that needs the daemon and finds none prints `no daemon is running on …`.

`hearthscale` alone, `hearthscale help` and `--help` after any command print the usage line, which lists every command. A command that fails prints its reason and exits with status 1; so does a word that names no command, after the usage line.

## dev

```text
Link C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68 as an app on this daemon? [y/N] y
linked hello-hearthscale@0.1.0+0 from C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68
watching C:\Users\you\hello-hearthscale; press Ctrl-C to stop
hello-hearthscale: enabled
rebuilt
hello-hearthscale: enabled
```

It builds the folder into your temp directory, asks once, and links the build. The first link of a path raises a card in the desktop window as well; whichever answers first counts. It needs a daemon started with `--dev`, which the development desktop starts. See [Develop and debug](/docs/developers/start/workflow).

## connector login

```text
Sign in to scratch-vault at https://auth.example.com? [y/N] y
sign in at https://auth.example.com/authorize?response_type=code&client_id=…
scratch-vault is signed in
```

It asks in the terminal what the sign-in card asks; an open desktop window shows the card as well, and whichever answers first counts. It then opens your browser at the sign-in page and waits ten minutes for the browser to come back to this computer. A server that gives a code instead prints the address and the code, and the daemon finishes the sign-in once you have entered the code there.

## pack

```text
packed 2 files into C:\Users\you\greeting-tools-0.1.0.zip
release tag: 0.1.0
facts the listing publishes:
  capability:tool:greet
  environment:process
  tool:greet
```

It builds the package as `dev` does and writes `<id>-<version>.zip` beside the package's folder; a folder of packages gets each package's zip inside it. The facts are the consent facts the listing will show. A folder with no manifest of its own is packed package by package. See [Package an app](/docs/developers/publish/packaging).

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

The Marketplace reads the releases of the repositories submitted to it, every five minutes, so the last line holds once you have [submitted the repository](/docs/developers/publish). A zip written inside the repository is an uncommitted change for the next run: add `*.zip` to `.gitignore`.

## logs

Lines look like `2026-10-09T21:30:20.316Z INFO  [app:hello-hearthscale] host started (pid 43528)`. The source in brackets is `app:<id>` for an app, `connector:<id>` for a connector, and a part's name for the daemon's own parts. It prints the day's lines so far, then follows the file, also across midnight UTC. A control character in a line, which an app or a page may have written, prints escaped, so it cannot act on your terminal; `authority` prints its lines the same way.

## doctor

```text
daemon http://127.0.0.1:64455: api 3, seq 8010, 0 running
fence: enforced, keychain blocked, port blocked, …
attachment 389c5252-…: commands true
environment process: files true, network true, children true, listen false
hello-hearthscale@0.1.0: enabled, available
provider hearthd: hearthd, ready, 20 cards
chat: automatic (Qwen3 4B)
embedding: automatic (nomic embed text v1.5)
…
utility: automatic (Qwen3 4B)
engine hearthd 0.1.0: llama.cpp b11076 running, …; log …
```

An app that is not available shows the reason at the end of its line. A kind the daemon picks a model for on its own reads `automatic` with the model's name; a kind you set a role for names its model; a kind nothing can run gives the reason.

Each check waits at most ten seconds for the daemon or the engine to answer. An engine that does not answer reads `engine hearthd not answering (no answer within 10 s)`, and a daemon that does not answer ends the command with a line that says what did not answer. A data root whose path names Dropbox, OneDrive, Google Drive or iCloud adds a last line, `PROBLEM the data root … sits inside a synced folder`, and the command exits with status 1.

## model role

```text
chat: automatic (Qwen3 4B)
  Qwen3 4B (hearthd/hearthscale/qwen3-4b): ready, 16384 tokens, tools
  Qwen3 0.6B (hearthd/hearthscale/qwen3-0.6b): ready, 8192 tokens, tools
```

Each card shows its name, its id, and what it can do. Give a card's id to set the role; `utility` is the model the daemon's own work runs on, and it reads `automatic` with the chat model's name while you set none.

## level

With no argument, `level` prints the level every app follows and each app that sets its own; with an app, that app's level. A level after the app sets it: `supervised`, `auto`, `full` or `bypass`, or `global` to make the app follow the global level again.

```text
global: Supervised
ash: Auto
```

`bypass` prints the warning the window shows before Bypass all permissions and changes nothing; run it again with `--confirm` to set it. See [the permission levels](/docs/developers/apps/permissions#levels).

## chat

While the Server loads the model, `chat` prints `Loading Qwen3 4B into memory, 40 %` on one line, then the answer as it streams, and last the tokens it used and why it stopped:

```text
Two plus two is four.
(100 in, 10 out, end_turn)
```

A chat role that nothing can run ends the command with the reason, as `doctor` gives it.

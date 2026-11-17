---
title: hearthscale CLI
description: hearthscale commands, arguments, output and exit status.
---

`hearthscale` runs the platform daemon and provides the command-line client. Start the daemon with `serve`. Most other commands connect to it; commands marked **Standalone** don't need a running daemon. `logs`, `fsck`, `backup` and `restore` read or write the data root, `pack`, `publish` and `import` work on your folder, and `pair` with an endpoint id reaches the other device directly.

The Windows installer adds the command to your user `PATH`. See [Set up your environment](/docs/developers/start/setup). The command includes the bundler and the JavaScript host, so `dev`, `pack`, `publish` and `import` need nothing else. `dev` needs a daemon started with `--dev`.

| Command                                                      | What it does                                                                                                                                                                 |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hearthscale serve [--data-root <dir>] [--port <n>] [--dev]` | Starts the daemon using the selected data root. Uses a free port unless you set `--port`. `--dev` allows development links.                                                  |
| `hearthscale stop`                                           | Asks the daemon to close.                                                                                                                                                    |
| `hearthscale doctor`                                         | Reports the daemon's state: attachments, the sandbox, each environment, every app, the providers, what each kind runs on, and the engine.                                    |
| `hearthscale authority`                                      | Prints the authority log, one line per act and who did it, then follows it until Ctrl-C.                                                                                     |
| `hearthscale cards [<card> <option>\|no]`                    | Lists the open cards with their options, or answers one with an option or `no`.                                                                                              |
| `hearthscale model role <kind> [card]`                       | Lists the model role and available cards for a kind, or assigns a card to that role.                                                                                         |
| `hearthscale model-api [on\|off\|new-token]`                 | Shows the model API's switch, address, token and models, turns it on or off, or replaces the token. See [launch](#launch).                                                   |
| `hearthscale launch <tool> [--model <id>] [-- <arguments>]`  | Starts a coding tool, `claude` (Claude Code) or `codex` (Codex), in the current folder on a model of your Hearthscale Servers, through the model API. See [launch](#launch). |
| `hearthscale level [app] [level] [--confirm]`                | Lists permission levels, shows one app's level, or sets it. See [level](#level).                                                                                             |
| `hearthscale account [link\|unlink\|cancel]`                 | Shows, links or unlinks the Hearthscale account of this device. The installed Server signs in and out with it. `cancel` stops a link that waits for approval.                |
| `hearthscale connector login <id>`                           | Signs a connector in from a device with no desktop window. See [connector login](#connector-login).                                                                          |
| `hearthscale app login <app>`                                | Signs an app in to a service from a device with no desktop window. See [app login](#app-login).                                                                              |
| `hearthscale chat <text>`                                    | Runs one completion on the model of the chat role, and streams it to the terminal.                                                                                           |
| `hearthscale dev [dir]`                                      | Links an app folder into the daemon, and links it again on every save.                                                                                                       |
| `hearthscale logs [app]`                                     | Follows the daemon's log, or only the lines of one app or connector, by its id. **Standalone.**                                                                              |
| `hearthscale pack [dir]`                                     | Writes the release zips of an app, a headless app, a connector, a theme, or of every package in a folder. **Standalone.**                                                    |
| `hearthscale publish [dir]`                                  | Packs, tags the commit and creates the GitHub release. **Standalone.**                                                                                                       |
| `hearthscale import <dir>`                                   | Writes the `app.json` of a ChatGPT app's folder and lists what it could not carry over. See [Port an OpenAI app](/docs/developers/start/port). **Standalone.**               |
| `hearthscale sandbox status`                                 | Shows what the sandbox enforces, from the running daemon, or from a local check when none runs, **Standalone**.                                                              |
| `hearthscale fsck`                                           | Checks and repairs a data root while no daemon runs on it. **Standalone.**                                                                                                   |
| `hearthscale backup <file>`                                  | Writes the profile of the data root and the shared settings to a `.tar.gz` file while no daemon runs on it. See [backup and restore](#backup). **Standalone.**               |
| `hearthscale restore [--replace] <file>`                     | Unpacks a backup into an empty data root, or with `--replace` in place of the profile there, while no daemon runs on it. See [backup and restore](#backup). **Standalone.**  |
| `hearthscale pair [endpoint id]`                             | With an endpoint id, pairs this device with another, so it can drive that device's Hearthscale, **Standalone**. Alone, lists the pairings. See [pair](#pair).                |
| `hearthscale unpair <device>`                                | Forgets a paired device on both sides. See [pair](#pair).                                                                                                                    |

`dir` is the current folder when you leave it out. `HEARTHSCALE_DATA_ROOT` names the data root for every command that uses one, and `serve --data-root` overrides it.

`hearthscale --on <device> <command>` runs `stop`, `authority`, `cards`, `model`, `level`, `account`, `connector`, `app` or `chat` on a device this one drives. See [pair](#pair).

If a command needs the daemon and finds none, it fails with ``no daemon is running on <data root>; start one with `hearthscale serve` ``. If the daemon that the data root names does not answer, it fails with `the daemon named in <data root> does not answer on <url>: <reason>`.

## Usage and exit status {#usage}

- `hearthscale` alone, `hearthscale help`, and `--help` or `-h` after any command print the usage line, which lists every command. They exit with status 0.
- An unknown command prints the usage line and exits with status 1. Rejected command arguments also exit with status 1.
- A flag with no value fails with `<flag> needs a value`, such as `--port needs a value`.
- A command that fails prints its reason on standard error and exits with status 1.
- These commands also exit with status 1 when they report a problem: `doctor` when the data root is in a synced folder, `fsck` when it finds a problem, `level <app> bypass` without `--confirm`, `sandbox status` when the sandbox is not enforced, `model-api` when the model API's port does not listen, `account link` when the link ends without approval, `app login` when the app is not signed in, `import` when the new `app.json` needs fixes, and `serve` when another daemon holds the data root (it prints `refused: <holder>`).

## Link an app for development (`dev`) {#dev}

```text
Link C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68 as an app on this daemon? [y/N] y
linked hello-hearthscale@0.1.0+0 from C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68
watching C:\Users\you\hello-hearthscale; press Ctrl-C to stop
hello-hearthscale: enabled
rebuilt
hello-hearthscale: enabled
```

`dev` builds the folder into your temp directory, asks once, and links the build. The first link of a path also shows a card in the desktop window, and the first answer counts. When standard input is not a terminal, as for a command an agent or a script runs, `dev` prints `Link <folder> as an app on this daemon? Answer its card in a window.` and waits for the card. If a rebuild fails, the command prints `build failed: <reason>` and keeps watching.

A change of a file's content or name rebuilds, except in hidden folders, such as `.git`, and `node_modules`. `rebuilt` prints only when the build changed a file of the package; a build that changes nothing writes nothing, so the app is not linked again. The `app login` and `connector login` questions follow the same rule: with no terminal, the card waits for a window.

`dev` needs a daemon you [started with `hearthscale serve --dev`](/docs/developers/start/setup#start-it). The daemon that Hearthscale starts automatically runs without `--dev`. Any other daemon refuses with `the daemon refused the link: the daemon was not started with --dev`. See [Develop and debug](/docs/developers/start/workflow).

## Sign in to a connector (`connector login`) {#connector-login}

```text
Sign in to scratch-vault at https://auth.example.com? [y/N] y
sign in at https://auth.example.com/authorize?response_type=code&client_id=…
scratch-vault is signed in
```

Only HTTP connectors support this command. It uses the sign-in flow offered by the connector's server:

- **In the browser.** The terminal displays the same approval request as the sign-in card. An open desktop window shows the card as well, and the first answer counts. Then the command opens your browser at the sign-in page and waits up to ten minutes for the redirect back to this device. If the redirect never arrives, the command fails with `the browser never came back`.
- **With a code.** If the server offers a device code, the command asks nothing and opens no browser. It prints `open <address> and enter the code <code>` and `the daemon finishes the sign-in when the server confirms the code`, and exits. The daemon finishes the sign-in once you enter the code at that address.

## Sign in an app (`app login`) {#app-login}

```text
waiting for mail-sorter to ask for a sign-in
Sign mail-sorter in to https://accounts.example.com? [y/N] y
sign in at https://accounts.example.com/authorize?response_type=code&client_id=…
mail-sorter is signed in to https://accounts.example.com
```

The command waits for the app's sign-in card, which shows when one of the app's remote MCP servers waits for a sign-in, or when an OAuth account is added to the app. The terminal asks the same question as the card; an open desktop window shows the card as well, and the first answer counts. When a window answers first, the command stops asking and exits with 1. After a yes, the command opens your browser at the sign-in page and waits up to ten minutes for the redirect back to this device. A no ends the sign-in and the command exits with 1.

A service that signs in with a code shows the code instead:

```text
open https://github.com/login/device and enter the code WDJB-MJHT
mail-sorter is signed in to https://github.com
```

The command exits once the service confirms the code, or with 1 when the code expires first.

## Package a release (`pack`) {#pack}

```text
packed 2 files into C:\Users\you\greeting-tools-0.1.0.zip
release tag: 0.1.0
facts the listing publishes:
  capability:tool:greet
  environment:process
  tool:greet
```

`pack` builds an app as `dev` does and writes `<id>-<version>.zip` beside the package's folder. A manifest that sets [`hearthscale`](/docs/developers/apps/manifest#hearthscale) adds the line `runs on Hearthscale <version> or later` after the tag. The facts describe your app's requested access and contributions as shown in the Marketplace listing. See [Package an app](/docs/developers/publish/packaging).

A theme folder contains `manifest.json` and no `app.json`. `pack` validates each stylesheet with the theme linter without building it. The zip contains `manifest.json`, the sheets, `icons/` and `fonts/`. A theme's output has no facts.

A folder with no manifest of its own is packed package by package, and each package's zip goes inside that folder:

- `pack` takes each child folder that holds an `app.json` or a `manifest.json`, and each such grandchild under a child that holds neither. It skips hidden folders and `node_modules`.
- Every package must have the same version. Otherwise `pack` fails with `the packages carry different versions (…); one release has one tag`.
- If it finds no package, it fails with `<dir> holds no app.json, no manifest.json, and no folder with one`.

## Publish a release (`publish`) {#publish}

```text
published https://github.com/you/greeting-tools/releases/tag/0.1.0
the Marketplace reads it within five minutes
```

`publish` needs the [GitHub CLI](https://cli.github.com/), signed in, and a repository with no uncommitted changes. In order, it:

1. Packs the folder and prints the `pack` output.
2. Stops if the tag already exists locally.
3. Pushes the current branch to `origin`.
4. Tags the commit with the version and pushes the tag.
5. Creates the GitHub release with the zips attached.

The command checks only that `gh` is installed. If `gh` is not signed in, step 5 fails after the branch and the tag are pushed, so run `gh auth login` first. An existing tag fails with `the tag <tag> exists; raise the version in the manifest`.

The Marketplace checks submitted repositories for releases every five minutes. The final output line applies once you have [submitted the repository](/docs/developers/publish). A zip written inside the repository is an uncommitted change for the next run, so add `*.zip` to `.gitignore`.

## Follow the log (`logs`) {#logs}

Lines look like `2026-10-09T21:30:20.316Z INFO  [app:hello-hearthscale] host started (pid 43528)`. The source in brackets is `app:<id>` for an app, `connector:<id>` for a connector, and a part's name for the daemon's own parts.

`logs` prints the day's lines so far, then follows the file, also across midnight UTC. A control character in a line, which an app or a page may have written, prints escaped, so it cannot act on your terminal. `authority` prints its lines the same way.

## Check the daemon (`doctor`) {#doctor}

```text
daemon http://127.0.0.1:64455: api 3, seq 8010, 0 running
fence: enforced, keychain blocked, port blocked, …
attachment 389c5252-…: commands true
environment process: files true, network true, children true, listen true
hello-hearthscale@0.1.0: enabled, available
provider hearthd: hearthd, ready, 20 cards
chat: recommended (Qwen 3.5 9B)
embedding: recommended (EmbeddingGemma 2)
…
utility: recommended (Qwen 3.5 4B)
engine hearthd 0.2.3: llama.cpp b12024 running, …; log …
```

- An app that is not available shows the reason at the end of its line.
- `doctor` prints one line for `chat`, for each kind a model answers on, a role names or an app needs, then `utility`.
- A kind no role names reads `recommended` with the model's name: the model the Server recommends for this device, or else the first one that can run it and leaves half of the device's memory free. A kind you set a role for names its model. A kind nothing can run reads `none, <reason>`.
- `doctor` lists its own attachment as `commands false`.

Each check waits up to ten seconds for a response from the daemon or engine. An engine that does not answer reads `engine hearthd not answering (no answer within 10 s); log …`, and one that refuses reads `engine hearthd answered HTTP <status>: <reason>; log …`. A daemon that does not answer ends the command with a line that says what did not answer. An unavailable app or an engine error is printed but does not by itself make `doctor` exit with status 1.

If the data root's path names Dropbox, OneDrive, Google Drive or iCloud, the last line is `PROBLEM the data root … sits inside a synced folder`, and the command exits with status 1.

## Choose the model for a kind (`model role`) {#model-role}

```text
chat: recommended (Qwen 3.5 9B)
  Qwen 3.5 9B (hearthd/qwen/qwen3.5-9b): ready, 16384 tokens, tools
  Qwen 3.5 4B (hearthd/qwen/qwen3.5-4b): ready, 8192 tokens, tools
```

Each card line shows the card's name, its id, its state, its context window and what it can do. Give a card's id to set the role, and the command then prints only the role line.

The `utility` role handles the daemon's own model requests and lists the available chat cards. Until you assign it a card, it reports `recommended` with the chat model's name. A kind no model answers on and no app needs reads `none, no model answers as <kind>`. A word that is not a kind word fails with `no role "<kind>"; a role is utility or a kind word, such as chat`.

## Set a permission level (`level`) {#level}

```text
global: Supervised
ash: Auto
```

- With no argument, `level` prints the global level and each app that sets a separate level. If Auto cannot run, it adds `Auto is unavailable: <reason>`.
- With an app, it prints that app's level, or `<level> (the global level)` for an app that follows the global level.
- A level after the app sets it: `supervised`, `auto`, `full` or `bypass`, or `global` to make the app follow the global level again. The command cannot set the global level.

`bypass` prints the warning the window shows before Bypass all permissions, changes nothing, and exits with status 1. Run it again with `--confirm` to set it. See [the permission levels](/docs/developers/apps/permissions#levels).

## Move a profile to another device (`backup`, `restore`) {#backup}

Quit Hearthscale from the tray icon, then write the backup:

```powershell
hearthscale backup $HOME\hearthscale-profile.tar.gz
```

Copy the file to the other device and install Hearthscale there. The
installer opens Hearthscale when it finishes; quit it from the tray icon.
Then restore the backup in place of the new, empty profile:

```powershell
hearthscale restore --replace $HOME\hearthscale-profile.tar.gz
```

Start Hearthscale again. `--replace` moves the profile that was there to a
folder beside it, such as `platform.before-restore`, and prints its path. Without
`--replace`, `restore` takes only a data root that holds nothing.

If `backup` or `restore` names a daemon that still runs, stop it with
`hearthscale stop` and run the command again.

### What the backup holds

The backup holds the platform's data root and the settings in the
`shared` folder beside it:

- the conversations, projects, apps and their data, assets, skills,
  memory, folder grants, permission levels, providers, connectors and the
  Marketplace's list;
- the appearance, themes, fonts, icon sets, keybindings, release channel
  and the desktop app's other choices.

It leaves out what belongs to one device, and every secret:

- the daemon's discovery file, lock and logs, the programs and commands
  it runs, and the Marketplace's downloads in progress;
- each app's Python environment, which is made over this device's Python;
  the new device makes it again with the packages Hearthscale ships, and a
  package that `pip install` added must be installed again;
- the pairings with other devices, the switch that lets them control
  this one, and the rooms that apps joined, which hold this device's
  keys;
- the model API's switch, which opens a port on this device, and the ids it gave to the models of this device's Servers;
- the inbound triggers' secret addresses, which the new device makes
  again, and the hotkeys this device's apps hold;
- the Server render jobs this device follows, and the log of what apps
  did with its sensors;
- the walkthroughs this device finished and whether its Server starts
  with the desktop app, so the first run on the new device sets up its
  Server;
- every link in the profile's folders, which points at a place on this
  device; Hearthscale makes new links when it needs them;
- the secrets in the system's keychain, and the desktop app's own data:
  the start at sign-in, the usage-data ids, each conversation's draft and
  reading place, and the browser data of app views and web pages, saved
  passwords included.

After the restore, sign in again to the providers, connectors, apps and
the account that need it. A folder a grant names that does not exist on
the new device stays refused until you grant it again.

The settings go to the `shared` folder of your user also when
`HEARTHSCALE_DATA_ROOT` moves the data root. `restore` refuses a file
that is not a backup, a link, and a path that leaves the data root or the
`shared` folder.

## Drive another device (`pair`) {#pair}

```text
$ hearthscale pair 6f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c
confirm the pairing in Hearthscale on that device; its card shows this device as 0a1b2c3d…4e5f6a7b
paired with studio; run a command there with `hearthscale --on studio <command>`
```

- On the other device, turn on **Let paired devices control this device** in **Settings → Permissions → Paired devices**. It is off until you turn it on, and while it is off that device takes no pairing request and no command from a paired device.
- The endpoint id is in the same section; **Copy** copies it. A pairing card opens there and shows the start and end of this device's endpoint id. Check it against **Paired devices** on this device, or the line `pair` printed. Only a Hearthscale window on that device can confirm the card; the command waits until it is answered.
- A device shows one pairing card at a time, from any device, and takes a new pairing request at most every 30 seconds.
- A paired device drives the other with your full authority: everything a Hearthscale window there can do. Commands and tools still run on the device it drives.
- `--on` takes the device's name or the first characters of its endpoint id. A device that does not answer has remote control off, or Hearthscale does not run there.
- `pair` alone prints this device's endpoint id with the command another device pairs with, whether remote control is on, the devices that drive this one and the devices it drives.
- `unpair` takes a name or the first characters of an endpoint id. For a device this one drives, it asks that device to forget this one, then forgets it here. For a device that drives this one, it unpairs it in this daemon. **Unpair** in **Paired devices** does the same, and the other device forgets this one the next time it runs a command here with `--on`, which then asks you to pair again.
- Unpairing ends the other device's access. What it changed while it was paired stays: permission levels, grants, providers, sign-ins and conversations.
- The devices find each other on the same network, and through the relay elsewhere.

## Use Claude Code or Codex on your models (`launch`, `model-api`) {#launch}

```text
$ hearthscale launch claude
the model API is now on at http://127.0.0.1:7286
  1  Qwen 3.5 9B, This device
  2  Qwen 3.6 35B-A3B, studio
model number: 2
```

`launch <tool>` starts a coding tool, Claude Code (`claude`) or Codex (`codex`), in the current folder, in your terminal, on a model of a Hearthscale Server this device uses: its own, or one on another device that it reaches. The tool sends its requests to the model API, and the command exits with the tool's exit status. Words after `--` go to the tool as they are, such as `hearthscale launch codex --model <id> -- exec "Add a README"`.

- If the model API is off, `launch` turns it on first and prints the line above. If its port does not open, the command fails with the reason, such as `Another program uses port 7286.` If `model-api.json` in the data root cannot be read, the model API stays off and gives no id until it can read the file, and `launch` and `model-api on` fail with `The file <path> cannot be read: <reason>. The model API stays off until it can read it.`
- Without `--model`, `launch` lists the models and asks for a number. When standard input or output is not a terminal, it fails with ``name a model with --model <id>; `hearthscale model-api` lists the models``.
- `launch` changes no file of the tool, so `claude` and `codex` started on their own keep your usual setup. Claude Code gets `--model <id>` and `ANTHROPIC_BASE_URL`, `ANTHROPIC_MODEL` and `ANTHROPIC_DEFAULT_FABLE_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL` and `ANTHROPIC_DEFAULT_HAIKU_MODEL`, both in its environment and in the `env` of an inline `--settings`, which wins over the `env` of your own settings files. The token goes only in its environment, as `ANTHROPIC_AUTH_TOKEN`, never in an argument, because every user of a device can read a program's arguments; a token in the `env` of your own Claude Code settings replaces it, and the model API then answers 401. The variables that would send its requests elsewhere, name another model or add another key or header, such as `ANTHROPIC_API_KEY`, `ANTHROPIC_CUSTOM_HEADERS`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `ANTHROPIC_SMALL_FAST_MODEL` and `CLAUDE_CODE_SUBAGENT_MODEL`, are left out of its environment and empty in that `env`. Codex gets a provider `hearthscale` through `--config` options (the Responses API at `http://127.0.0.1:7286/v1`, the token in `HEARTHSCALE_MODEL_API_TOKEN`) and the model through `--model`, which win over the provider and the model of your own Codex configuration and profiles. Each tool also gets `127.0.0.1` added to `NO_PROXY` and `no_proxy`, so a proxy setting does not catch its requests to the model API, and the tokens one request of the model may hold as its context window, `CLAUDE_CODE_MAX_CONTEXT_TOKENS` for Claude Code and `--config=model_context_window=<n>` for Codex, so it compacts a long conversation before the Server refuses it. The number is the context the Server loaded the model with, or else the one it plans to load it with in the memory free now.
- A word that names no tool fails with ``no coding tool "<word>"; `hearthscale launch` starts claude, codex``. A tool that is not on your `PATH` fails with `Claude Code is not installed on this device. To install it, see https://hearthscale.com/docs/app/extend/coding-tools#install`.
- Ctrl-C reaches the tool; `launch` waits for the tool to end.

```text
$ hearthscale model-api
on at http://127.0.0.1:7286
token 3f9c0b7e5a12d4c68e90f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6
models:
  qwen-3.5-9b: Qwen 3.5 9B, This device, 65536 tokens
  qwen-3.6-35b-a3b@studio: Qwen 3.6 35B-A3B, studio, 131072 tokens
```

`model-api` prints the switch, the token and each model with its id, its name, its device and the tokens one request may hold. `on` and `off` turn the model API on and off; it stays as you leave it across restarts. `new-token` replaces the token, and a tool that still sends the old one is refused. When the port does not listen, or the model API cannot read its file or its token, the first line says why and the command exits with status 1.

The model API listens on `127.0.0.1:7286` alone, only while it is on, and takes requests that carry the token as `Authorization: Bearer <token>` or `x-api-key: <token>`. It serves `GET /v1/models` and `POST /v1/chat/completions`, `/v1/messages`, `/v1/messages/count_tokens` and `/v1/responses`. A model gets its id the first time the model API lists it: its name in lower case, with each run of characters other than the letters a to z, the digits, `.` and `_` made one hyphen, such as `qwen-3.5-9b`. A model on another device adds `@` and that device's name made the same way, such as `qwen-3.6-35b-a3b@studio`. When another model already has that id, the new one gets `-2`, `-3` and so on before the `@`. An id then stays with its model: after a restart, when new models arrive, and when a device gets a new name. Each request, with a body of at most 50 MiB, goes to the Server of the model it names, and comes back as that Server answers it. An id the model API never gave answers 404. A model whose device is off, does not answer or no longer allows this device gets 503 with the words that name the device, such as `desk does not answer. It may be off, or not on a network this device can reach.` or `desk has not approved this device. Approve it on that device, then check again.`, and `launch` stops with the same words. A body larger than 50 MiB gets 413, a body that is no JSON object or names no model 400, and a host other than `127.0.0.1` or `localhost` 403. The model API's own errors have the shape of the route. Apps and the commands an agent runs cannot reach the port. See [Use Claude Code and Codex with your models](/docs/app/extend/coding-tools).

## Answer cards (`cards`) {#cards}

```text
$ hearthscale cards
3c2d9e41-7a0b-4f6e-9d2c-1b8a5f3e6c70 a tool card: rm -rf build
  once Allow once
$ hearthscale cards 3c2d9e41-7a0b-4f6e-9d2c-1b8a5f3e6c70 once
answered
```

`no` refuses a card. A pairing card is answered only in a window on that device.

## Chat from the terminal (`chat`) {#chat}

```text
Two plus two is four.
(100 in, 10 out, end_turn)
```

While the Server loads the model, `chat` prints `Loading Qwen 3.5 9B into memory, 40%` on one line. The percentage is omitted if the Server doesn't report one. While loading waits for memory, the line displays the Server's message instead. Then `chat` streams the answer without the model's reasoning. The final line reports token usage and the stop reason.

The model is the card of the chat role, which may run on another device or provider. If nothing can run the chat role, the command fails with the reason.

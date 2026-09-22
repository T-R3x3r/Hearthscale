---
title: Command-line tools
description: Run Hearthscale Server on a computer with no screen, and drive it from a terminal.
---

Hearthscale Server runs on a computer with no screen, and `hearthd` is the
command line that drives it. A computer with the desktop app needs none of
this: the app carries the Server and its window.

## Install it

Install for the person who runs the command. Nothing asks for root or for
administrator, because the Server reads that person's models, keychain and
data root.

::::tabs
:::tab{title="Linux"}

```sh
curl -fsSL https://hearthscale.com/install-hearthd.sh | sh
```

The command puts `hearthd` under `~/.local/share/hearthscale/bin` and links
it into `~/.local/bin`. Add that folder to your `PATH` if the command says
so. Run it again at any time to install the current release over the one
that is there.

:::
:::tab{title="Windows"}

```powershell
irm https://hearthscale.com/install-hearthd.ps1 | iex
```

The command puts `hearthd.exe` under `%LOCALAPPDATA%\Hearthscale\bin` and
adds that folder to your `PATH`. Run it again at any time to install the
current release over the one that is there.

:::
::::

## The dashboard

Run `hearthd` with no command to open the dashboard: the Server on one
screen that keeps itself current. Its tabs list the models, the runtimes,
the installations that wait for a decision, the computers that reach this
Server, and the log. Move with the arrow keys. Enter lists what you can do
with the chosen row, and the keys at the foot of the screen do it at once.
On the Models tab, `s` searches the Hugging Face Hub and installs from it.

When no Server runs yet, the dashboard starts one, and that Server stops
when you quit. A Server that `hearthd run` or `hearthd service install`
started keeps serving after you quit.

## Serve

```sh
hearthd run                 # serve, in this terminal
hearthd service install     # serve from now on, with your session
hearthd status              # what it is doing
hearthd stop                # stop the Server this computer runs
```

`service install` writes whatever your system uses to start your own
programs: a **systemd user unit** on Linux, a **launchd agent** on macOS, a
**logon entry** on Windows. On Linux, `loginctl enable-linger $USER` keeps
it serving while you are logged out.

## Models

```sh
hearthd models search "qwen3 4b"          # what the Hub offers
hearthd models install Qwen/Qwen3-4B-GGUF # the files it publishes, then one of them
hearthd models install Qwen/Qwen3-4B-GGUF --file Q4_K_M
hearthd models list                       # what this computer holds
hearthd models load <id>                  # keep one in memory
hearthd models rm <id>
```

An install states the runtime it needs, what it downloads and what it
leaves on disk, and asks before it starts. A gated repository needs a
token: `hearthd huggingface set` takes one from the terminal without
printing it.

## Runtimes

```sh
hearthd runtimes list          # what this computer carries
hearthd runtimes list --all    # every build the families publish for it
hearthd runtimes install <name@build>
hearthd runtimes select <name@build>
hearthd runtimes refresh       # read each family's releases again
```

## Another computer

A computer reaches this Server over iroh once you allow it. The other
computer dials, and this one answers:

```sh
hearthd peers knocks           # who has dialled
hearthd peers allow <id>       # let one through
hearthd peers list             # who is connected now
hearthd peers revoke <id>      # take it back, and drop the connection
```

An app on a computer paired with this one asks before it installs
anything. Those requests wait here:

```sh
hearthd plans list
hearthd plans approve <plan>
hearthd plans deny <plan>
```

## Everything else

A verb that acts on one thing — `models load`, `runtimes select`,
`plans approve`, `peers allow` and the rest — lists what fits when you
leave the thing out, and you pick it with the arrow keys and Enter. A
script names it instead. Every listing takes `--json`, which prints the
daemon's own documents for a script to read. Anything that downloads, deletes or replaces asks first,
and takes `--yes` instead of asking. `hearthd logs --follow` prints what
the Server is doing as it does it, and `hearthd --help` lists every verb.

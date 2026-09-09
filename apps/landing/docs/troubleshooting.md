---
title: Troubleshooting
description: The two commands that describe an install, where the log file is on each platform, what to do when the client cannot reach the engine, and where the hearthscale command lives.
section: Settings and privacy
order: 170
---

Everything here is local. There is no support telemetry to read, so the two
commands below and one text file are what tell you what happened.

## Two commands {#commands}

`hearthscale` is on your PATH after an install on Windows, and after one link
on macOS; [where it lives](/docs/troubleshooting/#command) is the last section
of this page.

```
hearthscale doctor
```

One screen describing the whole install. It prints the platform it found and
the version of its API; every inference provider with its kind, its state and
how many models it holds; the engine daemon, the state of each engine and
where the engine's own log is; every app with its version, its state and what
it costs in a prompt; every connector with its state, its tools and how many
of them are waiting to be accepted; and a line beginning `PROBLEM` for a data
root that sits inside a synced folder, which is the one arrangement that
corrupts an install.

```
hearthscale logs
hearthscale logs <app>
```

Tails today's log and keeps following it. With an app's id after it, only that
app's lines are printed.

Both commands find the running platform through the discovery file the client
writes, so both need Hearthscale to be running. `no running daemon was found`
means it is not: the platform lives inside the client, and starting
Hearthscale is what starts it.

## Where the log is {#logs}

One file per day, under `platform/logs/<month>/<day>.log` inside your data
folder:

| Platform | Today's log                                                                      |
| -------- | -------------------------------------------------------------------------------- |
| Windows  | `%LOCALAPPDATA%\Hearthscale\platform\logs\2026-09\2026-09-09.log`                |
| macOS    | `~/Library/Application Support/Hearthscale/platform/logs/2026-09/2026-09-09.log` |
| Linux    | `~/.local/share/hearthscale/platform/logs/2026-09/2026-09-09.log`                |

The engine keeps its own, one rotating file rather than one a day, in the
`inference` folder beside it:

| Platform | The engine's log                                                       |
| -------- | ---------------------------------------------------------------------- |
| Windows  | `%LOCALAPPDATA%\Hearthscale\inference\logs\hearthd.log`                |
| macOS    | `~/Library/Application Support/Hearthscale/inference/logs/hearthd.log` |
| Linux    | `~/.local/share/hearthscale/inference/logs/hearthd.log`                |

It rolls over into `hearthd.log.1`, `.2` and `.3` at 8 MB, so the last four
files are what exist.

A day's file appears with its first line, so a folder that is not there yet is
a Hearthscale that has written nothing today, not a fault. Neither log carries
a prompt, a tool's arguments or a file's contents, and nothing sends either of
them anywhere: there is no telemetry and no crash reporter.

## The client cannot reach the engine {#daemon}

Models come from the engine, which the client starts for you and which answers
on this computer's loopback interface alone. When it is not answering, the chip
in the conversation header reads **No model** and the **This device** row on
the Providers settings page reads **Not reachable**, with the reason under it.

Two reasons are named there.

**Stopped after five restarts**, with the exit code and the last line the
engine wrote. The client restarts a stopped engine five times inside ten
minutes, waiting one, two, four, eight and sixteen seconds, and then stops
trying rather than looping for ever. **Retry** beside the row clears the count
and starts it again; the engine's own log says why it stopped.

**Port 7283 is held by another program** — the case below.

If neither is shown and there is still nothing, `hearthscale doctor` prints the
engine's state and the path of its log in one line.

A different failure has its own window: where the platform itself cannot start,
Hearthscale shows one box, **The Hearthscale platform could not start.**, with
the reason under it, and closes. The two reasons that produce it are a data
folder another copy of Hearthscale is already using, and an operating system
whose keychain would not answer.

## Port 7283 is held by another program {#port}

The engine answers on `127.0.0.1:7283`, and the client checks that port before
it starts anything. Where something answers there that is not the engine, the
client says so and **never launches over it**: starting a second engine on a
held port would fail, and taking the port from whatever holds it is not ours to
do.

The row reads exactly:

> port 7283 is held by another program

Find what holds it and stop it, and Hearthscale takes the port at its next
start.

```
netstat -ano | findstr :7283          # Windows, then look the PID up in Task Manager
lsof -i :7283                         # macOS and Linux
```

The port is not configurable. It is the one address every part of the product
uses to find the engine on the machine it is on.

## Where the `hearthscale` command lives {#command}

**Windows.** `bin\hearthscale.cmd` inside the program folder, which the
installer adds to your account's `Path`. A shell you opened before the install
does not have it; a shell you open afterwards does.

**macOS.** A shim inside the application, at
`/Applications/Hearthscale.app/Contents/Resources/bin/hearthscale`. Nothing
puts it on your PATH: the one `ln -s` line in
[Install](/docs/install/#macos) is what does that.

**Linux.** The same shim, inside the AppImage. An AppImage mounts itself under
a fresh path for the length of one run, readable only by the user who started
it, so there is no stable path to link to and no line that puts `hearthscale`
on a Linux PATH. Everything the command reports is on the settings pages the
client draws.

---
title: Run the Server
description: Serve in a terminal or with your session, and see what the Server does.
---

## Serve in this terminal

```sh
hearthd run
```

The Server starts, shows its log, and serves until you press **Ctrl+C**.

:::figure{caption="hearthd run after the Server has started."}
![hearthd run: the Hearthscale mark, three log lines, then Serving 11 models on http://127.0.0.1:7283, with 5 runtimes running.](/docs/images/cli-run.png)
:::

## Serve with your session {#service}

```sh
hearthd service install      # start the Server when you sign in
hearthd service status       # whether it starts
hearthd service uninstall    # stop starting it
```

`service install` uses what your system has for your own programs: a **systemd user unit** on Linux, a **launchd agent** on macOS, a **sign-in entry** on Windows. On Linux, `loginctl enable-linger $USER` keeps the Server running while you are logged out.

## See what it does

| Command          | Shows                                                                  |
| ---------------- | ---------------------------------------------------------------------- |
| `hearthd status` | The machine, runtimes, loaded models, account and connected computers. |
| `hearthd logs`   | The last 40 log lines. `-n 100` shows more; `--follow` keeps watching. |

Log times are in UTC.

## Stop it

`hearthd stop` stops the Server that runs on this computer.

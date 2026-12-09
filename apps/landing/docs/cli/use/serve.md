---
title: Run the Server
description: Serve in a terminal or with your session, and see what the Server does.
---

## Serve in this terminal

```sh
hearthd run
```

The Server starts, shows the log, and serves until you press **Ctrl+C**. If a Server already runs on this device, `hearthd run` says so and leaves it running.

:::figure{caption="hearthd run after the Server has started."}
![hearthd run: the Hearthscale mark, three log lines, then Serving 3 models on http://127.0.0.1:7283, with 4 runtimes running.](/docs/images/cli-run.png)
:::

## Serve the setup page {#setup}

```sh
hearthd run --setup 0.0.0.0:7285
```

This also serves the setup page at that address, for a device without a screen. Open the page in a browser on another device to link the Server to your account or to allow your device. See [Open the setup page](/docs/cli/start/docker#setup).

## Serve with your session {#service}

```sh
hearthd service install      # start the Server when you sign in
hearthd service status       # whether it starts
hearthd service uninstall    # stop starting it
```

`service install` uses what your system has for your own programs:

- On Linux, a **systemd user unit**, `~/.config/systemd/user/hearthd.service`. It starts the Server at once and restarts it if it fails. `service uninstall` also stops it. `loginctl enable-linger $USER` keeps the Server running while you are logged out.
- On Windows, a **sign-in entry** named **Hearthscale Server**, which runs `hearthd run --hidden` with no console window. The Server starts at your next sign-in.

## See what it does

| Command          | Shows                                                                  |
| ---------------- | ---------------------------------------------------------------------- |
| `hearthd status` | The machine, runtimes, loaded models, account and connected devices.   |
| `hearthd logs`   | The last 40 log lines. `-n 100` shows more; `--follow` keeps watching. |

Log times are in UTC. `hearthd logs` reads the last 1,000 lines the running Server keeps. The Server also writes the log to the `logs/hearthd.log` file in the [data folder](/docs/server/troubleshooting#data).

## Use the local API {#api}

The Server answers OpenAI-compatible requests at `http://127.0.0.1:7283/v1`, on this device only. Each request carries the Server's token, which `hearthd token` prints. On Linux, the token is also the `token` file in the Server's data folder, which only your user can read. [Use the OpenAI-compatible API with local models](/docs/server/api) shows the requests.

## Stop it

`hearthd stop` stops the Server that runs on this device.

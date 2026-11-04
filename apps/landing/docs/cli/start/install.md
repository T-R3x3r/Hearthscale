---
title: Install hearthd
description: Install Hearthscale Server and the hearthd command on Linux or Windows.
---

One command installs Hearthscale Server and `hearthd` for your user account. It needs no root or administrator rights, and runs on 64-bit x86 (x64) computers. Run it again at any time to update.

The Hearthscale app for Windows also puts `hearthd` on your user `PATH`, beside `hearthscale`: it runs the Server the app carries.

::::tabs
:::tab{title="Linux"}

```sh
curl -fsSL https://hearthscale.com/install-hearthd.sh | sh
```

The command needs `curl`, `tar`, and `sha256sum` or `shasum`. `hearthd` goes into `~/.local/share/hearthscale/bin` (under `XDG_DATA_HOME` when you set it), with a link in `~/.local/bin`. If the command asks you to, add `~/.local/bin` to your `PATH`.

A Server that runs during an update keeps the old version until it starts again. With the service installed, run `systemctl --user restart hearthd`.
:::
:::tab{title="Windows"}

```powershell
irm https://hearthscale.com/install-hearthd.ps1 | iex
```

`hearthd` goes into `%LOCALAPPDATA%\Hearthscale\bin`, which the command adds to your user `PATH`. You can use it at once in the same window, and in every terminal you open later.

Windows cannot replace a program while it runs, so an update first stops every `hearthd` that runs from this folder, your Server among them. A Server from another install, such as the Server window, keeps running. Start yours again afterwards.
:::
::::

The command checks the download against the release's published checksum before it installs anything.

## Start the Server

::::steps
:::step

### Open the dashboard

Type `hearthd`. With no Server running yet, the dashboard starts one. The first start downloads the runtimes this computer needs.
:::
:::step

### Keep it serving

The Server stops when you quit the dashboard. To start it each time you sign in, run `hearthd service install`. On Linux it also starts at once; on Windows it starts at your next sign-in.
:::
:::step

### Check it

`hearthd status` shows the machine, the runtimes and the models.
:::
::::

:::figure{caption="hearthd status on a computer with an NVIDIA graphics card."}
![hearthd status: the Hearthscale mark, then the endpoint, the machine, the device, four running runtimes, the models, the account and the connected computers.](/docs/images/cli-status.png)
:::

:::callout{type="info" title="Keep it serving after you log out of Linux"}
Run `loginctl enable-linger $USER` once. Without it, the Server stops when your last session ends.
:::

## Update it {#update}

```sh
hearthd update             # install the newest version
hearthd update --check     # only check
```

`hearthd update` downloads the newest version, verifies it, and restarts the Server on the new version. `hearthd status` tells you when a new version is available.

## Remove it

Run `hearthd service uninstall`, then delete the `bin` folder named above. On Linux, delete the link `~/.local/bin/hearthd` too; on Windows, remove the folder from your user `PATH`. Your models and settings stay in the Server's [data folder](/docs/server/troubleshooting#data).

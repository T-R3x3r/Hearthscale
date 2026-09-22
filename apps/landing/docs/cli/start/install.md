---
title: Install hearthd
description: Install Hearthscale Server and its command on Linux or Windows.
---

One command installs Hearthscale Server and `hearthd` for your user account. It needs no root or administrator rights. Run it again at any time to update.

::::tabs
:::tab{title="Linux"}

```sh
curl -fsSL https://hearthscale.com/install-hearthd.sh | sh
```

`hearthd` goes into `~/.local/share/hearthscale/bin`, with a link in `~/.local/bin`. If the command asks you to, add `~/.local/bin` to your `PATH`.
:::
:::tab{title="Windows"}

```powershell
irm https://hearthscale.com/install-hearthd.ps1 | iex
```

`hearthd` goes into `%LOCALAPPDATA%\Hearthscale\bin`, which the command adds to your `PATH`. Open a new terminal to use it.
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

The Server stops when you quit the dashboard. To start it each time you sign in, run `hearthd service install`. On Linux it also starts at once.
:::
:::step

### Check it

`hearthd status` shows the machine, its runtimes and its models.
:::
::::

:::figure{caption="hearthd status on a computer with an NVIDIA graphics card."}
![hearthd status: the Hearthscale mark, then the endpoint, the machine, the device, five running runtimes, the models, the account and the connected computers.](/docs/images/cli-status.png)
:::

:::callout{type="info" title="Keep it serving after you log out of Linux"}
Run `loginctl enable-linger $USER` once. Without it, the Server stops when your last session ends.
:::

## Remove it

Run `hearthd service uninstall`, then delete the `bin` folder named above. Your models and settings stay in the Server's [data folder](/docs/server/troubleshooting#data).

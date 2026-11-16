---
title: Command line
description: Run Hearthscale Server on a device with no screen, and manage it from a terminal.
---

`hearthd` is the command for Hearthscale Server. It runs the Server and does the Server window's everyday work from a terminal: models, runtime builds, access from other devices, your account, the Hugging Face token and usage data. A model's settings, runtime forks, the Server's own settings and the **Loaded** page's view of memory and media jobs are in the window only. Use `hearthd` on a device with no screen, over SSH, or in a script.

:::figure{caption="Type hearthd to open the dashboard. It opens on Overview."}
![The hearthd dashboard on the Overview page: the Hearthscale mark, the machine, the runtimes and a loaded model.](/docs/images/cli-dashboard.png)
:::

## Start here

::::cards
:::card{title="Install hearthd" href="/docs/cli/start/install" icon="download-2-line"}
One command on Linux or Windows.
:::
:::card{title="Run Hearthscale Server in Docker" href="/docs/cli/start/docker" icon="box-3-line"}
A container for a home server or a NAS.
:::
:::card{title="Use the dashboard" href="/docs/cli/start/dashboard" icon="computer-line"}
The whole Server on one screen.
:::
:::card{title="Install a model" href="/docs/cli/use/models" icon="apps-2-line"}
Search the Hugging Face Hub and download.
:::
:::card{title="Every command" href="/docs/cli/reference" icon="terminal-line"}
All commands, and how scripts use them.
:::
::::

## Do I need it?

A device with the desktop app or the Server window does not need `hearthd`: the window does the same work. `hearthd` and the window drive the same Server, so a model you load in one shows as loaded in the other.

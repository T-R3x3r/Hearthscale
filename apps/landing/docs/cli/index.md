---
title: Command line
description: Run Hearthscale Server on a computer with no screen, and manage it from a terminal.
---

`hearthd` is the command for Hearthscale Server. It runs the Server and does everything the Server window does, from a terminal. Use it on a computer with no screen, over SSH, or in a script.

:::figure{caption="Type hearthd to open the dashboard. Its pages are the Server window's pages."}
![The hearthd dashboard on its Overview page: the Hearthscale mark, the machine, its runtimes and a loaded model.](/docs/images/cli-dashboard.png)
:::

## Start here

::::cards
:::card{title="Install hearthd" href="/docs/cli/start/install" icon="download-2-line"}
One command on Linux or Windows.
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

A computer with the desktop app or the Server window does not need `hearthd`: the window does the same work. `hearthd` and the window drive the same Server, so a model you load in one shows as loaded in the other.

---
title: The dashboard
description: See and manage the whole Server on one screen, with the arrow keys.
---

Type `hearthd` with no command to open the dashboard. It shows the Server on one screen and keeps it up to date as the Server changes. Its pages follow the Server window's, with **Overview** in place of **Loaded**.

:::figure{caption="My models, with the actions for the chosen model open."}
![The dashboard on My models: a table of models with their role, size and state, and a menu for hearthscale/qwen3-0.6b offering Unload and Delete model.](/docs/images/cli-dashboard-models.png)
:::

## Pages

| Page             | What it shows                                                        |
| ---------------- | -------------------------------------------------------------------- |
| **Overview**     | The machine, its runtimes and the models in memory.                  |
| **Explore**      | What trends on the Hugging Face Hub, and your searches.              |
| **My models**    | The models on this computer, and requests from other computers.      |
| **Runtime**      | The runtime builds this computer holds.                              |
| **API & access** | The local API address, the computers that reach the Server, its log. |
| **Account**      | Whether this computer is linked to your Hearthscale account.         |

## Keys

| Key                        | What it does                                                             |
| -------------------------- | ------------------------------------------------------------------------ |
| **←** **→** or **1**–**6** | Change page.                                                             |
| **↑** **↓**                | Choose a row.                                                            |
| **Enter**                  | List what you can do with the chosen row.                                |
| A letter                   | Do what the foot of the screen or the list names, such as **l** to load. |
| **q**                      | Quit.                                                                    |

A question that deletes or installs something asks first: press **y** to go ahead, or any other key to stop.

## Install a model from Explore

::::steps
:::step

### Search

Open **Explore** and press **s**. Type what you look for, press **Tab** to change the model task, then **Enter**.
:::
:::step

### Choose a model and a file

Choose a result, press **Enter**, then choose **Install and download**. Choose the file you want.
:::
:::step

### Confirm

The dashboard shows the runtime, the download and the free space. Press **y** to install. The download then shows in **My models**.
:::
::::

:::figure{caption="The install question in Explore."}
![The dashboard's Explore page with an Install it? box for Qwen3-0.6B-GGUF: the llama.cpp runtime, a 639 MB download and the free disk space.](/docs/images/cli-dashboard-install.png)
:::

A gated repository needs a Hugging Face token: press **t** on Explore to save one.

## When you quit

If a Server was already running, it keeps serving. If the dashboard started it, the dashboard asks first, and the Server stops with it. **Ctrl+C** quits at once.

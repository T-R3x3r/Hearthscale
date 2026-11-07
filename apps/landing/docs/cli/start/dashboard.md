---
title: The dashboard
description: See and manage the whole Server on one screen, with the arrow keys.
---

Type `hearthd` with no command to open the dashboard. It shows the Server on one screen and keeps it up to date as the Server changes. Its pages follow the Server window's, with **Overview** in place of **Loaded**. It has no **Privacy** page: `hearthd telemetry` does that page's work.

:::figure{caption="My models, with the actions for the chosen model open."}
![The dashboard on My models: a table of models with their role, size and state, and a menu for hearthscale/qwen3-4b offering Unload and Delete model.](/docs/images/cli-dashboard-models.png)
:::

## Pages

| Page             | What it shows                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| **Overview**     | The machine, its runtimes, the models in memory, your account, and the computers connected.                    |
| **Explore**      | What trends on the Hugging Face Hub, your searches, and whether a Hugging Face token is saved.                 |
| **My models**    | The models on this computer, and requests from other computers.                                                |
| **Runtime**      | The runtime builds this computer holds, and the newer build of each.                                           |
| **API & access** | The local API address, this computer's endpoint id, the computers that reach the Server, and the Server's log. |
| **Account**      | Whether this computer is linked to your Hearthscale account.                                                   |

A number beside **My models** or **API & access** counts the requests or the computers that wait for your answer.

## Keys

| Key                                              | What it does                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| **←** **→**, **Tab** or **1**–**6**              | Change page.                                                             |
| **↑** **↓**, **PgUp** **PgDn**, **Home** **End** | Choose a row.                                                            |
| **Enter**                                        | List what you can do with the chosen row.                                |
| A letter                                         | Do what the foot of the screen or the list names, such as **l** to load. |
| **Esc**                                          | Close a list or a question.                                              |
| **q**                                            | Quit.                                                                    |

On **API & access**, **PgUp** and **PgDn** scroll the log, and **End** goes back to its newest line.

Each page also has keys of its own, which the foot of the screen names:

| Page          | Keys                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------ |
| **Overview**  | **x** stops the Server.                                                                    |
| **Explore**   | **s** searches, **t** saves a Hugging Face token, **f** forgets it.                        |
| **My models** | **a** lists the recommended models you have not installed, **r** reviews waiting requests. |
| **Runtime**   | **c** checks for updates, **a** lists every build published for this computer.             |
| **Account**   | **l** links this computer to your account, **u** unlinks it.                               |

Installing or deleting a model, removing a runtime build, stopping the Server and unlinking ask first: press **y** to go ahead, or any other key to stop.

## Install a model from Explore

::::steps
:::step

### Search

Open **Explore** and press **s**. Type what you look for, press **Tab** to change the model task, then **Enter**. An empty search lists what trends.
:::
:::step

### Choose a model and a file

Choose a result, press **Enter**, then choose **Install and download**. Choose the file you want. A vision model with several projectors asks which one.
:::
:::step

### Confirm

The dashboard shows the runtime, the download and the free space. Press **y** to install. The download then shows in **My models**.
:::
::::

:::figure{caption="The install question in Explore."}
![The dashboard's Explore page with an Install it? box for Qwen/Qwen3-0.6B-GGUF: the chosen Q8_0 file, the llama.cpp runtime, a 610 MB download and the free disk space.](/docs/images/cli-dashboard-install.png)
:::

A gated repository needs a Hugging Face token: press **t** on Explore to save one.

## When you quit

If a Server was already running, it keeps serving. If the dashboard started it, the dashboard asks first, and the Server stops with it. **Ctrl+C** quits at once.

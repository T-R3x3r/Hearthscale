---
title: Hearthscale Server
description: Run AI models on your computer and make them available to your apps.
---

Hearthscale Server downloads models and runs them on your computer. The Hearthscale desktop app uses it for conversations. Other applications can use it through its local API, and another computer can use its models once you allow it.

:::figure{caption="The Server window. The pages under Models find, keep and run models; the pages under Server hold the runtimes, access, your account and privacy."}
![The Hearthscale Server window on My models, with Qwen3 4B running and the other models installed, each with the memory it takes.](/docs/images/server-models.jpg)
:::

## Start here

::::cards
:::card{title="Install Server" href="/docs/server/start/install" icon="download-2-line"}
With the desktop app, on its own, or on a computer with no screen.
:::
:::card{title="Run your first model" href="/docs/server/start/first-model" icon="chat-3-line"}
Download a model and try it.
:::
:::card{title="Connect an app" href="/docs/server/api" icon="code-s-slash-line"}
Use the OpenAI-compatible local API.
:::
:::card{title="Share with another computer" href="/docs/server/sharing" icon="link"}
Use this computer's models from another one.
:::
::::

## Server and the desktop app

| Hearthscale desktop app                  | Hearthscale Server                       |
| ---------------------------------------- | ---------------------------------------- |
| Conversations, apps, files and tools     | Model downloads, loading and answers     |
| Chooses a model for each conversation    | Runs the model a conversation asks for   |
| Asks before an app acts on your computer | Asks before another computer can connect |

They can run on the same computer or on different ones. A Server only answers with model output: it never runs another computer's file changes or commands.

## The Server window

The window has a column of pages on the left and the page you chose beside it. It follows the light or dark look and the [colourway](/docs/app/settings/appearance#colourway) you chose in Hearthscale on this computer.

| Page             | What it is for                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| **Explore**      | [Find and download](/docs/server/models/explore) models from Hugging Face.                            |
| **My models**    | [Your models](/docs/server/models/library): load, configure and delete them, and see what each takes. |
| **Loaded**       | [Models in memory](/docs/server/models/memory), media jobs, and what uses the memory.                 |
| **Runtime**      | [The programs that run models](/docs/server/runtime), and the defaults for every model.               |
| **API & access** | [The local API](/docs/server/api), connected computers and the Server log.                            |
| **Account**      | [Link this computer](/docs/server/sharing) to your Hearthscale account.                               |
| **Privacy**      | Share [performance reports](/docs/app/settings/privacy#share-reports) and read each one.              |

A computer with no screen runs the same Server from a terminal: see [Command line](/docs/cli).

---
title: Hearthscale Server
description: Run AI models on your computer and use them from your apps.
---

Hearthscale Server downloads models and runs them on your computer. The Hearthscale desktop app uses it for conversations. Other applications can use it through a local API. Your other computers on the same Hearthscale account can use the models. Any other computer can use them once you allow it.

:::figure{caption="The Server window. Use the pages under Models to find, keep and run models, and the pages under Server for runtimes, access, your account and privacy."}
![The Hearthscale Server window on My models, with Qwen3 4B running and the other models installed, each with the memory it takes.](/docs/images/server-models.jpg)
:::

## Start here

::::cards
:::card{title="Install Server" href="/docs/server/start/install" icon="download-2-line"}
With the desktop app, as a standalone app, or on a computer with no screen.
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

| Hearthscale desktop app                  | Hearthscale Server                                  |
| ---------------------------------------- | --------------------------------------------------- |
| Conversations, apps, files and tools     | Model downloads, loading and answers                |
| Chooses a model for each conversation    | Runs the model a conversation asks for              |
| Asks before an app acts on your computer | Asks before a computer not on your account connects |

They can run on the same computer or on different ones. A Server only returns model output. It never changes files or runs commands for another computer.

## The Server window

The pages are listed on the left of the window, with the selected page beside them. The window uses the light or dark appearance and the [colourway](/docs/app/settings/appearance#colourway) you chose in Hearthscale on this computer.

| Page             | What it is for                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| **Explore**      | [Find and download](/docs/server/models/explore) models from Hugging Face.                                  |
| **My models**    | Load, configure and delete [your models](/docs/server/models/library), and see how much memory each uses.   |
| **Loaded**       | [Models in memory](/docs/server/models/memory), media jobs, and what uses the memory.                       |
| **Runtime**      | [The programs that run models](/docs/server/runtime), and the defaults for every model.                     |
| **API & access** | [The local API](/docs/server/api), connected computers and the Server log.                                  |
| **Account**      | [Link this computer](/docs/app/start/account#programs) to your Hearthscale account, and see your computers. |
| **Privacy**      | Share [usage data](/docs/app/settings/privacy#share-reports), and see what is sent.                         |

On a computer with no screen, run the same Server from a terminal. See [Command line](/docs/cli).

---
title: Hearthscale Server
description: Run models on your computer and make them available to the apps you use.
---

Hearthscale Server manages local models and the engines that run them. Use it with the Hearthscale desktop app, connect another application through its local API, or share models with another Hearthscale computer.

The dashboard is where you download models, adjust how they load and see who is using them.

:::figure{caption="The Server dashboard keeps downloads, model loading and runtime settings in one place."}
![Hearthscale Server’s My models page showing downloaded chat and vision models and their Start controls.](/docs/images/server-library.jpg)
:::

::::cards
:::card{title="Set up Server" href="/docs/server/start" icon="computer-line"}
Open the dashboard and run your first local model.
:::
:::card{title="Download a model" href="/docs/server/models/download" icon="download-2-line"}
Explore models and choose a download for your computer.
:::
:::card{title="Use the local API" href="/docs/server/local-api" icon="terminal-line"}
Connect an OpenAI-compatible application.
:::
:::card{title="Share models" href="/docs/server/sharing" icon="link"}
Use this computer's models from another computer.
:::
::::

## Server and the desktop app

| Hearthscale desktop app                | Hearthscale Server                                 |
| -------------------------------------- | -------------------------------------------------- |
| Conversations, apps, files and tools   | Model downloads, loading and inference             |
| Chooses a model for each conversation  | Runs the requested model                           |
| Asks for permission to perform actions | Approves other computers that request model access |

They can run on the same computer or on different computers. A Server serves model output; it does not execute an agent's file operations or shell commands.

## Find your way around

**Explore** finds models. **My models** holds the library. **Loaded** shows memory residency and active work. **Runtime** manages engines and hardware. **Local API** holds the endpoint and loading policy. **Surfaces** shows requesting computers. **Account** links this Server to your device directory.

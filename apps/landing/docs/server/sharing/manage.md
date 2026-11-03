---
title: Manage from another computer
description: Open the window of a Server on another computer, and choose which computers can manage it.
---

Hearthscale can manage a Server that runs on another computer, such as a home server with no screen. Its window works like the Server window on that computer.

## Open its window {#open}

Click the system button near the bottom of the rail. Each Server you manage is listed by its name, with a globe on its icon. Click it to open its window.

:::figure{caption="The system menu with this computer's Server and a Server named homelab."}
![The lower part of the rail with the buttons unfolded above the system button: Server, homelab with a globe on its icon and its tip, Help and docs, Account and Settings, and Marketplace below.](/docs/images/server-remote-rung-light.jpg)
:::

:::figure{caption="The window of homelab."}
![The Server window of homelab on My models, with two models, the models folder below them, and Restart server at the bottom left.](/docs/images/server-remote-light.jpg)
:::

A Server stays in the menu while it is off, and its window waits for it to come back.

**Restart server** at the bottom left starts the Server again where it runs, for example when a runtime stops answering. Its loaded models unload, and the window is back within seconds.

## Who can manage a Server {#who}

- Hearthscale on any computer of the Server's account.
- A computer you allowed, once you turn on **Can manage** for it on the Server's **API & access** page.

The computer you allow on a Server's [setup page](/docs/cli/start/docker#setup) can manage it right away. Computers you allow later can only use its models until you turn on **Can manage**.

Turn **Can manage** off to stop a computer managing the Server. Its next request is refused, and it can still use the models.

On a computer with no screen, see [Other computers](/docs/cli/use/access#manage).

## What stays on the Server's computer {#local}

Some things act on the Server's own computer, so its window on another computer leaves them out:

- starting and stopping the Server
- updating a Server you [installed on its own](/docs/server/start/install#update)
- the local API's address and token
- importing a model file and moving the models folder
- the logs folder
- the Hugging Face token, so Explore shows only public models
- adding a [fork](/docs/server/runtime/forks) of a runtime
- linking the Server to an account, and unlinking it

---
title: Manage from another computer
description: Open the window of a Server on another computer, and choose which computers can manage it.
---

Hearthscale can manage a Server that runs on another computer, such as a home server without a screen. You open the Server window right in Hearthscale, and it works just like the Server window on that computer.

## Open the Server window {#open}

Click the **System** button near the bottom of the rail. Each Server you manage appears by name, with the first letter of its name on the Server icon. Click one to open its window.

:::figure{caption="The system menu with this computer's Server and a Server named homelab."}
![The lower part of the rail with the buttons unfolded above the system button: Server, homelab with an H on its icon and its tip, Help and docs, Account and Settings, and Marketplace below.](/docs/images/server-remote-rung-light.jpg)
:::

:::figure{caption="The Server window of homelab."}
![The Server window of homelab on My models, with two models, the models folder below them, and Restart server at the bottom left.](/docs/images/server-remote-light.jpg)
:::

If the Server restarts or goes offline for a moment, the window waits for it to come back.

To restart the Server, for example when a runtime stops responding, choose **Restart server** at the bottom left. Loaded models unload, and the window reconnects within seconds.

## Who can manage a Server {#who}

- Hearthscale on any computer signed in to the Server's account.
- A computer you allowed, once you turn on **Can manage** for it on the Server's **API & access** page.

The computer you allow on the [setup page](/docs/cli/start/docker#setup) can manage the Server right away. Computers you allow later can use the models, but can't manage the Server until you turn on **Can manage**.

To stop a computer from managing the Server, turn **Can manage** off under it on the **API & access** page. This works for computers on your account too. The Server leaves that computer's system menu within a minute, and the computer can still use the models.

Only the Server's own computer can turn **Can manage** back on. In the Server window on another computer, the switch stays off. On a computer without a screen, use [`hearthd access manage`](/docs/cli/use/access#manage).

### A Server in Docker {#docker}

A Server in Docker, or any Server you run with `hearthd run --setup`, has nobody at it, so it works a little differently:

- Hearthscale on the Server's account can always manage it. To stop one of those computers, sign it out.
- Any computer that manages the Server can turn **Can manage** on or off for a computer you allowed.
- The Server always keeps one computer that can manage it. You can't turn the last one off or revoke it.
- If no computer can manage the Server, for example after you remove it from your account, its [setup page](/docs/cli/start/docker#setup) opens again.

## What only the Server's computer can do {#local}

Some things act on the Server's own computer, so the Server window on another computer leaves them out:

- starting and stopping the Server
- updating a Server you [installed on its own](/docs/server/start/install#update)
- the local API's address and token
- importing a model file and moving the models folder
- opening the logs folder
- the Hugging Face token, so Explore shows only public models
- adding a [fork](/docs/server/runtime/forks) of a runtime
- linking the Server to an account, and unlinking it

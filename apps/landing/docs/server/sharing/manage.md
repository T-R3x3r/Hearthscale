---
title: Manage from another device
description: Open the window of a Server on another device, and choose which devices can manage it.
---

Hearthscale can manage a Server that runs on another device, such as a home server without a screen. You open the Server window right in Hearthscale, and it works just like the Server window on that device.

## Open the Server window {#open}

Click the **System** button near the bottom of the rail. Each Server you manage appears by name, with the first letter of the name on the Server icon. Click one to open the Server window.

:::figure{caption="The system menu with this computer's Server and a Server named homelab."}
![The lower part of the rail with the buttons unfolded above the system button: Server, homelab with an H on its icon and its tip, Help and docs, Account and Settings, and Marketplace below.](/docs/images/server-remote-rung-light.jpg)
:::

:::figure{caption="The Server window of homelab."}
![The Server window of homelab on My models, with two models, the models folder below them, and Restart server at the bottom left.](/docs/images/server-remote-light.jpg)
:::

If the Server restarts or goes offline for a moment, the window waits for it to come back.

To restart the Server, for example when a runtime stops responding, choose **Restart server** at the bottom left. Loaded models unload, and the window reconnects within seconds.

## Who can manage a Server {#who}

- Hearthscale on any device signed in to the Server's account.
- A device you allowed, once you turn on **Can manage** for it on the Server's **API & access** page.

The device you allow on the [setup page](/docs/cli/start/docker#setup) can manage the Server right away. Devices you allow later can use the models, but can't manage the Server until you turn on **Can manage**.

To stop a device from managing the Server, turn **Can manage** off under it on the **API & access** page. This works for devices on your account too. The Server leaves that device's system menu within a minute, and the device can still use the models.

Only the Server's own device can turn **Can manage** back on. In the Server window on another device, the switch stays off. On a device without a screen, use [`hearthd access manage`](/docs/cli/use/access#manage).

### A Server in Docker {#docker}

A Server in Docker, or any Server you run with `hearthd run --setup`, has nobody at it, so it works a little differently:

- Hearthscale on the Server's account can always manage it. To stop one of those devices, sign it out.
- Any device that manages the Server can turn **Can manage** on or off for a device you allowed.
- The Server always keeps one device that can manage it. You can't turn the last one off or revoke it.
- If no device can manage the Server, for example after you remove it from your account, the [setup page](/docs/cli/start/docker#setup) opens again.

## What only the Server's device can do {#local}

Some things act on the Server's own device, so the Server window on another device leaves them out:

- starting and stopping the Server
- updating a [standalone Server](/docs/server/start/install#update)
- the local API's address and token
- importing a model file and moving the models folder
- opening the logs folder
- the Hugging Face token, so Explore shows only public models
- adding a [fork](/docs/server/runtime/forks) of a runtime
- linking the Server to an account, and unlinking it

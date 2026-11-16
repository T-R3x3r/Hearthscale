---
title: Use your models from another device
description: Run models on one device and use them from Hearthscale on your other devices, on the same network or from another one.
---

A device with a strong graphics card can run the models for your other devices. That device must stay on and connected to the network, with Server running.

## Devices on your account {#account}

::::steps
:::step

### Sign in on each device

In the desktop app, click the **System** button near the bottom of the rail, choose **Account**, then choose **Sign in**. The Server on that device signs in too. On a device that runs only the Server, open **Account** in the Server window and choose **Sign in and link**. On a device with no screen, run `hearthd account link`. See [Link your devices](/docs/app/start/account).
:::
:::step

### Choose a model

On each device, the Servers of your other devices appear with their models in **Settings → Providers → Other devices**. In a conversation's model picker, these models show **On** and the device's name.
:::
::::

A Server lets in every device on the same account without a request. Your account keeps the list of your devices, and the models go directly from device to device.

## A device that is not on your account {#elsewhere}

::::steps
:::step

### Add the Server

In the desktop app, open **Settings → Providers → Add a device**. A Server on the same network shows the device's name and the start and end of the endpoint id. This works with no account and no internet. Any device on the network can give itself a name, so check the id against the one in the Server window's **API & access** page, under **This device**. Then choose **Add** beside it.

To add a Server on another network, use the Server's endpoint id. Copy the id from the Server window's **API & access** page, under **This device**, or run `hearthd id` on that device. In **Add a device**, enter it under **Endpoint id**, give the device a name, and choose **Add by endpoint id**.
:::
:::step

### Allow it on the Server

The Server window comes to the front and shows "A device asks to use this Server's models". When the Server is signed in, it shows "A device that is not on your account asks to use this Server's models". The request shows the device's name and the start and end of its endpoint id. Choose **Allow** or **Deny**.

On a device with no screen, run `hearthd access allow`. See [Other devices](/docs/cli/use/access).
:::
:::step

### Choose a model

Back in the desktop app, the Server is ready within a minute. To check right away, choose **Check again** next to it in **Settings → Providers**. Then choose one of the Server's models in a conversation's model picker.
:::
::::

Until the Server allows it, the device's row in **Settings → Providers** says **Not approved**. If nobody saw the request or the Server denied it, choose **Ask again** to send it again. After a denial, a device can ask again once every ten minutes.

If you closed the request, open **API & access** on the Server. **Waiting requests** lists the devices that wait for an answer. **Refused requests** lists the devices you denied. Choose **Allow** beside a device to let it in.

## What is shared {#shared}

A device on your account, or one that you allowed, can list the Server's models and send them requests. Its apps can also search Explore through the Server, without your Hugging Face token, and ask it to [install a model](/docs/server/sharing/requests). Its prompts reach the Server. It cannot reach the Server's files, commands or credentials. Tools always run on the device that hosts the app.

Hearthscale on your account can also [manage the Server](/docs/server/sharing/manage): install models, choose runtime builds, and change settings. A device you allowed can do the same once you turn on **Can manage** for it. Turn **Can manage** off to stop a device from managing the Server. A Server in Docker [works a little differently](/docs/server/sharing/manage#docker).

:::callout{type="info" title="If the Server does not appear"}
If you use your account, check that both devices show in **Your devices** on the Account tab, and that the Server's device shows **Online**. On the same network, check that the Server is running and that the network lets the two devices see each other. If the Server is listed but does not answer, check that it is on, connected and running.
:::

Next: [install requests](/docs/server/sharing/requests) and [who has access](/docs/server/sharing/access).

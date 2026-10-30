---
title: Share models between computers
description: Run models on one computer and use them from Hearthscale on another.
---

A computer with a strong graphics card can run the models for your other computers. That computer must stay on and connected to the network, with Server running.

::::steps
:::step

### Add the Server

In the desktop app, open **Settings → Providers → Add a computer**. A Server on the same network shows by its computer's name and the start and end of its endpoint id, with no account and no internet. Any device on the network can give itself a name, so check the id against the one in the Server window's **API & access** page, under **This device**. Choose it and **Add**.
:::
:::step

### Allow it on the Server

A dialog on the Server's computer shows the other computer's key and asks whether it may use this computer's models. Choose **Yes**.
:::
:::step

### Choose a model

Back in the desktop app, choose one of the Server's models in a conversation's model picker.
:::
::::

## A Server on another network {#elsewhere}

A Server that is not on your network is added in one of two ways:

- **By account.** Link the Server: on its computer, open **Account** in the Server window and choose **Sign in and link**, or run `hearthd account link` on a computer with no screen. Then sign in to the same account in the desktop app, through the system button near the bottom of the rail and **Account**. **Add a computer** lists the account's Servers.
- **By endpoint id.** Copy the endpoint id from the Server window's **API & access** page, under **This device**, or run `hearthd id` on its computer. In **Add a computer**, enter it under **Endpoint id**, give the computer a name, and choose **Add by endpoint id**.

Either way, the Server still asks whether the computer may use its models. Signing in to the same account doesn't grant access.

## What is shared {#shared}

An approved computer can list the Server's models and send them requests. Its apps can also search Explore through the Server, without your Hugging Face token, and ask it to [install a model](/docs/server/sharing/requests). Its prompts reach the Server. It cannot reach the Server's files, commands, credentials or settings; tools always run on the computer that hosts the app.

:::callout{type="info" title="If the Server does not appear"}
On the same network, check that the Server is running and that the network lets the two computers see each other. Through an account, check that the Server's **Account** page shows it linked. If it is listed but does not answer, check that it is on, connected and running.
:::

Next: [install requests](/docs/server/sharing/requests) and [who has access](/docs/server/sharing/access).

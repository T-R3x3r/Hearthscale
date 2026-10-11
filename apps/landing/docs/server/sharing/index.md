---
title: Share models between computers
description: Run models on one computer and use them from Hearthscale on another.
---

A computer with a strong graphics card can run the models for your other computers. That computer must stay on and connected to the network, with Server running.

::::steps
:::step

### Link the Server

On the Server's computer, open **Account** in the Server window and choose **Sign in and link**. Approve the link in your browser. On a computer with no screen, run `hearthd account link`.
:::
:::step

### Link the desktop app

On the computer you work on, click the system button near the bottom of the rail, choose **Account** and sign in to the same account.
:::
:::step

### Add the Server

In the desktop app, open **Settings → Providers → Add a computer**. Choose the Server's computer and **Add**.
:::
:::step

### Allow it on the Server

A dialog on the Server's computer shows the other computer's key and asks whether it may use this computer's models. Choose **Yes**. Signing in to the same account doesn't automatically grant access.
:::
:::step

### Choose a model

Back in the desktop app, choose one of the Server's models in a conversation's model picker.
:::
::::

## What is shared {#shared}

An approved computer can list the Server's models and send them requests. Its prompts reach the Server. It cannot reach the Server's files, commands, credentials or settings; tools always run on the computer that hosts the app.

:::callout{type="info" title="If the Server does not appear"}
Check that the Server's **Account** page shows it linked. If it is listed but does not answer, check that it is on, connected and running.
:::

Next: [install requests](/docs/server/sharing/requests) and [who has access](/docs/server/sharing/access).

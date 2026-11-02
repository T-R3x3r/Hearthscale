---
title: Share models between computers
description: Run models on one computer and use them from Hearthscale on another.
---

A computer with a strong graphics card can run the models for your other computers. That computer must stay on and connected to the network, with Server running.

## Computers on your account {#account}

::::steps
:::step

### Sign in on each computer

In the desktop app, click the **System** button near the bottom of the rail, choose **Account** and choose **Sign in**. The Server on that computer signs in too. On a computer that runs only the Server, open **Account** in the Server window and choose **Sign in and link**, or run `hearthd account link` on a computer with no screen. See [Link your computers](/docs/app/start/account).
:::
:::step

### Choose a model

On each computer, the Servers of your other computers appear in **Settings → Providers → Other computers**, with their models. In a conversation's model picker, their models show **On** and the computer's name.
:::
::::

A Server lets in every computer on its own account, with no request. The account lists your computers; the models go directly from computer to computer.

## A computer that is not on your account {#elsewhere}

::::steps
:::step

### Add the Server

In the desktop app, open **Settings → Providers → Add a computer**. A Server on the same network shows by its computer's name and the start and end of its endpoint id, with no account and no internet. Any device on the network can give itself a name, so check the id against the one in the Server window's **API & access** page, under **This device**. Choose **Add** beside it.

A Server on another network is added by its endpoint id. Copy it from the Server window's **API & access** page, under **This device**, or run `hearthd id` on its computer. In **Add a computer**, enter it under **Endpoint id**, give the computer a name, and choose **Add by endpoint id**.
:::
:::step

### Allow it on the Server

The Server window comes to the front with the request: "A computer asks to use this Server's models". When the Server is signed in, it says "A computer that is not on your account asks to use this Server's models". The request shows the computer's name and the start and end of its endpoint id. Choose **Allow** or **Deny**.

On a computer with no screen, run `hearthd access allow`. See [Other computers](/docs/cli/use/access).
:::
:::step

### Choose a model

Back in the desktop app, choose one of the Server's models in a conversation's model picker.
:::
::::

Until the Server allows it, the computer's row in **Settings → Providers** says **Not approved**. Choose **Ask again** to send the request again, for example when nobody saw it or the Server denied it. A computer that the Server denied can ask again once every ten minutes.

If you closed the request, open **API & access** on the Server. **Waiting requests** lists the computers that wait for an answer, and **Refused requests** the computers you denied. Choose **Allow** beside a computer to let it in.

## What is shared {#shared}

A computer on your account, or one that you allowed, can list the Server's models and send them requests. Its apps can also search Explore through the Server, without your Hugging Face token, and ask it to [install a model](/docs/server/sharing/requests). Its prompts reach the Server. It cannot reach the Server's files, commands, credentials or settings; tools always run on the computer that hosts the app.

:::callout{type="info" title="If the Server does not appear"}
Through your account, check that both computers show in the Account tab's **Your computers**, and that the Server's computer shows **Online**. On the same network, check that the Server is running and that the network lets the two computers see each other. If the Server is listed but does not answer, check that it is on, connected and running.
:::

Next: [install requests](/docs/server/sharing/requests) and [who has access](/docs/server/sharing/access).

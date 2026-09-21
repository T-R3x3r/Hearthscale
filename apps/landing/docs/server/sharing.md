---
title: Share models between computers
description: Use a Server on another computer while keeping tools on the app’s host.
---

Run the model on one computer and use it from Hearthscale on another. The Server computer needs to stay awake, connected and running.

## Connect through your account

::::steps
:::step

### Link the Server

On the computer serving models, open **Hearthscale Server → Account → Sign in and link**. Complete the approval in your browser.
:::
:::step

### Link the desktop app

On the computer where you use Hearthscale, click **Profile** in the title bar and link it to the same account.
:::
:::step

### Add the Server

Open **Settings → Providers → Add a computer**. Select the Server from the list and choose **Add**.
:::
:::step

### Approve on the Server

On the Server computer, read the connection request and approve the requesting computer. Sharing is not automatically approved because both devices use the same account.
:::
:::step

### Choose its model

Return to the desktop app. Once the provider is ready, choose one of its models in the conversation's model picker.
:::
::::

## Requests to install on this Server

An app on a paired computer can ask this Server to install a model, and the runtime that runs it, for one of the app's own functions. The request appears under **Requests from other computers** at the top of **My models**, with the app and slot it is for, the requesting computer, the model, the runtime build, and the bytes to download and keep. Choose **Approve** to install it here, or **Deny** to refuse; nothing is downloaded before your answer, and a request left unanswered for an hour expires. A request from an app that did not come from the Marketplace says so. A paired computer's grant lets it use models and ask; only this window installs.

## What is shared?

An approved computer can use the Server's inference interface, including its available model list and model requests. The dashboard's administrative controls remain local to the Server.

Prompts and the context needed for inference reach the Server. The connection does not grant access to the Server's files, shell or credentials. Tools run on the computer hosting the app.

## See connected computers

Open **Surfaces** on the Server. Its rows show granted or connected computers and the models they are holding.

Use **Revoke** beside a peer to remove its standing access and end that connection. Removing the provider from the desktop app only detaches it there; revocation belongs to the Server that granted access.

## Account linking and access

**Account → Unlink** removes the directory link. It does not replace **Surfaces → Revoke**.

The Endpoint id shown in Surfaces identifies the Server. The desktop workflow described here selects a Server through the account directory; it does not offer a manual Endpoint id field.

## Connection problems

If the Server is missing, check that its own Account page is linked. If it is listed but does not answer, check its power, network and running state. If approval is pending, answer it on that Server.

Automatic offline LAN discovery is not available in the desktop workflow. Do not rely on an internet-disconnected network for initial discovery and pairing.

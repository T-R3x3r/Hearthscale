---
title: Install requests
description: Approve or deny model installation requests from apps on other devices.
---

An app on another device that uses this Server can ask it to install a model and its runtime. The request waits at the top of **My models**, under **Requests from other devices**.

Each request shows the app and the kind of model it asks for, the requesting device, the model, the runtime, the download size and the disk space needed. Choose **Approve** to install it, or **Deny** to refuse. Nothing downloads before you answer, and an unanswered request expires one hour after it was prepared.

Requests identify apps that aren't from the Marketplace. A device on your account, or one you allowed, can use models and ask for installs. Each install still needs approval on the Server's device.

On a device with no screen, answer with `hearthd requests approve` or `hearthd requests deny`. See [Other devices](/docs/cli/use/access#requests).

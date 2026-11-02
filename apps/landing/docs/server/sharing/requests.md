---
title: Install requests
description: Approve or deny model installation requests from apps on other computers.
---

An app on a computer that uses this Server can ask this Server to install a model and its runtime. The request waits at the top of **My models**, under **Requests from other computers**.

Each request shows the app and the kind of model it asks for, the requesting computer, the model, the runtime, the download size and the disk space needed. Choose **Approve** to install it, or **Deny** to refuse. Nothing downloads before you answer, and an unanswered request expires one hour after it was prepared.

Requests identify apps that aren't from the Marketplace. A computer on your account, or one you allowed, can use models and request installations, but installation requires approval on the Server's computer.

On a computer with no screen, answer with `hearthd requests approve` or `hearthd requests deny`. See [Other computers](/docs/cli/use/access#requests).

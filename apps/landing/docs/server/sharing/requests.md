---
title: Install requests
description: Answer an app on another computer that asks this Server to install a model.
---

An app on an allowed computer can ask this Server to install a model it needs, with the runtime that runs it. The request waits at the top of **My models**, under **Requests from other computers**.

Each request shows the app it is for, the computer that asks, the model, the runtime, and what it downloads and keeps. Choose **Approve** to install it, or **Deny** to refuse. Nothing downloads before you answer, and an unanswered request expires after an hour.

A request from an app that does not come from the Marketplace says so. An allowed computer can use models and ask; only this computer installs.

On a computer with no screen, answer with `hearthd requests approve` or `hearthd requests deny`. See [Other computers](/docs/cli/use/access#requests).

---
title: Memory and loaded models
description: See what is running and control how long models stay in memory.
---

Open **Loaded** to see the models currently in memory. The page shows their activity and provides **Stop** and a keep-loaded switch.

A model on disk is not necessarily in memory. Stopping a model releases its runtime resources without deleting its download.

:::figure{caption="Loaded shows models in memory. Pin a model to keep it ready, or stop it to free memory."}
![Loaded showing Qwen3 4B, its allocated context, idle countdown, pin switch and Stop button.](/docs/images/server-loaded.jpg)
:::

## Load models on demand

In **Local API → What stays loaded**, turn on **Load a model when a request names it** to allow a request to load a downloaded model.

With this off, requests for unloaded models are refused. Start the model yourself from **My models** before sending a request.

## Keep a model ready

Use the keep-loaded switch on a model in Loaded to pin it. This is useful for a model you use frequently, at the cost of keeping its memory occupied.

An unpinned model follows **Keep a model loaded for** in Local API. The interval is measured from its last request.

## Limit simultaneous models

**Models loaded at once** sets the residency limit. When that limit is reached, an eligible idle model can be unloaded to make room. Busy models cannot be stopped while they are serving an active request.

The count is not a memory budget. Two large models may exceed available memory even when the count permits two.

## Stop a model or render

Choose **Stop** to unload a model. If the Server refuses, finish or cancel the work using it and try again.

Image-generation work appears under **Renders**, with a **Cancel** control for active work. Image rendering has its own runtime behavior; it is not a pinned chat model.

For a memory-related failure, see [Load settings](/docs/server/models/loading).

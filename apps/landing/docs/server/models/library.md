---
title: Manage your models
description: Start models, inspect their state and remove downloads you no longer need.
---

Open **My models** to see Server's model library. A row includes the model's state, format or quantization, file size, capabilities and location.

:::figure{caption="My models lists each model’s state, capabilities and downloaded files."}
![My models showing model types, local file paths, current states and Start controls.](/docs/images/server-library.jpg)
:::

## Start a model

Choose **Start** on a downloaded chat model. Loading moves it into memory so it can answer requests. Use **Loaded** to inspect models that are running.

When automatic loading is enabled in Local API, a request can load a downloaded model for you. Downloading and loading are separate operations: a file can stay on disk without occupying model memory.

## Understand the state

| State                 | What to do                                  |
| --------------------- | ------------------------------------------- |
| Available to download | Choose **Download** to obtain its files.    |
| Downloading           | Wait for completion or use **Cancel**.      |
| Downloaded            | Choose **Start**, or let a request load it. |
| Loading or loaded     | Inspect it in **Loaded**.                   |
| Failed or unavailable | Read the reason on the row before retrying. |

The exact state message is more useful than the status dot alone.

## Change load settings

Select the gear beside a downloaded model. Its settings control context length, GPU offload and other runtime options. See [Load settings](/docs/server/models/loading).

## Describe pictures

The **Pictures → Describes pictures** setting chooses a model that can describe images for text-only conversations. Choose an available vision-capable model.

This is separate from selecting a conversation's main model.

## Remove a download

Choose **Delete** on the model's row and confirm only when you want to remove its downloaded files. Stop using the model before deleting it; an active model operation may prevent removal.

Use **Stop** in Loaded when you only want to free memory. That keeps the downloaded files.

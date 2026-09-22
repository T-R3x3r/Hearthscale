---
title: My models
description: Load, stop, configure and delete the models on this computer.
---

**My models** lists the models on this computer with their task, file type and size. Search the list, or filter it by model type.

:::figure{caption="Hover over a model to show its settings and delete buttons."}
![Qwen3 0.6B in My models, running, with its gear, delete and Unload buttons showing.](/docs/images/server-model-row.jpg)
:::

## Load and unload {#load}

Choose **Load** on a chat, embedding or reranking model to put it in memory. **Unload** frees the memory and keeps the files. Image, audio and music models start on their own when a request uses them.

With **Just-in-time model loading** on in [API & access](/docs/server/api), a request can also load the model it names.

Draft weights have no **Load**: a chat model uses them to answer faster. See [speculative decoding](/docs/server/models/settings#speculative).

## Downloads {#downloads}

| State                                            | What to do                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Downloading or importing                         | Wait, or choose **Cancel** to pause.                                 |
| **Finishing…**                                   | Server checks or unpacks the files. Wait.                            |
| Paused                                           | Choose **Resume download** or **Resume import**.                     |
| **Download interrupted**, **Import interrupted** | Read the reason, then choose **Retry download** or **Retry import**. |

A paused download keeps what it fetched. Downloads that ran when the Server stopped continue when it starts again.

## Delete a model {#delete}

Hover over the model and choose the delete button. Stop any work that uses it first. You can download it again from Explore at any time. A paused download's delete button removes its partial files.

## Describe pictures {#pictures}

Under **Image understanding**, **Image description model** chooses a vision model that describes pictures for chat models that cannot see them.

## Requests from other computers

Installs that another computer asks for wait at the top of My models. See [Install requests](/docs/server/sharing/requests).

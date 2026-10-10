---
title: My models
description: Load, stop, configure and delete the models on this computer, and see what each one takes.
---

**My models** lists the models on this computer with their task, file type, size and what each can do. Search the list, or filter it by model type.

:::figure{caption="Hover over a model to show its settings and delete buttons."}
![Qwen3 0.6B in My models, running, with its gear, delete and Unload buttons showing.](/docs/images/server-model-row.jpg)
:::

Each model goes by one name, made from its repository's name, or for an imported file from the model name the file holds. When two models would go by the same name, the name adds the quantization to tell them apart, and where that is the same too, the publisher, such as **Local files** for an imported file, with a number where even the publisher is the same. The Server window, the tray, Hearthscale's model picker and every message about the model use this name. The [local API](/docs/server/api) names models by their id instead.

## What a model takes {#memory}

A mark such as **5.7 GB in memory** on a model's row says how much graphics and system memory it takes as the Server would load it with the memory free at the moment. Point at it to read the details: the split between the graphics card and system memory, the context length, and how much more it may fill as it serves. For an image, music, speech or transcription model, the mark is for one job, and its details say which size of job. A loaded model has no mark: **Loaded** shows what it holds.

A red mark means the model cannot start at the moment, and its details say why and what to do. The model picker in Hearthscale shows the same mark and the same words. See [Loaded models and memory](/docs/server/models/memory#plan).

## Load and unload {#load}

Choose **Load** on a chat, embedding or reranking model to put it in memory. A model you load this way stays [kept loaded](/docs/server/models/memory#keep). **Unload** frees the memory and keeps the files. If a load fails, its reason shows on the row, and the button reads **Retry load**. Image, audio and music models start on their own when a request uses them.

With **Just-in-time model loading** on in [API & access](/docs/server/api), a request can also load the model it names.

Draft weights have no **Load**: a chat model uses them to answer faster. See [speculative decoding](/docs/server/models/settings#speculative).

## A model that needs another build {#build}

The runtime build in use reads each model before it loads. When it cannot read a model, for example because the file uses a format that build does not know, the model shows **unavailable** with the reason, such as which installed build can read it. Choose **Choose a build** to open [Runtime](/docs/server/runtime#build), pick that build and choose **Use this build**. When no installed build can read the model, the reason says to [add a fork](/docs/server/runtime/forks) that can.

## Downloads {#downloads}

| State                                            | What to do                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Downloading or importing                         | Wait, or choose **Cancel** to pause.                                 |
| **Finishing…**                                   | Server checks or unpacks the files. Wait.                            |
| Paused                                           | Choose **Resume download** or **Resume import**.                     |
| **Download interrupted**, **Import interrupted** | Read the reason, then choose **Retry download** or **Retry import**. |

A paused download keeps what it fetched. Downloads that ran when the Server stopped continue when it starts again.

**Unused** marks a downloaded model that no app and no download of yours counts on. Delete it if you do not need it.

## Delete a model {#delete}

Hover over the model and choose the delete button. The Server refuses while the model answers a request, so stop the work that uses it first. You can download it again from Explore at any time. A paused download's delete button removes its partial files.

## Describe pictures {#pictures}

Under **Image understanding**, **Image description model** chooses a vision model that describes pictures for chat models that cannot see them. With **Automatic**, Hearthscale uses the first vision model on this computer that fits, as soon as one is downloaded.

## Requests from other computers

Installs that another computer asks for wait at the top of My models. See [Install requests](/docs/server/sharing/requests).

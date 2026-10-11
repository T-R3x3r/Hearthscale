---
title: My models
description: Load, unload, configure and delete the models on this computer, and see how much memory each uses.
---

**My models** lists the models on this computer with their task, file type, size and what each can do. Search the list, or filter it by model type.

:::figure{caption="Hover over a model to show its settings and delete buttons."}
![Qwen3 4B in My models, running, with its gear, delete and Unload buttons showing.](/docs/images/server-model-row.jpg)
:::

Each model's display name comes from its repository or, for an imported file, from the model name stored in the file. A curated model keeps the name the catalogue gives it. For other models with the same name, the Server adds:

1. the quantization;
2. if that is the same too, the publisher, such as **Local files** for an imported file;
3. if even the publisher is the same, a number.

The Server window, the tray, Hearthscale's model picker and every message about the model use this name. The [local API](/docs/server/api) names models by their id instead.

## Model memory usage {#memory}

A mark such as **5.7 GB in memory** on a model's row estimates the graphics and system memory the model would use if loaded now. Hover over it to see the split between the graphics card and system memory, the context length, and how much more memory the model may use as it serves. For an image, music, speech or transcription model, the mark is for one job, and its details say which size of job. For a model already loaded, check its memory usage on the **Loaded** page instead.

A red mark means the model cannot start now. Its details say why and what to do. The model picker in Hearthscale shows the same mark and the same text. See [Loaded models and memory](/docs/server/models/memory#plan).

## Load and unload {#load}

Choose **Load** on a chat, embedding or reranking model to put it in memory. A model you load this way stays [kept loaded](/docs/server/models/memory#keep). **Unload** frees the memory and keeps the files. If a load fails, the row shows the reason and the button changes to **Retry load**. Image, audio and music models start when a request uses them; you don't need to load them manually.

With **Just-in-time model loading** on in [API & access](/docs/server/api), a request can also load the model it names.

Draft weights have no **Load** button. A chat model uses them to answer faster. See [speculative decoding](/docs/server/models/settings#speculative).

## Switch builds for an unavailable model {#build}

The runtime build in use reads each model before it loads. If it cannot read a model, for example because the file uses a format the build does not know, the model shows **unavailable** with the reason. The reason names an installed build that can read the model, if there is one. Choose **Choose a build** to open [Runtime](/docs/server/runtime#build), pick that build and choose **Use this build**. If no installed build can read the model, the reason says to [add a fork](/docs/server/runtime/forks) that can.

## Follow a download {#downloads}

| State                                            | What to do                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Downloading or importing                         | Wait, or choose **Cancel** to pause.                                 |
| **Finishing…**                                   | Server checks or unpacks the files. Wait.                            |
| Paused                                           | Choose **Resume download** or **Resume import**.                     |
| **Download interrupted**, **Import interrupted** | Read the reason, then choose **Retry download** or **Retry import**. |

A paused download keeps the data it fetched. Downloads that were running when the Server stopped continue when it starts again.

**Unused** marks a downloaded model that no app and no download of yours still needs. Delete it if you do not need it.

## Delete a model {#delete}

Hover over the model, choose the delete button, then **Delete model**. The Server refuses while the model answers a request, so stop the work that uses it first. You can download the model again from Explore at any time. On a paused download, the delete button removes the partial files.

## Describe images for text models {#pictures}

Under **Image understanding**, use the **Image description model** menu under **Describe images for text models** to choose a vision model. It describes pictures for chat models that cannot process images. With **Automatic**, Hearthscale uses the first vision model on this computer that fits, as soon as one is downloaded.

## Requests from other computers

Installation requests from other computers appear at the top of **My models**. See [Install requests](/docs/server/sharing/requests).

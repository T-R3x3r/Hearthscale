---
title: Find and download models
description: Search Hugging Face in Explore and download a file that fits your computer.
---

Open **Explore** to see what trends on Hugging Face. Search by name, or paste a repository as `owner/name` or as its Hugging Face link to open it directly.

The first menu filters by task: **Language & vision**, **Embeddings**, **Reranking**, **Image generation**, **Transcription**, **Speech synthesis**, **Music generation**, **Speech packs** or **Draft weights**. The second menu sorts the results by trend, downloads, likes or the latest update. Icons on a result show what the model can do, such as see pictures, use tools or reason.

:::figure{caption="Explore with a model open: its downloads, likes, download options and details."}
![Explore with Qwen3 0.6B selected, showing Download options with one GGUF file and Full GPU offload possible.](/docs/images/server-explore.jpg)
:::

## Choose a download {#download}

Under **Download options**:

1. Keep **Original repository**, or choose a converted version under **Download source**.
2. Choose a file. A smaller quantization needs less memory and disk, and gives slightly lower quality.
3. Read the mark below the file. Green **Full GPU offload possible** means the file fits your graphics card whole, and blue means part of it runs on the graphics card and the rest in system memory. Red means it likely does not fit this computer. Point at the mark to see the sizes it weighed.
4. Choose **Download**.

The mark is a quick estimate from the file's size. Once the model is downloaded, [My models](/docs/server/models/library) shows how much memory it takes as the Server plans its load.

Files the model needs, such as its vision projector, come with it. Where several projectors are offered, choose one first. Follow the download in [My models](/docs/server/models/library#downloads).

**Model tree** lists the quantizations, finetunes, adapters and merges related to the model. Open one to see its own files.

## When a runtime is missing {#runtime}

If this computer has no runtime build for the model, the button reads **Install runtime and download**. A review shows the runtime build, the files, the download size and the free space. A model can also need a build that is installed but not in use; the review then says that this build becomes the one every model of its runtime runs on. Nothing is written until you choose **Install and download**.

## Gated repositories {#token}

Some repositories need a Hugging Face account that has access. Choose **Hugging Face access token** below the results, enter your token and choose **Save token**. Server keeps it in your system's keychain on Windows and macOS, and in a file only your account can read on Linux. It never shows the token again.

## If no download is offered

:::accordion{title="The model has no file Server can run"}
Server offers only files it can run. An original repository may hold weights in a format no runtime reads. Look under **Download source** for a converted version, such as a GGUF.
:::

:::accordion{title="Which files can Server run?"}

| Task                     | Files                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Language and vision      | GGUF weights or complete GGUF shards, with a vision projector where needed           |
| Embeddings and reranking | GGUF models made for feature extraction, similarity or ranking                       |
| Draft weights            | EAGLE3, DFlash, DSpark or MTP GGUF weights                                           |
| Image generation         | Complete diffusion checkpoints, or separate weights with their VAE and text encoders |
| Transcription            | Whisper GGML for whisper.cpp, or Whisper ONNX for sherpa-onnx                        |
| Speech synthesis         | Kokoro or VITS voices, and the curated speech packs                                  |
| Music generation         | Diffusers text-to-audio pipelines that the music runtime lists                       |

A file extension alone is not enough. Server checks the repository's task, tags and files.
:::

:::accordion{title="An image model needs extra files"}
Some image models need a VAE or text encoders beside their weights. Server finds them in the repository or in the model's family and picks one for each role. Change a pick in its menu, or choose **Another repository…** to take a file from any repository.
:::

:::accordion{title="The repository could not be read"}
Check your network connection and, for a gated repository, your token. Then choose **Retry**.
:::

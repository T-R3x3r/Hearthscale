---
title: Find and download models
description: Search Hugging Face in Explore and download a file your device can run.
---

**Explore** lists trending models from Hugging Face. Search by name, or paste a repository as `owner/name` or as its Hugging Face link to open it.

The first menu filters the results by task: **All models**, **Language & vision**, **Embeddings**, **Reranking**, **Image generation**, **Video generation**, **Transcription**, **Speaker diarization**, **Source separation**, **Speech synthesis**, **Music generation**, **Speech packs**, **LoRA adapters** or **Draft weights**. The second menu sorts them: **Trending**, **Most downloaded**, **Most liked** or **Recently updated**. Icons on a result show what the model can do, such as see pictures, use tools or reason.

:::figure{caption="Explore with a model open: its downloads, likes, download options and details."}
![Explore with Qwen3 0.6B selected, showing Download options with one GGUF file and Full GPU offload possible.](/docs/images/server-explore.jpg)
:::

**Recommended** is the first sort. It lists the models recommended for this device, the first recommendation at the top, with the files of each model. A model too large for this device is not recommended. Type a search, or choose another sort, to search all of Hugging Face, where a model of any size appears.

With **Transcription**, a second menu sets the languages a model must support. **Get more models** in an app opens this page with your languages set, and **Recommended** lists the models recommended for that app first. A speech model's row shows what the Hugging Face card states: a [grade](/docs/app/use/apps#speech-models) for the errors on a public test set, how long 30 seconds of speech took on a reference device, and the number of languages. With languages set, a model with no such data shows **Not measured**. Select a model to see the errors under **Accuracy and speed**.

## Choose a download {#download}

Under **Download options**:

1. Keep **Original repository**, or choose a converted version under **Download source**.
2. Choose a file. Quantization stores model weights at lower precision. A smaller quantization needs less memory and disk space, with some loss of quality. To choose one, see [GGUF quantization explained](/blog/gguf-quantization).
3. Read the mark below the file. Hover over it to see the sizes used in the estimate.
   - Green **Full GPU offload possible**: your graphics card holds the whole model and room for its work.
   - Blue **Partial GPU offload possible**: part of the model runs on the graphics card and the rest in system memory.
   - Red **Likely too large for this device**: the file is likely too large for this device.
   - **CPU execution possible**, on a device with no graphics card: half of system memory is large enough for the model.
4. Choose **Download**.

Instead of a mark, a LoRA adapter shows **Compatible with** and the downloaded models it works with, or **No installed model**.

The mark estimates memory use from the model files, including companion weights, and an allowance for working memory. **Recommended** uses the same estimate. Once the model is downloaded, [My models](/docs/server/models/library) shows how much memory the Server plans for its load.

Files the model needs, such as its vision projector, download with it. If the repository offers several projectors, choose one in the projector menu first. Follow the download in [My models](/docs/server/models/library#downloads).

**Model tree** lists the quantizations, finetunes, adapters and merges of the model. Choose **View downloads** on one to see its files.

## Open a model from a link {#link}

A `hearthscale://model?repo=<owner>/<name>` link opens Explore at that Hugging Face repository. Add `&file=<path>` to choose one of its files under **Download options**, such as `hearthscale://model?repo=Hearthscale/MiniMax-H3-Image-GGUF&file=minimax_h3_image_pruned-Q4_K_M.gguf`. Nothing downloads until you choose **Download**.

## When a runtime is missing {#runtime}

If this device has no runtime build for the model, the button is **Install runtime and download**. It opens a review of the runtime build, the files, the download size and the free space. A model can also need a build that is installed but not in use. The review then says that every model of that runtime will run on this build. The runtime and model downloads start only after you choose **Install and download**.

## Download from a gated repository {#token}

Some repositories are open only to Hugging Face accounts with access. Choose **Hugging Face access token** below the results, enter your token and choose **Save token**. Server keeps the token in the system keychain on Windows, and on Linux in a file that only your user can read. It never shows the token again.

The token goes only with the searches of this window and of `hearthd`. An app that searches through the Server, on this device or another one, finds public repositories only. An install of a gated model that an app asks for still uses your token.

## If no download is offered

:::accordion{title="The model has no file Server can run"}
Server offers only files it can run. An original repository may hold weights in a format no runtime reads. Look under **Download source** for a converted version, such as a GGUF.
:::

:::accordion{title="Which files can Server run?"}

| Task                     | Files                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Language and vision      | GGUF weights or complete GGUF shards, with a vision projector where needed                                         |
| Embeddings and reranking | GGUF models made for feature extraction, similarity or ranking                                                     |
| Draft weights            | EAGLE3, DFlash, DSpark or MTP GGUF weights                                                                         |
| LoRA adapters            | GGUF LoRA adapters of a language model, whose file name says LoRA, and safetensors LoRA adapters of an image model |
| Image generation         | GGUF or safetensors files of a model family stable-diffusion.cpp draws pictures with                               |
| Video generation         | GGUF or safetensors files of a model family stable-diffusion.cpp makes video with                                  |
| Transcription            | Whisper GGML for whisper.cpp, Whisper ONNX for sherpa-onnx, NeMo speech GGUF, or speech GGUF for transcribe.cpp    |
| Speaker diarization      | Sortformer GGUF for NeMo-Speech.cpp                                                                                |
| Speech synthesis         | Kokoro or VITS voices, and the curated speech packs                                                                |
| Music generation         | audio.cpp music GGUF, or text-to-audio pipelines the Diffusers runtime lists                                       |
| Stem separation          | audio.cpp separation GGUF                                                                                          |

A file extension alone is not enough. Server checks the repository's task, tags and files.

An audio.cpp GGUF states its model in its own header: the tasks it runs, the options it takes, and every file of each package it comes in. Server downloads the whole package, so a model of several files, such as MiniMax-Music3, is one download. A file that belongs to more than one package of a model can't be downloaded on its own: choose the file that names one package.
:::

:::accordion{title="An image model needs extra files"}
Server reads an image file's header to tell its model family, such as Stable Diffusion, FLUX, Qwen-Image or Z-Image, and the files that family needs beside it. A complete Stable Diffusion 1.x, 2.x or XL checkpoint needs none. Other families need a VAE and text encoders: CLIP-L and T5-XXL for FLUX.1, those and CLIP-G for Stable Diffusion 3, a language model encoder for FLUX.2, Qwen-Image and Z-Image, and a tokenizer file as well for Lens and MOSS-Image. A .ckpt file has no header to read, so choose the model's .safetensors or GGUF file. Video models are not offered.

P-H3-Image draws pictures with the network of the MiniMax-H3 video model, so the two headers look the same. Server takes the file as an image model where its repository's task is text-to-image, and once it is installed, the VAE beside it decides.

Models that read reference pictures through their encoder, such as Qwen-Image-Edit, also take the encoder's vision projector, an `mmproj` file, where the encoder is a GGUF file: choose it under **Language model vision projector**, or leave it at **None** where the encoder holds its vision part already or you draw from text alone.

Server picks one file for each role and lists the others in its menu, in this order: a file another of your models already uses, a file in the model's own repository, the usual files for that family from a list on hearthscale.com, and then the files it finds in the model's family. To change a pick, use its menu, or choose **Another repository…** to take a file from any repository.
:::

:::accordion{title="A video model needs extra files"}
Server reads a video file's header to tell its model family, such as Wan, HunyuanVideo, LTX-2 or MiniMax-H3, and the files that family needs beside it: a VAE and a text encoder, and for a family that makes sound an audio VAE. Server finds them as it does for an image model. If the list has none, name a repository that holds the file, such as `city96/umt5-xxl-encoder-gguf` for a Wan text encoder.

A Wan 2.2 A14B model has two networks. Choose its low-noise file, and its high-noise file under **High-noise diffusion model**.
:::

:::accordion{title="The repository could not be read"}
Check your network connection and, for a gated repository, your token. Then choose **Retry**.
:::

---
title: 'Local LLMs on NVIDIA GPUs: RTX benchmarks, CUDA or Vulkan'
description: How fast each GeForce RTX and GTX card runs a local LLM with llama.cpp, CUDA against Vulkan, gpt-oss-20b on 8 to 24 GB, and the models that each card holds.
date: 2026-11-25
guides: run-ai-locally, local-ai-amd-gpu, local-ai-image-generator
---

An NVIDIA GeForce graphics card (GPU) runs local AI models fast, on Windows and on Linux, and CUDA is the backend to use. llama.cpp, the engine inside many local AI apps, including Hearthscale, can reach a GeForce card in two ways: through CUDA, NVIDIA's own platform for computing on its graphics cards, or through Vulkan, which runs on the cards of every maker. On the same device, llama.cpp processed prompts 11 to 56 percent faster with CUDA than with Vulkan on every RTX card compared here, while generation speeds were close. The full comparison is under [CUDA or Vulkan](#cuda-or-vulkan).

Memory decides which models a card holds, and the speed of that memory decides how fast they generate. A card with 8 GB holds models of up to about 9 billion parameters at 4 bits, and one with 16 GB about 20 billion; [How much memory you need](#memory) lists the models for each card. Almost any GeForce card is fast enough for a 7B or 8B model: an RTX 3060 generates about 76 tokens per second with one, and even a GTX 1060 manages 28.

You can run a mixture-of-experts model on a small card too. With part of gpt-oss-20b in system memory, a laptop with an RTX 4060 and 8 GB generated 42 tokens per second, as [a 20B model on 8 to 24 GB](#20b) shows. The speeds are results that people posted for llama.cpp, and [the sources](#sources) at the end link to each one.

## How fast each GeForce card is {#speed}

Generation speed is how quickly a reply appears. Prompt processing is how quickly the card works through what you send it, such as a long document. Both are counted in tokens per second, where a token is a word or a piece of a word.

The table shows llama.cpp with CUDA and a 7B model at 4 bits (Llama 2 7B, Q4_0, 3.56 GiB), loaded entirely on the graphics card. Speeds are in tokens per second, rounded. A few cards are missing from llama.cpp's CUDA results, so their rows show the result with Vulkan and say so.

| Graphics card           | Memory | Generation | Prompt |
| ----------------------- | ------ | ---------- | ------ |
| RTX 5090                | 32 GB  | 290        | 14,073 |
| RTX 4090                | 24 GB  | 186        | 11,993 |
| RTX 5080                | 16 GB  | 182        | 8,297  |
| RTX 5070 Ti             | 16 GB  | 177        | 6,952  |
| RTX 3090 Ti             | 24 GB  | 171        | 6,567  |
| RTX 3080 Ti             | 12 GB  | 161        | 5,069  |
| RTX 3090                | 24 GB  | 158        | 5,175  |
| RTX 4080 SUPER          | 16 GB  | 148        | 8,125  |
| RTX 4080                | 16 GB  | 142        | 8,032  |
| RTX 3080                | 10 GB  | 140        | 5,014  |
| RTX 4070 Ti SUPER       | 16 GB  | 132        | 6,925  |
| RTX 5070                | 12 GB  | 128        | 5,185  |
| RTX 4070 Ti (Vulkan)    | 12 GB  | 111        | 4,981  |
| RTX 4070 SUPER (Vulkan) | 12 GB  | 109        | 4,608  |
| RTX 2080 Ti             | 11 GB  | 108        | 2,891  |
| RTX 5060                | 8 GB   | 97         | 3,269  |
| RTX 4070 (Vulkan)       | 12 GB  | 92         | 3,179  |
| RTX 5060 Ti             | 16 GB  | 91         | 3,737  |
| RTX 2070 SUPER          | 8 GB   | 88         | 2,088  |
| RTX 3060 Ti (Vulkan)    | 8 GB   | 87         | 2,361  |
| RTX 3070                | 8 GB   | 85         | 2,994  |
| RTX 3060                | 12 GB  | 76         | 2,138  |
| RTX 4060 Ti             | 8 GB   | 64         | 3,395  |
| GTX 1080 Ti             | 11 GB  | 62         | 1,084  |
| RTX 2060 SUPER          | 8 GB   | 60         | 1,420  |
| GTX 1070 Ti             | 8 GB   | 38         | 714    |
| RTX 3050                | 6 GB   | 37         | 1,147  |
| GTX 1060                | 6 GB   | 28         | 417    |

Laptops have their own versions of these cards, and how much power a laptop gives the card changes the speed.

| Graphics card      | Memory | Generation | Prompt |
| ------------------ | ------ | ---------- | ------ |
| RTX 5090 Laptop    | 24 GB  | 156        | 6,667  |
| RTX 3080 Laptop    | 8 GB   | 91         | 2,971  |
| RTX 3070 Laptop    | 8 GB   | 60         | 1,729  |
| RTX 4060 Laptop    | 8 GB   | 58         | 2,466  |
| GTX 1660 Ti Mobile | 6 GB   | 46         | 520    |
| RTX 4050 Laptop    | 6 GB   | 44         | 1,726  |

These results come from different devices and different builds of llama.cpp, so don't read much into small differences.

A newer card is not always the faster one. To generate each token, the card reads the whole model from its memory, so generation speed follows the speed of that memory. An RTX 3090 generates faster than an RTX 5070, and an RTX 3060 faster than an RTX 4060 Ti, because their memory is faster. Prompt processing depends more on the card's processor than on its memory, and there the newer cards are level or ahead.

For the same reason, a larger model generates more slowly. A model twice the size runs at about half the speed, so by this rule a 14B model at 4 bits would generate about 45 tokens per second on an RTX 5060 Ti.

Flash attention helps with prompts. For the RTX cards on the scoreboard, it makes llama.cpp process prompts 5 to 23 percent faster, and it changes generation speed by less than 4 percent.

## A 20B model on 8, 12, 16 and 24 GB {#20b}

gpt-oss-20b is a mixture-of-experts model. It has about 21 billion parameters, but only part of them computes each token. Its files take 11.3 GiB, so a card with 16 GB holds the whole model. The table shows llama.cpp with CUDA and flash attention, with a prompt of 2,048 tokens.

| Graphics card   | Memory | Generation | Prompt |
| --------------- | ------ | ---------- | ------ |
| RTX 5090        | 32 GB  | 283        | 9,848  |
| RTX 4090        | 24 GB  | 222        | 8,022  |
| RTX 5080        | 16 GB  | 205        | 7,477  |
| RTX 5070 Ti     | 16 GB  | 189        | 6,340  |
| RTX 4080 SUPER  | 16 GB  | 187        | 8,171  |
| RTX 3090        | 24 GB  | 162        | 5,171  |
| RTX 5060 Ti     | 16 GB  | 112        | 3,839  |
| RTX 4060 Ti     | 16 GB  | 91         | 3,982  |
| RTX 4060 Laptop | 8 GB   | 42         | 1,642  |

On the RTX 4060 laptop, the experts of 14 layers stayed in system memory (DDR5-5200, with a Core i7-14700HX). In another result, on an RTX 3060 with 12 GB and a Ryzen 7 5700X, llama.cpp's server started replies at 64 tokens per second, with the experts of two layers in system memory and a context of 16,384 tokens.

Generation slows down as a conversation grows. On a Tesla V100 with 16 GB, gpt-oss-20b generated 116 tokens per second with an empty context, 90 with 8,192 tokens in it, and 60 with 32,768.

## CUDA or Vulkan {#cuda-or-vulkan}

Each row compares the two backends on one card in one device, with the 7B model from the first table. A cell gives generation and then prompt processing, in tokens per second. The RTX 3080 and RTX 4090 ran with flash attention, and the others without.

| Graphics card                   | CUDA           | Vulkan        |
| ------------------------------- | -------------- | ------------- |
| RTX 3080, Linux, April 2026     | 144 and 5,438  | 143 and 4,889 |
| RTX A4000, Linux, January 2026  | 78 and 2,524   | 74 and 2,248  |
| GTX 1070, Linux, November 2025  | 41 and 592     | 41 and 322    |
| RTX 3090, Linux, September 2025 | 159 and 5,101  | 158 and 4,409 |
| RTX 4090, Linux, August 2025    | 189 and 14,753 | 180 and 9,482 |
| RTX 5060 Ti, Linux, July 2025   | 91 and 3,728   | 74 and 3,227  |
| RTX 3060, Windows, June 2025    | 68 and 2,020   | 65 and 1,682  |
| RTX 5070 Ti, Windows, May 2025  | 149 and 6,870  | 136 and 6,214 |

With CUDA, the RTX cards processed prompts 11 to 56 percent faster, and the GTX 1070 84 percent faster. That matters when you give a model long documents, or when a coding tool sends it whole files.

Generation speeds are close. On the GTX 1070, both backends generated at the same speed. CUDA was up to 22 percent faster in 2025, but the gap has closed since then. On llama.cpp's two scoreboards, where the results come from different devices, Vulkan generated 1 to 4 percent faster than CUDA on the RTX 3090, 4090, 5060 Ti and 5080, and CUDA was 10 percent faster on the RTX 5090. CUDA still processed prompts 8 to 36 percent faster on all five.

Vulkan has two advantages of its own. The download is smaller: in llama.cpp b12387, the Vulkan build for Windows is 38 MB, and the CUDA build with NVIDIA's libraries is 711 MB. Vulkan also runs on the cards of every maker, and on cards of different makers together. With Vulkan, one person ran gpt-oss-20b on an RTX 5070 with 12 GB and an older Radeon RX 6600 XT in one device, at 96 tokens per second, against about 30 to 40 with part of the model on the processor.

### CUDA 12 or CUDA 13 {#cuda-12-or-13}

llama.cpp publishes builds for both, and either is fine for text. On one RTX 5060 Ti under Windows in May 2026, with the same release of llama.cpp and flash attention, the CUDA 13.1 build generated 96 tokens per second and processed prompts at 4,427, and the CUDA 12.4 build at 95 and 4,430.

## How much memory you need {#memory}

The memory on the card sets the largest model it holds whole.

| Memory | GeForce cards                                   | The largest chat model it holds whole | Recommended chat models, for example       |
| ------ | ----------------------------------------------- | ------------------------------------- | ------------------------------------------ |
| 6 GB   | RTX 3050, GTX 1060                              | 4 GB, about 6B at 4 bits              | Qwen 3.5 4B (2.7 GB)                       |
| 8 GB   | RTX 5060, 4060, 3070, 3060 Ti                   | 6 GB, about 9B                        | Qwen 3.5 9B (5.7 GB), Gemma 4 12B (6.0 GB) |
| 12 GB  | RTX 5070, 4070, 3080 Ti, 3060                   | 10 GB, about 16B                      | Gemma 4 12B (9.8 GB), Qwen 3.5 9B (5.7 GB) |
| 16 GB  | RTX 5080, 5070 Ti, 5060 Ti, 4080, 4070 Ti SUPER | 13 GB, about 20B                      | Qwen 3.6 35B-A3B (13.2 GB)                 |
| 24 GB  | RTX 4090, 3090                                  | 20 GB, about 32B                      | Qwen 3.8 27B (17.5 GB)                     |
| 32 GB  | RTX 5090                                        | 27 GB, about 44B                      | Qwen 3.8 27B (17.5 GB)                     |

Gemma 4 12B appears in two rows because a model comes in several sizes, with more or fewer bits for each parameter. To choose between the files of one model, see [GGUF quantization explained](/blog/gguf-quantization). The recommended models are those of 25 November 2026. For the current ones, choose the memory of your card on [What AI models can your device run?](/what-can-i-run)

A model needs more memory than the size of its files, because the context (the conversation and the files you give it) takes memory too. [How much memory a model needs](/blog/run-ai-locally#memory) explains the numbers.

## NVIDIA, AMD or Intel {#nvidia-amd-intel}

The table puts one card from each maker side by side at each memory size, with the same 7B model. The GeForce cards ran with CUDA, and the Radeon and Arc cards with Vulkan. A cell gives generation and prompt processing in tokens per second.

| Memory | NVIDIA                     | AMD                        | Intel                   |
| ------ | -------------------------- | -------------------------- | ----------------------- |
| 24 GB  | RTX 3090: 158 and 5,175    | RX 7900 XTX: 183 and 3,727 | Arc Pro B60: 65 and 730 |
| 16 GB  | RTX 5070 Ti: 177 and 6,952 | RX 9070 XT: 137 and 5,202  | Arc A770: 53 and 1,074  |
| 12 GB  | RTX 3060: 76 and 2,138     | RX 6700 XT: 84 and 1,051   | Arc B580: 70 and 621    |
| 8 GB   | RTX 4060 Ti: 64 and 3,395  | RX 7600: 58 and 1,167      | Arc A750: 43 and 1,076  |

The GeForce card processes prompts fastest in every row. For generation, the memory of a card counts for more than who made it. [Run local AI on an AMD GPU](/blog/local-ai-amd-gpu) and [on an Intel Arc GPU](/blog/local-ai-intel-gpu) cover more cards.

## Run your first model on an NVIDIA card {#steps}

The steps below use Hearthscale.

::::steps
:::step

### Update the graphics driver

On Windows, install the current NVIDIA driver, which includes Vulkan. On Linux, install NVIDIA's own driver, which most distributions offer. You don't need the CUDA Toolkit, because Hearthscale Server installs the CUDA libraries that llama.cpp needs.

:::
:::step

### Install Hearthscale

[Download Hearthscale](/download) for Windows or Linux and follow the first steps. Hearthscale is free, and there is no account to create.

:::
:::step

### Run a model

When setup offers a recommended model, download it, or choose one later from the model picker. Then ask a question. [How to run AI locally on Windows and Linux](/blog/run-ai-locally#steps) goes through every step.

On Windows, Hearthscale Server first installs the small Vulkan build of llama.cpp so you can start right away, and then switches to the CUDA build in the background. On Linux, it installs the CUDA build from the start.

:::
:::step

### Check the build

Open **Runtime** in Hearthscale Server. On the llama.cpp card, the **Acceleration** menu lists the builds for your device. To switch between CUDA and Vulkan, choose one there and then choose **Install**. See [Runtimes and builds](/docs/server/runtime#build).

:::
::::

Chat is not the only use for the card. On Windows, Hearthscale Server also moves stable-diffusion.cpp (pictures and video) and audio.cpp (music and stems) to their CUDA builds, and on Linux both run with Vulkan. The speech engines, transcribe.cpp and NeMo-Speech.cpp, run with Vulkan on both systems. So the same card also works for [Image studio](/ai-image-generator), [Music studio](/ai-music-generator), [Dictation](/dictation) and [Meeting notes](/ai-meeting-notes). To choose an image model for your card, see [How to run an AI image generator locally](/blog/local-ai-image-generator).

## Use the card from your other devices {#other-devices}

A desktop with a GeForce card can serve models to your laptop. Run Hearthscale Server on the desktop, and every other device with Hearthscale can use the models there, end-to-end encrypted and with no port to open. For a home server with an NVIDIA card, [run Hearthscale Server in Docker](/docs/cli/start/docker) with `--gpus all`. See [Hearthscale Server](/server). Coding tools can use the same models: see [Claude Code and Codex with local models](/claude-code-local-models) and [Best local LLM for coding](/blog/local-llm-for-coding).

Ollama and LM Studio also run models on NVIDIA cards. Ollama needs driver version 550 or newer, or 570 or newer for a GTX 10 card or anything older. Hearthscale works with both: see [Hearthscale and Ollama](/compare/ollama), [Hearthscale and LM Studio](/compare/lm-studio) and [Ollama vs LM Studio](/blog/ollama-vs-lm-studio). If the device in front of you has no graphics card, see [Run a local LLM without a GPU](/blog/local-ai-without-gpu).

## Sources {#sources}

Accessed 25 November 2026. The speeds are results that people posted in llama.cpp's own benchmark discussions, measured with `llama-bench` on Llama 2 7B Q4_0 at `pp512` and `tg128`, and without flash attention unless the text says otherwise. The 14B estimate is an example of the bandwidth rule, not a result.

- llama.cpp, [Performance of llama.cpp on Nvidia CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013): the scoreboard for the first two tables, and the results of [RTX 3080 Ti](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-15371721), [RTX 5060](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-17364014), [RTX 3050](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-17647599), [RTX 3080 Laptop](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-15321427), [RTX 3070 Laptop](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-14705424), [RTX 4060 Laptop](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-15767585), [GTX 1660 Ti Mobile](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-14124877), and [CUDA 12.4 and 13.1](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-16868218) on one RTX 5060 Ti.
- llama.cpp, [Performance of llama.cpp with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879): the scoreboard for the rows with Vulkan, the Radeon and Arc cards.
- CUDA and Vulkan on one device: RTX 3080 ([CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-16432553), [Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-16432568)), [RTX A4000](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-15441098), GTX 1070 ([CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-15099520), [Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-15089098)), [RTX 3090](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14278864), [RTX 4090](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13973420), [RTX 5060 Ti](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13937285), [RTX 3060](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13499036), as an external card, [RTX 5070 Ti](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13250309) and [RTX 3070](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13306463).
- llama.cpp, [Running gpt-oss with llama.cpp](https://github.com/ggml-org/llama.cpp/discussions/15396): the GeForce cards and the Tesla V100 with gpt-oss-20b (MXFP4), and the results of [RTX 4060 Ti with 16 GB](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14398274), [RTX 4060 Laptop](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14923651), [RTX 3060](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14145339) and [RTX 5070 with RX 6600 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14330485).
- Georgi Gerganov on [memory bandwidth](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-14748090), and llama.cpp's [release b12387](https://github.com/ggml-org/llama.cpp/releases/tag/b12387) for the sizes of the builds.
- NVIDIA, [GeForce graphics cards compared](https://www.nvidia.com/en-us/geforce/graphics-cards/compare/) for their memory, and Ollama, [hardware support](https://github.com/ollama/ollama/blob/main/docs/gpu.mdx).

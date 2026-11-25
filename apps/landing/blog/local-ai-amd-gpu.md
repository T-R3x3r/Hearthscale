---
title: 'Run local AI on an AMD GPU: Vulkan or ROCm?'
description: Run local LLMs on an AMD Radeon graphics card on Windows and Linux. See how fast each card is with llama.cpp, and whether Vulkan or ROCm is faster.
date: 2026-11-19
guides: run-ai-locally, local-ai-nvidia-gpu, local-ai-image-generator
---

An AMD Radeon graphics card (GPU) runs local AI models well, on Windows and on Linux. llama.cpp, the program behind many local AI apps, Hearthscale among them, reaches a Radeon card in two ways: through Vulkan, which runs on every recent Radeon card with the driver it already has, and through ROCm, AMD's own platform for computing on its graphics cards.

This guide shows how fast each Radeon card generates text, which of the two is faster, and how to run your first model on an AMD card. The [sources](#sources) of every number are at the end.

## The short answer {#short-answer}

- **Use Vulkan.** In llama.cpp's public benchmark results, Vulkan generated text faster than ROCm in almost every comparison on the same device, by up to 23 percent. See [Vulkan or ROCm](#vulkan-or-rocm).
- **Memory decides which models fit, and bandwidth decides the speed.** A card with 16 GB holds models of up to about 20 billion parameters at 4 bits. The faster its memory, the faster it writes.
- **Most Radeon cards are fast enough for a 7B or 8B model.** Even an RX 6600 generates about 50 tokens per second with such a model, faster than you read.

## How fast each AMD card is {#speed}

Text generation is how fast a model writes its reply. Prompt processing is how fast it reads what you send, such as a long document. Both are in tokens per second; a token is a word or a piece of a word.

The table shows llama.cpp with Vulkan, all of a 7B model at 4 bits (Llama 2 7B, Q4_0, 3.56 GiB) on the graphics card, in tokens per second, rounded. The two GeForce cards, with CUDA, are there for comparison.

| Graphics card              | Memory | Generation | Prompt |
| -------------------------- | ------ | ---------- | ------ |
| Radeon RX 7900 XTX         | 24 GB  | 183        | 3,727  |
| Radeon RX 9070 XT          | 16 GB  | 137        | 5,202  |
| Radeon RX 7900 XT          | 20 GB  | 123        | 2,942  |
| Radeon RX 9070             | 16 GB  | 120        | 3,164  |
| Radeon RX 7800 XT          | 16 GB  | 118        | 2,017  |
| Radeon RX 6800             | 16 GB  | 101        | 1,594  |
| Radeon RX 6700 XT          | 12 GB  | 84         | 1,051  |
| Radeon RX 9060 XT          | 16 GB  | 71         | 2,845  |
| Radeon RX 7600             | 8 GB   | 58         | 1,167  |
| Radeon RX 6600             | 8 GB   | 51         | 759    |
| GeForce RTX 3060 (CUDA)    | 12 GB  | 76         | 2,138  |
| GeForce RTX 4060 Ti (CUDA) | 8 GB   | 64         | 3,395  |

A larger model writes more slowly. Generation reads the whole model from memory for every token, so a model twice the size writes at about half the speed. By this rule, a 14B model at 4 bits would write about 90 tokens per second on an RX 7900 XTX. The creator of llama.cpp puts it plainly: text generation "is mostly dependent on the memory bandwidth."

## Vulkan or ROCm {#vulkan-or-rocm}

Each row compares the text generation of Vulkan and ROCm on one device, with the same model and test as above, in tokens per second.

| Graphics card | System     | Vulkan | ROCm |
| ------------- | ---------- | ------ | ---- |
| RX 7900 XTX   | Windows 11 | 183    | 156  |
| RX 7900 XTX   | Linux      | 162    | 140  |
| RX 9070 XT    | Linux      | 137    | 111  |
| RX 6800       | Linux      | 101    | 86   |
| RX 9060 XT    | Linux      | 71     | 67   |

Vulkan wrote faster on each of these cards, by 6 to 23 percent. On an RX 7900 XT under Windows, the two wrote at the same speed, 123 tokens per second, and one RX 7800 XT result, made with two different builds of llama.cpp, had ROCm ahead, 101 against 97. Prompt processing went the other way on the RX 7900 XTX: ROCm read 4,146 tokens per second against 3,727 with Vulkan under Windows, and 3,624 against 3,164 under Linux, which helps when you give a model long documents. On the other three cards, Vulkan read prompts faster.

Vulkan also runs on more cards. AMD's ROCm compatibility matrix lists the Radeon RX 9000 cards and the RX 7900 XTX, 7900 XT, 7900 GRE, 7800 XT, 7700 XT, 7700 and 7600. It lists no RX 6000 card and not the RX 7600 XT. Vulkan runs on all of them, with the driver you already have.

## AMD or NVIDIA for local AI {#amd-or-nvidia}

The speed of text generation follows a card's memory bandwidth more than its maker. The RX 7800 XT generated 118 tokens per second, the GeForce RTX 3060 with CUDA 76, and the RTX 4060 Ti 64. NVIDIA cards read prompts faster than AMD cards that write at a similar speed: 3,395 tokens per second on the RTX 4060 Ti against 1,167 on the RX 7600, and 2,138 on the RTX 3060 against 1,051 on the RX 6700 XT.

The amount of memory decides which models fit at all. A 16 GB Radeon card holds models that an 8 GB GeForce card cannot hold whole. [Local LLMs on NVIDIA GPUs](/blog/local-ai-nvidia-gpu) has the speeds of 34 GeForce cards, with CUDA and Vulkan.

## How much memory you need {#memory}

| Memory on the graphics card | The largest chat model it holds whole | Parameters at 4 bits, up to about |
| --------------------------- | ------------------------------------- | --------------------------------- |
| 8 GB                        | 6 GB                                  | 9B                                |
| 12 GB                       | 10 GB                                 | 16B                               |
| 16 GB                       | 13 GB                                 | 20B                               |
| 24 GB                       | 20 GB                                 | 32B                               |

A model also needs memory for its context, the conversation and the files you give it, so it needs more than the size of its files. [How much memory a model needs](/blog/run-ai-locally#memory) explains the numbers. To see the models recommended for your card, choose it on [What AI models can your device run?](/what-can-i-run)

## Run your first model on an AMD card {#steps}

::::steps
:::step

### Update the graphics driver

On Windows, install the current AMD Software: Adrenalin Edition from AMD. It includes the Vulkan driver. On Linux, Mesa's RADV driver gives Radeon cards Vulkan; it comes with most distributions.

:::
:::step

### Install Hearthscale

[Download Hearthscale](/download) for Windows or Linux and follow the first steps. Hearthscale is free, and you need no account.

:::
:::step

### Run a model

Hearthscale Server installs the Vulkan build of llama.cpp, so your chat models run on the Radeon card. Download a recommended model when setup offers one, or later from the model picker, and ask a question. [How to run AI locally on Windows and Linux](/blog/run-ai-locally#steps) has every step.

:::
::::

The same card runs more than chat. Hearthscale Server installs the Vulkan builds of stable-diffusion.cpp for pictures and video, audio.cpp for music and stems, and transcribe.cpp and NeMo-Speech.cpp for speech, for [Image studio](/ai-image-generator), [Music studio](/ai-music-generator), [Dictation](/dictation) and [Meeting notes](/ai-meeting-notes). To choose an image model for your card, see [How to run an AI image generator locally](/blog/local-ai-image-generator).

To try ROCm on Linux, open **Runtime** in Hearthscale Server, choose **ROCm** in the **Acceleration** menu of the llama.cpp card, and choose **Install**. If the ROCm build cannot run on your card, llama.cpp keeps its Vulkan build, and the card says why. See [Runtimes and builds](/docs/server/runtime#build).

## Use the card from your other devices {#other-devices}

A desktop with a Radeon card can serve its models to your laptop. Run Hearthscale Server on the desktop, and every other device with Hearthscale can use the models there, end-to-end encrypted, with no port to open. See [Hearthscale Server](/server). Coding tools can use them too: see [Claude Code and Codex with local models](/claude-code-local-models).

No graphics card in the device you have? See [Local AI without a GPU](/blog/local-ai-without-gpu). An Intel card? See [Run local AI on an Intel Arc GPU](/blog/local-ai-intel-gpu). Hearthscale also works with Ollama and LM Studio: see [Hearthscale and Ollama](/compare/ollama), [Hearthscale and LM Studio](/compare/lm-studio) and [Ollama vs LM Studio](/blog/ollama-vs-lm-studio).

[Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Sources {#sources}

Read on 19 November 2026. The speeds are llama.cpp's own benchmark results, `llama-bench` with Llama 2 7B Q4_0 at `pp512` and `tg128`, without flash attention; the 14B estimate is an example of the bandwidth rule, not a result.

- llama.cpp, [Performance of llama.cpp with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879): the scoreboard for every card in the first table, and the results of [RX 7900 XTX on Linux](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-16191303), [RX 6800](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18706574) and [RX 9060 XT](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18709094), and [RX 7900 XT with both](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13363850).
- llama.cpp, [Performance of llama.cpp on AMD ROCm (HIP)](https://github.com/ggml-org/llama.cpp/discussions/15021): [RX 7900 XTX on Windows](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-18388777), [RX 7900 XTX on Linux](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-16191303), [RX 9070 XT](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-19178707), [RX 6800](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-18706576), [RX 9060 XT](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-18709095), [RX 7800 XT with both](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-13963577).
- llama.cpp, [Performance of llama.cpp on Nvidia CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013): the RTX 3060 and RTX 4060 Ti.
- Georgi Gerganov on [memory bandwidth](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-14748090).
- AMD, [ROCm compatibility matrix](https://rocm.docs.amd.com/en/latest/compatibility/compatibility-matrix.html) and [Vulkan driver support](https://www.amd.com/en/resources/support-articles/release-notes/RN-RAD-WIN-VULKAN.html).

---
title: 'Run local AI on an AMD GPU: Vulkan or ROCm?'
description: Run local LLMs on an AMD Radeon graphics card on Windows and Linux. See how fast each card is with llama.cpp, and whether Vulkan or ROCm is faster.
date: 2026-11-19
updated: 2026-11-26
guides: run-ai-locally, local-ai-nvidia-gpu, local-ai-image-generator
---

An AMD Radeon graphics card (GPU) runs local AI models well on Windows and on Linux. Use Vulkan, unless you work with long documents on an RX 7900 XTX, where ROCm processes prompts faster. In the benchmark results that people have posted for llama.cpp, Vulkan generated text faster than ROCm in almost every comparison on the same device, by up to 23 percent. [Vulkan or ROCm](#vulkan-or-rocm) has the full comparison.

Those are the two ways that llama.cpp, the engine inside many local AI apps including Hearthscale, can reach a Radeon card. Vulkan works on every recent Radeon card through the driver it already has. ROCm is AMD's own platform for computing on its graphics cards.

What you can run depends on the card's memory. Its size decides which models the card can hold, and its speed decides how fast they generate. A card with 8 GB holds models of up to about 9 billion parameters at 4 bits, and one with 16 GB about 20 billion. The [models for each card](#memory) are listed further down.

Almost any Radeon card from 2017 on handles a 7B or 8B model. An RX 6600 generates about 50 tokens per second with one, faster than you can read, and even an RX 580 manages 39. A 16 GB card runs [a mixture-of-experts model of 20 billion parameters](#20b) fast: gpt-oss-20b generated 174 tokens per second on an RX 9070 XT. A [Ryzen AI Max+ 395](#ryzen-ai-max) with 128 GB goes further and runs models that no Radeon card holds. gpt-oss-120b, whose files take 59 GiB, generated 53 tokens per second on one. All of these speeds are results that people posted, and the [sources](#sources) are at the end.

## How fast each AMD card is {#speed}

Each result has two speeds, both in tokens per second, where a token is a word or a piece of a word. Generation is how fast the reply is written. Prompt processing is how fast your input, such as a long document, is read.

The first table is llama.cpp with Vulkan, running all of a 7B model at 4 bits (Llama 2 7B, Q4_0, 3.56 GiB) on the graphics card. The speeds are rounded, and the memory bandwidth is AMD's figure for each card.

| Graphics card | Memory     | Bandwidth  | Generation | Prompt |
| ------------- | ---------- | ---------- | ---------- | ------ |
| RX 7900 XTX   | 24 GB      | 960 GB/s   | 183        | 3,727  |
| AI PRO R9700  | 32 GB      | 640 GB/s   | 146        | 5,610  |
| RX 9070 XT    | 16 GB      | 640 GB/s   | 137        | 5,202  |
| RX 7900 XT    | 20 GB      | 800 GB/s   | 123        | 2,942  |
| RX 9070       | 16 GB      | 640 GB/s   | 120        | 3,164  |
| RX 7800 XT    | 16 GB      | 624 GB/s   | 118        | 2,017  |
| RX 7900 GRE   | 16 GB      | 576 GB/s   | 116        | 2,336  |
| RX 6900 XT    | 16 GB      | 512 GB/s   | 108        | 1,901  |
| RX 6800       | 16 GB      | 512 GB/s   | 101        | 1,594  |
| Radeon VII    | 16 GB      | 1,024 GB/s | 101        | 1,059  |
| RX 6800 XT    | 16 GB      | 512 GB/s   | 100        | 1,753  |
| RX 6700 XT    | 12 GB      | 384 GB/s   | 84         | 1,051  |
| RX 6750 XT    | 12 GB      | 432 GB/s   | 82         | 1,041  |
| RX 9060 XT    | 16 GB      | 320 GB/s   | 71         | 2,845  |
| RX 5700 XT    | 8 GB       | 448 GB/s   | 71         | 530    |
| RX Vega 64    | 8 GB       | 484 GB/s   | 63         | 575    |
| RX 6650 XT    | 8 GB       | 280 GB/s   | 62         | 1,030  |
| RX 7600       | 8 GB       | 288 GB/s   | 58         | 1,167  |
| RX 6600 XT    | 8 GB       | 256 GB/s   | 54         | 575    |
| RX 7600 XT    | 16 GB      | 288 GB/s   | 53         | 841    |
| RX 6600       | 8 GB       | 224 GB/s   | 51         | 759    |
| RX Vega 56    | 8 GB       | 410 GB/s   | 50         | 440    |
| RX 580        | Up to 8 GB | 256 GB/s   | 39         | 258    |
| RX 570        | Up to 8 GB | 224 GB/s   | 37         | 226    |
| RX 6500 XT    | 4 or 8 GB  | 144 GB/s   | 28         | 255    |

Mobile Radeon cards, whether in a laptop, a mini PC or an external case, are slower than the desktop cards with similar names.

| Graphics card                   | Memory | Generation | Prompt |
| ------------------------------- | ------ | ---------- | ------ |
| RX 6800M                        | 12 GB  | 49         | 862    |
| RX 6600M, in a mini PC          | 8 GB   | 48         | 606    |
| RX 7600M XT, over Thunderbolt 4 | 8 GB   | 45         | 459    |

These results come from different devices and different builds of llama.cpp, so small differences mean little. The broad pattern is still clear: generation speed follows the memory more than the age of the card. To generate each token, the card reads the whole model from its memory, which is why the RX 6700 XT, with faster memory, generates faster than the newer RX 9060 XT. Prompt processing depends more on the card's processor than on its memory, and there the newer cards are far ahead. The RX 9060 XT processes 2,845 tokens per second, against 1,051 on the RX 6700 XT.

A 16 GB version of a card is no faster, but it holds twice as much. The RX 7600 XT with 16 GB generates no faster than the RX 7600 with 8 GB, because their memory is equally fast, and it holds models twice the size.

A larger model generates more slowly, because there is more to read for each token. A model twice the size generates at about half the speed, so by this rule a 14B model at 4 bits would generate about 90 tokens per second on an RX 7900 XTX. In the words of the creator of llama.cpp, text generation "is mostly dependent on the memory bandwidth."

With Vulkan, flash attention made most of these cards generate a little faster, by up to 10 percent, and a few up to 5 percent slower. It moved prompt processing more: the RX 7600 XT processed prompts 22 percent faster with it, and the RX 9070 10 percent slower.

## A 20B model on Radeon cards {#20b}

gpt-oss-20b is a mixture-of-experts model with about 21 billion parameters, of which only a part computes each token. Its files take 11.3 GiB, so a card with 16 GB holds all of it. These are the results that people posted for llama.cpp with flash attention and a prompt of 2,048 tokens.

| Graphics card                  | Memory          | Build, system, date           | Generation | Prompt |
| ------------------------------ | --------------- | ----------------------------- | ---------- | ------ |
| RX 9070 XT                     | 16 GB           | Vulkan, Linux, November 2025  | 174        | 2,754  |
| RX 7900 XT                     | 20 GB           | ROCm, Linux, January 2026     | 152        | 4,668  |
| AI PRO R9700                   | 32 GB           | ROCm, Linux, March 2026       | 142        | 2,178  |
| RX 7800 XT                     | 16 GB           | ROCm, Windows, August 2025    | 106        | 2,045  |
| RX 9060 XT                     | 16 GB           | ROCm, Linux, October 2025     | 78         | 796    |
| Radeon 890M, Ryzen AI 9 HX 370 | 64 GB of 128 GB | Vulkan, Linux, September 2025 | 28         | 431    |
| Radeon 660M, Ryzen 5 6600H     | System memory   | Vulkan, Linux, October 2025   | 19         | 106    |

The Radeon 890M result used a prompt of 1,024 tokens instead. The dates matter, because llama.cpp got faster with gpt-oss in the weeks after the model came out in August 2025. On the same Radeon 890M, a build from September 2025 processed prompts about 1.5 times as fast as one from August.

An 8 GB card can't hold the whole model, but it can run it with the experts in system memory. With every expert there and the rest of the model on the card, the RX 7800 XT above still generated 18 tokens per second and processed prompts at 737.

Prompt processing also slows as the prompt grows. On an RX 7900 XT with ROCm, gpt-oss-20b processed a 2,048-token prompt at 4,252 tokens per second, and a 32,768-token prompt at 2,099.

## Vulkan or ROCm {#vulkan-or-rocm}

Each row compares Vulkan and ROCm on the same device, generating text with the 7B model from the first table, in tokens per second.

| Graphics card | System     | Vulkan | ROCm |
| ------------- | ---------- | ------ | ---- |
| RX 7900 XTX   | Windows 11 | 183    | 156  |
| RX 7900 XTX   | Linux      | 162    | 140  |
| RX 9070 XT    | Linux      | 137    | 111  |
| RX 6800       | Linux      | 101    | 86   |
| RX 9060 XT    | Linux      | 71     | 67   |

Vulkan generated faster on every card here, by 6 to 23 percent. Two other results did not follow the pattern. On an RX 7900 XT under Windows the two tied at 123 tokens per second, and one RX 7800 XT result, made with two different builds of llama.cpp, put ROCm ahead, 101 against 97.

Prompt processing went the other way on the RX 7900 XTX. ROCm processed 4,146 tokens per second against 3,727 for Vulkan under Windows, and 3,624 against 3,164 under Linux, which helps when you give a model long documents. On the other three cards, Vulkan processed prompts faster.

Vulkan also covers more cards. AMD's ROCm compatibility matrix lists the Radeon RX 9000 cards and the RX 7900 XTX, 7900 XT, 7900 GRE, 7800 XT, 7700 XT, 7700 and 7600, but no RX 6000 card, and not the RX 7600 XT. Vulkan runs on every one of these cards, including the ones the matrix leaves out, with the driver you already have. It also runs on the RX 5000, Vega and RX 500 cards in the first table.

## Ryzen AI Max and integrated Radeon graphics {#ryzen-ai-max}

The Radeon graphics built into a Ryzen processor have no memory of their own and use system memory instead. The fastest of them is the Radeon 8060S in the Ryzen AI Max+ 395, which AMD specifies with 40 graphics cores and a 256-bit LPDDR5X memory interface.

The table shows the same 7B model with Vulkan, in tokens per second. The scoreboard names most of these chips only by series, but the speed depends on the exact chip and on how fast its system memory is.

| Processor                              | Generation | Prompt |
| -------------------------------------- | ---------- | ------ |
| Ryzen AI Max+ 300 series, Radeon 8060S | 52         | 1,487  |
| Ryzen AI 300 series                    | 22         | 479    |
| Ryzen 6000 series                      | 21         | 241    |
| Ryzen 7000 series                      | 20         | 282    |
| Ryzen 8000 series                      | 20         | 267    |
| Ryzen Z1 Extreme                       | 19         | 199    |
| Ryzen AI 400 series                    | 18         | 131    |
| Steam Deck                             | 18         | 144    |

The Radeon 8060S generates about as fast as an RX 6600, and it can hold far larger models. gpt-oss-120b, a mixture-of-experts model of 117 billion parameters with 59 GiB of files, is too large for any Radeon card. On a Framework Desktop with a Ryzen AI Max+ 395 and 128 GB at 8,000 MT/s, under Linux with Vulkan, it generated 53 tokens per second and processed a 2,048-token prompt at 504. On a Ryzen AI 9 HX 370 with Radeon 890M and 64 of its 128 GB given to the graphics, it generated 20 tokens per second and processed a 1,024-token prompt at 165.

According to the owner of that Framework Desktop, the graphics can use the whole memory under Linux, and up to 96 GB of it under Windows.

Hearthscale's recommendations treat integrated graphics as no graphics card, so they list the models that half of system memory holds. To run a larger model, find it in **Explore** in Hearthscale Server, where the mark under each file shows whether your device can hold it. See [Find and download models](/docs/server/models/explore). For other processors without a graphics card, see [Run a local LLM without a GPU](/blog/local-ai-without-gpu).

## AMD or NVIDIA for local AI {#amd-or-nvidia}

Generation speed follows a card's memory bandwidth more than its maker. With the same 7B model, the RX 7800 XT generated 118 tokens per second, the GeForce RTX 3060 with CUDA 76, and the RTX 4060 Ti 64. Where NVIDIA cards pull ahead is prompt processing. Against AMD cards that generate at a similar speed, the RTX 4060 Ti processed 3,395 tokens per second to 1,167 on the RX 7600, and the RTX 3060 2,138 to 1,051 on the RX 6700 XT.

How much memory a card has decides which models it can hold at all, so a 16 GB Radeon card holds models that an 8 GB GeForce card cannot hold whole. [Local LLMs on NVIDIA GPUs](/blog/local-ai-nvidia-gpu) has the speeds of 34 GeForce cards, with CUDA and Vulkan, and compares one card from each maker for each memory size.

## How much memory you need {#memory}

| Memory | Radeon cards                                         | The largest chat model it holds whole | Recommended chat models, for example                  |
| ------ | ---------------------------------------------------- | ------------------------------------- | ----------------------------------------------------- |
| 8 GB   | RX 7600, 6650 XT, 6600 XT, 6600, 5700 XT             | 6 GB, about 9B at 4 bits              | Qwen 3.5 9B (5.7 GB), Gemma 4 12B (6.0 GB)            |
| 12 GB  | RX 7700 XT, 6750 XT, 6700 XT                         | 10 GB, about 16B                      | Gemma 4 12B (9.8 GB), Qwen 3.5 9B (5.7 GB)            |
| 16 GB  | RX 9070 XT, 9070, 9060 XT, 7800 XT, 7600 XT, 6800 XT | 13 GB, about 20B                      | Qwen 3.6 35B-A3B (13.2 GB), Gemma 4 26B-A4B (12.7 GB) |
| 20 GB  | RX 7900 XT                                           | 17 GB, about 28B                      | Qwen 3.6 35B-A3B (16.8 GB)                            |
| 24 GB  | RX 7900 XTX                                          | 20 GB, about 32B                      | Qwen 3.8 27B (17.5 GB)                                |
| 32 GB  | AI PRO R9700                                         | 27 GB, about 44B                      | Qwen 3.8 27B (17.5 GB)                                |

A model can appear in two rows because it comes in several sizes, at more or fewer bits for each parameter. To choose between the files of one model, see [GGUF quantization explained](/blog/gguf-quantization). The recommended models are those of 26 November 2026. For the current ones, choose the memory of your card on [What AI models can your device run?](/what-can-i-run)

A model also needs memory for its context, meaning the conversation and the files you give it, so it takes more memory than the size of its files. The numbers are in [How much memory a model needs](/blog/run-ai-locally#memory).

## Run your first model on an AMD card {#steps}

The steps below use Hearthscale, a free app for Windows and Linux.

::::steps
:::step

### Update the graphics driver

On Windows, install the current AMD Software: Adrenalin Edition from AMD, which includes the Vulkan driver. On Linux, Vulkan for Radeon cards comes from Mesa's RADV driver, which most distributions already ship.

:::
:::step

### Install Hearthscale

[Download Hearthscale](/download) and complete the first steps. You don't need an account.

:::
:::step

### Run a model

Hearthscale Server installs the Vulkan build of llama.cpp and runs your chat models on the Radeon card. Download one of the recommended models during setup, or later from the model picker, then ask a question. Every step is in [How to run AI locally on Windows and Linux](/blog/run-ai-locally#steps).

:::
::::

A Radeon card can do more than chat. Hearthscale Server also installs the Vulkan builds of stable-diffusion.cpp for pictures and video, audio.cpp for music and stems, and transcribe.cpp and NeMo-Speech.cpp for speech, for [Image studio](/ai-image-generator), [Music studio](/ai-music-generator), [Dictation](/dictation) and [Meeting notes](/ai-meeting-notes). To choose an image model for your card, see [How to run an AI image generator locally](/blog/local-ai-image-generator).

On Linux you can also try ROCm. Open **Runtime** in Hearthscale Server, choose **ROCm** in the **Acceleration** menu of the llama.cpp card, and choose **Install**. This installs the llama.cpp build for ROCm 10.0. If the ROCm build cannot run on your graphics card, llama.cpp stays on the Vulkan build, and the llama.cpp card shows the reason. See [Runtimes and builds](/docs/server/runtime#build).

## Use the card from your other devices {#other-devices}

A Radeon card in a desktop can also serve your laptop. Run Hearthscale Server on the desktop, and every other device with Hearthscale can use the models there, end-to-end encrypted, with no port to open. See [Hearthscale Server](/server). Coding tools can use the same models, as [Claude Code and Codex with local models](/claude-code-local-models) explains.

Ollama runs models on Radeon cards as well. On Linux it uses ROCm 7 on the RX 9000 cards, the RX 7600 to 7900 XTX, and the RX 6800, 6800 XT, 6900 XT and 6950 XT. On Windows, its ROCm list has the RX 7900 XTX, 7900 XT, 7900 GRE, 7800 XT, 7700 XT, 7600 XT and 7600. Other cards, such as the RX 6600 and RX 6700 XT, run through its Vulkan support. Hearthscale works with Ollama and LM Studio: see [Hearthscale and Ollama](/compare/ollama), [Hearthscale and LM Studio](/compare/lm-studio) and [Ollama vs LM Studio](/blog/ollama-vs-lm-studio).

If your device has no graphics card, see [Local AI without a GPU](/blog/local-ai-without-gpu). For an Intel card, see [Run local AI on an Intel Arc GPU](/blog/local-ai-intel-gpu).

To see what your own Radeon card can do, [download Hearthscale](/download).

## Sources {#sources}

Accessed on 19 and 26 November 2026. The speeds are results that people posted in llama.cpp's own benchmark discussions, from `llama-bench` with Llama 2 7B Q4_0 at `pp512` and `tg128`, without flash attention unless the text says otherwise. The 14B figure is an estimate from the bandwidth rule, not a result.

- llama.cpp, [Performance of llama.cpp with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879): the scoreboard for the first table, the processors and the effect of flash attention; the results of [RX 6600M](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-12795174), [RX 7600M XT](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-12291344), [RX 7900 XTX on Linux](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-16191303), [RX 6800](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18706574) and [RX 9060 XT](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18709094), and [RX 7900 XT with both](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13363850).
- llama.cpp, [Performance of llama.cpp on AMD ROCm (HIP)](https://github.com/ggml-org/llama.cpp/discussions/15021): [RX 7900 XTX on Windows](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-18388777), [RX 7900 XTX on Linux](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-16191303), [RX 9070 XT](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-19178707), [RX 6800](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-18706576), [RX 9060 XT](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-18709095), [RX 7800 XT with both](https://github.com/ggml-org/llama.cpp/discussions/15021#discussioncomment-13963577).
- llama.cpp, [Running gpt-oss with llama.cpp](https://github.com/ggml-org/llama.cpp/discussions/15396), gpt-oss-20b: [RX 9070 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14989283), [RX 7900 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-15651106) and its [long prompts](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14143739), [AI PRO R9700](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-16154887), [RX 7800 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14178435), with the experts in system memory, [RX 9060 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14650092), [Radeon 890M](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14157403), also with gpt-oss-120b, and [Radeon 660M](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14720821); gpt-oss-120b on the [Framework Desktop](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14607346).
- llama.cpp, [Performance of llama.cpp on Nvidia CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013): the RTX 3060 and RTX 4060 Ti.
- Georgi Gerganov on [memory bandwidth](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-14748090).
- AMD, [graphics specifications](https://www.amd.com/en/products/specifications/graphics.html) for the memory and bandwidth of each card, the [Radeon AI PRO R9700](https://www.amd.com/en/products/graphics/workstations/radeon-ai-pro/ai-9000-series/amd-radeon-ai-pro-r9700.html), [processor specifications](https://www.amd.com/en/products/specifications/processors.html) for the Ryzen AI Max+ 395, the [ROCm compatibility matrix](https://rocm.docs.amd.com/en/latest/compatibility/compatibility-matrix.html) and [Vulkan driver support](https://www.amd.com/en/resources/support-articles/release-notes/RN-RAD-WIN-VULKAN.html).
- Ollama, [hardware support](https://github.com/ollama/ollama/blob/main/docs/gpu.mdx).

---
title: 'Run local AI on an Intel Arc GPU: Vulkan or SYCL?'
description: Run local LLMs on an Intel Arc graphics card or Intel integrated graphics, on Windows and Linux. See how fast each card is with llama.cpp, and when SYCL is faster.
date: 2026-11-24
guides: run-ai-locally, local-ai-without-gpu, local-ai-image-generator
---

An Intel Arc graphics card (GPU) runs local AI models on Windows and on Linux, and so do the Arc graphics inside Intel's Core Ultra processors. llama.cpp, the program behind many local AI apps, Hearthscale among them, reaches them in three ways: through Vulkan, which needs only the graphics driver; through SYCL, part of Intel's oneAPI; and through OpenVINO, Intel's own AI toolkit.

This guide shows how fast each Arc card generates text, which of the three to use on your system, and how to run your first model on an Intel card. The [sources](#sources) of every number are at the end.

## The short answer {#short-answer}

- **On Windows, start with Vulkan.** It needs only the driver. On an Arc A770 under Windows, in November 2025, Vulkan wrote 18 percent faster than SYCL and read prompts 33 percent faster.
- **On Linux, Vulkan is simpler and SYCL is faster.** On three Arc cards under Linux, SYCL wrote 19 to 49 percent faster than Vulkan. It needs Intel's oneAPI packages as well as the driver. See [Vulkan or SYCL](#vulkan-or-sycl).
- **Memory decides how large a model the card can hold.** An Arc B580 with 12 GB holds models of up to about 16 billion parameters at 4 bits, and an Arc Pro B70 with 32 GB holds models of up to about 44 billion.
- **Skip guides that install IPEX-LLM.** Intel has archived that project. See [IPEX-LLM, Ollama and the NPU](#other-ways).

## How fast each Intel Arc card is {#speed}

Text generation is how fast a model writes its reply. Prompt processing is how fast it reads what you send, such as a long document. Both are in tokens per second; a token is a word or a piece of a word.

The table shows llama.cpp with Vulkan, all of a 7B model at 4 bits (Llama 2 7B, Q4_0, 3.56 GiB) on the graphics card, in tokens per second, rounded. The last column says on which system and when someone took the result, because Intel's drivers and llama.cpp change quickly.

| Graphics card | Memory | Generation | Prompt | Result              |
| ------------- | ------ | ---------- | ------ | ------------------- |
| Arc Pro B70   | 32 GB  | 114        | 4,724  | Windows, Oct 2026   |
| Arc B580      | 12 GB  | 70         | 621    | Linux, Sept 2025    |
| Arc Pro B60   | 24 GB  | 65         | 730    | Linux, Nov 2026     |
| Arc A770      | 16 GB  | 53         | 1,074  | Windows, March 2026 |
| Arc B570      | 10 GB  | 50         | 914    | Linux, Sept 2025    |
| Arc Pro B50   | 16 GB  | 46         | 1,186  | Windows, May 2026   |
| Arc A750      | 8 GB   | 43         | 1,076  | Linux, Nov 2025     |

Every card here writes faster than you read. For comparison, the same test gives 76 and 2,138 on a GeForce RTX 3060 with CUDA, and 71 and 2,845 on a Radeon RX 9060 XT with Vulkan. So an Arc B580 writes about as fast as those two and reads prompts more slowly. [Run local AI on an AMD GPU](/blog/local-ai-amd-gpu) has the Radeon cards, and [Local LLMs on NVIDIA GPUs](/blog/local-ai-nvidia-gpu) the GeForce cards.

A larger model writes more slowly. To write each token, the card reads the whole model from its memory, so a model twice the size writes at about half the speed. By this rule, a 14B model at 4 bits would write about 35 tokens per second on an Arc B580.

The rule also gives a ceiling: the memory bandwidth of the card divided by the size of the model. For this model, the ceiling is 159 tokens per second on an Arc Pro B70 (608 GB per second), 119 on an Arc B580 (456) and 147 on an Arc A770 (560). The B70 reaches 71 percent of it, the B580 59 percent and the A770 36 percent, so the B580 writes faster than the A770, which has more bandwidth.

## Vulkan or SYCL {#vulkan-or-sycl}

Each row compares Vulkan and SYCL on one card in one device, with the same model and test, as generation and prompt in tokens per second.

| Graphics card                  | Vulkan       | SYCL         |
| ------------------------------ | ------------ | ------------ |
| Arc A770, Windows 11, Nov 2025 | 55 and 1,242 | 46 and 936   |
| Arc Pro B60, Linux, Nov 2026   | 65 and 730   | 80 and 1,891 |
| Arc A770, Linux, Nov 2026      | 46 and 1,089 | 69 and 1,877 |
| Arc A750, Linux, Nov 2025      | 43 and 1,095 | 51 and 1,847 |

The A770 under Linux ran with its clock held at 2,000 MHz, below its maximum of 2,400 MHz, in both tests.

Under Linux, SYCL wrote faster on every card and read prompts 1.7 to 2.6 times as fast, which helps when you give a model long documents. The setup takes more work: llama.cpp's SYCL packages for Ubuntu hold only its own files, and need Intel's graphics drivers and the same version of the oneAPI packages as the build. Vulkan needs only the driver that your distribution has.

SYCL has changed since the result under Windows. llama.cpp's documentation says that its SYCL builds since September 2026, made with oneAPI 2026.1, read prompts 3.1 times as fast on an Arc B570 as the builds before them.

The driver matters too. With Vulkan, most results under Windows, with Intel's own driver, are ahead of those under Linux, with Mesa's:

| Graphics    | Vulkan, Windows | Vulkan, Linux |
| ----------- | --------------- | ------------- |
| Arc Pro B70 | 114 and 4,724   | 80 and 2,531  |
| Arc Pro B50 | 46 and 1,186    | 40 and 590    |
| Arc A770    | 53 and 1,074    | 39 and 1,209  |
| Arc 140V    | 24 and 865      | 24 and 667    |

These results come from different devices and different builds of llama.cpp, so small differences mean little.

What helps on every system:

- **Update the driver and llama.cpp.** On one Arc Pro B70 under Windows, prompts went from 3,379 tokens per second in April 2026 to 4,724 in October. On an Arc B570, one release of llama.cpp raised the generation from 31 to 43 tokens per second.
- **On Linux, use the xe kernel driver.** On an Arc A750, moving from the older i915 driver to xe made SYCL write 45 percent faster. Vulkan gained 1 percent.
- **Flash attention costs little on a current build.** In results from 2025, it cut the prompt speed of the Arc B570 and A750 to about a third. In the results of October and November 2026, on the B70 and B60, it made almost no difference.

## Intel integrated graphics {#integrated-graphics}

llama.cpp's Vulkan build also runs on the graphics inside an Intel processor, in system memory. The table shows generation and prompt, with the same model and test; the result of the Arc B390 is with an 8B model (4.35 GiB).

| Graphics                                 | Generation | Prompt |
| ---------------------------------------- | ---------- | ------ |
| Arc B390, Core Ultra 300 series, Windows | 24         | 1,380  |
| Arc 140V, Core Ultra 7 258V, Windows     | 24         | 865    |
| Arc 140V, Core Ultra 7 258V, Linux       | 24         | 667    |
| Iris Xe, 11th generation Core            | 10         | 187    |
| Intel Graphics, Core Ultra 7 155H        | 8          | 186    |

On the Core Ultra 7 155H, in August 2025, the processor alone wrote a little faster than the graphics, 9.8 against 8.2 tokens per second, but the graphics read prompts 5.5 times as fast, 186 against 34.

A mixture-of-experts model gives more on such a device. On the Arc 140V, Qwen3.5 35B-A3B at 4 bits (17 GiB) wrote 25.6 tokens per second, as fast as the 7B model, because only about 3 billion of its 35 billion parameters compute each token. It needs the memory for all of them. [Run a local LLM without a GPU](/blog/local-ai-without-gpu#moe) has more of these models.

Integrated graphics share system memory, so they don't let you run a larger model. [What AI models can your device run?](/what-can-i-run) counts them as no graphics card.

## IPEX-LLM, Ollama and the NPU {#other-ways}

**IPEX-LLM** was Intel's own library for running models on Arc, and many older guides install it or its copies of Ollama and llama.cpp. Its repository now says "THIS PROJECT IS ARCHIVED", that Intel accepts no more patches, and that it "has been identified as having known security issues". Use llama.cpp, or an app that includes it.

**Ollama** runs on Intel graphics through Vulkan, on Windows and Linux. Its documentation says that Vulkan is on by default when its backend is installed.

**The NPU** in a Core Ultra processor is not used by Vulkan or SYCL. llama.cpp's OpenVINO build can use it, and is tested on Core Ultra series 2 and series 3 processors. Its documentation calls performance, accuracy checks and model coverage work in progress, says to set a small context on the NPU, and lists Gemma 4 12B as a model that does not run on the NPU of a Core Ultra series 2. Hearthscale runs models on the graphics card, the integrated graphics or the processor.

## How much memory you need {#memory}

| Memory | Arc cards     | The largest chat model it holds whole | Parameters at 4 bits, up to about |
| ------ | ------------- | ------------------------------------- | --------------------------------- |
| 8 GB   | A750          | 6 GB                                  | 9B                                |
| 10 GB  | B570          | 8 GB                                  | 13B                               |
| 12 GB  | B580          | 10 GB                                 | 16B                               |
| 16 GB  | A770, Pro B50 | 13 GB                                 | 20B                               |
| 24 GB  | Pro B60       | 20 GB                                 | 32B                               |
| 32 GB  | Pro B70       | 27 GB                                 | 44B                               |

A model also needs memory for its context, the conversation and the files you give it, so it needs more than the size of its files. [How much memory a model needs](/blog/run-ai-locally#memory) explains the numbers. To choose between the files of one model, see [GGUF quantization explained](/blog/gguf-quantization). To see the models recommended for your card, choose its memory on [What AI models can your device run?](/what-can-i-run)

## Run your first model on an Intel card {#steps}

::::steps
:::step

### Update the graphics driver

On Windows, install the current Intel graphics driver. It includes Vulkan. On Linux, Mesa's ANV driver gives Intel graphics Vulkan; a new card needs a recent kernel and a recent Mesa.

:::
:::step

### Turn on Resizable BAR

For an Arc card, turn on Resizable BAR in the firmware settings of the device, if it has the setting. Intel says it "can result in a performance improvement".

:::
:::step

### Install Hearthscale

[Download Hearthscale](/download) for Windows or Linux and follow the first steps. Hearthscale is free, and you need no account.

:::
:::step

### Run a model

Hearthscale Server installs the Vulkan build of llama.cpp, so your chat models run on the Intel card. Download a recommended model when setup offers one, or later from the model picker, and ask a question. [How to run AI locally on Windows and Linux](/blog/run-ai-locally#steps) has every step.

:::
::::

The same card runs more than chat. Hearthscale Server installs the Vulkan builds of stable-diffusion.cpp for pictures and video, audio.cpp for music and stems, and transcribe.cpp and NeMo-Speech.cpp for speech, for [Image studio](/ai-image-generator), [Music studio](/ai-music-generator), [Dictation](/dictation) and [Meeting notes](/ai-meeting-notes). To choose an image model for your card, see [How to run an AI image generator locally](/blog/local-ai-image-generator).

Hearthscale Server installs no SYCL or OpenVINO build. To use one under Linux, start llama.cpp's own server, `llama-server`, and add its address in Hearthscale: choose **Settings → Providers → Add a service** and then **Another service**, and set its context window, which chat needs. See [Add a service](/docs/app/extend/models#add).

## Use the card from your other devices {#other-devices}

A desktop with an Arc card can serve its models to your laptop. Run Hearthscale Server on the desktop, and every other device with Hearthscale can use the models there, end-to-end encrypted, with no port to open. On a home server or a NAS with an Intel card, [run Hearthscale Server in Docker](/docs/cli/start/docker). See [Hearthscale Server](/server). Coding tools can use the models too: see [Claude Code and Codex with local models](/claude-code-local-models).

Hearthscale also works with Ollama and LM Studio: see [Hearthscale and Ollama](/compare/ollama), [Hearthscale and LM Studio](/compare/lm-studio) and [Ollama vs LM Studio](/blog/ollama-vs-lm-studio).

[Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Sources {#sources}

Read on 24 November 2026. The speeds are results that people posted in llama.cpp's own benchmark discussions, `llama-bench` with Llama 2 7B Q4_0 at `pp512` and `tg128`, without flash attention. The 14B estimate and the ceilings are examples of the bandwidth rule, not results.

- llama.cpp, [Performance of llama.cpp with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879): the scoreboard for every row of the first table, the Iris Xe row and the Radeon RX 9060 XT, and the results of [Arc Pro B70 on Windows](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-19179198), [in April](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-16455276) and [on Linux](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-17675617), [Arc B580](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14464433), [Arc A770 on Windows](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-16298977) and [on Linux](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-17121334), [Arc B570](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14466678) and its [gain with one release](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14133224), [Arc Pro B50 on both](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-17118759), [Arc A750](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14909880), [Arc 140V on Windows](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18422050) and [on Linux, with Qwen3.5 35B-A3B](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-19620485), [Arc B390](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18413704) and [Core Ultra 7 155H](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14036498).
- Vulkan and SYCL in the same discussion: [Arc A770 on Windows](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14909993), Arc Pro B60 and A770 on Linux ([Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-19424268), [SYCL](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-19419613)), and [Arc A750 with both kernel drivers](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14909880). More SYCL results, not used here, are in [Performance of llama.cpp on Intel GPU with SYCL backend](https://github.com/ggml-org/llama.cpp/discussions/23313).
- llama.cpp, [Performance of llama.cpp on Nvidia CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013): the RTX 3060. Documentation of the [SYCL](https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/SYCL.md) and [OpenVINO](https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/OPENVINO.md) builds.
- Intel, memory of the [Arc A750](https://www.intel.com/content/www/us/en/products/sku/227954/intel-arc-a750-graphics/specifications.html), [Arc A770](https://www.intel.com/content/www/us/en/products/sku/229151/intel-arc-a770-graphics-16gb/specifications.html), [Arc B570](https://www.intel.com/content/www/us/en/products/sku/241676/intel-arc-b570-graphics/specifications.html), [Arc B580](https://www.intel.com/content/www/us/en/products/sku/241598/intel-arc-b580-graphics/specifications.html), [Arc Pro B50](https://www.intel.com/content/www/us/en/products/sku/242615/intel-arc-pro-b50-graphics/specifications.html), [Arc Pro B60](https://www.intel.com/content/dam/www/central-libraries/us/en/documents/2026-03/datasheet-b60-gpu.pdf) and [Arc Pro B70](https://www.intel.com/content/www/us/en/products/sku/245797/intel-arc-pro-b70-graphics/specifications.html), and [Resizable BAR](https://www.intel.com/content/www/us/en/support/articles/000090831/graphics.html).
- Intel, the [IPEX-LLM repository](https://github.com/intel/ipex-llm), and Ollama, [hardware support](https://github.com/ollama/ollama/blob/main/docs/gpu.mdx).

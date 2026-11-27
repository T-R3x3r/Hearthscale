---
title: Run a local LLM without a GPU
description: 'No graphics card? Run a local LLM on your processor on Windows or Linux: how fast common processors are, which models to choose, and why memory speed matters.'
date: 2026-11-19
updated: 2026-11-24
guides: run-ai-locally, local-ai-intel-gpu, ollama-vs-lm-studio
---

You can run a local LLM without a graphics card (GPU), on the processor (CPU) alone. llama.cpp, the program behind many local AI apps, Hearthscale among them, runs language models on either. The replies come more slowly than on a graphics card, but a recent processor writes the reply of a 7B or 8B model at about 10 tokens per second, a few words every second.

This guide shows how fast common processors are, why the speed of your memory matters more than the number of cores, and which models to choose. The [sources](#sources) of every number are at the end.

## The short answer {#short-answer}

- **A desktop processor writes about 9 to 14 tokens per second** with a 7B or 8B model at 4 bits. A laptop processor writes about 8 to 13.
- **A smaller model is faster.** A 3B or 4B model writes about twice as fast as an 8B model.
- **A mixture-of-experts model gives you a larger model at that speed.** On five devices with no graphics card, models of 20 to 35 billion parameters wrote as fast as a 7B or 8B model, or up to 1.9 times as fast. They need more memory. See [Mixture-of-experts models](#moe).
- **Reading a long prompt takes time.** A processor reads about 20 to 300 tokens per second, so a document of 4,000 tokens takes from about 15 seconds to a few minutes before the reply starts.
- **Integrated graphics help most with prompts.** On the same chip, llama.cpp with Vulkan on integrated graphics read prompts 2 to 5.5 times as fast as the processor alone. Radeon graphics also wrote 1.4 to 1.9 times as fast.

## How fast common processors are {#speed}

Text generation is how fast a model writes its reply. Prompt processing is how fast it reads what you send. Both are in tokens per second; a token is a word or a piece of a word.

The first table is from llama.cpp's own benchmark results: a 7B model at 4 bits (Llama 2 7B, Q4_0), on the processor alone.

| Processor                            | Text generation | Prompt processing |
| ------------------------------------ | --------------- | ----------------- |
| Ryzen AI Max+ 395, 16 threads        | 27.7            | 300               |
| Ryzen AI 7 445 (laptop), 6 threads   | 13.0            | 60                |
| Ryzen 9 3950X, with DDR4-3600 memory | 9.6             | 76                |

The next two tables are from LocalScore, a benchmark that people run on their own devices: an 8B model at 4 bits (Llama 3.1 8B, Q4_K_M), on the processor alone. Text generation is the average of nine tests with prompts of different lengths. Where a processor has several results, the table shows their median.

| Desktop processor         | Text generation | Prompt processing |
| ------------------------- | --------------- | ----------------- |
| Core Ultra 7 265K         | 13.6            | 62                |
| Core i9-14900K            | 13.6            | 80                |
| Ryzen 9 9950X             | 11.5            | 122               |
| Core Ultra 9 285K         | 10.9            | 68                |
| Ryzen 5 7600X             | 10.8            | 77                |
| Ryzen 7 9700X, 4 results  | 10.7            | 80                |
| Ryzen 9 7950X             | 8.8             | 172               |
| Core i7-13700K, 3 results | 8.6             | 41                |

| Laptop processor             | Text generation | Prompt processing |
| ---------------------------- | --------------- | ----------------- |
| Ryzen AI 9 HX 370, 4 results | 11.3            | 82                |
| Ryzen 9 7940HS, 4 results    | 10.8            | 86                |
| Ryzen 7 PRO 8845HS           | 10.6            | 78                |
| Core Ultra 9 185H            | 8.8             | 27                |
| Ryzen 7 8840U                | 8.5             | 51                |
| Core Ultra 7 258V            | 8.2             | 20                |

Results differ from device to device, with the memory in each one. The four results of the Ryzen 7 9700X range from 9.0 to 12.2 tokens per second.

## Why memory speed matters {#memory-speed}

To write each token, the processor reads the whole model from memory. So the speed of the memory, its bandwidth, limits the speed of the reply more than the number of cores. The creator of llama.cpp puts it plainly: text generation "is mostly dependent on the memory bandwidth."

A rule of thumb follows: tokens per second are at most the memory bandwidth divided by the size of the model. Two channels of DDR4-3600 memory read 57.6 GB per second. A 7B model at 4 bits takes 3.8 GB, so such a device writes at most about 15 tokens per second. The Ryzen 9 3950X above, with that memory, wrote 9.6.

What this means for you:

- **Choose a smaller model, or a smaller quantization.** A model half the size writes about twice as fast. See [GGUF quantization explained](/blog/gguf-quantization).
- **Use two memory channels.** Two memory sticks in two channels read twice as much at once as one stick, so a desktop with one stick writes at about half the speed.
- **Faster memory helps.** DDR5 memory has more bandwidth than DDR4.

## Mixture-of-experts models {#moe}

A mixture-of-experts model, such as one named 30B-A3B, needs memory for all its parameters, but only about 3 billion of them compute each token. So the processor reads only a part of the model for each token, and a large model can write as fast as a small one.

Each row compares two models on one device, as tokens per second of text generation. The first row is the processor alone; the others are integrated graphics with Vulkan.

| Device                         | 7B or 8B model | Mixture-of-experts model  |
| ------------------------------ | -------------- | ------------------------- |
| Ryzen 5 5600U, processor alone | 8.9            | 16.1, Qwen3 30B-A3B       |
| Ryzen 5 5600H, Radeon graphics | 10.9           | 15.4, gpt-oss-20b         |
| Ryzen 7 6800H, Radeon 680M     | 12.1           | 22.8, Qwen3 Coder 30B-A3B |
| Mini PC with Radeon 780M       | 18.2           | 25.0, Gemma 4 26B-A4B     |
| Core Ultra 7 258V, Arc 140V    | 24.3           | 25.6, Qwen3.5 35B-A3B     |

The Ryzen 7 6800H also ran gpt-oss-20b, at 18.7 tokens per second. A small one is faster still: Granite 4.0 H Tiny, with 7 billion parameters of which about 1 billion compute each token, wrote 29.4 on the Ryzen 5 5600H.

These models need memory. At about 4 bits, the files of gpt-oss-20b take 12 GB, those of Gemma 4 26B-A4B about 16 GB, and those of Qwen3 30B-A3B 19 GB. The device with the Core Ultra 7 258V has 32 GB.

## Integrated graphics {#integrated-graphics}

Many laptop and some desktop processors have integrated Radeon or Intel graphics. llama.cpp's Vulkan build can run a model on them, in the same system memory.

| Chip                            | Processor alone, generation and prompt | Integrated graphics with Vulkan, generation and prompt |
| ------------------------------- | -------------------------------------- | ------------------------------------------------------ |
| Ryzen AI Max+ 395, Radeon 8060S | 27.7 and 300                           | 51.8 and 1,487                                         |
| Ryzen AI 7 445, Radeon 840M     | 13.0 and 60                            | 17.7 and 131                                           |
| Ryzen 9 7940HS, Radeon 780M     | –                                      | 19.9 and 282                                           |
| Ryzen AI 9 HX 370, Radeon 890M  | –                                      | 22.4 and 479                                           |
| Core Ultra 7 258V, Arc 140V     | –                                      | 24.4 and 865                                           |
| Core Ultra 7 155H               | 9.8 and 34                             | 8.2 and 186                                            |

The same model and test as the first table: Llama 2 7B, Q4_0. The 780M, 890M and 140V results come without a result for the processor alone on the same device. On the Core Ultra 7 155H, the processor alone wrote faster, and the graphics read prompts faster. [Run local AI on an Intel Arc GPU](/blog/local-ai-intel-gpu#integrated-graphics) has more Intel graphics.

Integrated graphics share system memory, so they don't let you run a larger model. [What AI models can your device run?](/what-can-i-run) counts them as no graphics card.

Many recent chips also have a neural processor (NPU). llama.cpp's CPU and Vulkan builds don't use it. Its OpenVINO build can use an Intel NPU: see [IPEX-LLM, Ollama and the NPU](/blog/local-ai-intel-gpu#other-ways). Hearthscale runs models on the graphics card, the integrated graphics or the processor.

## Which models to choose {#models}

On a device with no graphics card, Hearthscale recommends only models that half of system memory can hold, so the system and your other programs keep the rest.

| System memory | The largest recommended model | Parameters at 4 bits, up to about | Mixture-of-experts models of that size |
| ------------- | ----------------------------- | --------------------------------- | -------------------------------------- |
| 8 GB          | 4 GB                          | 6B                                | –                                      |
| 16 GB         | 8 GB                          | 13B                               | Granite 4.0 H Tiny (4 GB)              |
| 32 GB         | 16 GB                         | 26B                               | gpt-oss-20b (12 GB)                    |
| 64 GB         | 32 GB                         | 53B                               | Qwen3 30B-A3B (19 GB)                  |

A model also needs memory for its context, the conversation and the files you give it. [How much memory a model needs](/blog/run-ai-locally#memory) explains the numbers. You can load a larger model than the recommended ones, with less memory left for your other programs.

For quick replies, choose a model of 4B or less, or a mixture-of-experts model. For better answers that come more slowly, choose a 7B to 9B model. To see the models recommended for your memory, choose **None or integrated graphics** on [What AI models can your device run?](/what-can-i-run)

## Run your first model on the processor {#steps}

::::steps
:::step

### Install Hearthscale

[Download Hearthscale](/download) for Windows or Linux and follow the first steps. Hearthscale is free, and you need no account.

:::
:::step

### Download a small model

Hearthscale Server installs the build of llama.cpp that your device can run: the Vulkan build where a Vulkan driver works, and otherwise the CPU build. Download a recommended model when setup offers one, or later from the model picker.

:::
:::step

### Ask a question

Install Ash from the Marketplace, choose the model at the bottom right of the composer, and ask a question. [How to run AI locally on Windows and Linux](/blog/run-ai-locally#steps) has every step.

:::
::::

## Use a model on another device {#other-devices}

If another device in your home has a graphics card, let it do the work. Run Hearthscale Server on that device, and your laptop with no graphics card uses its models, end-to-end encrypted, with no port to open. The replies then come at the speed of that graphics card. See [Hearthscale Server](/server).

Have a graphics card? See [Local LLMs on NVIDIA GPUs](/blog/local-ai-nvidia-gpu), [Run local AI on an AMD GPU](/blog/local-ai-amd-gpu) and [Run local AI on an Intel Arc GPU](/blog/local-ai-intel-gpu). Hearthscale also works with Ollama and LM Studio: see [Hearthscale and Ollama](/compare/ollama), [Hearthscale and LM Studio](/compare/lm-studio) and [Ollama vs LM Studio](/blog/ollama-vs-lm-studio). Everything on this page works with no internet connection once the model is on your device: see [Offline AI](/offline-ai).

[Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Sources {#sources}

Read on 19 and 24 November 2026. The bandwidth arithmetic is an example of the rule, not a result.

- llama.cpp, [Performance of llama.cpp with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879), results of the [Ryzen AI Max+ 395](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18711544), [Ryzen AI 7 445](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-17937054), [Ryzen 9 3950X](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-17294341), [Radeon 780M](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-12531197) [Radeon 890M](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14768123), [Arc 140V](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-18422050) and [Core Ultra 7 155H](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14036498): `llama-bench`, `pp512` and `tg128`, without flash attention.
- Mixture-of-experts models, results that people posted for llama.cpp: [Ryzen 5 5600U](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13069224) (Llama 2 7B Q4_0 and Qwen3 30B-A3B Q4_K_XL, May 2025), [Ryzen 5 5600H](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14781797) (Llama 2 7B Q4_0 and gpt-oss-20b MXFP4, October 2025) and its [Granite result](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14795725), [Ryzen 7 6800H](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-14995287) (Llama 3.1 8B and Qwen3 Coder 30B-A3B at Q4_K_M, gpt-oss-20b MXFP4, November 2025), [Radeon 780M](https://github.com/ggml-org/llama.cpp/discussions/24222) (Mistral 7B and Gemma 4 26B-A4B at Q4_K_M, June 2026; the Gemma result is `tg64`) and [Arc 140V](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-19620485) (Llama 2 7B Q4_0 and Qwen3.5 35B-A3B IQ4_XS, November 2026; the Qwen result is with flash attention).
- llama.cpp, documentation of the [OpenVINO](https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/OPENVINO.md) build.
- LocalScore, [Llama 3.1 8B Instruct Q4_K_M](https://www.localscore.ai/model/1), the results of each processor: [265K](https://www.localscore.ai/accelerator/4316), [14900K](https://www.localscore.ai/accelerator/3645), [9950X](https://www.localscore.ai/accelerator/2984), [285K](https://www.localscore.ai/accelerator/1065), [7600X](https://www.localscore.ai/accelerator/3407), 9700X ([1](https://www.localscore.ai/accelerator/2200), [2](https://www.localscore.ai/accelerator/3115), [3](https://www.localscore.ai/accelerator/1435), [4](https://www.localscore.ai/accelerator/2293)), [7950X](https://www.localscore.ai/accelerator/471), 13700K ([1](https://www.localscore.ai/accelerator/3657), [2](https://www.localscore.ai/accelerator/433), [3](https://www.localscore.ai/accelerator/3805)), HX 370 ([1](https://www.localscore.ai/accelerator/721), [2](https://www.localscore.ai/accelerator/2983), [3](https://www.localscore.ai/accelerator/3893), [4](https://www.localscore.ai/accelerator/4392)), 7940HS ([1](https://www.localscore.ai/accelerator/240), [2](https://www.localscore.ai/accelerator/1295), [3](https://www.localscore.ai/accelerator/3677), [4](https://www.localscore.ai/accelerator/3902)), [8845HS](https://www.localscore.ai/accelerator/1230), [185H](https://www.localscore.ai/accelerator/1736), [8840U](https://www.localscore.ai/accelerator/3240), [258V](https://www.localscore.ai/accelerator/720).
- Georgi Gerganov on [memory bandwidth](https://github.com/ggml-org/llama.cpp/discussions/15013#discussioncomment-14748090), and Arm, [why token generation is limited by memory bandwidth](https://learn.arm.com/learning-paths/cross-platform/llm-decode-roofline/how-decode-uses-memory/).

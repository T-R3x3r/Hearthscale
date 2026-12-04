---
title: 'gpt-oss-20b and 120b: VRAM, speed and how to run them offline'
description: "ChatGPT runs on OpenAI's servers, but you can run OpenAI's open-weight gpt-oss models offline on your own device: the VRAM each needs, published speeds, scores and the setup."
date: 2026-12-02
guides: llama-cpp-windows, best-local-llm, local-ai-nvidia-gpu, local-ai-amd-gpu, local-llm-for-coding
---

ChatGPT runs on OpenAI's servers, and the ChatGPT apps send each message there. The models behind ChatGPT are not published, so ChatGPT itself cannot run without an internet connection.

In August 2025, OpenAI published two other models with open weights, gpt-oss-20b and gpt-oss-120b, under the Apache 2.0 licence. You can download them and run them on your own device with no connection, and what you type stays on that device. OpenAI post-trained them with a process similar to that of its o4-mini model, and its model card says that they have "a personality similar to models served in our first-party products like ChatGPT".

This guide explains what the two models are, how much memory each needs, how fast graphics cards and processors generate text with them in results that people published, how they score against newer open-weight models and the models in ChatGPT, and how to run them. The [sources](#sources) of every number are at the end.

## TL;DR {#tldr}

- gpt-oss-20b takes 12.1 GB in the format OpenAI released it in, so a graphics card with 16 GB can hold it with a context of 32,768 tokens. With llama.cpp, it generated 255 tokens per second on an RTX 4090, 174 on an RX 9070 XT, and 19 on the Radeon 660M graphics of a Ryzen 5 6600H laptop processor.
- gpt-oss-120b takes 63.4 GB. In three published results, a Ryzen AI Max+ 395 generated 47 to 54 tokens per second with it, and an RTX 3090 with 64 GB of system memory generated 27, with the experts of 25 layers in system memory.
- Download the MXFP4 file from ggml-org. Most of the weights are already stored at about 4 bits, so the smallest other file of gpt-oss-20b is 5 percent smaller, and llama.cpp's guide says to use the original MXFP4 files.
- Newer open-weight models score higher in independent tests. On six of Artificial Analysis' tests, Qwen 3.5 9B scored higher than gpt-oss-20b on every one, and Qwen 3.6 35B-A3B scored higher than gpt-oss-120b on five.

## Can ChatGPT work offline? {#chatgpt-offline}

No. When a ChatGPT app cannot reach OpenAI's servers, it shows an error such as "A network error occurred.", and OpenAI's help center explains: "These errors suggest that your device is unable to establish a reliable connection to our servers." OpenAI offers no version of ChatGPT that runs without a connection. Offline web search, an option for ChatGPT workspaces, does not change this: ChatGPT then searches OpenAI's cached copy of the web in place of the live web, and the model is still on OpenAI's servers.

The models that OpenAI publishes for your own devices are gpt-oss-20b and gpt-oss-120b. OpenAI's help center says that they "are not available in ChatGPT", and that "OpenAI does not receive or process the data you send to these self-hosted models". The chat template in their files begins the system message with "You are ChatGPT, a large language model trained by OpenAI."

Since August 2025, OpenAI has published open-weight models for other tasks, but no newer chat model. gpt-oss-safeguard, from October 2025, is a version of gpt-oss trained to classify content against a safety policy that you write. Privacy Filter, from April 2026, is a model of 1.5 billion parameters that finds personal data in text.

## What is gpt-oss? {#what-is-gpt-oss}

Both models are mixture-of-experts models. Each layer holds many small networks, the experts, and a router selects four of them for each token, so only a part of the parameters computes each token. A device reads the weights that compute a token from memory each time it generates one, so the speed of generation depends on the active parameters, while the memory the model needs depends on all of them.

|                                     | gpt-oss-20b    | gpt-oss-120b   |
| ----------------------------------- | -------------- | -------------- |
| Total parameters                    | 20.9 billion   | 116.8 billion  |
| Active parameters per token         | 3.6 billion    | 5.1 billion    |
| Layers                              | 24             | 36             |
| Experts per layer, active per token | 32, 4          | 128, 4         |
| Context                             | 131,072 tokens | 131,072 tokens |
| GGUF file in MXFP4                  | 12.1 GB        | 63.4 GB        |

OpenAI post-trained the models with the weights of the experts in MXFP4, a 4-bit floating-point format that takes 4.25 bits per parameter. These weights are more than 90 percent of the parameters. The attention layers, the router and the embeddings stay at 16 bits. OpenAI writes that with this format, one graphics card with 80 GB can hold gpt-oss-120b, and systems "with as little as 16GB memory" can run gpt-oss-20b.

The layers alternate between attention over the whole context and attention over the last 128 tokens. Only the layers of the first kind keep the whole context in memory, so the memory for the context, the KV cache, stays small: llama.cpp's guide gives 0.2 GB for each 8,192 tokens of gpt-oss-20b, and 0.3 GB for gpt-oss-120b.

Other properties of both models:

- They reason before they answer, at one of three levels: low, medium and high. The level is set in the system message, such as `Reasoning: high`, and is medium when none is set. A higher level makes the reasoning longer.
- They take text only. OpenAI trained them on "a mostly English, text-only dataset, with a focus on STEM, coding, and general knowledge", and their knowledge ends in June 2024.
- They can call functions that a program defines, and OpenAI also trained them to use a browser tool and a Python tool.
- Their prompts must be in OpenAI's harmony format, which the chat template in the GGUF file writes.
- The Apache 2.0 licence allows commercial use. OpenAI's usage policy adds one condition: "By using OpenAI gpt-oss-120b and gpt-oss-20b, you agree to comply with all applicable law."

## How much VRAM do you need? {#vram}

Every quantization of gpt-oss is about the same size, because the experts are already in MXFP4. The table shows the GGUF files of ggml-org, the organisation of the llama.cpp project, and of Unsloth, in GB.

| File            | gpt-oss-20b | gpt-oss-120b |
| --------------- | ----------- | ------------ |
| ggml-org, MXFP4 | 12.11       | 63.39        |
| Unsloth, F16    | 13.79       | 65.37        |
| Unsloth, Q8_0   | 12.11       | 63.39        |
| Unsloth, Q4_K_M | 11.62       | 62.77        |
| Unsloth, Q3_K_S | 11.46       | 62.56        |

Unsloth's F16 file holds the model in its original precision, with the experts in MXFP4 and the other weights at 16 bits. The smaller files store only those other weights in fewer bits, so the smallest file of gpt-oss-20b is 5 percent smaller than the MXFP4 file, and that of gpt-oss-120b 1 percent. llama.cpp's guide says: "Always use the original MXFP4 model files." Ollama's files take 14 GB and 65 GB. For what the names of the other quantizations mean, see [GGUF quantization explained](/blog/gguf-quantization).

Running a model takes more memory than its file. llama.cpp's guide gives the total for each context length, with 2.7 GB of compute buffers and the KV cache, in GB:

| Context        | gpt-oss-20b | gpt-oss-120b |
| -------------- | ----------- | ------------ |
| 8,192 tokens   | 14.9        | 64.0         |
| 32,768 tokens  | 15.5        | 64.9         |
| 131,072 tokens | 17.9        | 68.5         |

A graphics card with 16 GB holds gpt-oss-20b with a context of 32,768 tokens. The guide sets that context for 16 GB cards: "This config is just at the edge to fit the full context of `gpt-oss-20b` in VRAM, so we have to restrict the maximum context down to 32k tokens." The full context of 131,072 tokens needs 17.9 GB, more than a card with 16 GB has.

A card with less memory can run the model with the experts of some layers in system memory, while the attention layers and the KV cache stay on the card. The guide says: "It is not necessary to fit the entire model in VRAM to get good performance." Its example for an RTX 2060 with 8 GB keeps the experts of 22 layers of gpt-oss-20b in system memory with the full context, or of 16 layers with 32,768 tokens. For gpt-oss-120b, it gives "about 8GB" of graphics memory as the minimum this way. The rest of the file must then fit in system memory: the results below for gpt-oss-120b on one consumer graphics card come from devices with 64 GB of system memory.

## How fast is gpt-oss? {#speed}

The results come from the llama.cpp discussion "Running gpt-oss with llama.cpp", in which people posted llama-bench runs from their own devices. Generation is how fast the model produces its reply, and prompt processing how fast it processes what you send, both in tokens per second. Unless a note says otherwise, each run used flash attention, a prompt of 2,048 tokens and the MXFP4 file. The results come from different devices and different builds of llama.cpp, so small differences are not significant.

### gpt-oss-20b on one graphics card {#20b}

| Graphics card       | Memory | Backend, date         | Generation | Prompt processing |
| ------------------- | ------ | --------------------- | ---------- | ----------------- |
| RTX 5090            | 32 GB  | CUDA, October 2025    | 299        | 13,002            |
| RTX 4090            | 24 GB  | CUDA, March 2026      | 255        | 10,366            |
| RTX 5080            | 16 GB  | CUDA, February 2026   | 249        | 11,251            |
| RTX 5070 Ti         | 16 GB  | CUDA, February 2026   | 225        | 9,558             |
| RTX 4080 SUPER      | 16 GB  | CUDA, August 2025     | 187        | 8,171             |
| RX 9070 XT          | 16 GB  | Vulkan, November 2025 | 174        | 2,754             |
| RTX 3090            | 24 GB  | CUDA, August 2025     | 163        | 5,838             |
| RX 7900 XT          | 20 GB  | ROCm, January 2026    | 152        | 4,668             |
| Radeon AI PRO R9700 | 32 GB  | ROCm, March 2026      | 142        | 2,178             |
| RX 7900 XTX         | 24 GB  | ROCm, September 2025  | 133        | 4,545             |
| RX 7800 XT          | 16 GB  | Vulkan, August 2025   | 121        | 1,959             |
| RTX 5060 Ti         | 16 GB  | CUDA, August 2025     | 112        | 3,839             |
| RTX 4060 Ti         | 16 GB  | CUDA, September 2025  | 91         | 3,982             |

llama.cpp became faster with gpt-oss after its release. In the results for the RTX 4090, a build of August 2025 generated 222 tokens per second and one of March 2026 generated 255. For the RTX 5080, the figures are 205 in August 2025 and 249 in February 2026. The guides for [NVIDIA](/blog/local-ai-nvidia-gpu#20b) and [AMD](/blog/local-ai-amd-gpu#20b) cards compare more cards and their backends.

### Smaller cards and no graphics card {#small}

| Device                                                 | Memory              | Backend, date          | Generation | Prompt processing |
| ------------------------------------------------------ | ------------------- | ---------------------- | ---------- | ----------------- |
| RTX 4060 Laptop, experts of 14 layers in system memory | 8 GB, 64 GB of DDR5 | CUDA, November 2025    | 42         | 1,642             |
| GTX 1660 Ti, experts of 24 layers in system memory     | 6 GB                | August 2025            | 18         | 516               |
| Radeon 890M, Ryzen AI 9 HX 370                         | 64 GB of 128 GB     | Vulkan, September 2025 | 28         | 431               |
| Radeon 660M, Ryzen 5 6600H                             | System memory       | Vulkan, October 2025   | 19         | 106               |
| Arc 140V, Core Ultra 7 258V                            | System memory       | Vulkan, August 2025    | 18         | –                 |
| Ryzen 7 7700, processor only                           | System memory       | Processor, 2025        | 13         | –                 |

The Radeon 890M processed a prompt of 1,024 tokens. The Arc 140V result comes from llama-cli with a short prompt, not from llama-bench. The Ryzen 7 7700 ran every layer on the processor and none on its integrated graphics. [Local AI without a GPU](/blog/local-ai-without-gpu) has results for more processors.

### gpt-oss-120b {#120b}

| Device                                                 | Memory                 | Backend, date        | Generation | Prompt processing |
| ------------------------------------------------------ | ---------------------- | -------------------- | ---------- | ----------------- |
| RTX PRO 6000 Blackwell Max-Q                           | 96 GB                  | CUDA, September 2025 | 197        | 6,404             |
| Three RX 7900 XTX                                      | 3 × 24 GB              | ROCm, September 2025 | 58         | 2,200             |
| NVIDIA GB10, Asus Ascent GX10                          | 128 GB, shared         | CUDA, November 2025  | 57         | 1,816             |
| Ryzen AI Max+ 395, Radeon 8060S                        | Shared, size not given | ROCm, November 2025  | 52         | 1,018             |
| RTX 3090, experts of 25 layers in system memory        | 24 GB, 64 GB of DDR5   | CUDA, January 2026   | 27         | 365               |
| RTX 4060 Laptop, experts of 34 layers in system memory | 8 GB, 64 GB of DDR5    | CUDA, November 2025  | 19         | 333               |
| Radeon 780M, Ryzen 9 7940HS                            | 128 GB, shared         | ROCm, November 2025  | 19         | 258               |
| Radeon 890M, Ryzen AI 9 HX 370                         | 64 GB of 128 GB        | Vulkan, August 2025  | 19         | 84                |

The Ryzen AI Max+ 395 and the Radeon 780M generated 16 tokens in these runs. On a Framework Desktop with the same Ryzen AI Max+ 395, Vulkan and Unsloth's UD-Q6_K_XL file, gpt-oss-120b generated 54 tokens per second and processed prompts at 509. See [Ryzen AI Max](/blog/local-ai-amd-gpu#ryzen-ai-max) for that processor.

On the RTX 3090 above, with the experts of 32 layers in system memory and batches of 16,384 tokens, gpt-oss-120b processed a prompt of 16,384 tokens at 1,097 tokens per second and generated 20 tokens per second, against 365 and 27 with the settings in the table.

### Long conversations {#context}

Generation slows down as the context fills, because each new token attends to every earlier token in the layers with full attention. The table shows generation with the given number of tokens already in the context.

| Device                 | Model        | Empty context | 8,192 tokens | 32,768 tokens |
| ---------------------- | ------------ | ------------- | ------------ | ------------- |
| NVIDIA GB10, DGX Spark | gpt-oss-20b  | 83            | 75           | 62            |
| Tesla V100, 16 GB      | gpt-oss-20b  | 116           | 90           | 60            |
| RX 7900 XTX, 24 GB     | gpt-oss-20b  | 129           | 90           | 49            |
| NVIDIA GB10, DGX Spark | gpt-oss-120b | 59            | 53           | 43            |
| Ryzen AI Max+ 395      | gpt-oss-120b | 47            | 43           | 35            |

Prompt processing slows down too. On the DGX Spark, gpt-oss-20b processed prompts at 4,506 tokens per second with an empty context and at 2,689 with 32,768 tokens in it.

## gpt-oss vs Qwen and Gemma {#scores}

Artificial Analysis tests models independently, each with the same harness and settings, through an API provider rather than as a GGUF file on a graphics card. Its current index, Intelligence Index v5.0.2, combines nine tests of knowledge work, coding, science and general knowledge. gpt-oss-120b scores 3.8 on it, and gpt-oss-20b has no index, because the site has no result for it on four of the nine tests. The site's Progress Index is "an item response theory estimate of general capability across Artificial Analysis evaluations", and it has a value for every model in the table. Each model ran with reasoning on, at the highest effort that Artificial Analysis lists.

| Model                           | Parameters         | Intelligence Index | Progress Index |
| ------------------------------- | ------------------ | ------------------ | -------------- |
| gpt-oss-20b                     | 21B, 3.6B active   | –                  | 217.8          |
| gpt-oss-120b                    | 117B, 5.1B active  | 3.8                | 239.8          |
| Qwen 3.5 9B                     | 9B                 | –                  | 239.6          |
| Gemma 4 26B-A4B                 | 25.2B, 3.8B active | 4.0                | 243.0          |
| Gemma 4 31B                     | 31B                | 4.4                | 252.7          |
| Qwen 3.6 35B-A3B                | 35B, 3B active     | –                  | 260.3          |
| Qwen 3.8 27B                    | 27B                | 20.1               | 298.3          |
| GPT-6 Luna, ChatGPT Free and Go | Not published      | 27.9               | 315.9          |
| GPT-6 Sol, paid ChatGPT plans   | Not published      | 44.1               | 336.9          |

OpenAI's release notes of 7 October 2026 name GPT-6 Luna for ChatGPT's Free and Go plans, and GPT-6 Sol for Plus, Pro, Business and Enterprise. Artificial Analysis tests both through OpenAI's API, and OpenAI writes that the versions in ChatGPT are "tuned for everyday conversation".

Artificial Analysis also shows results of older tests that it no longer counts in its index. Each of the models of similar size has a result on six of them, in percent:

| Test                               | gpt-oss-20b | gpt-oss-120b | Qwen 3.5 9B | Qwen 3.6 35B-A3B | Gemma 4 26B-A4B | Gemma 4 31B |
| ---------------------------------- | ----------- | ------------ | ----------- | ---------------- | --------------- | ----------- |
| GPQA Diamond, science questions    | 68.8        | 78.2         | 80.6        | 84.1             | 79.2            | 85.7        |
| Humanity's Last Exam               | 11.0        | 19.6         | 14.9        | 22.2             | 19.3            | 23.6        |
| AA-LCR, long documents             | 34.7        | 52.0         | 70.0        | 71.7             | 65.7            | 69.7        |
| IFBench, following instructions    | 65.1        | 69.0         | 66.7        | 64.4             | 72.4            | 75.6        |
| τ²-Bench Telecom, tool use         | 60.2        | 65.8         | 86.8        | 95.3             | 43.6            | 59.9        |
| Terminal-Bench 2.1, terminal tasks | 13.9        | 26.2         | 29.2        | 44.9             | 39.0            | 43.4        |

Qwen 3.5 9B scored higher than gpt-oss-20b on all six tests, and Qwen 3.6 35B-A3B, which activates 3 billion parameters per token, scored higher than gpt-oss-120b on all of them except IFBench. The largest difference is on long documents: on AA-LCR, gpt-oss-20b answered 34.7 percent correctly and Qwen 3.5 9B 70.0.

[Models by VRAM](/blog/local-llm-for-coding#memory), in the guide to coding models, lists a newer model for each size of graphics memory, and [What can I run?](/what-can-i-run) shows the models recommended for your device.

## Getting started {#steps}

Hearthscale Server runs GGUF models with llama.cpp, the same engine as in the results above.

::::steps
:::step

### Install Hearthscale

[Download Hearthscale](/download) for Windows or Linux and follow the first steps. Hearthscale is free, and you need no account.

:::
:::step

### Download gpt-oss

Open **Explore** in the Hearthscale Server window and paste `ggml-org/gpt-oss-20b-GGUF`, or `ggml-org/gpt-oss-120b-GGUF` for the larger model. Under **Download options**, choose the MXFP4 file and read the mark below it: **Full GPU offload possible** means that your graphics card can hold the whole model, and **Partial GPU offload possible** that part of it runs in system memory. Choose **Download**. See [Find and download models](/docs/server/models/explore).

:::
:::step

### Install Ash

Choose **Marketplace** in the first tile, open **Ash** and choose **Install**. With Ash, you chat, plan and get work done on your files. Ash is free.

:::
:::step

### Choose gpt-oss and its reasoning level

In Ash, click the model's name at the bottom right of the composer and choose gpt-oss. The thinking control beside the model's name sets the reasoning level of gpt-oss: choose **Low**, **Medium** or **High**. See [Choose the thinking level](/docs/app/use/composer#thinking).

:::
::::

Turn off Wi-Fi or unplug the network cable, and ask Ash another question. The reply comes from the model on your device. You need a connection only to install Hearthscale, to start it for the first time, when Hearthscale Server downloads the runtimes for your device, and to download models, apps and updates. See [Offline AI](/offline-ai).

OpenAI recommends sampling with a temperature of 1.0 and a top_p of 1.0. To set them, hover over the model in **My models** in the Server window, choose the gear, and open the **Generation** tab. On the **Load** tab, **Context length** sets how many tokens the model holds, and the tab shows how much graphics and system memory the model then takes. **Advanced** on the same tab has the mixture-of-experts placement. See [Model settings](/docs/server/models/settings).

If LM Studio already keeps a GGUF file of gpt-oss on your device, Hearthscale Server can use it with no second download. Open **My models**, choose **Import model**, and choose **Use in place** beside the model under **Models in other apps**. See [Use models from LM Studio, Ollama and other apps](/docs/server/models/import#in-place).

Ollama and LM Studio run the same models: `ollama run gpt-oss:20b` starts gpt-oss-20b in Ollama, and `lms get openai/gpt-oss-20b` downloads it for LM Studio. llama.cpp's guide gives this command for its own server on a graphics card with 16 GB:

```sh
llama-server -hf ggml-org/gpt-oss-20b-GGUF --ctx-size 32768 --jinja -ub 4096 -b 4096
```

[Ollama vs LM Studio](/blog/ollama-vs-lm-studio) compares the two apps.

## Sources {#sources}

Read on 2 December 2026.

- OpenAI, [Introducing gpt-oss](https://openai.com/index/introducing-gpt-oss/), the [gpt-oss model card](https://cdn.openai.com/pdf/419b6906-9da6-406c-a19d-1bb078ac7637/oai_gpt-oss_model_card.pdf), the [gpt-oss repository](https://github.com/openai/gpt-oss) with its usage policy and recommended sampling, the [harmony format](https://cookbook.openai.com/articles/openai-harmony), and the model cards, configurations and chat template of [gpt-oss-20b](https://huggingface.co/openai/gpt-oss-20b) and [gpt-oss-120b](https://huggingface.co/openai/gpt-oss-120b).
- OpenAI, [Introducing gpt-oss-safeguard](https://openai.com/index/introducing-gpt-oss-safeguard/), [Introducing OpenAI Privacy Filter](https://openai.com/index/introducing-openai-privacy-filter/), [Open models](https://openai.com/open-models/), the models of [OpenAI on Hugging Face](https://huggingface.co/openai), and [GPT-6 and Intelligent UI for everyone](https://openai.com/index/gpt-6-for-everyone/).
- OpenAI Help Center, [OpenAI open-weight models (gpt-oss)](https://help.openai.com/en/articles/11870455-openai-open-weight-models-gpt-oss), [Troubleshooting ChatGPT error messages](https://help.openai.com/en/articles/7996703-troubleshooting-chatgpt-error-messages), [Offline web search for ChatGPT workspaces](https://help.openai.com/en/articles/20001203-offline-web-search-for-chatgpt-workspaces) and the [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) of 7 October 2026.
- The file sizes, read through the Hugging Face API: [ggml-org/gpt-oss-20b-GGUF](https://huggingface.co/ggml-org/gpt-oss-20b-GGUF), [ggml-org/gpt-oss-120b-GGUF](https://huggingface.co/ggml-org/gpt-oss-120b-GGUF), [unsloth/gpt-oss-20b-GGUF](https://huggingface.co/unsloth/gpt-oss-20b-GGUF) and [unsloth/gpt-oss-120b-GGUF](https://huggingface.co/unsloth/gpt-oss-120b-GGUF), with Unsloth's [gpt-oss guide](https://unsloth.ai/docs/models/gpt-oss-how-to-run-and-fine-tune), and Ollama's [gpt-oss](https://ollama.com/library/gpt-oss) page.
- llama.cpp, [Running gpt-oss with llama.cpp](https://github.com/ggml-org/llama.cpp/discussions/15396): the guide's memory table, commands and the Tesla V100 results, and the results of [RTX 5090](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14705007), [RTX 4090](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-16063223), [RTX 5080 and RTX 5070 Ti](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-15891976), [RTX 4080 SUPER](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14256257), [RX 9070 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14989283), [RTX 3090](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14196646), [RX 7900 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-15651106), [Radeon AI PRO R9700](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-16154887), [RX 7900 XTX](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14472965), [RX 7800 XT](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14183718), [RTX 5060 Ti and the builds of August 2025](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14160169), [RTX 4060 Ti](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14398274), [RTX 4060 Laptop](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14923651), [GTX 1660 Ti](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14194976), [Radeon 890M](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14157403), [Radeon 660M](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14720821), [Arc 140V](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14157438), [Ryzen 7 7700](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14156284), [RTX PRO 6000 Blackwell Max-Q](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14367805), [NVIDIA GB10](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-15079003), [Ryzen AI Max+ 395 and Radeon 780M with ROCm](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-15077345), [Ryzen AI Max+ 395 with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-14607346) and [RTX 3090 with gpt-oss-120b](https://github.com/ggml-org/llama.cpp/discussions/15396#discussioncomment-15552439).
- llama.cpp, [Performance of llama.cpp on NVIDIA DGX Spark](https://github.com/ggml-org/llama.cpp/discussions/16578): the [Ryzen AI Max+ 395 with long contexts](https://github.com/ggml-org/llama.cpp/discussions/16578#discussioncomment-14746095), and the [DGX Spark benchmarks](https://github.com/ggml-org/llama.cpp/blob/3795cc1e89e16fbc145f8a5457ea30abd86e0d1d/benches/dgx-spark/dgx-spark.md) of the llama.cpp maintainers.
- Artificial Analysis, [leaderboard of models](https://artificialanalysis.ai/leaderboards/models), [methodology](https://artificialanalysis.ai/methodology/intelligence-benchmarking), and the pages of [gpt-oss-20b](https://artificialanalysis.ai/models/gpt-oss-20b) and [gpt-oss-120b](https://artificialanalysis.ai/models/gpt-oss-120b): Intelligence Index v5.0.2, Progress Index v1 and the older tests, with reasoning on at the highest effort listed.

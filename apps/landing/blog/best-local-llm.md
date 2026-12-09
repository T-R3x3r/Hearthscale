---
title: 'Best local LLM for 8, 12, 16, 24 and 32 GB of VRAM'
description: 'Which open-weight model to run on a graphics card with 8 to 32 GB of VRAM: independent scores, the file and context each card holds, and published speeds.'
date: 2026-12-03
guides: local-llm-for-coding, opencode-local-model, gguf-quantization, local-ai-nvidia-gpu, local-ai-amd-gpu
---

A local LLM runs at full speed when your graphics card (GPU) holds all of it in its own memory, the VRAM: the model's file, the context of the conversation and some working memory. The best model for a card is therefore the highest-scoring model whose file and context the card can hold. The scores differ between models of the same size, and so does the context: for each token, K2 Horizon 7B needs 4.5 times as much memory as Qwen 3.5 9B.

This guide compares the open-weight models that run on cards with 8 to 32 GB, using the independent results of Artificial Analysis and LMArena. It gives a model and file for each size of card, the memory of its context, the speeds that people published for these models with llama.cpp, and the steps to run them. The [sources](#sources) of every number are at the end.

## TL;DR {#tldr}

- On 8 GB, use Qwen 3.5 9B at Q4_K_M. Its file takes 5.7 GB, 32,768 tokens of context take 1.1 GB, and it accepts pictures. K2 Horizon 7B has a higher Progress Index on Artificial Analysis, 255.8 against 239.6, but its context needs 4.5 times as much memory, so an 8 GB card holds it only with a short context.
- On 12 GB with 32 GB of system memory or more, use Qwen 3.6 35B-A3B with most of its experts in system memory. An RTX 4070 generated 76.6 tokens per second with it this way. With less system memory, use Qwen 3.5 9B at Q8_0 (9.5 GB).
- On 16 GB, use Qwen 3.6 35B-A3B at 3 bits (13.2 GB), or Gemma 4 26B-A4B in its 4-bit QAT version (14.2 GB). Qwen scored higher on knowledge, long documents and pictures, and Gemma on following instructions.
- On 24 GB, use Qwen 3.8 27B at 4 bits (17.5 GB). It scored highest of all the models in this guide on GPQA Diamond, Humanity's Last Exam and MMMU-Pro. For conversation and writing, Gemma 4 31B has the highest LMArena rating of these models, 1452.2.
- On 32 GB, use Qwen 3.8 27B at 6 bits (22.0 GB), or Nanbeige4.3-33B at Q4_K_M (20.8 GB) for text. Nanbeige4.3-33B has the highest Intelligence Index of the models that one card holds, 20.4.

## How much VRAM does a local LLM need? {#vram}

A model needs graphics memory for four things:

- **The model's file.** Its size depends on the number of parameters and on the quantization, the number of bits stored for each weight. At Q4_K_M, a common 4-bit quantization, a file takes about 0.6 GB for each billion parameters: Qwen 3.5 9B takes 5.7 GB. [GGUF quantization explained](/blog/gguf-quantization) compares the quantizations.
- **The vision projector**, a second file that a model needs to accept pictures. It takes from 0.2 GB for Gemma 4 12B to 1.2 GB for Gemma 4 31B.
- **The context.** For each token of the conversation, the model keeps a key and a value in its attention layers, the KV cache. See [how much memory the context takes](#context).
- **Working memory** for the computation.

Hearthscale Server's recommendations count 15 percent of the size of a chat model's files for its context, at least 1.5 GB, and keep 512 MB of the card for other programs. By that estimate, an 8 GB card holds a chat model of up to 6 GB whole, and a 24 GB card one of about 20 GB. [What can I run?](/what-can-i-run) shows the models recommended for the memory of your graphics card and of your device.

Where the card cannot hold the whole model, llama.cpp keeps the rest in system memory, and the processor computes that part. System memory transfers data more slowly than the card's memory, so generation slows down. Mixture-of-experts models lose less speed this way: see [experts in system memory](#experts).

### How much memory does the context take? {#context}

Each layer with full attention keeps a key and a value for every token of the context. At 16 bits, one token takes 2 × those layers × the key-value heads × the size of a head × 2 bytes. Many newer models keep the whole context in only some of their layers. Qwen 3.5, 3.6 and 3.8 use a linear form of attention in three of every four layers, and Gemma 4 keeps only the last 1,024 tokens in five of every six layers. The table gives the memory of 32,768 tokens, computed from each model's published configuration:

| Model            | Layers with full attention | 32,768 tokens |
| ---------------- | -------------------------- | ------------- |
| Gemma 4 12B      | 8 of 48                    | 0.54 GB       |
| Qwen 3.6 35B-A3B | 10 of 40                   | 0.67 GB       |
| Gemma 4 26B-A4B  | 5 of 30                    | 0.67 GB       |
| Qwen 3.5 9B      | 8 of 32                    | 1.07 GB       |
| Qwen 3.8 27B     | 16 of 64                   | 2.15 GB       |
| Gemma 4 31B      | 10 of 60                   | 2.68 GB       |
| K2 Horizon 7B    | 36 of 36                   | 4.83 GB       |
| Nanbeige4.3-33B  | 52 of 52                   | 6.98 GB       |

For Gemma 4, the table counts the layers that keep the whole context. Its other layers add a fixed amount that does not grow with the context.

An 8-bit cache takes about half this memory, with a small loss of quality. In Hearthscale Server, choose it on the model's **Load** tab, under **Memory and cache options**. A quantized V cache needs flash attention. See [Load settings](/docs/server/models/settings#load) and [the KV cache](/blog/gguf-quantization#kv-cache).

## Which local LLM scores highest? {#scores}

Artificial Analysis tests models independently, each with the same harness and settings, through an API provider rather than as a GGUF file on a graphics card. Its Intelligence Index v5.0.2 combines nine tests of knowledge work, coding, science and general knowledge. A model gets an Intelligence Index only when Artificial Analysis ran it on all nine tests, so most small models have none. The Progress Index v1 places every model on one scale with item response theory, from all the tests that the model took, including retired ones. Artificial Analysis recommends the Intelligence Index for choosing a model today and the Progress Index for comparing models over time. This guide uses the Progress Index to compare the models that have no Intelligence Index.

LMArena, now named Arena, rates models from votes in which people compare the answers of two models to the same prompt. The text rating shows which answers people prefer in conversation, and the vision rating does the same for prompts with pictures. Arena has no rating for many small models. Each model in the table ran with reasoning on, at the highest effort that Artificial Analysis lists:

| Model              | Parameters         | Progress Index | Intelligence Index | Arena text | Arena vision |
| ------------------ | ------------------ | -------------- | ------------------ | ---------- | ------------ |
| Qwen 3.5 4B        | 4.7B               | 231.1          | –                  | –          | –            |
| K2 Horizon 7B      | 7B                 | 255.8          | 10.6               | –          | –            |
| Qwen 3.5 9B        | 9.7B               | 239.6          | –                  | –          | –            |
| Gemma 4 12B        | 12B                | 230.6          | –                  | –          | –            |
| gpt-oss-20b        | 21B, 3.6B active   | 217.8          | –                  | 1317.5     | –            |
| Gemma 4 26B-A4B    | 25.2B, 3.8B active | 243.0          | 4.0                | 1437.6     | 1241.0       |
| Qwen 3.6 35B-A3B   | 35B, 3B active     | 260.3          | –                  | –          | –            |
| Inkling 2 Mini     | 26.4B, 3.4B active | 299.5          | 20.1               | 1366.9     | 1172.1       |
| Qwen 3.8 27B       | 27B                | 298.3          | 20.1               | 1435.0     | 1246.9       |
| Gemma 4 31B        | 31B                | 252.7          | 4.4                | 1452.2     | 1264.5       |
| Muse Glimmer 30B   | 30B                | 267.7          | 6.3                | 1424.9     | –            |
| Nanbeige4.3-33B    | 33B                | 299.0          | 20.4               | –          | –            |
| Qwen 3.5 122B-A10B | 122B, 10B active   | 261.4          | –                  | 1416.6     | 1225.4       |

A model with "active" parameters is a mixture-of-experts model: it holds all its parameters, but only a part of them computes each token. For comparison, the highest Intelligence Index of any model is 64.8, for Claude Fable 5.2, and the highest Arena text rating is 1526.5, for Gemini 4 Carbon.

Artificial Analysis also shows the results of older tests that it no longer counts in its index. They are closer to the work of a chat model: GPQA Diamond asks graduate-level science questions, Humanity's Last Exam (HLE) 2,158 hard questions in text, IFBench tests whether a model follows exact instructions, such as counts and formats, AA-LCR asks questions about several documents of about 100,000 tokens together, and MMMU-Pro asks questions about pictures in 30 academic subjects. The results are in percent:

| Model              | GPQA Diamond | HLE  | IFBench | AA-LCR | MMMU-Pro |
| ------------------ | ------------ | ---- | ------- | ------ | -------- |
| Qwen 3.5 4B        | 77.1         | 9.9  | 52.0    | 63.0   | 65.4     |
| K2 Horizon 7B      | 75.3         | 18.2 | –       | 69.7   | –        |
| Qwen 3.5 9B        | 80.6         | 14.9 | 66.7    | 70.0   | 69.2     |
| Gemma 4 12B        | 75.3         | 15.7 | 73.5    | 63.7   | 69.7     |
| gpt-oss-20b        | 68.8         | 11.0 | 65.1    | 34.7   | –        |
| Gemma 4 26B-A4B    | 79.2         | 19.3 | 72.4    | 65.7   | 69.2     |
| Qwen 3.6 35B-A3B   | 84.1         | 22.2 | 64.4    | 71.7   | 75.0     |
| Qwen 3.8 27B       | 90.5         | 33.9 | –       | 82.0   | 76.3     |
| Gemma 4 31B        | 85.7         | 23.6 | 75.6    | 69.7   | 73.4     |
| Muse Glimmer 30B   | 83.5         | 22.0 | –       | 83.3   | 74.3     |
| Qwen 3.5 122B-A10B | 85.7         | 25.2 | 75.7    | 76.3   | 75.0     |

A dash means that Artificial Analysis shows no result. K2 Horizon 7B, gpt-oss-20b and Nanbeige4.3-33B accept text only, and Nanbeige4.3-33B has no result on these older tests.

Qwen 3.8 27B scored highest of these models on GPQA Diamond, Humanity's Last Exam and MMMU-Pro, Muse Glimmer 30B on AA-LCR, and Qwen 3.5 122B-A10B and Gemma 4 31B on IFBench. Gemma 4 31B has the highest Arena text rating of the open-weight models in this guide, 1452.2, and 1418.3 in Arena's creative writing category, against 1361.4 for Qwen 3.8 27B. Its Progress Index, 252.7, is 45.6 below that of Qwen 3.8 27B. The Arena rating measures which answers people prefer in a conversation, and the tests measure whether an answer is correct.

Each score is for the model in its original precision. A 4-bit file loses a little quality, and a 3-bit file more: see [How much quality do you lose?](/blog/gguf-quantization#quality) The reasoning effort also counts. Qwen 3.8 27B scored 20.1 on the Intelligence Index at its highest effort, 17.5 at medium effort and 10.0 with reasoning off.

## Which model should you run? {#by-vram}

The table gives a model and file for each size of graphics memory, with the memory of 32,768 tokens of context at 16 bits and the size of the vision projector. With 32 GB of system memory, a 12 GB card can also run a larger mixture-of-experts model: see [12 GB](#12-gb).

| VRAM  | Model and file                  | File    | Context | Vision projector |
| ----- | ------------------------------- | ------- | ------- | ---------------- |
| 6 GB  | Qwen 3.5 4B, Q4_K_M             | 2.7 GB  | 1.1 GB  | 0.7 GB           |
| 8 GB  | Qwen 3.5 9B, Q4_K_M             | 5.7 GB  | 1.1 GB  | 0.9 GB           |
| 12 GB | Qwen 3.5 9B, Q8_0               | 9.5 GB  | 1.1 GB  | 0.9 GB           |
| 16 GB | Qwen 3.6 35B-A3B, UD-IQ3_XXS    | 13.2 GB | 0.7 GB  | 0.9 GB           |
| 16 GB | Gemma 4 26B-A4B, QAT UD-Q4_K_XL | 14.2 GB | 0.7 GB  | 1.2 GB           |
| 24 GB | Qwen 3.8 27B, Q4_1              | 17.5 GB | 2.1 GB  | 0.9 GB           |
| 24 GB | Gemma 4 31B, QAT Q4_0           | 17.7 GB | 2.7 GB  | 1.2 GB           |
| 32 GB | Qwen 3.8 27B, UD-Q6_K           | 22.0 GB | 2.1 GB  | 0.9 GB           |
| 32 GB | Nanbeige4.3-33B, Q4_K_M         | 20.8 GB | 7.0 GB  | None, text only  |

The Qwen files are Unsloth's, Nanbeige's is bartowski's, and the Gemma QAT files are Google's (Q4_0) and Unsloth's (UD-Q4_K_XL). The Qwen files for 8, 16 and 24 GB are among the files that Hearthscale Server recommended for those sizes on 3 December 2026.

### 8 GB {#8-gb}

Qwen 3.5 9B at Q4_K_M is the file that Hearthscale Server recommended first for an 8 GB card. Its file, its projector and 32,768 tokens of context take 7.7 GB together. It scored higher on GPQA Diamond and AA-LCR than Qwen 3.5 4B and Gemma 4 12B, and it accepts pictures and video frames.

K2 Horizon 7B, from the Institute of Foundation Models, has a higher Progress Index (255.8 against 239.6) and scored higher on Humanity's Last Exam (18.2 against 14.9). It accepts text only, and every one of its 36 layers keeps the whole context, so 32,768 tokens take 4.8 GB beside its 5.6 GB Q4_K_M file, more than an 8 GB card holds. With 8,192 tokens, its context takes 1.2 GB. Choose it for short conversations in text.

A card with 6 GB holds Qwen 3.5 4B at Q4_K_M (2.7 GB) whole. It scored 77.1 on GPQA Diamond and 63.0 on AA-LCR, against 80.6 and 70.0 for the 9B model.

### 12 GB {#12-gb}

A 12 GB card holds Qwen 3.5 9B at Q8_0 (9.5 GB), with 8 bits for each weight in place of 4, or Gemma 4 12B at Q6_K (9.8 GB). Gemma 4 12B scored higher on IFBench (73.5 against 66.7), and lower on GPQA Diamond and AA-LCR.

With 32 GB of system memory or more, a 12 GB card can run Qwen 3.6 35B-A3B, which scored higher than both on every test in the table except IFBench. It is a mixture-of-experts model. Each of its layers holds 256 small networks, the experts, and a router selects 8 of them for each token, beside one shared expert that every token uses, so 3 billion of its 35 billion parameters compute each token. llama.cpp can keep the attention layers on the card and the experts of some layers in system memory, where the processor computes them. Only the selected experts are read for each token, so generation slows down less than it does for a dense model of the same size.

For example, an RTX 4070 with 64 GB of DDR5 system memory generated 76.6 tokens per second and processed prompts at 1,171 tokens per second with the 22.1 GB UD-Q4_K_M file, with the experts of 34 of its 40 layers in system memory. In Hearthscale Server, the mixture-of-experts placement is under **Advanced** on the model's **Load** tab.

### 16 GB {#16-gb}

Qwen 3.6 35B-A3B at 3 bits (UD-IQ3_XXS, 13.2 GB) is among the files that Hearthscale Server recommends for a 16 GB card. With its projector and 32,768 tokens of context, it takes 14.8 GB. A 3-bit file loses more quality than a 4-bit file. In Unsloth's UD files, Unsloth chooses the type of each layer for each model with an [importance matrix](/blog/gguf-quantization#imatrix), which reduces that loss.

Gemma 4 26B-A4B is the other choice. Google trained a version of it for 4-bit Q4_0 weights, a method called quantization-aware training (QAT), and Unsloth's UD-Q4_K_XL file of that version takes 14.2 GB. It scored higher than Qwen 3.6 35B-A3B on IFBench (72.4 against 64.4) and lower on the other tests. Arena rates it 1437.6 for text, and Qwen 3.6 35B-A3B has no Arena rating. Its file and projector take 15.4 GB, which leaves little room on a 16 GB card for the context.

A 16 GB card also holds Qwen 3.8 27B at 3 bits (UD-Q3_K_XL, 13.1 GB), with 2.1 GB for 32,768 tokens of context. It is a dense model: all 27 billion parameters compute each token, against 3 billion for Qwen 3.6 35B-A3B, so it generates text more slowly.

### 24 GB {#24-gb}

Qwen 3.8 27B at Q4_1 (17.5 GB) is the file that Hearthscale Server recommended first for a 24 GB card. With its projector and 65,536 tokens of context (4.3 GB), it takes 22.8 GB. It scored highest of the models in this guide on GPQA Diamond (90.5), Humanity's Last Exam (33.9) and MMMU-Pro (76.3), and it has an Intelligence Index of 20.1 and an Arena text rating of 1435.0.

Gemma 4 31B, in Google's QAT Q4_0 file (17.7 GB), has the highest Arena text and vision ratings of the open-weight models in this guide, 1452.2 and 1264.5. Choose it for conversation and writing. On every test of Artificial Analysis where both have a result, Qwen 3.8 27B scored higher.

Inkling 2 Mini, from Thinking Machines, has the highest Progress Index in this guide, 299.5, and its UD-Q4_K_M file takes 16.6 GB. It needs llama.cpp b12549 or later. Hearthscale Server checks for new llama.cpp releases once a day: when the llama.cpp card in **Runtime** shows a newer build, choose **Install**. See [Runtime updates](/docs/server/runtime#updates).

### 32 GB {#32-gb}

A 32 GB card holds Qwen 3.8 27B at 6 bits (UD-Q6_K, 22.0 GB) with its projector and 65,536 tokens of context, in 27.2 GB.

Nanbeige4.3-33B has the highest Intelligence Index of the models that one card holds, 20.4, and a Progress Index of 299.0. It accepts text only, and every one of its 52 layers keeps the whole context: 32,768 tokens take 7.0 GB, so its Q4_K_M file (20.8 GB) and that context take 27.8 GB.

### Experts in system memory {#experts}

A device with a large system memory can run a mixture-of-experts model that is larger than its graphics memory. On two Ryzen AI Max+ 395 devices with 128 GB of memory, Radeon 8060S graphics, Windows and the Vulkan build b11401 of llama.cpp, Qwen 3.6 35B-A3B generated 55 to 62 tokens per second and Qwen 3.5 122B-A10B (UD-IQ4_XS, 60.2 GB) 23 to 24. Qwen 3.8 27B scored higher than Qwen 3.5 122B-A10B on every test in the tables above where both have a result, with a file less than a third of the size.

On the Radeon 780M graphics of a Ryzen 7 8845HS with 64 GB of DDR5-5600, Qwen 3.6 35B-A3B (UD-Q4_K_XL) generated 23.1 tokens per second with llama.cpp's Vulkan backend, and 19.3 with 32,768 tokens of context. For devices with no graphics card, see [Run a local LLM without a GPU](/blog/local-ai-without-gpu).

## How fast are they? {#speed}

The table shows results that people published in llama.cpp's GitHub discussions and issues, in tokens per second. Prompt processing is the speed at which the model processes your message and the conversation before it, and generation the speed at which the answer appears.

| Device                                    | Model and file                  | Prompt processing | Generation |
| ----------------------------------------- | ------------------------------- | ----------------- | ---------- |
| RTX 5090, 32 GB                           | Gemma 4 12B, QAT UD-Q4_K_XL     | 2,579             | 163.7      |
| RTX 5090, 32 GB                           | Qwen 3.8 27B, UD-IQ4_XS         | 2,468             | 86.4       |
| RX 9070 XT, 16 GB                         | Gemma 4 26B-A4B, QAT UD-Q4_K_XL | 5,419             | 162.8      |
| RTX 4070, 12 GB, experts in system memory | Qwen 3.6 35B-A3B, UD-Q4_K_M     | 1,171             | 76.6       |
| Radeon 780M, Ryzen 7 8845HS               | Qwen 3.6 35B-A3B, UD-Q4_K_XL    | 488               | 23.1       |

The RTX 5090 results are from August 2026 (CUDA, build 10536), the RTX 4070 from June 2026 (CUDA, build 9568), and the RX 9070 XT from November 2026 (Vulkan, commit 44c20b1, with a prompt of 4,096 tokens; the others used 512). The Radeon 780M result is from December 2026, with the Vulkan backend of the unmodified llama.cpp v1.1.0.

On the same RTX 5090, Gemma 4 12B generated 163.7 tokens per second and Qwen 3.8 27B 86.4: for each token, the card reads all the weights that compute it, so a dense model with more than twice the parameters generates text about half as fast. In Gemma 4 26B-A4B, 3.8 billion parameters compute each token, and an RX 9070 XT generated 162.8 tokens per second with it.

The RX 9070 XT result comes from an issue about a later change to llama.cpp, after which Vulkan computes part of Gemma 4's experts on the processor. With that newer build, the same card generated 45.7 tokens per second (issue [#33263](https://github.com/ggml-org/llama.cpp/issues/33263), open on 3 December 2026).

The hardware guides list many more cards: [NVIDIA](/blog/local-ai-nvidia-gpu), [AMD](/blog/local-ai-amd-gpu) and [Intel Arc](/blog/local-ai-intel-gpu).

## Getting started {#steps}

Hearthscale Server runs GGUF models with llama.cpp, the same engine as in the results above.

::::steps
:::step

### Install Hearthscale

[Download Hearthscale](/download) for Windows or Linux and follow the first steps. Hearthscale is free, and you need no account.

:::
:::step

### Find the model

Open **Explore** in the Hearthscale Server window. The **Recommended** sort lists the models recommended for your device. To open a model from this guide, paste its repository, such as `unsloth/Qwen3.5-9B-GGUF` or `unsloth/Qwen3.8-27B-GGUF`. See [Find and download models](/docs/server/models/explore).

:::
:::step

### Choose the file

Under **Download options**, choose the file and read the mark below it. **Full GPU offload possible** means that your graphics card can hold the whole model, and **Partial GPU offload possible** that part of it runs in system memory. Choose **Download**. The vision projector downloads with the model.

:::
:::step

### Chat with the model

Choose **Marketplace** in the first tile, open **Ash** and choose **Install**. In Ash, click the model's name at the bottom right of the composer and choose the model. The thinking control beside the model's name sets how much reasoning comes before an answer: choose **Off**, **Low**, **Medium**, **High** or **Max**. See [Choose the thinking level](/docs/app/use/composer#thinking).

:::
::::

![Explore with Qwen3 0.6B selected, its Q8_0 file of 610 MB, a Download button and Full GPU offload possible.](/docs/images/server-explore.jpg)

On the model's **Load** tab, **Context length** sets how many tokens the model holds, and the tab shows how much graphics and system memory the model then takes. To open it, hover over the model in **My models** and choose the gear. See [Model settings](/docs/server/models/settings).

For coding agents such as Claude Code and Codex, which need tool calls and a longer context, see [Best local LLM for coding](/blog/local-llm-for-coding).

## Sources {#sources}

Read on 3 December 2026.

- Artificial Analysis, [leaderboard of models](https://artificialanalysis.ai/leaderboards/models), [methodology](https://artificialanalysis.ai/methodology/intelligence-benchmarking), [Progress Index](https://artificialanalysis.ai/evaluations/artificial-analysis-progress-index), and the pages of [Qwen 3.8 27B](https://artificialanalysis.ai/models/qwen3-8-27b), [K2 Horizon 7B](https://artificialanalysis.ai/models/k2-horizon-7b), [Gemma 4 12B](https://artificialanalysis.ai/models/gemma-4-12b), [Gemma 4 26B-A4B](https://artificialanalysis.ai/models/gemma-4-26b-a4b), [Gemma 4 31B](https://artificialanalysis.ai/models/gemma-4-31b), [Nanbeige4.3-33B](https://artificialanalysis.ai/models/nanbeige4-3-33b), [Inkling 2 Mini](https://artificialanalysis.ai/models/inkling-2-mini), [Muse Glimmer](https://artificialanalysis.ai/models/muse-glimmer) and [gpt-oss-20b](https://artificialanalysis.ai/models/gpt-oss-20b), and of the Qwen 3.5 and 3.6 models: Intelligence Index v5.0.2, Progress Index v1 and the older tests, with reasoning on at the highest effort listed.
- Arena (LMArena), the [leaderboard](https://arena.ai/leaderboard) through its public [leaderboard dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset): text with style control, published 22 November 2026, and vision with style control, published 25 November 2026.
- The model cards and configurations on Hugging Face of [Qwen 3.5 4B](https://huggingface.co/Qwen/Qwen3.5-4B), [Qwen 3.5 9B](https://huggingface.co/Qwen/Qwen3.5-9B), [Qwen 3.6 35B-A3B](https://huggingface.co/Qwen/Qwen3.6-35B-A3B), [Qwen 3.8 27B](https://huggingface.co/Qwen/Qwen3.8-27B), [Qwen 3.5 122B-A10B](https://huggingface.co/Qwen/Qwen3.5-122B-A10B), [Gemma 4 12B](https://huggingface.co/google/gemma-4-12B-it), [Gemma 4 26B-A4B](https://huggingface.co/google/gemma-4-26B-A4B-it), [Gemma 4 31B](https://huggingface.co/google/gemma-4-31B-it), [K2 Horizon 7B](https://huggingface.co/IFM/K2-Horizon-7B), [Nanbeige4.3-33B](https://huggingface.co/Nanbeige/Nanbeige4.3-33B) and [Inkling 2 Mini](https://huggingface.co/thinkingmachines/Inkling-2-Mini), for the parameters, the inputs and the layers and heads of the context memory.
- The file sizes, read through the Hugging Face API: [unsloth/Qwen3.5-4B-GGUF](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF), [unsloth/Qwen3.5-9B-GGUF](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF), [unsloth/Qwen3.6-35B-A3B-GGUF](https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF), [unsloth/Qwen3.8-27B-GGUF](https://huggingface.co/unsloth/Qwen3.8-27B-GGUF), [unsloth/Qwen3.5-122B-A10B-GGUF](https://huggingface.co/unsloth/Qwen3.5-122B-A10B-GGUF), [unsloth/gemma-4-12b-it-GGUF](https://huggingface.co/unsloth/gemma-4-12b-it-GGUF), [unsloth/gemma-4-26B-A4B-it-qat-GGUF](https://huggingface.co/unsloth/gemma-4-26B-A4B-it-qat-GGUF), [unsloth/gemma-4-26B-A4B-it-GGUF](https://huggingface.co/unsloth/gemma-4-26B-A4B-it-GGUF), [google/gemma-4-31B-it-qat-q4_0-gguf](https://huggingface.co/google/gemma-4-31B-it-qat-q4_0-gguf), [IFM/K2-Horizon-7B-GGUF](https://huggingface.co/IFM/K2-Horizon-7B-GGUF), [bartowski/Nanbeige_Nanbeige4.3-33B-GGUF](https://huggingface.co/bartowski/Nanbeige_Nanbeige4.3-33B-GGUF) and [unsloth/Inkling-2-Mini-GGUF](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF).
- llama.cpp on GitHub: the results of the [RTX 5090](https://github.com/ggml-org/llama.cpp/issues/27444#issuecomment-5359752625), the [RX 9070 XT](https://github.com/ggml-org/llama.cpp/issues/33263#issuecomment-7263052511), the [RTX 4070](https://github.com/ggml-org/llama.cpp/discussions/21112#discussioncomment-17273952), the [Radeon 780M](https://github.com/ggml-org/llama.cpp/discussions/33416) and the [Ryzen AI Max+ 395](https://github.com/ggml-org/llama.cpp/discussions/31839); the [Gemma 4 code](https://github.com/ggml-org/llama.cpp/blob/master/src/models/gemma4.cpp) for its KV cache; and the [Inkling 2 support](https://github.com/ggml-org/llama.cpp/pull/32217) and [its fix](https://github.com/ggml-org/llama.cpp/pull/32429), first in release [b12549](https://github.com/ggml-org/llama.cpp/releases/tag/b12549).
- The recommendations of Hearthscale Server for 6 to 32 GB of graphics memory, as [What can I run?](/what-can-i-run) shows them.

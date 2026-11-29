---
title: 'GGUF quantization explained: Q4_K_M, Q5_K_M or Q8_0'
description: 'What GGUF is, what Q4_K_M, Q5_K_M, Q8_0, IQ4_XS and imatrix mean, how much quality and memory each quantization costs, and which file to download.'
date: 2026-11-27
guides: run-ai-locally, local-ai-nvidia-gpu, local-ai-without-gpu
---

A GGUF file holds a language model in the format that llama.cpp reads. llama.cpp is the inference engine behind many local AI apps, including Hearthscale. The name of a GGUF file also says how the model's weights are stored. In `Qwen3.5-9B-Q4_K_M.gguf`, `Q4_K_M` is the quantization: the number of bits kept for each weight and the way they are packed. The quantization determines how much memory and disk space the model takes, how fast it generates text, and how much quality is lost compared with the original model.

This post explains the naming scheme, compares the quality and size of the common quantizations using published measurements, and shows which file to download for a given amount of graphics memory. The [sources](#sources) for every number are listed at the end.

## TL;DR {#tldr}

- Start with Q4_K_M. It takes less than a third of the space of the original 16-bit model, and on Llama 3.1 8B it averaged 69.15 over five benchmarks, against 69.47 for the 16-bit model. The full results are in [How much quality do you lose?](#quality)
- If your graphics card can hold a larger file, Q5_K_M and Q6_K come closer to the original and need about a sixth and a third more memory than Q4_K_M.
- Q8_0 differs very little from the original, but it is about 1.7 times the size of Q4_K_M and slower. On the device in llama.cpp's own benchmark table, Llama 3.1 8B generated 51 tokens per second at Q8_0 and 72 at Q4_K_M.
- Below 4 bits, the loss grows quickly. On a math benchmark, Q4_K_M lost 0.2 points against the 16-bit model and Q3_K_S lost 9.3. If you need a 3-bit file, use Q3_K_M or Q3_K_L made with an [importance matrix](#imatrix).

## What is GGUF? {#what-is-gguf}

GGUF is the file format used by llama.cpp and by GGML, the library that llama.cpp is built on. A single file contains everything needed to load a model: the weights, plus metadata such as the architecture, the tokenizer and the chat template. Programs map the file directly into memory, so it loads quickly. GGUF replaced the older GGML, GGMF and GGJT formats.

Most models are first published in another format, usually as safetensors files with 16-bit weights, which is what libraries such as Transformers and vLLM load. llama.cpp's `convert_hf_to_gguf.py` script converts these into a 16-bit GGUF file, and `llama-quantize` produces each quantized version from that file. You rarely need to do this yourself. Model makers and other publishers on Hugging Face upload a GGUF file for each quantization, such as `Qwen3.5-9B-Q4_K_M.gguf`.

File names follow a convention of model name, size, version and encoding. Large models are split into shards named `00001-of-00003` and so on, and you need to download all of them. A file whose name starts with `mmproj` is a vision projector, the part of a vision model that reads pictures. llama.cpp's guide recommends keeping projectors at 16 or 8 bits, because they are small and their quality affects every answer about a picture.

## What is quantization? {#what-is-quantization}

A model's weights are numbers, and the original model stores each one in 16 bits. Quantization stores them in fewer bits. The weights are divided into blocks, and each block stores one shared scale factor and a small integer for each weight. Q8_0, for example, uses blocks of 32 weights at 8 bits each with a 16-bit scale, which comes to 8.5 bits per weight.

Fewer bits make the file smaller and reduce the memory the model needs. Llama 3.1 8B takes 14.96 GiB at 16 bits, 7.95 GiB at Q8_0 and 4.58 GiB at Q4_K_M.

Fewer bits also make generation faster, down to about 4 bits. To generate each token, the device reads all of the weights from memory, so the time per token falls as the file gets smaller. Below 4 bits the files are smaller still, but on the device in llama.cpp's table, generation did not get any faster.

Rounding each weight to fewer bits moves the model's answers slightly away from those of the original. The difference is small at 5 to 8 bits and grows below 4 bits.

Prompt processing speed changes less with the bit width. On the same device, Llama 3.1 8B processed prompts at 822 tokens per second at Q4_K_M and at 865 at Q8_0.

## What does Q4_K_M mean? {#names}

The name of a quantization type is made of several parts:

- **Q followed by a number** gives the approximate number of bits for most weights. Q4 is about 4 bits, and Q8 about 8.
- **K** marks a k-quant, a family of types that llama.cpp added in June 2023. K-quants group their blocks into super-blocks of 256 weights and store the scales of the blocks in fewer bits.
- **S, M and L** stand for small, medium and large mixes. A model contains many kinds of tensors, and some matter more than others. When k-quants were introduced, Q4_K_S used 4-bit blocks for every tensor, while Q4_K_M kept half of two kinds of tensors, `attention.wv` and `feed_forward.w2`, at 6 bits. An M file is therefore slightly larger than an S file and slightly closer to the original.
- **0 and 1** at the end mark the first formats. A Q4_0 block stores a scale, and a Q4_1 block stores a scale and a minimum. Hugging Face lists them as legacy formats.
- **IQ** marks an i-quant, a family added in 2024 for 1 to 4.5 bits per weight. I-quants are rounded with the help of an [importance matrix](#imatrix). IQ4_XS is smaller than Q4_K_M.
- **F16 and BF16** are 16-bit formats and are not quantized.
- **UD and XL** mark Unsloth's dynamic quantizations, such as `UD-Q4_K_XL`, in which Unsloth chooses the type of each layer for each model, using an importance matrix of its own.
- **QAT** means quantization-aware training: the model maker trains the model for its quantized form, as Google did for the Q4_0 files of Gemma 4.
- **MXFP4** is a 4-bit floating-point format. OpenAI post-trained gpt-oss with its mixture-of-experts weights in MXFP4, and the GGUF files of gpt-oss keep that format.

The table lists the common types for Llama 3.1 8B, from llama.cpp's own documentation. Bits per weight are counted over the whole file, so Q4_K_M comes to 4.89. The perplexity column is llama.cpp's figure for Llama 3 8B, the previous version of the model, and lower values are closer to the original. llama.cpp publishes no perplexity figures for the i-quants. Generation speed, in tokens per second, comes from the same table and was measured on a device that the documentation does not name.

| Type   | Bits per weight | File size, GiB | Perplexity added | Generation, tokens/s |
| ------ | --------------- | -------------- | ---------------- | -------------------- |
| F16    | 16.00           | 14.96          | Reference        | 29                   |
| Q8_0   | 8.50            | 7.95           | +0.0026          | 51                   |
| Q6_K   | 6.56            | 6.14           | +0.0217          | 59                   |
| Q5_K_M | 5.70            | 5.33           | +0.0569          | 67                   |
| Q5_K_S | 5.57            | 5.21           | +0.1049          | 70                   |
| Q4_K_M | 4.89            | 4.58           | +0.1754          | 72                   |
| Q4_K_S | 4.67            | 4.36           | +0.2689          | 77                   |
| IQ4_XS | 4.46            | 4.17           | Not given        | 78                   |
| Q3_K_L | 4.30            | 4.02           | +0.5562          | 69                   |
| Q3_K_M | 4.00            | 3.74           | +0.6569          | 72                   |
| IQ3_M  | 3.76            | 3.52           | Not given        | 70                   |
| Q3_K_S | 3.64            | 3.41           | +1.6321          | 70                   |
| Q2_K   | 3.16            | 2.95           | +3.5199          | 80                   |
| IQ2_M  | 2.93            | 2.74           | Not given        | 74                   |
| IQ1_S  | 2.00            | 1.87           | Not given        | 80                   |

From Q8_0 down to Q4_K_S, each step makes the file smaller and generation faster. Below Q4_K_S, perplexity rises faster than the file shrinks, and generation speed stops improving.

## How much quality do you lose? {#quality}

Perplexity measures how well a model predicts a known text, and lower is better. It is quick to measure but does not capture everything: two files with the same perplexity can perform differently on a real task. A study published in January 2026 evaluated Llama 3.1 8B Instruct in each common quantization with llama.cpp, on math (GSM8K), knowledge (MMLU), instruction following (IFEval) and two other benchmarks.

| Type   | Share of the 16-bit size | Math (GSM8K) | Knowledge (MMLU) | Instructions (IFEval) | Average of five | Perplexity |
| ------ | ------------------------ | ------------ | ---------------- | --------------------- | --------------- | ---------- |
| F16    | 100%                     | 77.63        | 63.50            | 78.93                 | 69.47           | 7.32       |
| Q8_0   | 53%                      | 77.48        | 63.43            | 78.79                 | 69.41           | 7.33       |
| Q6_K   | 41%                      | 78.17        | 63.17            | 77.63                 | 69.23           | 7.35       |
| Q5_K_M | 36%                      | 78.54        | 62.80            | 78.67                 | 69.36           | 7.40       |
| Q5_0   | 35%                      | 79.08        | 63.18            | 80.14                 | 69.92           | 7.43       |
| Q4_K_M | 31%                      | 77.41        | 62.43            | 79.06                 | 69.15           | 7.56       |
| Q4_K_S | 29%                      | 77.33        | 62.06            | 80.26                 | 69.17           | 7.62       |
| Q4_0   | 29%                      | 75.66        | 62.20            | 77.46                 | 67.98           | 7.74       |
| Q3_K_L | 27%                      | 74.07        | 62.31            | 79.14                 | 68.78           | 7.81       |
| Q3_K_M | 25%                      | 73.16        | 62.01            | 77.19                 | 68.07           | 7.96       |
| Q3_K_S | 23%                      | 68.31        | 59.31            | 73.89                 | 65.49           | 8.96       |

Between 4 and 8 bits, the scores stay close to those of the 16-bit model. Some quantized files scored slightly higher than the original, and the study's author notes that gains this small can be noise in the tests.

The math benchmark drops first. At Q3_K_S, the math score fell by 9.3 points and the knowledge score by 4.2.

The type within a bit width also makes a difference. Q3_K_M and Q3_K_L lost much less than Q3_K_S, and Q4_0, the old format, averaged 1.2 points below Q4_K_S at the same size.

These results are for one model with 8 billion parameters. Other models may lose more or less at the same quantization.

## What is an imatrix? {#imatrix}

An importance matrix records which weights matter most while a model processes a sample of text. `llama-imatrix` creates it, and `llama-quantize --imatrix` uses it to round the important weights more precisely. The result is an ordinary GGUF file of the same type and size, and it runs in every program that supports GGUF. Some repositories also contain the importance matrix itself, in a file with `imatrix` in its name, but you don't need that file to run the model.

When the importance matrix was added for all k-quants in llama.cpp, the author of the change measured Mistral 7B with and without it. The table shows how much perplexity increased over the 16-bit model.

| Type   | Without an importance matrix | With an importance matrix |
| ------ | ---------------------------- | ------------------------- |
| Q2_K   | 18.72%                       | 12.90%                    |
| Q3_K_S | 6.62%                        | 5.44%                     |
| Q3_K_M | 3.46%                        | 2.75%                     |
| Q4_K_S | 1.48%                        | 0.89%                     |
| Q4_K_M | 1.08%                        | 0.75%                     |
| Q5_K_S | 0.59%                        | 0.32%                     |
| Q5_K_M | 0.53%                        | 0.30%                     |
| Q6_K   | 0.18%                        | 0.15%                     |

The importance matrix helps most at the lowest bit widths. For files at 3 bits or below, choose one made with an importance matrix. The model card usually says whether one was used.

## Q4_K_M vs IQ4_XS vs UD-Q4_K_XL {#4-bit}

Most models are available in several 4-bit variants. The table shows the file sizes for two current models, from their repositories on Hugging Face.

| File          | Qwen3.5 9B | Gemma 4 12B |
| ------------- | ---------- | ----------- |
| Q3_K_M        | 4.67 GB    | 5.69 GB     |
| IQ4_XS        | 5.17 GB    | 6.38 GB     |
| Q4_K_M        | 5.68 GB    | 7.12 GB     |
| UD-Q4_K_XL    | 5.97 GB    | 7.37 GB     |
| QAT Q4_0      | None       | 6.98 GB     |
| Q5_K_M        | 6.58 GB    | 8.41 GB     |
| Q6_K          | 7.46 GB    | 9.79 GB     |
| Q8_0          | 9.53 GB    | 12.67 GB    |
| BF16, 16 bits | 17.92 GB   | 23.83 GB    |

IQ4_XS is about 10 percent smaller than Q4_K_M, which helps when your graphics card can hold IQ4_XS completely but not Q4_K_M. Unsloth's UD-Q4_K_XL is 3 to 5 percent larger than Q4_K_M. QAT Q4_0 is published by Google, the maker of Gemma 4, which trained the model for this format and publishes the GGUF version of Gemma 4 in this form.

Vision models also need their projector file, which is 0.92 GB at 16 bits for Qwen3.5 9B and 0.18 GB for Gemma 4 12B.

## Which quantization should you use? {#choose}

A model runs fastest when the whole file fits in graphics memory with room left for the context, which holds the conversation and any files you add. Hearthscale's recommendations reserve 15 percent of the file size for the context, with a minimum of 1.5 GB, and Hearthscale Server leaves 512 MB of graphics memory for other programs. With that rule, and counting only the model file:

- **8 GB of graphics memory:** Qwen3.5 9B at Q4_K_M, which needs 7.2 GB with the context. Its Q5_K_M file needs 8.1 GB and does not fit completely. Gemma 4 12B needs a 3-bit file.
- **12 GB:** Qwen3.5 9B at Q8_0 (11.0 GB with the context) or Gemma 4 12B at Q6_K (11.3 GB).
- **16 GB:** Gemma 4 12B at Q8_0 (14.6 GB with the context).

A vision model's projector adds its own size to these figures.

Choose the model first, then the largest quantization between Q4_K_M and Q8_0 that fits completely on your graphics card with room for the context. If no 4-bit file of the model fits, choose a smaller model or let part of the model run in system memory, which is slower. The guides for [NVIDIA](/blog/local-ai-nvidia-gpu#memory), [AMD](/blog/local-ai-amd-gpu#memory) and [Intel Arc](/blog/local-ai-intel-gpu) cards list the models that fit each memory size.

Without a graphics card, the processor generates text faster from a smaller file, and Q4_K_M is a good starting point. See [Run a local LLM without a GPU](/blog/local-ai-without-gpu).

A mixture-of-experts model, such as one named 35B-A3B, needs memory for all of its weights, but only some of them are used for each token. It generates much faster than a dense model of the same size, even when part of it is in system memory.

[What AI models can your device run?](/what-can-i-run) lists the recommended models and their sizes for your graphics card and system memory.

## Quantizing the KV cache {#kv-cache}

While a model runs, it keeps the context in its KV cache, which is stored in memory next to the weights. A long context can take several gigabytes. llama.cpp stores the cache at 16 bits unless you choose another type, and the `q8_0` type uses 8.5 bits, about half the memory. In tests by a llama.cpp developer, an 8-bit cache affected perplexity less than a 5-bit or 4-bit cache.

In Hearthscale Server, the cache types are in **Memory and cache options** on a model's **Load** tab. A quantized V cache requires flash attention. See [Model settings](/docs/server/models/settings#load). The memory needed for a long context varies by model, and [the context of a coding agent](/blog/local-llm-for-coding#context) compares eight models.

## Downloading a quantization in Hearthscale {#hearthscale}

In Hearthscale Server, open **Explore**. **Recommended** lists the models recommended for this device, with the files for each. Choose a model, then a file under **Download options**. The mark below the file shows whether your graphics card can hold the whole model (**Full GPU offload possible**) or only part of it (**Partial GPU offload possible**), or whether the file is likely too large for the device. Hover over the mark to see the sizes used in the estimate.

:::figure{caption="A model in Explore. The mark below the file shows that the graphics card can hold the whole model."}
![Explore with Qwen3 0.6B selected, its Q8_0 file of 610 MB, a Download button and Full GPU offload possible.](/docs/images/server-explore.jpg)
:::

If the model's own repository has no GGUF files, choose a converted version under **Download source**. **Model tree** lists the quantizations, finetunes, adapters and merges of the model. See [Find and download models](/docs/server/models/explore).

You can also install a specific quantization from a terminal:

```sh
hearthd models install Qwen/Qwen3-8B-GGUF --file Q4_K_M
```

To add a GGUF file you already have, run `hearthd models import model.gguf`, which copies it into the library. See [Models](/docs/cli/use/models) in the command-line documentation.

[Download Hearthscale](/download) for Windows or Linux to compare quantizations on your own device. Hearthscale is free and does not require an account.

## Sources {#sources}

Accessed on 27 November 2026. The sizes that include the context are calculated with the rule above and are not measurements.

- llama.cpp, [`llama-quantize`](https://github.com/ggml-org/llama.cpp/blob/master/tools/quantize/README.md): the bits per weight, file sizes and speeds of Llama 3.1 8B, and the advice on projectors; [`quantize.cpp`](https://github.com/ggml-org/llama.cpp/blob/master/tools/quantize/quantize.cpp): the perplexity added on Llama 3 8B.
- llama.cpp, [k-quants](https://github.com/ggml-org/llama.cpp/pull/1684) (June 2023) for the mixes, [SOTA 2-bit quants](https://github.com/ggml-org/llama.cpp/pull/4773) (January 2024), [the importance matrix for all k-quants](https://github.com/ggml-org/llama.cpp/pull/4930) (January 2024) for the Mistral 7B table, [`llama-imatrix`](https://github.com/ggml-org/llama.cpp/blob/master/tools/imatrix/README.md), the [cache types of `llama-server`](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) and the [tests of a quantized KV cache](https://github.com/ggml-org/llama.cpp/pull/7412) (May 2024).
- GGML, [the GGUF specification](https://github.com/ggml-org/ggml/blob/master/docs/gguf.md), and Hugging Face, [GGUF](https://huggingface.co/docs/hub/gguf), with the layout of each quantization type.
- Uygar Kurt, [Which Quantization Should I Use? A Unified Evaluation of llama.cpp Quantization on Llama-3.1-8B-Instruct](https://arxiv.org/abs/2601.14277), arXiv, January 2026: the benchmark scores.
- File sizes, read through the Hugging Face API: Unsloth, [Qwen3.5-9B-GGUF](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF) and [gemma-4-12b-it-GGUF](https://huggingface.co/unsloth/gemma-4-12b-it-GGUF); Google, [gemma-4-12B-it-qat-q4_0-gguf](https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf).
- Unsloth, [Dynamic GGUFs](https://unsloth.ai/docs/basics/dynamic-3.0-ggufs), and OpenAI, the [gpt-oss-20b](https://huggingface.co/openai/gpt-oss-20b) model card.

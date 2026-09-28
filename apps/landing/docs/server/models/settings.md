---
title: Model settings
description: Change how a model loads and answers, then try it.
---

Hover over a model in **My models** and choose the gear. The tabs depend on the model's task:

| Tab            | What it sets                                                                             |
| -------------- | ---------------------------------------------------------------------------------------- |
| **Load**       | Context length, memory and hardware, for language models.                                |
| **Generation** | How answers are sampled and how long they are, or an image's size and steps.             |
| **Prompt**     | The system prompt, reasoning and chat template, or an image's negative prompt.           |
| **Audio**      | Language, speaker and speed, for speech and transcription models.                        |
| **Music**      | Maximum duration, diffusion steps, guidance, seed and graphics memory, for music models. |
| **Try model**  | A quick test on this computer.                                                           |
| **Info**       | The model's files, format, size and runtime.                                             |

:::figure{caption="The Load tab. An empty field uses the model's or the runtime's default."}
![The settings of Qwen3 0.6B on the Load tab: fit memory, context length, context overflow, GPU layers and more, with Reset defaults, Cancel and Save.](/docs/images/server-settings.jpg)
:::

Choose **Save** to keep a change, and **Reset defaults** to remove your changes. Load settings apply the next time the model loads: unload it and load it again.

## Load a language model {#load}

| Setting                      | What it does                                                     |
| ---------------------------- | ---------------------------------------------------------------- |
| **Automatically fit memory** | Lets the runtime fit the model to your hardware.                 |
| **Context length**           | How many tokens the model holds at once. More needs more memory. |
| **Context overflow**         | Stop at the limit, or drop tokens from the middle and continue.  |
| **GPU layers**               | How much of the model runs on the graphics card.                 |
| **Concurrent requests**      | How many requests the model answers at the same time.            |

If a model runs out of memory while it loads, lower **Context length** or **GPU layers**, or choose a smaller file.

:::accordion{title="Memory and cache options"}
The KV cache settings, context checkpoints and memory mode trade memory for speed. A quantized V cache needs flash attention. To turn off the unified KV cache, also set **Concurrent requests**.
:::

:::accordion{title="Advanced"}
Multi-GPU placement, mixture-of-experts placement, RoPE and vision-projector settings. Keep their defaults unless a model needs them. A setting the runtime build does not support stops the load and says why.
:::

## Speculative decoding {#speculative}

A small draft model can make a large one answer faster. Download draft weights from Explore (**Draft weights**), then choose them in the main model's speculative decoding mode. The draft must share the main model's vocabulary. A pair the runtime does not accept fails to load.

## Answers and prompts {#generation}

**Generation** sets temperature, answer length, seed, stop sequences and sampling. A value that an app sends with its request wins over the saved one.

- **Structured output** limits answers to a JSON object or a JSON schema. **Grammar** limits them to a runtime grammar. Use one of the two.
- **Token probabilities** adds probabilities to the API's answers.
- **Prompt** holds the system prompt, **Enable thinking** for models that reason, and a chat template.

For image models, **Generation** sets size, steps, guidance, seed, sampler and scheduler. **Prompt** holds the negative prompt.

## Audio {#audio}

Transcription models take a language, or detect it when the field is empty, and can translate into English. English-only Whisper files, named `.en`, take neither. Speech models take a speaker number and a speed.

## Try a model {#try}

**Try model** runs a short test with the saved settings: a chat reply, an image, speech, a transcription of a WAV file or a short piece of music. A vision model also takes a picture. Save your changes before you try them.

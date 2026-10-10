---
title: Model settings
description: Change how a model loads and answers, then try it.
---

Hover over a model in **My models** and choose the gear. The tabs depend on the model's task:

| Tab            | What it sets                                                                      |
| -------------- | --------------------------------------------------------------------------------- |
| **Load**       | Context length, memory and hardware, for language models.                         |
| **Generation** | How answers are sampled and how long they are, or an image's size and steps.      |
| **Prompt**     | The system prompt, reasoning and chat template, or an image's negative prompt.    |
| **Audio**      | Language, speaker and speed, for speech and transcription models.                 |
| **Music**      | Maximum duration, diffusion steps, guidance, seed and memory mode, for music.     |
| **Try model**  | A quick test on this computer.                                                    |
| **Info**       | The model's files, format, size, runtime and build, and its context while loaded. |

:::figure{caption="The Load tab. An empty field uses the model's or the runtime's default."}
![The settings of Qwen3 4B on the Load tab, at the cache, weight memory and speculative decoding settings, with the plan words at the foot and Reset defaults, Cancel and Save.](/docs/images/server-settings.jpg)
:::

Choose **Save** to keep a change, and **Reset defaults** to remove your changes. Load settings apply the next time the model loads: unload it and load it again.

A setting that the runtime build in use does not support is greyed out, with the reason beside it.

## Load a language model {#load}

| Setting                      | What it does                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Automatically fit memory** | Lets the runtime fit the model to your hardware.                                                                           |
| **Context length**           | How many tokens the model holds at once. Empty takes the longest that fits the graphics card, up to the model's own limit. |
| **Context overflow**         | Stop at the limit, or drop tokens from the middle and continue.                                                            |
| **GPU layers**               | How much of the model runs on the graphics card. Empty lets the runtime place the layers.                                  |
| **Concurrent requests**      | How many requests the model answers at the same time.                                                                      |

Below the settings, the tab says what the model would take with the values you are editing, at the memory free at the moment: for example "Takes 4.5 GB: 4.3 GB of graphics memory and 0.2 GB of system memory, at 32,256 tokens of context." When the memory free, or the limits in Model defaults, do not hold the context you set, the words name the shorter context the Server would load it with. When the model cannot load at all, they say why and what to do. See [Loaded models and memory](/docs/server/models/memory#plan).

A longer context needs more memory, and so do more concurrent requests that each keep their own cache.

:::accordion{title="Memory and cache options"}
The KV cache settings, context checkpoints and **Weight memory** trade memory for speed. A quantized V cache needs flash attention. To turn off the unified KV cache, also set **Concurrent requests**.
:::

:::accordion{title="Advanced"}
Multi-GPU placement, mixture-of-experts placement, batch threads, RoPE and vision-projector settings. Keep their defaults unless a model needs them.
:::

## Speculative decoding {#speculative}

A small draft model can make a large one answer faster. Download draft weights from Explore (**Draft weights**), then choose them in the main model's speculative decoding mode. For **Draft model**, choose a smaller chat model you have downloaded. The draft must share the main model's vocabulary. A pair the runtime does not accept fails to load.

## Answers and prompts {#generation}

**Generation** sets temperature, answer length, seed, stop sequences and sampling. A value that an app sends with its request wins over the saved one.

- **Structured output** limits answers to a JSON object or a JSON schema. **Grammar** limits them to a runtime grammar. Use one of the two.
- **Token probabilities** adds probabilities to the API's answers, and **Logit bias** makes chosen tokens more or less likely.
- **Prompt** holds the system prompt, **Enable thinking** and a reasoning budget for models that reason, and a chat template with its variables.

For image models, **Generation** sets size, steps, guidance, seed, sampler and scheduler, and how the runtime saves graphics memory. **Prompt** holds the negative prompt.

## Audio {#audio}

Transcription models take a language, or detect it when the field is empty, and can translate into English. English-only Whisper files, named `.en`, take neither. Speech models take a speaker number and a speed.

## Music {#music}

**Music** sets the longest clip a request may ask for, the diffusion steps, guidance and seed, and a memory mode. **Low GPU memory** streams the heaviest part of the model to the graphics card as it runs, and **CPU offloading** moves whole parts between system memory and the graphics card; both need the whole model in system memory. **Keep on GPU** needs room for every part on the graphics card at once. Left at its default, the Server picks the mode that fits the graphics memory the job gets: **Keep on GPU** where every part fits, **CPU offloading** where the largest part fits, and **Low GPU memory** otherwise. A job that runs [one at a time](/docs/server/models/memory#media) uses **Low GPU memory**.

## Try a model {#try}

**Try model** runs a short test with the saved settings: a chat reply, an embedding, a document ranking, an image, speech, a transcription of a WAV file or a short piece of music. A vision model also takes a picture. Save your changes before you try them.

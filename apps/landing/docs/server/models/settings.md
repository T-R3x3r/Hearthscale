---
title: Model settings
description: Configure a model's loading, generation and task settings, then try it.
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
![The settings of Qwen3 4B on the Load tab, at the cache, weight memory and speculative decoding settings, with the memory estimate at the bottom and Reset defaults, Cancel and Save.](/docs/images/server-settings.jpg)
:::

Choose **Save** to keep a change, and **Reset defaults** to remove your changes. Load settings apply the next time the model loads: unload it and load it again.

A setting that the runtime build in use does not support is greyed out, with the reason beside it.

## Load settings for language models {#load}

| Setting                      | What it does                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Automatically fit memory** | Lets the runtime fit the model to your hardware.                                                                                      |
| **Context length**           | How many tokens the model holds at once. Leave empty to use the longest context that fits the graphics card, up to the model's limit. |
| **Context overflow**         | Stop at the limit, or drop tokens from the middle and continue.                                                                       |
| **GPU layers**               | How much of the model runs on the graphics card. Empty lets the runtime place the layers.                                             |
| **Concurrent requests**      | How many requests the model answers at the same time.                                                                                 |

Below the settings, the tab estimates memory usage for the values you're editing, based on the memory currently available. For example: "Takes 4.5 GB: 4.3 GB of graphics memory and 0.2 GB of system memory, at 32,256 tokens of context." If the free memory, or the limits in Model defaults, do not allow the context you set, the text names the shorter context the Server would use. If the model cannot load at all, the text says why and what to do. See [Loaded models and memory](/docs/server/models/memory#plan).

A longer context needs more memory, and so do more concurrent requests that each keep their own cache.

:::accordion{title="Memory and cache options"}
The KV cache settings, context checkpoints and **Weight memory** trade memory for speed. A quantized V cache needs flash attention. To turn off the unified KV cache, also set **Concurrent requests**.
:::

:::accordion{title="Advanced"}
Multi-GPU placement, mixture-of-experts placement, batch threads, RoPE and vision-projector settings. Keep their defaults unless a model needs them.
:::

## Speculative decoding {#speculative}

A small draft model can make a large one answer faster. On the main model's **Load** tab, under **Speculative decoding**, choose a **Mode**:

- **Draft model**: choose a smaller chat model you have downloaded. The draft must share the main model's vocabulary.
- A mode for draft weights, such as **EAGLE 3** or **DFlash**: download the weights in Explore under **Draft weights**, then choose them in the **Draft weights** menu.

The models fail to load if the runtime doesn't support the pairing.

## LoRA adapters {#lora}

A LoRA adapter changes how a model answers or draws without a second copy of its weights. Import a language model's adapter GGUF as you would a model, or download an adapter from Explore under **LoRA adapters**.

For a language model, open its **Load** tab. Under **LoRA adapters**, each downloaded adapter made for the model's architecture has a weight field. Enter a weight from -2 to 2 to load the model with that adapter. At 1 the adapter applies as it learned, at 0 not at all, and below 0 against it. Leave the field empty to load without it. You can load a model with several adapters. A changed weight applies the next time the model loads. You can't delete an adapter while a model's settings use it.

An image model gets its adapters from each job, not from its settings. See [LoRA adapters in an image job](/docs/server/api/media#loras).

## Generation and prompt settings {#generation}

**Generation** sets temperature, answer length, seed, stop sequences and sampling. A value that an app sends with its request overrides the saved one.

- **Structured output** limits answers to a JSON object or a JSON schema. **Grammar** limits them to a runtime grammar. Use one of the two.
- **Token probabilities** adds token probabilities to API responses, and **Logit bias** makes chosen tokens more or less likely.
- **Prompt** contains the system prompt, **Enable thinking** and a reasoning budget for models that reason, and a chat template with its variables.

For image and video models, **Generation** sets size, steps, guidance, seed, sampler and scheduler, and how the runtime saves graphics memory. A video model also sets its frames and frames per second. **Prompt** contains the negative prompt. An image model starts from the size, steps and guidance of its model family, such as 512 by 512, 20 steps and guidance 7.5 for Stable Diffusion 1.5. Where a family's fast and full models have the same files, it starts from 20 steps and guidance 1, which both draw with. Apps see your saved values as the defaults of the model's jobs. **Model arguments** sets options the runtime reads for some model families, such as `qwen_image_zero_cond_t`, as a JSON object of the keys the selected runtime lists. Qwen-Image-Edit 2511 edits well only with `qwen_image_zero_cond_t` set to `true`: the runtime sets it itself where the file carries the 2511 timestep marker, as unsloth's GGUF files do. Set it here for a 2511 file without the marker, which the Server cannot tell apart from earlier releases.

## Audio settings {#audio}

For a transcription model, set a language, or leave the field empty to detect it. A whisper.cpp model, and a transcribe.cpp model that supports translation, can also translate into English. English-only Whisper files, named `.en`, support neither setting, and a NeMo-Speech.cpp model does not translate. For a speech model, set a speaker number and a speed.

A NeMo-Speech.cpp or transcribe.cpp transcription model also has these settings. For a model on this computer, they also appear under **Models** on the [app's page](/docs/app/use/apps#speech-models):

- **Hardware**: **Automatic** uses the graphics card. If the model fails there, while loading or during a recording, it moves to the processor and transcribes the recording again. **Processor** and a named graphics card report the error instead.
- **Unload the model**: how long the model stays loaded while idle. This replaces **Unload idle models after** for this model.

## Music settings {#music}

**Music** sets the maximum clip duration a request can ask for, the diffusion steps, guidance and seed, and a **Memory mode**:

- **Low GPU memory** streams the heaviest part of the model to the graphics card as it runs.
- **CPU offloading** moves whole parts between system memory and the graphics card.
- **Keep on GPU** needs room for every part on the graphics card at once.

**Low GPU memory** and **CPU offloading** both need the whole model in system memory. If you leave the mode at its default, the Server picks the mode that fits the graphics memory the job gets: **Keep on GPU** if every part fits, **CPU offloading** if the largest part fits, and **Low GPU memory** otherwise. At the default, a job that runs [one at a time](/docs/server/models/memory#media) uses **Low GPU memory**.

For an audio.cpp music model, **Memory mode** is greyed out, because its runtime places the model itself. So is a setting that the model does not take.

## Try a model {#try}

**Try model** runs a short test using your saved settings: a chat reply, an embedding, a document ranking, an image, a video, speech, a transcription of a WAV file, a short piece of music, the stems of a WAV file, a larger copy of a picture, or the speakers of a WAV file. A vision model also takes a picture. Save your changes before you try them.

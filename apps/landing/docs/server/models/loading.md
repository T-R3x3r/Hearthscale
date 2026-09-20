---
title: Model settings
description: Configure loading, generation and prompting, then try a model locally.
---

In **My models**, hover over a downloaded model or focus its row, then select the gear. Settings belong to that model on this Server. The available tabs depend on its task.

The settings open inside the Server window at **Server / My models / model name**. Choose a category across the top; its glass button shows the active tab. Select **My models** in the breadcrumb to return to your library.

| Tab        | What it controls                                                                    |
| ---------- | ----------------------------------------------------------------------------------- |
| Load       | Language-model context, memory, hardware placement and supported decoding options.  |
| Generation | Language sampling and response limits, or image dimensions and sampling.            |
| Prompt     | Language system prompt, reasoning and chat template, or an image's negative prompt. |
| Audio      | Transcription or speech settings.                                                   |
| Try model  | A local chat, image, embedding, reranking, transcription, speech or music preview.  |
| Info       | Model identity, format, size, runtime and local files.                              |

Begin with the defaults and change one setting at a time. Empty fields inherit the model or runtime default. **Reset defaults** removes your overrides. Unsupported settings are identified instead of silently ignored.

## Loading a language model

**Context length** sets the model's total token pool. Separate KV caches divide it among concurrent requests; a unified cache shares the pool. Each request needs room for its input and generated output, and longer contexts usually need more memory. **Automatically fit memory** lets the engine adjust allocation to the available hardware. The configured fitting minimum applies per request; a loaded model reports the actual context available to a request.

**GPU layers** controls how many layers move to the graphics device. Lower it, shorten the context or choose smaller weights if loading runs out of memory. CPU threads, logical and physical batch sizes and concurrent requests affect how the engine schedules work.

The memory controls include KV cache placement and precision, unified caches, **Context / SWA checkpoints** and weight memory access. **Full sliding-window cache** gives sliding-window attention layers a full-size cache, which can increase memory use. Quantized V cache requires flash attention. **Weight memory** offers modes supported by the selected build, including memory mapping and keeping weights in RAM.
To turn **Unified KV cache** off, also set an explicit **Concurrent requests** count. Automatic slot selection can enable a unified cache in the runtime.

**Speculative decoding** can use compatible draft weights or a supported token-prediction method. A downloaded draft model must share the main model's vocabulary. Choosing a mode does not make arbitrary model pairs compatible: a load that names a draft the runtime does not accept is refused, and the model is not left running without speculation.

Download auxiliary EAGLE3, DFlash, DSpark or MTP weights from Explore, then select them in the main model's matching decoding mode. The draft picker lists weights for that method. A regular draft model uses a compatible downloaded language model; inline MTP uses prediction weights inside the main model where supported. Auxiliary draft entries have information and removal controls, with no standalone preview.

**Context overflow** chooses whether generation stops at the context limit or discards middle tokens to continue. Truncation is unavailable for vision-projector models. It does not make an oversized initial prompt fit.

**Advanced** contains multi-GPU placement, mixture-of-experts CPU placement, RoPE and vision-projector options. Vision models expose projector offloading and minimum and maximum image-token budgets; the budgets act only on models with a dynamic image resolution. A GPU split mode the runtime build does not support, such as row splitting on Vulkan, fails the load at once. Leave these inherited unless the model or hardware needs a specific configuration. The memory estimate is a guide; it does not include a vision projector, and other applications and loaded models also consume memory.

## Generation and prompts

For chat models, **Generation** includes temperature, response length, random seed, stop sequences, sampling and repetition controls. An explicit value supplied by an API caller takes precedence over the saved default.

**Structured output** selects text, a JSON object or a JSON schema. Enter schemas as JSON objects; references must point within the schema. **Grammar** accepts a runtime grammar for constrained text. Choose either a JSON constraint or a grammar. The runtime checks whether it can generate with that constraint when you send a request.

Under **Token probabilities**, enable **Return token log probabilities** to include probabilities in API responses. **Alternative tokens** requests up to 20 alternatives per token and requires that switch. **Logit bias** is a JSON object mapping token IDs to values from −100 to 100, such as `{"123": -5}`. Token IDs belong to the model's tokenizer.

**Prompt** holds a default system message, reasoning budget and optional Jinja chat template. **Enable thinking** controls the template's reasoning mode where the model supports it. **Chat template variables** accepts a JSON object of template data; use the separate thinking control for `enable_thinking`. A toggle cannot add reasoning support to a model that lacks it.

For image models, **Generation** sets dimensions, steps, guidance, seed, sampler and scheduler. The sampler and scheduler lists come from the selected runtime. Memory controls can offload weights, text encoding or VAE work to the CPU and enable VAE tiling when that build supports them. These controls can reduce GPU memory use at the cost of speed. **Prompt** holds a negative prompt.

Embedding and reranking models expose their load controls and a task-specific preview. They do not use chat prompts or generation sampling. The embedding preview reports vector dimensions and sample values; the reranking preview scores documents against a query.

## Audio settings

Transcription models expose CPU threads, language and translation to English. Leave language empty for automatic detection. English-only weights, named with `.en`, take neither setting. A language code the runtime does not know fails the request with the runtime's own message.

Speech models expose CPU threads, numeric speaker ID and speed; Kokoro models also accept language. Available languages and speaker IDs belong to the voice model; inspect its model card. A single-speaker voice does not gain extra speakers by choosing another ID.

## Save and try

Choose **Save** and read any validation error. Load settings and custom chat templates take effect the next time a language model loads; finish active requests, unload it and load it again to apply them. Saved request defaults apply to subsequent generation requests.

Open **Try model** to send a short prompt, generate an image, synthesize speech, transcribe a WAV file or generate a short piece of music. The preview uses saved settings. Save edits before trying them. Use **Cancel** to stop preview work.

For a vision-capable chat model, choose a local PNG, JPEG or WebP file under **Image to understand** and enter a prompt about it. The preview sends the image bytes to the local model with your prompt.

Transcription accepts mono, 16-bit PCM WAV files up to 25 MiB. Speech produces WAV audio. Previews run locally through the selected runtime and use the same resources as API requests.

To control when language models unload, see [Memory and loaded models](/docs/server/models/memory).

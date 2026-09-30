---
title: Loaded models and memory
description: Keep models ready, let idle ones unload, and run media beside chat.
---

**Loaded** shows the language models in memory, with their context and speed. Under **Media jobs**, it lists the image, music, speech and transcription jobs that run or wait.

:::figure{caption="Loaded, with Qwen3 0.6B kept in memory."}
![The Loaded page with Qwen3 0.6B, Kept loaded, 8,192 context and 279 tokens per second, a Keep loaded switch and an Unload button.](/docs/images/server-loaded.jpg)
:::

## Keep a model loaded {#keep}

The switch beside a model keeps it loaded when it is idle. A model you load with **Load** starts kept loaded. It stays until you unload it or the Server restarts.

## When models unload {#unload}

A model that is not kept loaded unloads after **Unload idle models after**. When **Models loaded at once** is reached, an idle model makes room for the next one. Both are in [Model defaults](/docs/server/runtime/defaults).

When you start to write a message in Hearthscale, the conversation's model starts to load, so it is often ready by the time you send.

The limit counts models, not memory: two large models can still not fit.

## Graphics and system memory {#split}

Before a model loads, the Server asks the runtime how much memory it needs. The part that does not fit on the graphics card goes to system memory and stays there while the model is loaded, so a reply never waits for the disk. A model that fits on the graphics card takes almost no system memory.

A model that would need more than three quarters of your computer's memory besides the graphics card does not load. Choose a smaller file of the same model.

When a mixture-of-experts model does not fit on the graphics card, the Server gives it larger batches, so it reads a long prompt several times faster.

## Media and chat together {#media}

**Run media and language models** in [Model defaults](/docs/server/runtime/defaults) chooses how image and music jobs share the computer:

- **In parallel**: jobs run beside the loaded chat models. Choose this when there is memory for both.
- **One at a time**: a job waits for chat requests to finish, then unloads the chat models before it starts.

Speech and transcription run on the CPU, in the same queue as image and music jobs. They never unload a chat model.

## Stop a model

Choose **Unload** in **Loaded** or **My models**. Server refuses to unload a model while it answers a request: finish or cancel the request, then try again.

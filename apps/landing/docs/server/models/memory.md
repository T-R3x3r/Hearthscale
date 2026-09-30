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

A model that is not kept loaded unloads after **Unload idle models after**, in [Model defaults](/docs/server/runtime/defaults).

When a model needs memory that idle models hold, the Server unloads the ones that have been idle longest and are quickest to load again. A smaller model, such as an embedding model an app uses during a chat, does not push out a larger model you used within the last two minutes: it puts its layers in system memory instead. When busy models hold the memory, the new model waits for them, and Hearthscale shows what it waits for. When models you keep loaded hold it, the Server loads the new model with less of the graphics card, or tells you to unload one.

When you start to write a message in Hearthscale, the conversation's model starts to load, so it is often ready by the time you send.

## Graphics and system memory {#split}

Before a model loads, the Server asks the runtime how much memory the model needs, and reads how much your graphics card and your computer have free. The part that does not fit on the graphics card goes to system memory and stays there while the model is loaded, so a reply never waits for the disk. A model that fits on the graphics card takes almost no system memory.

The Server keeps part of each graphics card free for your other programs. On Windows, when the graphics card is full, the system moves memory off it without an error, and whatever it moved runs much slower. When another program takes graphics memory and part of a loaded model moves off the card, **Loaded** says so, and the Server unloads the model once it is idle; the model loads again with the memory that is free.

A model that needs more system memory besides the graphics card than your computer can give models does not load. Choose a smaller file of the same model. A model that fits but needs more system memory than is free now still loads: your computer moves memory of other programs to disk, and can be slow until some of them close. **Memory decisions** says when that happens.

When a mixture-of-experts model does not fit on the graphics card, the Server gives it larger batches, so it reads a long prompt several times faster.

## See what uses memory {#view}

**Memory**, in **Loaded**, shows each graphics card and system memory: what the loaded models hold, what your other programs use, what the Server keeps free, and what a new model could take now. Each loaded model shows its own share.

**Memory decisions** lists the last times the Server made room for a model, had one wait, or refused one, with the reason.

## Media and chat together {#media}

**Run media and language models** in [Model defaults](/docs/server/runtime/defaults) chooses how image and music jobs share the computer:

- **Automatic**: a job gets the memory it needs beside the loaded chat models. When there is not enough, the Server unloads idle models first, or the job waits for busy ones, and **Media jobs** in **Loaded** shows what it waits for. The image and music runtimes keep within the memory they get, putting what does not fit in system memory.
- **One at a time**: a job waits for chat requests to finish, then unloads every chat model before it starts.

Speech and transcription run on the CPU, in a queue of their own, so they never wait for an image or a music job.

## Stop a model

Choose **Unload** in **Loaded** or **My models**. Server refuses to unload a model while it answers a request: finish or cancel the request, then try again.

---
title: Loaded models and memory
description: How the Server plans each load and media job, keeps models ready, lets idle ones unload, and runs media beside chat.
---

**Loaded** shows the language models in memory, with their context, their speed and the memory each holds. Under **Media jobs**, it lists the image, music, speech and transcription jobs that run or wait. **Memory** and **Memory decisions** below them show what uses the memory and what the Server did to make room.

:::figure{caption="Loaded, with one model kept in memory."}
![The Loaded page with Qwen3 4B, Kept loaded, and Qwen2.5-VL 3B Instruct, which unloads when idle, each with its context, speed and memory line, a Keep loaded switch and an Unload button, then the Memory section and one memory decision.](/docs/images/server-loaded.jpg)
:::

## Keep a model loaded {#keep}

The switch beside a model keeps it loaded when it is idle. A model you load with **Load** starts kept loaded. It stays until you unload it or the Server restarts.

## When models unload {#unload}

A model that is not kept loaded unloads after **Unload idle models after**, in [Model defaults](/docs/server/runtime/defaults).

When a model needs memory that idle models hold, the Server unloads the ones that have been idle longest, free the most and are quickest to load again. A smaller model, such as an embedding model an app uses during a chat, does not push out a larger model you used within the last two minutes: where system memory has room, it takes less of the graphics card instead. When busy models hold the memory, the model waits for them, and Hearthscale shows what it waits for. When models you keep loaded hold it, the Server loads the model with less of the graphics card, or tells you to let one of them unload.

When you start to write a message in Hearthscale, or attach a file or a folder to it, the model the message runs on starts to load, the one you picked for a new conversation included, so it is often ready by the time you send.

## How the Server plans a load {#plan}

Before a language model loads, the Server plans what it will take. It asks the runtime build how much the model needs on the graphics card and in system memory at the context it would get. It adds what no runtime states: the memory the runtime takes of its own, which the Server learns from each earlier load of that model on that build, and the memory the model may still fill as it serves, such as its prompt cache. It then weighs the plan against the memory free at the moment. A tenth of system memory, and at least 2 GB, always stays free for the system and your other programs. On Windows, the plan also has to fit what the system can still commit, because Windows counts a program's graphics memory there too.

The plan has one of these outcomes, and the load follows it:

- **It loads.** The runtime places the layers within the memory the plan gives it.
- **Idle models unload first,** as [above](#unload).
- **It takes less of the graphics card.** What does not fit there goes to system memory, and **Memory decisions** says so.
- **It waits** for busy models to finish.
- **It loads with a shorter context.** When the memory free, or the limits in [Model defaults](/docs/server/runtime/defaults), do not hold the context you set, the Server loads the model with the longest context that fits, down to **Minimum automatic context**. **Memory decisions** says which context it got, and whether the memory free or the limits held it back. A request that states the context it needs, as Hearthscale's own requests do, never gets less: the Server loads the model with at least that context, part of it in system memory where the graphics card is short, or refuses the request. When that is more than the context you set, **Memory decisions** says so. Hearthscale states the same need, with the files and folders you attached, when it loads the model while you type, so the model loads once.
- **It is refused** before any runtime starts, and the words say what it needs and what you can do. For example: "It needs about 19.7 GB of system memory, and the computer has 5.8 GB free now. Close other programs to free 13.9 GB, or choose a smaller model." When a limit you set in Model defaults is what stops it, the words name that limit and say to raise it.

The same plan shows in three places before you load anything: the mark on the model's row in [My models](/docs/server/models/library#memory), the words below the [Load tab](/docs/server/models/settings#load) of its settings, and the model picker in Hearthscale. A refusal in a conversation uses the same words, with the model's name.

The first load of a model on a build plans without the runtime's own memory, so its figure can be a little low. Every later load uses what the earlier ones measured.

## Graphics and system memory {#split}

The part of a model that does not fit on the graphics card goes to system memory and stays there while the model is loaded, so a reply never waits for the disk. A model that fits on the graphics card takes little system memory.

The Server keeps part of each graphics card free for your other programs. On Windows, when the graphics card is full, the system moves memory off it without an error, and whatever it moved runs much slower. When another program takes graphics memory and part of a loaded model moves off the card, **Loaded** says so, and the Server unloads the model once it is idle; the model loads again with the memory that is free.

When a mixture-of-experts model does not fit on the graphics card, the Server gives it larger batches, so it reads a long prompt several times faster.

## See what uses memory {#view}

Each model in **Loaded** shows what it holds: its graphics memory, its system memory, and how much more it may fill as it serves. "Estimated" means the system has not yet reported what the model's process holds.

**Memory** shows each graphics card and system memory: what the loaded models hold, what your other programs use, what the Server keeps free, and what one more model could take without unloading anything.

**Memory decisions** lists the last times the Server made room for a model or a job, gave one less of the graphics card or a shorter context, had one wait, refused one, or stopped a job, with the reason.

## Media and chat together {#media}

An image, music, speech or transcription job is planned too, before it starts. The plan comes from the model, the size of the request, such as a picture's pixels, the seconds of audio or the length of the text, and what earlier jobs of that model held on this computer. Before a model's first job, the plan starts from its weights and what the runtime's other models needed beyond theirs. How much more a larger request takes, the Server learns from jobs of two sizes. After jobs of one size only, a larger request is planned as that size. Each row under **Media jobs** shows the plan the Server weighed for it.

When the whole picture does not get the graphics memory it needs, the Server draws it in tiles. When a job does not fit even then, it is refused before it starts, in the same words as a refused load.

While a job runs, it may take the system memory that one more model could take, or its plan where that is more. When it needs more than that, the Server stops it and says so. The Server then plans a job of that size or larger at least at what the stopped job held, so the same request is refused before it starts until memory comes free.

**Run media and language models** in [Model defaults](/docs/server/runtime/defaults) chooses how image and music jobs share the computer:

- **Automatic**: a job gets the memory it needs beside the loaded chat models. When there is not enough, the Server unloads idle models first, or the job waits for busy ones, and **Media jobs** shows what it waits for.
- **One at a time**: a job waits for chat requests to finish, then unloads every chat model before it starts.

Speech and transcription run on the processor, in a queue of their own, so they do not queue behind an image or a music job.

## Stop a model

Choose **Unload** in **Loaded** or **My models**. Server refuses to unload a model while it answers a request: finish or cancel the request, then try again.

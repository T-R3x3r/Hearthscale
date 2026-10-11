---
title: Loaded models and memory
description: Keep models loaded, view memory usage, and understand how the Server plans loads and media jobs.
---

**Loaded** lists the language models in memory, with their context length, speed and memory usage. **Media jobs** lists the image, music, speech and transcription jobs that run or wait. Below them, **Memory** shows what uses the memory, and **Memory decisions** shows what the Server did to make room.

:::figure{caption="Loaded, with one model kept in memory."}
![The Loaded page with Qwen3 4B, Kept loaded, and Qwen2.5-VL 3B Instruct, which unloads when idle, each with its context, speed and memory line, a Keep loaded switch and an Unload button, then the Memory section and one memory decision.](/docs/images/server-loaded.jpg)
:::

## Keep a model loaded {#keep}

The **Keep loaded** switch beside a model keeps it in memory while it is idle. A model you load with **Load** has the switch on from the start. You can unload it manually, and a Server or runtime restart unloads it too. **One at a time** media jobs also unload kept models, as described [below](#media).

## When models unload {#unload}

A model that is not kept loaded unloads when it has been idle for the time in **Unload idle models after**, in [Model defaults](/docs/server/runtime/defaults).

When a model needs memory that idle models hold, the Server chooses which to unload based on the memory they free and the time needed to load them again. It gives recently loaded models priority to stay. If you reach **Models loaded at once**, it unloads the least recently used idle models first. For memory pressure, the Server first tries to keep larger models used in the last two minutes loaded. A smaller model, such as an embedding model used during a chat, uses less graphics memory if system memory has room. If that still does not fit, the Server can unload the larger idle model too.

If busy models hold the memory, the new model waits for them, and Hearthscale shows what it waits for. If models you keep loaded hold the memory, the Server uses more system memory for the new model, or asks you to let a kept model unload.

When you start to type a message in Hearthscale, or attach a file or folder to it, the model for that message starts to load. This includes the model you picked for a new conversation. The model is then often ready by the time you send.

## How the Server plans a load {#plan}

Before a language model loads, the Server plans how much memory it will take:

1. It asks the runtime build how much the model needs on the graphics card and in system memory, at the context length it would use.
2. It adds two amounts that no runtime reports: the memory the runtime itself takes, which the Server learns from earlier loads of that model on that build, and the memory the model may still fill as it serves, such as its prompt cache.
3. It compares the plan with the memory that is free at the moment.

A tenth of system memory, and at least 2 GB, always stays free for the system and your other programs. On Windows, the plan must also fit what the system can still commit, because Windows counts a program's graphics memory there too.

The plan has one of these outcomes:

- **It loads.** The runtime places the layers within the memory the plan gives it.
- **Idle models unload first,** as described [above](#unload).
- **It uses less graphics memory.** What does not fit there goes to system memory, and **Memory decisions** says so.
- **It waits** for busy models to finish.
- **It loads with a shorter context.** If the free memory, or the limits in [Model defaults](/docs/server/runtime/defaults), do not allow the context you set, the Server loads the model with the longest context that fits, down to **Minimum automatic context**. **Memory decisions** shows the context the model got, and whether free memory or a limit held it back.
- **It is refused** before the runtime loads the model. The message says what the model needs and what you can do, for example: "It needs about 19.7 GB of system memory, and the computer has 5.8 GB free now. Close other programs to free 13.9 GB, or choose a smaller model." If a limit you set in Model defaults stops the load, the message names that limit and says to raise it.

A request can specify a minimum context length, as Hearthscale's requests do. The Server never reduces the context below that minimum. The Server loads the model with at least that context, with part of it in system memory if the graphics card is short, or it refuses the request. If that context is more than the one you set, **Memory decisions** says so. When Hearthscale loads the model while you type, it states the same need, counting the files and folders you attached, so the model loads only once.

You can see the same plan before you load anything, in three places:

- the mark on the model's row in [My models](/docs/server/models/library#memory)
- the text below the [Load tab](/docs/server/models/settings#load) of the model's settings
- the model picker in Hearthscale

A refusal in a conversation uses the same text, with the model's name.

For the first load of a model on a build, the Server does not yet know the runtime's own memory, so the estimate can be low. Later loads use measurements from earlier loads.

## Graphics and system memory {#split}

The part of a model that does not fit on the graphics card runs in system memory. Whether its weights stay in RAM depends on the model's **Weight memory** setting, which includes **Memory mapped** and **Keep in RAM**. Keeping weights in RAM avoids reading them from disk during replies. A model that fits on the graphics card takes little system memory.

The Server keeps part of each graphics card free for your other programs. On Windows, when the graphics card is full, the system moves memory off it without an error, and what it moved runs much slower. If another program takes graphics memory and part of a loaded model moves off the card, **Loaded** shows how much moved. If more than 256 MiB has moved and the model isn't kept loaded, the Server unloads it once it is idle. The next request loads it again using the memory then available.

When a mixture-of-experts model does not fit on the graphics card, the Server can process prompts in larger batches. It increases the batch size only if you have not set one and the larger batch fits the memory budget.

## See what uses memory {#view}

Each model in **Loaded** shows its graphics memory, its system memory, and how much more it may use as it serves. If the line ends in **estimated**, the system has not yet reported what the model's process holds.

**Memory** shows each graphics card and system memory: what the loaded models hold, what your other programs use, what the Server keeps free, and what one more model could take without unloading anything.

**Memory decisions** lists recent decisions and their reasons: unloading models to make room, using less graphics memory or a shorter context, waiting for memory, refusing a load or job, or stopping a job.

## Run media jobs beside chat models {#media}

The Server also plans each image, music, speech or transcription job before it starts. The plan comes from:

- the model
- the size of the request, such as a picture's pixels, the seconds of audio or the length of the text
- what earlier jobs of that model used on this computer

Before a model's first job, the plan starts from its weights and what the runtime's other models needed beyond their weights. The Server learns how much more a larger request takes from jobs of two sizes. If this model has only run jobs of one size, the Server estimates growth from other models of the same kind on the same runtime build. If those models have no growth measurements either, it uses the memory measured at that one size. Each row under **Media jobs** shows the plan the Server made for it.

If there is not enough graphics memory for the whole picture, the Server draws it in tiles. If a job does not fit even then, the Server refuses it before it starts, with the same kind of message as a refused load.

While a job runs, it may use as much system memory as one more model could take, or as much as its plan if that is more. If it needs more, the Server stops it and says so. After that, the Server plans every job of that size or larger with at least the memory the stopped job held. The same request is then refused before it starts, until memory comes free.

**Run media and language models**, in [Model defaults](/docs/server/runtime/defaults), sets how image and music jobs share the computer:

- **Automatic**: a job gets the memory it needs beside the loaded chat models. If there is not enough, the Server unloads idle models first, or the job waits for busy ones. **Media jobs** shows what the job waits for.
- **One at a time**: a job waits for chat requests to finish. The Server then unloads every chat model before the job starts.

Speech and transcription jobs run on the processor in their own queue, so they don't queue behind image or music jobs.

## Unload a model {#stop-a-model}

Choose **Unload** in **Loaded** or **My models**. The Server refuses to unload a model while it answers a request. Finish or cancel the request, then try again.

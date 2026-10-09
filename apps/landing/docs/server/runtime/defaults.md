---
title: Model defaults
description: When models unload, how many stay loaded, and how much memory models may use.
---

**Model defaults**, below the runtime cards in **Runtime**, apply to every model. Choose **Save defaults** to apply a change. A change to **Models loaded at once** or **Minimum automatic context** restarts the language runtime, which unloads every language model, so the Server refuses it while a language model answers a request. The other settings apply from the next load.

Leave a memory setting empty and the Server sizes it for your computer.

| Setting                              | What it does                                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unload idle models after**         | Unloads a model that is not kept loaded after this long without a request: from 1 minute to 1 hour, 10 minutes unless you change it.               |
| **Minimum automatic context**        | The shortest context per request when the runtime fits a model into memory, and the shortest context the Server gives a load when memory is short. |
| **Models loaded at once**            | Empty: as many as memory holds. With a number, an idle model that is not kept loaded makes room when this many are loaded.                         |
| **Graphics memory kept free (MiB)**  | Keeps this much of each graphics card free for your other programs. Empty keeps 1,536 MiB on Windows and 1,024 MiB elsewhere.                      |
| **Graphics memory for models (MiB)** | The most models may use on each graphics card. Empty: everything but what is kept free.                                                            |
| **System memory for models (MiB)**   | The most system memory models may use. A tenth of system memory, and at least 2 GB, stays free whatever you set. Empty: everything but that.       |
| **Prompt cache (MiB)**               | The most memory a model keeps to reuse prompts processed before. Empty: half of the system memory left free once the model is loaded.              |
| **Run media and language models**    | **Automatic** or **One at a time**. See [media and chat together](/docs/server/models/memory#media).                                               |

A Mac shares one memory between the processor and the graphics, so it keeps no graphics memory free; the system memory kept free covers it.

When every loaded model is kept loaded and **Models loaded at once** is reached, the Server refuses the next load until you let one of them unload.

A limit you set here can stop a model: its refusal names the limit and says to raise it. See [how the Server plans a load](/docs/server/models/memory#plan).

To keep one model loaded whatever these settings say, use its switch in [Loaded](/docs/server/models/memory#keep).

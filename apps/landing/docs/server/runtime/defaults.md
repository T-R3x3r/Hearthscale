---
title: Model defaults
description: Set when models unload, how many stay loaded, and how much memory models may use.
---

**Model defaults**, below the runtime cards in **Runtime**, apply to every model. Choose **Save defaults** to apply a change. A change to **Models loaded at once** or **Minimum automatic context** restarts the language runtime and unloads every language model. The Server therefore refuses that change while a language model answers a request. Memory limits apply to subsequent loads and jobs. The idle timeout applies to models already loaded. Changing **Run media and language models** requires all media jobs to finish first.

If you leave a memory setting empty, the Server sizes it for your computer.

| Setting                              | What it does                                                                                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unload idle models after**         | Unloads a model that is not kept loaded after this long without a request. Choose 1, 5, 10 or 30 minutes, or 1 hour. The default is 10 minutes. |
| **Minimum automatic context**        | The minimum context length per request when the runtime fits a model into memory, and the minimum the Server uses when memory is short.         |
| **Models loaded at once**            | Empty: as many as fit in memory. At the limit you set, an idle model that isn't kept loaded unloads to make room.                               |
| **Graphics memory kept free (MiB)**  | Keeps this much of each graphics card free for your other programs. Empty keeps 1,536 MiB on Windows and 1,024 MiB elsewhere.                   |
| **Graphics memory for models (MiB)** | The most models may use on each graphics card. Empty: everything but what is kept free.                                                         |
| **System memory for models (MiB)**   | The most system memory models may use. A tenth of system memory, and at least 2 GB, stays free whatever you set. Empty: everything but that.    |
| **Prompt cache (MiB)**               | The maximum memory a model uses to cache previously processed prompts. Empty: half of the system memory left free once the model is loaded.     |
| **Run media and language models**    | **Automatic** or **One at a time**. See [media jobs beside chat models](/docs/server/models/memory#media).                                      |

On a Mac, the processor and graphics share the same memory, so the Server keeps no graphics memory free there. The system memory it keeps free covers both.

When every loaded model is kept loaded and **Models loaded at once** is reached, the Server refuses the next load until you let one of them unload.

A limit you set here can stop a model from loading. The refusal then names the limit and says to raise it. See [how the Server plans a load](/docs/server/models/memory#plan).

To prevent idle unloading and unloading to make room for another model, turn on the model's **Keep loaded** switch in [Loaded](/docs/server/models/memory#keep).

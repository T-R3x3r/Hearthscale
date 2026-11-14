---
title: Model defaults
description: Set when models unload, how many stay loaded, and how much memory models may use.
---

**Model defaults**, below the runtime cards in **Runtime**, apply to every model. Choose **Save defaults** to apply a change. A change to **Models loaded at once** or **Minimum automatic context** restarts the language runtime and unloads every language model. The Server therefore refuses that change while a language model answers a request. Memory limits apply to subsequent loads and jobs. The idle timeout applies to models already loaded. Changing **Run media and language models** requires all media jobs to finish first.

If you leave a memory setting empty, the Server sizes it for your device.

| Setting                              | What it does                                                                                                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unload idle models after**         | Unloads a model that is not kept loaded after this long without a request. Choose 1, 5, 10 or 30 minutes, or 1 hour. The default is 10 minutes.                                                                         |
| **Minimum automatic context**        | The minimum context length per request when memory is fitted automatically, and the minimum the Server uses when memory is short. The default is 32,768 tokens, or a model's own longest context where that is shorter. |
| **Models loaded at once**            | Empty: as many as fit in memory. At the limit you set, an idle model that isn't kept loaded unloads to make room.                                                                                                       |
| **Use all memory**                   | Keeps no memory free, and loads a model even when other programs use the memory. The three memory settings below then do nothing. See [what it changes](/docs/server/models/memory#all-memory).                         |
| **Graphics memory kept free (MiB)**  | Keeps this much of each graphics card free for your other programs. Empty keeps 512 MiB.                                                                                                                                |
| **Graphics memory for models (MiB)** | The most models may use on each graphics card. Empty: everything but what is kept free.                                                                                                                                 |
| **System memory for models (MiB)**   | The most system memory models may use. 1 GB of system memory stays free whatever you set. Empty: everything but that.                                                                                                   |
| **Prompt cache (MiB)**               | The maximum memory a model uses to cache previously processed prompts. Empty: half of the system memory left free once the model is loaded.                                                                             |
| **Run media and language models**    | **Automatic** or **One at a time**. See [media jobs beside chat models](/docs/server/models/memory#media).                                                                                                              |

When the models kept loaded reach **Models loaded at once**, the Server refuses the next load until you let one of them unload. For an embedding or reranking model, a model in use also stays: one that answers a request or answered one in the last 2 minutes.

A limit you set here can stop a model from loading. The refusal then names the limit and says to raise it. See [how the Server plans a load](/docs/server/models/memory#plan).

To prevent idle unloading and unloading to make room for another model, turn on the model's **Keep loaded** switch in [Loaded](/docs/server/models/memory#keep).

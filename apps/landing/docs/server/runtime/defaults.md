---
title: Model defaults
description: When models unload, how many stay loaded, and how much memory models may use.
---

**Model defaults**, at the bottom of **Runtime**, apply to every model. Choose **Save defaults** to apply a change. A new **Models loaded at once** or **Minimum automatic context** restarts the language runtime, which unloads every language model; the other settings apply from the next load.

Leave a memory setting empty and the Server sizes it for your computer.

| Setting                              | What it does                                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| **Unload idle models after**         | Unloads a model that is not kept loaded after this long without a request.                                                       |
| **Minimum automatic context**        | The smallest context per request when the runtime fits a model into memory.                                                      |
| **Models loaded at once**            | Empty: as many as memory holds. With a number, an idle model that is not kept loaded makes room when this many are loaded.       |
| **Graphics memory kept free (MiB)**  | Keeps this much of each graphics card free for your other programs. Empty keeps 1,536 MiB on Windows and 1,024 MiB elsewhere.    |
| **Graphics memory for models (MiB)** | The most models may use on each graphics card. Empty: everything but what is kept free.                                          |
| **System memory for models (MiB)**   | The most system memory models may use. Empty: everything but a tenth of it, and at least 2 GB, which stays free.                 |
| **Prompt cache (MiB)**               | The most memory a model keeps to reuse prompts processed before. Empty: half of the system memory left once the model is loaded. |
| **Run media and language models**    | **In parallel** or **One at a time**. See [media and chat together](/docs/server/models/memory#media).                           |

To keep one model loaded whatever these settings say, use its switch in [Loaded](/docs/server/models/memory#keep).

---
title: Model defaults
description: When models unload, how many stay loaded, and how much memory the Server keeps free.
---

**Model defaults**, at the bottom of **Runtime**, apply to every model. Choose **Save defaults** to apply a change. Saving restarts the language runtime, which unloads every language model.

| Setting                           | What it does                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unload idle models after**      | Unloads a model that is not kept loaded after this long without a request.                                                                  |
| **Models loaded at once**         | When this many are loaded, an idle model that is not kept loaded makes room.                                                                |
| **Run media and language models** | **In parallel** or **One at a time**. See [media and chat together](/docs/server/models/memory#media).                                      |
| **Reserved GPU memory (MiB)**     | Keeps this much graphics memory free when a model is fitted.                                                                                |
| **Prompt cache (MiB)**            | The most memory a model keeps to reuse prompts processed before. A model gets at most half of the memory that stays free once it is loaded. |
| **Minimum automatic context**     | The smallest context per request when the runtime fits a model into memory.                                                                 |

To keep one model loaded whatever these settings say, use its switch in [Loaded](/docs/server/models/memory#keep).

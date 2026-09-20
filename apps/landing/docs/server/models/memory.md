---
title: Memory and loaded models
description: Control language-model residency and parallel image and speech work.
---

Open **Loaded** to inspect resident chat, embedding and reranking models, their activity, an **Unload** control and a keep-loaded switch. A model on disk is not necessarily in memory. Unloading it releases runtime resources without deleting its files.

## Load models on demand

In **Runtime**, enable **Load models on demand** to let requests load downloaded language models. With this off, load the model yourself from **My models** before sending a request.

## Keep a model ready

Use the keep-loaded switch in Loaded to pin a model. It remains ready at the cost of occupying memory. A model loaded with the Load button in My models is pinned from the start. The pin lasts while the model is in memory: an unload, a runtime restart or a Server restart ends it.

An unpinned model follows **Unload idle models after** in Runtime. The interval is measured from its last request. **Models loaded at once** limits resident language models. When the limit is reached, an eligible idle, unpinned model is unloaded to make room; when every loaded model is busy or pinned, the load is refused. Busy models cannot be stopped while serving requests. Saving the model defaults in Runtime restarts the language runtime and unloads every language model, pinned or not.

The count is not a memory budget. Two large models may exceed available memory even when the count permits two. Runtime also exposes automatic-context, GPU-reserve and prompt-cache defaults; model-specific controls are in [Model settings](/docs/server/models/loading).

## Images and language in parallel

In Runtime, **Run media and language models** chooses **In parallel** or **One at a time**. Parallel mode lets image or music generation use its own process while language models stay loaded. Choose it only when the computer has enough memory for both.

In one-at-a-time mode, image rendering waits for active language requests and makes room by unloading language models before it starts. CPU audio can continue. Image jobs run in a queue and appear under **Image jobs** in Loaded. Use **Cancel** to stop a queued or running render.

## Speech work

Transcription and speech synthesis use separate CPU processes. Up to two audio requests can run concurrently; they do not evict GPU language models. Each request loads its speech model for that job and releases the process afterward. These models do not appear as pinned chat instances.

CPU work still needs RAM and processing time. Reduce speech thread counts or simultaneous work if it affects another application. A preview's **Cancel** control or an API request disconnect stops that audio request.

## Stop a model

Choose **Unload** in Loaded or My models. If Server refuses, finish or cancel the request using that model and try again.

For a memory-related failure, see [Model settings](/docs/server/models/loading).

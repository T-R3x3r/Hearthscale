---
title: Runtimes and builds
description: The programs that run your models, and how to install, switch and update them.
---

A runtime is the program that runs a model. On its first start, Server installs a build of each runtime that this computer can run. Open **Runtime** to see and change them.

:::figure{caption="Runtime. Each card is one runtime, with the tasks and file formats it runs and the build in use."}
![The Runtime page with llama.cpp and stable-diffusion.cpp cards, each Active, with Acceleration, Build and Forks.](/docs/images/server-runtime.jpg)
:::

| Runtime                  | Runs                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| **llama.cpp**            | Chat, vision, embedding and reranking models in GGUF                                              |
| **stable-diffusion.cpp** | Image generation, and image upscaling with an ESRGAN model                                        |
| **whisper.cpp**          | Whisper transcription, on Windows and Linux                                                       |
| **sherpa-onnx**          | Whisper ONNX transcription, and Kokoro or VITS voices                                             |
| **NeMo-Speech.cpp**      | NeMo speech transcription, live for a model that streams, and speaker diarization with Sortformer |
| **audio.cpp**            | Music generation and stem separation with audio.cpp GGUF models                                   |
| **Diffusers**            | Music generation, on Windows or Linux with an NVIDIA graphics card                                |

NeMo-Speech.cpp runs on Windows and Linux x64 and on Apple silicon. audio.cpp runs on Windows and Linux x64 and on Apple silicon; its CUDA build on Windows also installs NVIDIA's CUDA libraries unless they are already on the computer's path.

## Choose a build {#build}

Each card has two menus: **Acceleration**, such as CPU, Vulkan or CUDA, and **Build**, the release. Beside each build, the **Build** menu shows **Active**, **Installed**, or the size of its download. Choose a build, then choose **Install**. Server checks the download against its published checksum before it installs the build. Choose **Use this build** to switch to it.

Each runtime uses one build at a time, and every model of that runtime runs on it. Other builds can stay installed. To remove one, choose it in **Build**, then choose the delete button in the card's header. The Server refuses to switch or remove a build while that runtime answers a request or runs a job, so finish that work first.

The build in use reads every model of its runtime before the model loads. A model it cannot read shows **unavailable** in [My models](/docs/server/models/library#build). The reason names an installed build that can read it, if there is one.

A runtime card shows **Unused** if it has an installed build, no model or installation plan uses it, and it isn't a default runtime for this computer. The label shows how much disk space the build uses, so you can decide whether to remove it.

## Check for updates {#updates}

**Check for updates** reads the releases of each runtime and of the forks you added, and lists the builds it finds. Runtime updates are released separately from Hearthscale updates.

The music runtime also installs its own copy of Python and CUDA packages, which total several gigabytes. This leaves your system's Python unchanged.

## This computer {#computer}

**This computer**, at the bottom of **Runtime**, shows the computer's memory and each graphics card that the language runtime sees, with how much of each is available. Choose **Refresh** to read them again.

Next: [add a fork](/docs/server/runtime/forks) or [set model defaults](/docs/server/runtime/defaults).

---
title: Runtimes and builds
description: The programs that run your models, and how to install, switch and update them.
---

A runtime is the program that runs a model. On its first start, Server installs a build of each runtime that this computer can run. Open **Runtime** to see and change them.

:::figure{caption="Runtime. Each card is one runtime, with the tasks and file formats it runs and the build in use."}
![The Runtime page with llama.cpp and stable-diffusion.cpp cards, each Active, with Acceleration, Build and Forks.](/docs/images/server-runtime.jpg)
:::

| Runtime                  | Runs                                                               |
| ------------------------ | ------------------------------------------------------------------ |
| **llama.cpp**            | Chat, vision, embedding and reranking models in GGUF               |
| **stable-diffusion.cpp** | Image generation                                                   |
| **whisper.cpp**          | Whisper transcription, on Windows and Linux                        |
| **sherpa-onnx**          | Whisper ONNX transcription, and Kokoro or VITS voices              |
| **Diffusers**            | Music generation, on Windows or Linux with an NVIDIA graphics card |

## Choose a build {#build}

Each card has **Acceleration**, such as CPU, Vulkan or CUDA, and **Build**, the release. The **Build** menu says beside each build whether it is active, installed or how much it downloads. Choose a build and **Install** it. Server checks the download against its published checksum first. Choose **Use this build** to switch to it.

Each runtime uses one build at a time, and every model of that runtime runs on it. Other builds can stay installed. Remove one with the delete button in the card's header. The Server refuses to switch or remove a build while that runtime answers a request or runs a job, so finish that work first.

The build in use reads every model of its runtime before the model loads. A model it cannot read shows **unavailable** in [My models](/docs/server/models/library#build), with the build that can read it.

A build marked **Unused** is installed, is not this computer's default, and no model or install names it. The mark says how much disk space it takes, so you can remove it.

## Check for updates {#updates}

**Check for updates** reads each runtime's releases again, and the forks you added, and lists the builds it finds. Runtimes update on their own schedule, apart from Hearthscale updates.

The music runtime also installs its own Python and CUDA packages, several gigabytes. Your system's Python stays as it is.

## This computer {#computer}

**This computer**, at the bottom of **Runtime**, shows the computer's memory and each graphics card the language runtime sees, with how much of it is available. Choose **Refresh** to read them again.

Next: [add a fork](/docs/server/runtime/forks) or [set model defaults](/docs/server/runtime/defaults).

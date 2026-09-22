---
title: Runtimes and builds
description: The programs that run your models, and how to install, switch and update them.
---

A runtime is the program that runs a model. Server installs the runtimes your computer needs when it first starts. Open **Runtime** to see and change them.

:::figure{caption="Runtime. Each card is one runtime, with the tasks and file formats it runs and the build in use."}
![The Runtime page with llama.cpp and stable-diffusion.cpp cards, each Active, with Acceleration, Build and Forks.](/docs/images/server-runtime.jpg)
:::

| Runtime                  | Runs                                                               |
| ------------------------ | ------------------------------------------------------------------ |
| **llama.cpp**            | Chat, vision, embedding and reranking models in GGUF               |
| **stable-diffusion.cpp** | Image generation                                                   |
| **whisper.cpp**          | Whisper transcription                                              |
| **sherpa-onnx**          | Whisper ONNX transcription, and Kokoro or VITS voices              |
| **Diffusers**            | Music generation, on Windows or Linux with an NVIDIA graphics card |

## Choose a build {#build}

Each card has **Acceleration**, such as CPU, Vulkan or CUDA, and **Build**, the release. Choose a build and **Install** it. Server checks the download against its published checksum first. Choose **Use this build** to switch to it.

Each runtime uses one build at a time. Other builds can stay installed. Remove one with the delete button in the card's header; finish the work that uses it first.

## Check for updates {#updates}

**Check for updates** reads each runtime's releases again and lists new builds. Runtimes update on their own schedule, apart from Hearthscale updates.

The music runtime also installs its own Python and CUDA packages, several gigabytes. Your system's Python stays as it is.

Next: [add a fork](/docs/server/runtime/forks) or [set model defaults](/docs/server/runtime/defaults).

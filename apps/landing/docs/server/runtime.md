---
title: Runtimes and hardware
description: Choose and update the engines that run your local models.
---

Open **Runtime** in Hearthscale Server. A runtime is the program that runs a model. Model files and runtime builds are separate downloads.

## Choose a runtime

Each card is named for a runtime. Its **Tasks** chips describe what it can do;
**Formats** describe model files or repository layouts it accepts. Several
runtimes can support the same task or format.

| Runtime              | Supported work                                                            |
| -------------------- | ------------------------------------------------------------------------- |
| llama.cpp            | GGUF chat, reasoning, vision, embedding and reranking models.             |
| stable-diffusion.cpp | Supported diffusion checkpoints and complete component bundles.           |
| whisper.cpp          | Whisper GGML models.                                                      |
| sherpa-onnx          | Whisper ONNX transcription and supported Kokoro or VITS voices.           |
| Diffusers            | Modular text-to-audio pipelines on Windows or Linux x64 with NVIDIA CUDA. |

Choose **Check for updates** to read release information from the engines' upstream repositories. **Acceleration** selects a backend, such as CPU or Vulkan; **Build** selects a release. Choices depend on your operating system, architecture and available upstream packages.

A fork of a runtime, such as a llama.cpp build that reads a quantization the upstream does not, is added on the runtime's card: enter the fork's GitHub repository as **owner/name** under **Forks** and choose **Add**. Server reads the repository's releases with the runtime's layout and lists the builds for your computer in **Build**, each marked with its source. A repository whose releases do not have the runtime's layout is refused. Removing a fork removes every build it brought, installed or not; a build that is running is stopped first. One build runs at a time, so choosing a fork's build runs every model of that runtime on it.

Build names include the acceleration variant, runtime, operating system,
architecture and release identifier, for example **CUDA 12.4 llama.cpp (Windows
x64), b10825**. The CUDA version describes that build's packages, not your
installed GPU driver. Release identifiers follow the upstream project's naming.

Choose **Install** to download a build. Server checks its published SHA-256 before installing it. Choose **Use this build** to activate an installed, compatible build for that family. Each family has its own selection, so installing a speech runtime does not replace the language runtime.

Server installs its recommended default runtimes when they are missing on first startup. Additional builds download when you request them. Runtime releases can be discovered independently of a Hearthscale update. A failed upstream request leaves previously read catalogue entries available; read the displayed error before assuming you have the latest releases.

The music runtime downloads managed Python, PyTorch and its reviewed Diffusers
packages. The Build label identifies an exact dependency lock; installing it
requires several gigabytes in addition to the model. No system Python changes
are required. New Diffusers integrations require a reviewed Server adapter and
lock, while native engine builds are discovered directly from upstream releases.

## Keep or remove builds

Several builds of a family can stay installed. Only one is active for that family. Select an installed build in **Build**, then use the trash icon in that runtime's header to remove it.

Finish or cancel work using a runtime before switching or removing it. Removing the active build clears that family's selection; Server does not reinstall it on restart. Model files remain in the library. Select another installed, compatible build or install one before using that family's models again.

## Configure model defaults

The defaults section controls loading on demand, idle unloading, the number of loaded language models and memory reserved for the engine. **Run media and language models** chooses **In parallel** or **One at a time**.

Parallel execution requires enough memory for both workloads. CPU transcription and speech synthesis use separate processes and do not evict a language model. See [Memory and loaded models](/docs/server/models/memory).

## Check the hardware

Under **This computer**, inspect the devices and memory reported by the engine. Choose **Refresh** after a driver or hardware change.

A successful download does not guarantee compatibility with every GPU, driver or model architecture. Read the runtime's compatibility result or the model's error before trying another build. Model settings are unavailable when the selected executable does not expose the required option.

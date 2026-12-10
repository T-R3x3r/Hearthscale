---
title: 'How to install llama.cpp on Windows: CUDA, Vulkan or CPU'
description: 'Install llama.cpp on Windows with PowerShell, winget or a release zip, choose the CUDA, Vulkan, ROCm or CPU build for your graphics card, and run your first model.'
date: 2026-12-04
guides: opencode-local-model, claude-code-local-model, open-webui-windows, best-local-llm, local-ai-nvidia-gpu, gguf-quantization, local-ai-amd-gpu
---

llama.cpp is an open-source inference engine, written in C and C++ and published under the MIT licence, that runs language models in the GGUF format. Many local AI apps are built on it, Hearthscale among them. On Windows, llama.cpp has no installer of the usual kind. The project publishes a PowerShell install script, a winget package and a zip archive for each kind of graphics card, and the build you install decides whether a model runs on an NVIDIA card through CUDA, on any recent graphics card through Vulkan, or on the processor alone.

This guide shows each way to install llama.cpp on Windows, which build to choose for your graphics card, how to run your first model and where llama.cpp keeps it, and what to check when the graphics card is not used. The build numbers and sizes are those of build b12977, published on 4 December 2026. The [sources](#sources) are listed at the end.

## TL;DR {#tldr}

- To install llama.cpp with one command, run `irm https://llama.app/install.ps1 | iex` in PowerShell. The script tries the CUDA, ROCm, Vulkan and CPU builds in that order and installs the first that your device can run, but its CUDA build needs NVIDIA's CUDA Toolkit.
- `winget install llama.cpp` installs the Vulkan build, which runs on NVIDIA, AMD and Intel graphics with the driver alone. Its download is 39 MB.
- For an NVIDIA card from the GeForce GTX 16 or RTX 20 series on, download the CUDA 13 build and the zip of its CUDA libraries from the releases page, and extract both into one folder. This needs no CUDA Toolkit, but it needs a driver of version 580 or later.
- Start a model with `llama-server -hf unsloth/Qwen3.5-9B-GGUF`, or `llama serve -hf unsloth/Qwen3.5-9B-GGUF` after the install script, and open `http://127.0.0.1:9931` in your browser to chat with it. llama.cpp downloads the model into `%USERPROFILE%\.cache\huggingface\hub`.
- On the same RTX card, the CUDA build processed prompts 11 to 56 percent faster than the Vulkan build in published results. In recent results, the two generated text within 10 percent of each other.

## Which llama.cpp build do you need? {#builds}

llama.cpp publishes a separate build for each way of reaching a graphics card, because each one links to different libraries. The [releases page](https://github.com/ggml-org/llama.cpp/releases) lists these builds for Windows on x64 processors:

| Build                               | Runs on                                                          | Download     |
| ----------------------------------- | ---------------------------------------------------------------- | ------------ |
| Vulkan, `win-vulkan-x64`            | NVIDIA, AMD and Intel graphics with a current driver             | 39 MB        |
| CUDA 13, `win-cuda-13.5-x64`        | NVIDIA GeForce GTX 16, RTX 20 and newer, driver 580 or later     | 235 + 426 MB |
| CUDA 12, `win-cuda-12.4-x64`        | NVIDIA cards with driver 551.61 or later, GTX 10 series included | 376 + 391 MB |
| ROCm 10.0, `win-rocm-10.0-x64`      | AMD Radeon graphics that ROCm supports                           | 315 MB       |
| SYCL, `win-sycl-x64`                | Intel Arc graphics                                               | 175 MB       |
| OpenVINO, `win-openvino-2026.5-x64` | Intel processors, graphics and NPUs                              | 108 MB       |
| CPU, `win-cpu-x64`                  | Any x64 processor, without a graphics card                       | 26 MB        |

For Windows on Arm, as on Snapdragon devices, there are a CPU build, a Vulkan build, an OpenCL build for Adreno graphics and a CUDA 13 build for Arm devices with NVIDIA graphics.

The CUDA builds come in two parts. The first zip holds llama.cpp, and the second, `cudart-llama-bin-win-cuda-13.5-x64.zip` or its CUDA 12.4 counterpart, holds NVIDIA's CUDA libraries, so you don't need the CUDA Toolkit. NVIDIA removed support for GPUs older than Turing, the architecture of the GeForce GTX 16 and RTX 20 series, from CUDA 13. A GeForce GTX 10 card therefore needs the CUDA 12 build or the Vulkan build. By NVIDIA's compatibility table, programs built with CUDA 13 run on drivers from version 580, and CUDA 12.4 on drivers from version 551.61.

The Vulkan build runs on graphics cards of every maker, through the Vulkan support that the NVIDIA, AMD and Intel drivers include. It is the build to start with on an AMD or Intel card. In llama.cpp's public benchmark results, Vulkan generated text faster than ROCm on the same Radeon card in almost every comparison, as the [AMD guide](/blog/local-ai-amd-gpu#vulkan-or-rocm) shows, and the [Intel guide](/blog/local-ai-intel-gpu#vulkan-or-sycl) compares Vulkan and SYCL on Arc cards. The ROCm build carries AMD's HIP runtime in its archive. The OpenVINO build runs on Intel processors, graphics and NPUs; llama.cpp's documentation describes its optimizations and model support as work in progress.

### CUDA vs Vulkan {#cuda-or-vulkan}

On an NVIDIA card, the CUDA build processes prompts faster than the Vulkan build. In the results that people published in llama.cpp's GitHub discussions, collected in the [NVIDIA guide](/blog/local-ai-nvidia-gpu#cuda-or-vulkan), CUDA processed prompts 11 to 56 percent faster than Vulkan on the same RTX card, and in recent results the two generated text within 10 percent of each other. For example, on an RTX 3060 under Windows in June 2025, with a 7B model at Q4_0 and build b5688, the CUDA build generated 68 tokens per second and processed prompts at 2,020 tokens per second, and the Vulkan build generated 65 and processed 1,682. The speed of prompt processing matters when you give a model long documents, or when a coding tool sends it whole files.

The Vulkan build is a download of 39 MB, against 661 MB for the CUDA 13 build with its libraries, and it can use graphics cards of different makers in one device together, as the NVIDIA guide shows.

## How do you install llama.cpp on Windows? {#install}

llama.cpp can be installed in five ways: with the install script, with winget, from a release zip, with the Llama app, or from source. The install script installs one program that runs every tool as a subcommand, and winget and the zips install each tool as a program of its own.

### With the install script {#script}

The llama.cpp project's install script finds out which build your device can run. Open PowerShell and run:

```powershell
irm https://llama.app/install.ps1 | iex
```

The script tries the builds in this order: CUDA, ROCm, Vulkan and CPU. The CUDA build of the script needs NVIDIA's CUDA Toolkit, and its ROCm build needs AMD's HIP SDK. If your device has an NVIDIA or AMD card without them, the script prints where to get them and goes on to the next build. It installs one program, `llama.exe`, in `%LOCALAPPDATA%\Microsoft\WindowsApps`, a folder that Windows keeps on your path. The script runs on x64 and Arm devices.

`llama.exe` runs the tools as subcommands, such as `llama serve` for the server and `llama cli` for a chat in the terminal. To update, run the same command again: the script replaces `llama.exe` when a newer build exists and otherwise says that it is up to date. To skip a build, set `SKIP_CUDA`, `SKIP_ROCM` or `SKIP_VULKAN` first, for example `$env:SKIP_CUDA = '1'`.

### With winget {#winget}

```powershell
winget install llama.cpp
```

The winget package installs the Vulkan build for x64 or Arm, and Microsoft's Visual C++ Redistributable, which the build needs. It adds `llama-server`, `llama-cli`, `llama-bench`, `llama-quantize` and the other tools to your path. llama.cpp's documentation says that the package is updated automatically with new releases, and `winget upgrade llama.cpp` installs the newest.

### From a release zip {#zip}

A zip gives you the CUDA build without the CUDA Toolkit, or any other build from the [table](#builds).

1. Open the [releases page](https://github.com/ggml-org/llama.cpp/releases) of llama.cpp on GitHub and expand **Assets** under the newest build. Download the zip for your graphics card, for example `llama-b12977-bin-win-vulkan-x64.zip`.
2. Extract the zip into a folder of its own, such as `C:\llama.cpp`. For a CUDA build, also download `cudart-llama-bin-win-cuda-13.5-x64.zip`, or the CUDA 12.4 one for the CUDA 12 build, and extract it into the same folder.
3. Open a terminal in the folder and run `.\llama-server.exe -hf unsloth/Qwen3.5-9B-GGUF`.

The builds on the releases page are nightly builds, named by their build number, and several are published each day. To update, download the zip of a newer build and replace the files in the folder.

### The Llama app {#llama-app}

Llama is a tray app for Windows 11 from the llama.cpp team and Hugging Face, published under the MIT licence; version 0.15.0 came out on 27 November 2026. You install it from the `.msixbundle` file on its [releases page](https://github.com/ggml-org/Llama-Windows/releases). It uses an installed `llama.exe` or downloads one, and runs `llama serve` in the background. Its menu lists recommended models, keeps several models loaded while they fit in memory, and opens a chat window with Alt+Space. Its README says that it sends no telemetry.

### Building from source {#build-from-source}

llama.cpp's build guide uses Visual Studio 2022 with the **Desktop development with C++** workload and four components: C++ CMake tools for Windows, Git for Windows, the C++ Clang compiler for Windows and MSBuild support for LLVM (clang). In a Developer PowerShell for Visual Studio 2022, run:

```powershell
git clone https://github.com/ggml-org/llama.cpp
cd llama.cpp
cmake -B build
cmake --build build --config Release -j 8
```

This builds the CPU version, and CMake places the programs under `build\bin`. For CUDA, install NVIDIA's CUDA Toolkit and add `-DGGML_CUDA=ON` to the first `cmake` command. For Vulkan, install the Vulkan SDK and add `-DGGML_VULKAN=ON`.

## How do you run a model? {#run}

`llama-server` downloads a model from Hugging Face, loads it and serves it over an HTTP API, with a chat page in the browser. After the install script, the command is `llama serve`, and with winget or a zip, it is `llama-server`:

```powershell
llama-server -hf unsloth/Qwen3.5-9B-GGUF
```

`-hf` takes a Hugging Face repository and, after a colon, a quantization, such as `unsloth/Qwen3.5-9B-GGUF:Q8_0`. Without one, llama.cpp downloads the Q4_K_M file, or the first file of the repository if it has no Q4_K_M. It also downloads the vision projector, the file a model needs to accept pictures, if the repository has one. The Q4_K_M file of Qwen 3.5 9B is 5.7 GB, which a graphics card with 8 GB holds whole. [Best local LLM for 8 to 32 GB of VRAM](/blog/best-local-llm) gives a model for each size of card, and [GGUF quantization explained](/blog/gguf-quantization) explains the names of the files.

When the model has loaded, open `http://127.0.0.1:9931` in your browser. The page is Llama Chat, llama.cpp's built-in chat app. The server listens only on your own device, and `--port` sets another port.

You don't need to set how many layers go on the graphics card. `-ngl`, the number of layers in graphics memory, is `auto` by default. `--fit`, which is also on by default, sets the layers and the context size that you leave unset so that the model fits in the memory of each device, with a margin of 1,024 MiB, and it never lowers the context below 4,096 tokens. To set the context yourself, add `-c 32768`, for example. To see which graphics cards llama.cpp finds, run `llama-server --list-devices`.

### Where does llama.cpp save models? {#models-folder}

llama.cpp keeps downloaded models in the Hugging Face cache, which on Windows is `%USERPROFILE%\.cache\huggingface\hub`. The `LLAMA_CACHE`, `HF_HUB_CACHE` or `HF_HOME` environment variable moves it, in that order of precedence. The Llama app uses the same folder, so a model downloaded with one is available to the other.

If you start `llama-server` with no model, it starts in router mode: it serves every model in the cache and loads each one when a request names it. `--models-dir` points it at a folder of GGUF files instead.

### Using the API {#api}

`llama-server` answers OpenAI's API at `http://127.0.0.1:9931/v1`, so a program that lets you set the base URL of an OpenAI-compatible API can use your model. In PowerShell:

```powershell
$body = '{"messages": [{"role": "user", "content": "Hello"}]}'
(Invoke-RestMethod http://127.0.0.1:9931/v1/chat/completions -Method Post -ContentType 'application/json' -Body $body).choices[0].message.content
```

## Troubleshooting {#troubleshooting}

- If the model runs on the processor, run `llama-server --list-devices`. If it lists no graphics card, install the current driver from NVIDIA, AMD or Intel. With a CUDA build, check that the files of the CUDA libraries zip are in the same folder as `llama-server.exe`, and that the driver is version 580 or later for CUDA 13.
- If Windows reports a missing DLL when a program from a zip starts, install Microsoft's Visual C++ Redistributable, which the winget package installs with llama.cpp.
- If the install script installed the Vulkan build on a device with an NVIDIA card, check that the CUDA Toolkit is installed, which the script's CUDA build needs. Then set `$env:FORCE_UPDATE = '1'` and run the script again, or use the CUDA zip with its libraries.
- If the port is in use, start the server on another one, such as `--port 9932`.
- If the CUDA 13 build does not use a GeForce GTX 10 card, use the CUDA 12 build or the Vulkan build. CUDA 13 does not support these cards.

## llama.cpp in Hearthscale {#hearthscale}

Hearthscale runs llama.cpp for you, with a desktop app for chat and apps for dictation, meeting notes, pictures and music. Hearthscale Server installs a build of llama.cpp when it first starts, checks each download against its published checksum, and runs every chat model on that build:

- On Windows, the Server first installs the Vulkan build, so that setup stays short. On a device with an NVIDIA card, it then moves to the CUDA build in the background and installs NVIDIA's CUDA libraries with it, so you need no CUDA Toolkit.
- Each Hearthscale update installs the newer build of llama.cpp that it ships. Between updates, the Server reads llama.cpp's releases once a day and shows when a newer build is available, which you install from the llama.cpp card in **Runtime**. Before it switches, the Server checks that the new build runs on your device and reads each of your models.
- The llama.cpp card's **Acceleration** menu switches between CUDA, Vulkan and CPU, and **Forks** adds the builds of a fork of llama.cpp from its GitHub repository.
- **Import model** lists the models in the Hugging Face and llama.cpp download caches under **Models in other apps**. **Use in place** adds one to your library without a copy, so a model that you downloaded with `llama-server -hf` needs no second download.
- The Server answers OpenAI's API and Anthropic's Messages API for other programs, and your other devices can use its models.

[Runtimes and builds](/docs/server/runtime) describes each step. [Download Hearthscale](/download) for Windows or Linux. Hearthscale is free, and you need no account.

## Sources {#sources}

Read on 4 December 2026.

- llama.cpp on GitHub: the [README](https://github.com/ggml-org/llama.cpp), the [install guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md), the [build guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md), the [server's documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md), the [command-line options](https://github.com/ggml-org/llama.cpp/blob/master/tools/cli/README.md), the [OpenVINO backend](https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/OPENVINO.md), the [cache directory](https://github.com/ggml-org/llama.cpp/blob/master/common/hf-cache.cpp) and the [release process](https://github.com/ggml-org/llama.cpp/blob/master/docs/release.md); the assets and sizes of [build b12977](https://github.com/ggml-org/llama.cpp/releases/tag/b12977).
- The install script, [llama.app/install.ps1](https://llama.app/install.ps1), and [llama.app](https://llama.app).
- The winget manifest of [ggml.llamacpp b12973](https://github.com/microsoft/winget-pkgs/tree/master/manifests/g/ggml/llamacpp/b12973).
- [Llama for Windows](https://github.com/ggml-org/Llama-Windows), its README and its [release 0.15.0](https://github.com/ggml-org/Llama-Windows/releases/tag/v0.15.0).
- NVIDIA, [CUDA Toolkit release notes](https://docs.nvidia.com/cuda/cuda-toolkit-release-notes/index.html): the minimum driver versions, and the GPUs that CUDA 13 no longer supports.
- The [RTX 3060 results under Windows](https://github.com/ggml-org/llama.cpp/discussions/10879#discussioncomment-13499036) in [Performance of llama.cpp with Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879). The other CUDA, Vulkan, ROCm and SYCL results are listed in the sources of the [NVIDIA](/blog/local-ai-nvidia-gpu#sources), [AMD](/blog/local-ai-amd-gpu#sources) and [Intel](/blog/local-ai-intel-gpu#sources) guides.

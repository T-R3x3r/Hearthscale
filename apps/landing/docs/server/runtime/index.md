---
title: Runtimes and builds
description: The programs that run your models, and how to install, switch and update them.
---

A runtime is the program that runs a model. The first time it starts, Server installs a build of each runtime that this device can run. Open **Runtime** to see and change them.

On Windows and Linux x64, Server first installs the Vulkan build of a runtime that has one. On Linux with an NVIDIA graphics card, Server first installs the CUDA build of llama.cpp. If a build cannot run on this device, for example because it has no Vulkan driver, Server removes it and installs the next one: the Vulkan build after the CUDA build, and the CPU build after the Vulkan build. The chat runtime starts as soon as its own build is installed, so chat does not wait for the other downloads. On Windows with an NVIDIA graphics card, Server then moves each runtime to its faster CUDA build in the background. See [faster builds](#faster).

:::figure{caption="Runtime. Each card is one runtime, with the tasks and file formats it runs and the build in use."}
![The Runtime page with llama.cpp and stable-diffusion.cpp cards, each Active, with Acceleration, Build and Forks.](/docs/images/server-runtime.jpg)
:::

| Runtime                  | Runs                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| **llama.cpp**            | Chat, vision, embedding and reranking models in GGUF                                              |
| **stable-diffusion.cpp** | Image and video generation, and image upscaling with an ESRGAN model                              |
| **whisper.cpp**          | Whisper transcription, on Windows and Linux                                                       |
| **sherpa-onnx**          | Whisper ONNX transcription, and Kokoro or VITS voices                                             |
| **NeMo-Speech.cpp**      | NeMo speech transcription, live for a model that streams, and speaker diarization with Sortformer |
| **transcribe.cpp**       | Parakeet, Qwen3-ASR, Moonshine and other speech GGUF models, live for a model that streams        |
| **audio.cpp**            | Music generation and stem separation with audio.cpp GGUF models                                   |
| **Diffusers**            | Music generation, on Windows or Linux with an NVIDIA graphics card                                |

NeMo-Speech.cpp and audio.cpp run on Windows and Linux x64. The CUDA build of audio.cpp on Windows also installs NVIDIA's CUDA libraries unless they are already on the computer's path. Its CPU and Vulkan builds are the portable ones, which run on every x64 processor.

## Choose a build {#build}

Each card has two menus: **Acceleration**, such as CPU, Vulkan or CUDA, and **Build**, the release. Beside each build, the **Build** menu shows **Active** or the size of its download. Choose a build, then choose **Install**. Server checks the download against its published checksum, installs the build, and makes it the runtime's build in place of the build it had. It waits until the runtime has no request or job, switches, and then removes the old build. Until it switches, you can choose **Cancel install**: the old build stays, and the new one is removed. If the new build does not start, the old build stays in use and the card says why; Server removes the new build when it next starts.

Each runtime uses one build at a time, and every model of that runtime runs on it. Server keeps only that build on disk, and a build that an installation request still waits for or installs. When such a request ends, Server removes the build if no runtime uses it. When Server starts, it removes every installed build that no runtime uses and no such request names. A build that a request keeps shows **Installed**; choose **Use this build** to switch to it.

To remove the build in use, choose the delete button in the card's header. The runtime then has no build until you install one. The Server refuses to remove a build while that runtime answers a request or runs a job, so finish that work first.

Server knows a build by its release files, not by its name. If a Server update lists a build that you installed under another name, Server keeps the installed copy under the new name and installs nothing again. If a Server update lists other release files under the name and release of a build you installed, Server removes the installed copy and installs the build it lists. A build that the Server no longer lists takes the name the Server gives such builds now, and gets update notices.

On Windows, Server sets each runtime program it installs to the UTF-8 code page. Paths and text with letters such as é, ü or 田, for example in your Windows user name, then reach the runtime unchanged. A program that already sets a code page or has a digital signature stays as it is.

If Server cannot read the record of installed runtimes, each runtime uses the build on the disk, the newest where there are several, and that start removes nothing.

The build in use reads every model of its runtime before the model loads. A model it cannot read shows **unavailable** in [My models](/docs/server/models/library#build). The reason names an installed build that can read it, if there is one.

A runtime card shows **Unused** if it has an installed build, no model or installation plan uses it, and it isn't a default runtime for this device. The label shows how much disk space the build uses, so you can decide whether to remove it.

The Diffusers runtime also installs its own copy of Python and CUDA packages, which total several gigabytes. This leaves your system's Python unchanged.

## Faster builds {#faster}

Some runtimes have a faster build for your graphics card. On Windows with an NVIDIA graphics card, these are the CUDA builds of llama.cpp, stable-diffusion.cpp and audio.cpp. Each is a larger download than the Vulkan build, and also installs NVIDIA's CUDA libraries unless they are already on the computer's path. The first start therefore installs the Vulkan builds, so setup stays short.

When setup is done, Server moves each runtime to its faster build, one runtime at a time, with the steps of [Install an update](#install). A move starts only when no model downloads and no runtime installs, and only for a runtime that uses a build the first start installs. llama.cpp moves first, and the other runtimes move only where its CUDA build finds the graphics card. A runtime that a later Server update adds moves too. While a runtime moves, its card shows the download and each step. To stop the move, choose **Cancel update**: the runtime keeps its build, and Server does not move it again.

Server moves each runtime once. If the faster build cannot run on this device, the runtime keeps its build, Server removes the faster build and does not try again, and the reason is in the Server log. If the download fails, Server tries again at its next start, unless the downloaded file does not match its checksum. A build that you choose on a card stays: Server does not replace it with a faster build. A faster build gets updates like any other build.

To stop these moves, for example on a metered connection, turn off **Install faster builds automatically** at the top of **Runtime**. A move that has not started its switch stops, and the runtime keeps its build. When you turn the switch on again, the moves start again. The switch shows only on a device that has a faster build.

## Updates {#updates}

Each Hearthscale update updates your runtimes too. At the first start of a new version, the Server installs the build that the version ships for each runtime whose build in use is older, with the steps of [Install an update](#install). A runtime that uses a build from a fork, or a build newer than the one the version ships, keeps its build. If a step fails, the runtime keeps the build in use, and its card says why. If the Server stops before an update ends, it starts the update again at its next start.

If the new version cannot run the build in use, as with Diffusers after its Python packages change, the Server installs the version's build in its place when it starts. A runtime that the new version adds is installed as on a new installation. A runtime whose build you removed stays removed.

Runtimes also release builds between Hearthscale updates. The Server reads the releases of each runtime, and of the forks you added, once a day. A release source that it read in the last day is not read again when the Server restarts. A source that could not be read is tried again after an hour. The Server downloads none of these builds until you choose to.

A newer build is one with the same acceleration and from the same repository as the build in use, whose release number is higher. Server compares release numbers of the forms `b11981`, `master-1024-77b72a2` and `v1.13.8`; a build with a release name of another form is never offered as an update. A runtime whose releases are numbered as versions is offered newer builds of the same major version only, or of the same major and minor version when the major version is 0. A new major version can drop options the Server uses, so you choose it yourself in **Build**. After a Server update, a newer build that the Server ships is offered too, whatever its version.

When a newer build is available:

- Its card shows the version, for example **b12000 available**.
- **My models** shows a notice with **Open Runtime**, and the Server's tray menu shows a line that opens **Runtime**.
- In Hearthscale, the **Server** button at the bottom of the left rail shows a dot, and the button's name says which runtimes to update. Choose it to open **Runtime**.

You see each new version once, whatever acceleration you use. The notices go away when you open **Runtime**.

To check a runtime yourself, choose **Check for updates** on its card. The NeMo-Speech.cpp and Diffusers cards have no **Check for updates**: their new builds come with Server updates. If GitHub limits the reads from your device, the card says when to try again.

### Install an update {#install}

Choose **Install** with the version on the card. The Server then does these steps:

1. It downloads the build and checks the download against its published checksum.
2. It checks that the build runs on this device and accepts every option the Server puts on the runtime's command line, and that it accepts the settings of your models. A new llama.cpp build must also read each of your models that the build in use reads.
3. It waits until the runtime has no request or job, then switches to the new build. A model that was loaded on the old build loads again on the new build at its next request.
4. It removes the old build, unless an installation request that waits or installs names it.

If a step fails, the build in use stays in use, and the card says why. A build that this update downloaded is removed again. To try again, choose **Install**.

To stop an update before it switches, choose **Cancel update**. The build in use stays, and a build that the update downloaded is removed.

## This device {#computer}

**This device**, at the bottom of **Runtime**, shows the device's memory and each graphics card that the language runtime sees, with how much of each is available. Choose **Refresh** to read them again.

Next: [add a fork](/docs/server/runtime/forks) or [set model defaults](/docs/server/runtime/defaults).

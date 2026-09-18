---
title: Engines and hardware
description: Inspect the runtime that runs your models and the hardware it can see.
---

Open **Runtime** in Hearthscale Server. An engine is the program that runs a model; downloading weights does not install every engine or make every model format compatible.

:::figure{caption="Runtime shows the selected engines, installable packs and detected hardware."}
![Runtime settings listing llama.cpp and stable-diffusion.cpp engine packs and the detected graphics card.](/docs/images/server-runtime.jpg)
:::

## Read the engine list

Each engine row shows its build, installation state and compatibility result. The selected engine is marked **selected**.

Use **Install** for an available engine pack you need. Use **Select** to choose an installed engine for its model kind. Read any compatibility reason before trying to load a model.

Engine builds are pinned to the Hearthscale release. Runtime is not a general installer for arbitrary engine versions.

## Check the hardware

Under **This computer**, inspect the devices found by the engine. The memory numbers are the values seen during the hardware survey.

Choose **Survey again** after a driver or hardware change. If no device answers the text engine, inspect the engine state and its reported reason.

## If an engine is incompatible

A selected engine that cannot run is reported explicitly. Select a compatible installed engine, install a suitable offered pack, or address the reason reported by the survey.

A successful download does not imply compatibility with every GPU, driver or model architecture. The Runtime page and the model's load error describe what this installation can actually run.

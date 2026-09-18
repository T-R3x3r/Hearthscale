---
title: Load settings
description: Balance context length, GPU use and memory for each model.
---

In **My models**, select the gear beside a downloaded model. Load settings apply to that model on this Server.

Begin with the engine's defaults. Change one setting at a time so you can tell whether it helped.

:::figure{caption="Load settings control how a model uses memory. The estimate is a guide, not a guarantee."}
![A model’s load settings dialog with context length, GPU offload, attention, cache and a memory estimate.](/docs/images/server-load-settings.jpg)
:::

## Context length

**Context length** is the maximum working window, measured in tokens. It must hold the input and the generated response. Longer contexts can require more memory.

Choose a window that covers the task you intend to run. Setting the largest number the weights support does not guarantee the computer can load it.

## GPU offload

**GPU offload** controls how much of the model runs on the graphics device. The choices range from CPU-only to every layer on the card, with partial offload in between.

If loading fails for lack of GPU memory, lower the context length or offload fewer layers. A smaller model or quantization may also help.

## Attention and cache

**Flash attention** and **KV cache on the card** affect how the engine handles the conversation's working state. Leave them at the engine's choice unless you have a reason to change them.

Under **Advanced settings**, the K and V cache types can change memory use. Some combinations have additional requirements; the dialog explains a blocked choice.

## Advanced settings

| Setting                    | Controls                                                              |
| -------------------------- | --------------------------------------------------------------------- |
| Evaluation batch size      | How much input the engine processes in a batch.                       |
| CPU threads                | The thread count requested from the engine.                           |
| Parallel sequences         | The number of concurrent sequences the model is configured to handle. |
| Keep the weights in memory | Whether to request locked model memory.                               |
| Memory-map the weights     | Whether the engine maps the model file into memory.                   |
| Seed                       | The seed supplied to the engine.                                      |

The memory estimate is a guide, not a guarantee. Other applications and loaded models also use memory.

## Apply a change

Use the dialog's save control and read any refusal. A loaded model may need to reload to use its new settings, so finish active requests before changing a configuration you depend on.

To control when models unload, see [Memory and loaded models](/docs/server/models/memory).

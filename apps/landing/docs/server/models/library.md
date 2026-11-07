---
title: My models
description: Load, unload, configure and delete the models on this device, and see how much memory each uses.
---

**My models** lists downloaded models with their task, file type, size and capabilities. A LoRA adapter's row also shows **Compatible with** and the models it is compatible with. Search by name or filter by type.

:::figure{caption="Hover over a model to show its settings and delete buttons."}
![Qwen3 4B in My models, running, with its gear, delete and Unload buttons showing.](/docs/images/server-model-row.jpg)
:::

With no model on this device, the page lists the recommended models. Choose the ones you want, then press **Download**. If the recommended models could not be read, the page says so, and you can find a model in [Explore](/docs/server/models/explore).

**Update** appears on a recommended model when newer files are available. Press it to download the new files and remove the old ones.

Names come from the repository or imported file. Duplicate names add the quantization, then publisher, then a number as needed. The desktop, Server and tray use these names; the [API](/docs/server/api) uses model IDs.

## Model memory usage {#memory}

Hover over a model's memory mark to see estimated graphics and system memory, context length and possible growth during use. For media models, the estimate describes one job of the size shown. Check **Loaded** for models already in memory.

A red mark means the model cannot start. Hover for the reason and suggested action. See [memory planning](/docs/server/models/memory#plan).

## Load and unload {#load}

**Load** puts a chat, embedding or reranking model in memory and [keeps it loaded](/docs/server/models/memory#keep). **Unload** frees memory without deleting files. A failed load shows the reason and **Retry load**.

Media models start on request. With **Just-in-time model loading** enabled in [API & access](/docs/server/api), requests can also load other models automatically.

Draft weights load with a chat model. See [speculative decoding](/docs/server/models/settings#speculative). A language model's LoRA adapter loads with its main model. An image model's adapter applies to each job that names it. See [LoRA adapters](/docs/server/models/settings#lora).

## Switch builds for an unavailable model {#build}

**Unavailable** means the active runtime build cannot read the model. The reason names a compatible installed build, if one exists. Choose **Choose a build**, select it in [Runtime](/docs/server/runtime#build), then **Use this build**. Otherwise, [add a fork](/docs/server/runtime/forks) that supports the model.

A model you [use in place](/docs/server/models/import#in-place) also shows **unavailable** once the other app no longer keeps its file. Its reason says so, and you can only delete it.

## Follow a download {#downloads}

| State                                            | What to do                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Downloading or importing                         | Wait, or choose **Cancel** to pause.                                 |
| **Finishing…**                                   | Server checks or unpacks the files. Wait.                            |
| Paused                                           | Choose **Resume download** or **Resume import**.                     |
| **Download interrupted**, **Import interrupted** | Read the reason, then choose **Retry download** or **Retry import**. |

Paused downloads keep their partial files. Downloads interrupted by a Server shutdown resume on startup. When the network drops during a download, the Server tries again and continues from where it stopped; after five minutes with no data, the download shows as interrupted.

**Unused** means no app or download of yours needs the model. You can delete it.

## Delete a model {#delete}

Hover over a model, choose the delete button, then **Delete model**. Finish or cancel active requests first. Components shared with another model or pending download stay on disk. You can download models again from Explore or import your original files.

## Move your models to another folder {#folder}

Models can take many gigabytes. To keep them on another folder or drive, go to **Models folder** at the bottom of **My models**, choose **Change** and pick a folder. The Server moves every model there, with paused downloads, and shows how far the move is. Other files in the old folder stay where they are.

- Unload every model and let jobs and downloads finish first. The Server refuses the change and names what is in use.
- Pick a folder that holds no models, outside the Server's data folder and the folder Hearthscale is installed in. If it holds other files, the Server puts the models in a **Hearthscale models** folder inside it. On another drive, it must have room for all your models.
- While the move runs, nothing loads, runs or downloads a model.
- If the move stops, the displayed path shows which folder is active. The Server finishes cleanup or restores the original folder when it starts again. If recovery cannot finish, file operations stay blocked; reconnect the drive or close programs using its files, then retry the folder change.

Runtimes, settings and logs stay in the Server's [data folder](/docs/server/troubleshooting#data).

## Describe images for text models {#pictures}

Under **Image understanding → Describe images for text models**, choose an **Image description model**. It describes pictures for models without vision. **Automatic** uses the first suitable downloaded vision model on this device.

## Requests from other devices

Model installation requests appear at the top of **My models**. See [Install requests](/docs/server/sharing/requests).

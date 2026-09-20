---
title: Manage your models
description: Load models, change their defaults and remove downloads you no longer need.
---

Open **My models** to see the library. Each row shows the model's name, task, format or quantization, size and state. Hover over a row or focus it to reveal settings and removal controls. Detailed file and runtime information is in the gear's **Info** tab.

Use **Import model** to select GGUF weights already on this computer, with an optional matching vision projector. Server copies supported files into its library and leaves the originals untouched. See [local file import](/docs/server/models/download#import-a-gguf-from-this-computer) for the steps.

## Load a language model

Choose **Load** on a downloaded chat, embedding or reranking model. Loading moves it into memory so it can answer requests. Open **Loaded** to inspect resident models, keep one loaded or open its settings. **Unload** releases a resident model's memory while keeping its files.

When **Load models on demand** is enabled in **Runtime**, a request can load a downloaded language model for you. A download can remain on disk without occupying model memory.

Image, transcription and speech models run when a request or preview uses them. They do not need to be loaded as resident chat models.

Auxiliary draft models are supporting weights for another model's speculative decoding settings. They show their method in the library and can be inspected or removed, but have no standalone **Load** or **Try model** action. Clear a main model's draft selection before removing the weights it uses.

## Understand the state

| State                | What to do                                                                      |
| -------------------- | ------------------------------------------------------------------------------- |
| Downloading          | Wait for completion or use **Cancel**.                                          |
| Importing            | Wait for the local copy to complete or use **Cancel**.                          |
| Finishing…           | The downloaded files are being verified or unpacked.                            |
| Paused               | Choose **Resume download** or **Resume import** to continue.                    |
| Download interrupted | Read the reason and choose **Retry download** when it is resolved.              |
| Import interrupted   | Read the reason, keep the source files available, then choose **Retry import**. |
| Ready on disk        | Choose **Load** for a resident model, or open **Try model**.                    |
| Starting or running  | Inspect the resident model in **Loaded**.                                       |
| Failed               | Read the reason, then use **Retry load** when the cause is resolved.            |
| Unavailable          | Read the reason and resolve the missing model or runtime requirement.           |

## Change settings and try a model

Select the gear to open the tabs for that model's task. Save defaults for loading, generation, prompting or audio, then open **Try model** to exercise them locally. See [Model settings](/docs/server/models/loading).

## Describe pictures

Under **Image understanding**, **Describe images for text models** chooses a model that can describe images for text-only conversations. Choose an available vision-capable model. This is separate from selecting a conversation's main model.

## Remove a download

Use the trash control and confirm when you want to remove downloaded files. Finish or cancel work using the model first; an active operation prevents removal.

For a model imported from this computer, removal deletes the managed library copy. It does not delete the original file you selected.

Paused and interrupted downloads also have a trash control. It removes their partial files and saved download request, so they do not return after restarting Server.
Paused imports can also be removed; their source files stay untouched.

Use **Unload** in My models or Loaded when you only want to release a resident model's memory. Both keep its downloaded files.

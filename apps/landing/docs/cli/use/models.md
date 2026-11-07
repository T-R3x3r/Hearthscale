---
title: Models
description: Find, install, load and delete models from the terminal.
---

## Find a model

```sh
hearthd models search qwen3
hearthd models search whisper --task transcription
```

`--task` limits the search to one kind of model: `all` (the default), `text`, `embedding`, `rerank`, `image`, `transcription`, `speech`, `music` or `draft`. `--limit` sets how many results print, 20 by default. A gated repository is marked **gated**.

:::figure{caption="Search results with each model's size, downloads and abilities."}
![hearthd models search qwen3: repositories with their parameters, downloads, and vision, tools and reasoning notes.](/docs/images/cli-models-search.png)
:::

## Install a model

```sh
hearthd models install Qwen/Qwen3-0.6B-GGUF
```

Pick the file with the arrow keys. `hearthd` then shows the runtime the model needs, the download and the free space, and asks before it starts. When the runtime build the file needs is not on this computer, the install fetches it too.

:::figure{caption="The install question for a Hugging Face repository."}
![hearthd models install: the chosen Q8_0 file, the runtime llama.cpp, a 610 MB download, and Install it? (y/N).](/docs/images/cli-models-install.png)
:::

- `--file Q4_K_M` names the file, by its quantization or its path, and skips the pick.
- `--projector` names the vision projector, where the repository offers several.
- `--yes` installs without asking.
- A model Hearthscale recommends for this computer installs by its id, which `hearthd models list --all` shows.
- A gated repository needs a [Hugging Face token](/docs/cli/use/account#token).

`hearthd` shows the download's progress. Press **Ctrl+C** to stop watching: the download carries on, and `hearthd models list` shows it.

Already have a GGUF file? `hearthd models import model.gguf` copies it into the library and leaves the original as it is. Add `--projector` with a vision model's projector file.

## Load and unload

```sh
hearthd models list       # what this computer holds
hearthd models load       # pick a model to load
hearthd models unload     # pick a model to unload
```

Leave out the model to pick it from a list. In a script, name it: `hearthd models load hearthscale/qwen3-4b`.

`models load` takes a language model: a chat, utility, vision, embedding or rerank model. A model you load stays in memory until you unload it. Image, upscaling, music, separation, speech, transcription and diarization models start for each job, so they need no load.

:::figure{caption="Picking a model to load."}
![hearthd models load: a list of installed models with their role, size and state, the first one chosen.](/docs/images/cli-models-pick.png)
:::

A model that the active runtime build cannot read shows as **unavailable**, with what it needs. Where another installed build can read it, the state names that build: switch to it with [`hearthd runtime install`](/docs/cli/use/runtime).

## Delete a model

`hearthd models delete` deletes a model and its files after it asks. `hearthd models cancel` stops a download.

## Models folder {#folder}

```sh
hearthd models folder               # where your models are
hearthd models folder D:\Models     # move them there
```

With a folder, `hearthd` moves every model there and shows the move's progress. Unload every model and let jobs and downloads finish first; the command names what is in use. The folder must hold no models and be outside the Server's data folder and the folder Hearthscale is installed in. If it holds other files, the models go into a `Hearthscale models` folder inside it. On another drive, it must have room for all your models. Press **Ctrl+C** to stop watching: the move carries on, and `hearthd models folder` shows it. If the move stops, your models stay in the old folder and the command prints the reason. If the Server stops during the move, it finishes or takes back the move when it starts again.

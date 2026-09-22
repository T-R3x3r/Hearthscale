---
title: Models
description: Find, install, load and delete models from the terminal.
---

## Find a model

```sh
hearthd models search qwen3
hearthd models search whisper --task transcription
```

`--task` limits the search to one kind of model: `all` (the default), `text`, `embedding`, `rerank`, `image`, `transcription`, `speech`, `music` or `draft`.

:::figure{caption="Search results with each model's size, downloads and abilities."}
![hearthd models search qwen3: repositories with their parameters, downloads, and vision, tools and reasoning notes.](/docs/images/cli-models-search.png)
:::

## Install a model

```sh
hearthd models install Qwen/Qwen3-0.6B-GGUF
```

Pick the file with the arrow keys. `hearthd` then shows the runtime the model needs, the download and the free space, and asks before it starts.

:::figure{caption="The install question for a Hugging Face repository."}
![hearthd models install: the chosen Q8_0 file, the runtime llama.cpp, a 639 MB download, and Install it? (y/N).](/docs/images/cli-models-install.png)
:::

- `--file Q4_K_M` names the file and skips the pick.
- `--yes` installs without asking.
- A curated model installs by its id, such as `hearthscale/qwen3-4b`. `hearthd models list --all` lists them.
- A gated repository needs a [Hugging Face token](/docs/cli/use/account#token).

Already have a GGUF file? `hearthd models import model.gguf` copies it into the library. Add `--projector` with a vision model's projector file.

## Load and unload

```sh
hearthd models list       # what this computer holds
hearthd models load       # pick a model to load
hearthd models unload     # pick a model to unload
```

Leave out the model to pick it from a list. In a script, name it: `hearthd models load hearthscale/qwen3-4b`.

:::figure{caption="Picking a model to load. Long names are cut to fit the terminal."}
![hearthd models load: a list of installed models with their role, size and state, the first one chosen.](/docs/images/cli-models-pick.png)
:::

## Delete a model

`hearthd models delete` deletes a model and its files after it asks. `hearthd models cancel` stops a download.

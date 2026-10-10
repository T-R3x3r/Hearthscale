---
title: Runtime
description: See and change the runtime builds that run your models.
---

A runtime is the program that runs a model, such as llama.cpp. Each has builds for different hardware, and one build per runtime is active. The Server installs what your computer needs when it first starts.

```sh
hearthd runtime list          # the builds this computer holds
hearthd runtime list --all    # every build published for it
hearthd runtime install       # pick a build to download
hearthd runtime use           # pick the build a runtime uses
hearthd runtime remove        # pick a build to remove
hearthd runtime check         # check for updates
```

:::figure{caption="hearthd runtime list: one build per runtime is active."}
![hearthd runtime list: the active builds of llama.cpp, stable-diffusion.cpp, whisper.cpp and sherpa-onnx, with what they run on, their size and state, and the line that counts the builds the list leaves out.](/docs/images/cli-runtime.png)
:::

Leave out the build to pick it from a list. In a script, name it as the **BUILD** column prints it, `<name>@<build>`. `use` offers the installed builds that run on this computer's hardware, and `remove` the installed builds that no runtime uses. `remove` asks first; add `--yes` in a script.

[Runtimes and builds](/docs/server/runtime) explains runtimes, builds and forks in the Server window.

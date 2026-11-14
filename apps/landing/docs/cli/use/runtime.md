---
title: Runtime
description: See and change the runtime builds that run your models.
---

A runtime is the program that runs a model, such as llama.cpp. Each has builds for different hardware, and one build per runtime is active. The Server installs what your device needs when it first starts.

```sh
hearthd runtime list          # the builds this device holds
hearthd runtime list --all    # every build published for it
hearthd runtime install       # pick a build to use in place of the one in use
hearthd runtime remove        # pick a build to remove
hearthd runtime check         # check for updates
hearthd runtime update        # pick a runtime to update
hearthd runtime cancel <name> # stop a runtime's install or update
```

:::figure{caption="hearthd runtime list: one build per runtime is active."}
![hearthd runtime list: the active builds of llama.cpp, stable-diffusion.cpp, whisper.cpp and sherpa-onnx, with what they run on, their size and state, and the line that counts the builds the list leaves out.](/docs/images/cli-runtime.png)
:::

Leave out the build to pick it from a list. In a script, name it as the **BUILD** column prints it, `<name>@<build>`. `remove` asks first; add `--yes` in a script.

`install` downloads the build if it is not on disk, makes it the runtime's build once the runtime has no request or job, and removes the build the runtime used. The command shows the download and each step until the new build is in use. If the new build does not start, the old one stays in use and the command prints why. `cancel llama.cpp` stops the install before it switches. The Server keeps one build per runtime on disk, and a build that an installation request still waits for or installs. A build you install stays: the Server does not move that runtime to a [faster build](/docs/server/runtime#faster).

## Updates {#updates}

The Server reads each runtime's releases once a day. `list` marks an active build that has a newer one, for example `b12000 available`. `check` reads every runtime's releases now; `check llama.cpp` reads one runtime's.

`update` installs the newer build of a runtime in place of the one it uses, and removes the old one. Name the runtime as the **FAMILY** column prints it, or leave it out to pick it. The command shows the download and the checks until the new build is in use. If a check fails, the old build stays in use and the command prints why. `cancel llama.cpp` stops an update before it switches; the old build stays in use. [Install an update](/docs/server/runtime#install) lists the steps.

[Runtimes and builds](/docs/server/runtime) explains runtimes, builds and forks in the Server window.

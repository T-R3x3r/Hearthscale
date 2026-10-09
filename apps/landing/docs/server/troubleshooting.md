---
title: Server troubleshooting
description: Fix downloads, models that will not load, and connection problems.
---

Read the reason Server shows first: on the model's row in **My models**, in the details of its memory mark, in **Memory decisions** on the **Loaded** page, on the **Runtime** page, or in the application's answer. A model needs a complete download, a runtime build that can read it, and enough memory.

## Models {#models}

:::accordion{title="A download failed"}
Check the network connection, the free disk space and, for a gated repository, the token saved in Explore. Then choose **Retry download** on the model. A download you paused uses **Resume download** instead.

**Finishing…** means Server still checks or unpacks the files. Large models can stay there for a while.
:::

:::accordion{title="A model shows unavailable"}
The runtime build in use cannot read the model's file. Choose **Choose a build** on its row and switch to the build its reason names. If no installed build can read it, [add a fork](/docs/server/runtime/forks) that can. See [A model that needs another build](/docs/server/models/library#build).
:::

:::accordion{title="A model will not load"}
The Server refuses a load before it starts when the memory does not hold it, and the words say what to do:

- "Close other programs to free …": other programs hold the memory the model needs. Close some of them, or choose a smaller model.
- "more than the … limit in Model defaults allows": a limit you set in [Model defaults](/docs/server/runtime/defaults) stops it. Raise the limit, or choose a smaller model.
- "more than this computer can give models": the model is too large for this computer. Choose a smaller file of the same model, or a smaller model.
- "Models kept loaded hold the memory it needs": let one of them unload in **Loaded**, then try again.

A shorter **Context length** in the model's settings also needs less memory. If a load still fails after it started, check in **Runtime** that the runtime shows as compatible, and read the reason on the model's row.

A model needs more memory than its file size. See [how the Server plans a load](/docs/server/models/memory#plan).
:::

:::accordion{title="A model loaded with a shorter context"}
The memory free, or the limits in Model defaults, did not hold the context you set, so the Server loaded the model with the longest context that fit. **Memory decisions** says which context it got and which of the two held it back. Free memory or raise the limits and load it again, or set a shorter context.
:::

:::accordion{title="A picture, a transcription or speech is refused"}
Each media job is planned before it starts, and refused when it does not fit, in the same words as a refused load. A job that needs more memory than the computer can give it while it runs is stopped. Close other programs, ask for a smaller picture or a shorter piece, or choose a smaller model. See [media and chat together](/docs/server/models/memory#media).
:::

:::accordion{title="A model keeps unloading"}
An idle model that is not kept loaded unloads after **Unload idle models after**, or to make room for another model. **Memory decisions**, in **Loaded**, says which model made room and why. Turn on its switch in **Loaded** to keep it. See [Loaded models and memory](/docs/server/models/memory).
:::

:::accordion{title="A model will not unload"}
A model that answers a request cannot unload. Finish or cancel the request in its application, then choose **Unload** again.
:::

## Connections {#connections}

:::accordion{title="An application cannot connect"}
Use the address and the token from **API & access**. The desktop app's own token does not work here. The address works only on this computer.
:::

:::accordion{title="Another computer cannot connect"}
Check that the Server is running and allows the computer, in **API & access → Connected surfaces**, and that both computers are online. See [Share models between computers](/docs/server/sharing).
:::

:::accordion{title="The window waits for the Server"}
Give the Server a moment to start, then read its log. Another program on port 7283, a runtime that fails to start, or an unavailable keychain can stop it. Do not start a second Server to work around a busy port.

If the window says the dashboard and server are incompatible, update both to the same version, quit the older Server and choose **Retry connection**.
:::

## Data and logs {#data}

| System  | Server data                                           |
| ------- | ----------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\inference`                |
| macOS   | `~/Library/Application Support/Hearthscale/inference` |
| Linux   | `~/.local/share/hearthscale/inference`                |

Inside, `models` holds the downloads and `logs/hearthd.log` the log. On Linux, `XDG_DATA_HOME` moves the folder. Keep it out of sync folders such as Dropbox or OneDrive.

## Report a problem {#report}

Include the Hearthscale version, your operating system, the runtime and its build, the model id and file, and the exact message. Say whether the request came from this computer or another one, and whether a smaller model works. Read log excerpts for private content before you share them.

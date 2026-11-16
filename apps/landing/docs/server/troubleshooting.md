---
title: Server troubleshooting
description: Fix downloads, models that will not load, and connection problems.
---

A model needs a complete download, a runtime build that can read it, and enough memory. When something fails, read the reason the Server shows first. You find it in one of these places:

- on the model's row in **My models**
- in the details of the model's memory mark
- in **Memory decisions** on the **Loaded** page
- on the **Runtime** page
- in the error your application receives

## Model problems {#models}

:::accordion{title="A download failed"}
Check the network connection, the free disk space and, for a gated repository, the token saved in Explore. Then choose **Retry download** on the model. For a download you paused, choose **Resume download** instead.

**Finishing…** means Server is still checking or unpacking the files. A large model can show it for a while.
:::

:::accordion{title="A model shows unavailable"}
The runtime build in use cannot read the model's file. Choose **Choose a build** on the model's row and switch to the build that the reason names. If no installed build can read the file, [add a fork](/docs/server/runtime/forks) that can. See [Switch builds for an unavailable model](/docs/server/models/library#build).
:::

:::accordion{title="A model will not load"}
If the memory cannot hold the model, the Server refuses the load before it starts. The message says what to do:

- "Close other programs to free …": other programs hold the memory the model needs. Close some of them, or choose a smaller model.
- "Windows' commit limit, RAM and page file together, leaves …": Windows cannot commit what the model needs. Close other programs, or give Windows a larger page file: free space on the page file's disk, or set a larger size in Windows' settings.
- "more than the … limit in Model defaults allows": a limit you set in [Model defaults](/docs/server/runtime/defaults) stops the load. Raise the limit, or choose a smaller model.
- "more than this device can give models": the model is too large for this device. Choose a smaller file of the same model, or a smaller model.
- "Models kept loaded hold the memory it needs": let one of them unload in **Loaded**, then try again. For an embedding or reranking model, the message can also name models in use: models that answer a request or answered one in the last 2 minutes.
- "Models loaded at once allows no more models beside the ones …": let one of them unload in **Loaded**, or raise **Models loaded at once** in [Model defaults](/docs/server/runtime/defaults), then try again.

A shorter **Context length** in the model's settings also needs less memory. If a load fails after it started, check that the runtime's card in **Runtime** shows **Active** and no error, and read the reason on the model's row.

A model needs more memory than the size of its file. See [how the Server plans a load](/docs/server/models/memory#plan).
:::

:::accordion{title="A model loaded with a shorter context"}
The free memory, or the limits in Model defaults, did not allow the context you set. The Server then loaded the model with the longest context that fit. **Memory decisions** shows the context the model got, and whether free memory or a limit held it back. Free some memory or raise the limits and load the model again, or set a shorter context.
:::

:::accordion{title="A media job is refused"}
The Server plans each media job before it starts. If there is not enough memory for the job, the Server refuses it with the same kind of message as a refused load. If a job needs more memory while it runs than the device can give it, the job is stopped. Close other programs, ask for a smaller picture or a shorter piece, or choose a smaller model. See [media jobs beside chat models](/docs/server/models/memory#media).

Before a job starts, the files it reads go to the Server's disk. If the disk has no room for a file, the Server refuses it and the message says how much room is left. Free up space on the Server's device, or send a smaller file.
:::

:::accordion{title="A model keeps unloading"}
A model that is not kept loaded unloads when it has been idle for the time in **Unload idle models after**, or when another model needs the room. **Memory decisions** in **Loaded** shows which model made room and why. To keep a model loaded, turn on its **Keep loaded** switch in **Loaded**. See [Loaded models and memory](/docs/server/models/memory).
:::

:::accordion{title="A model will not unload"}
A model that answers a request cannot unload. Finish or cancel the request in its application, then choose **Unload** again.
:::

## Connection problems {#connections}

:::accordion{title="An application cannot connect"}
Use the address and the token from **API & access**. The desktop app's token does not work here. The address works only on this device.
:::

:::accordion{title="Another device cannot connect"}
Check that the Server is running and that both devices are online. For a device on the Server's account, check that both are signed in to the same account. It needs nothing more. Any other device must be allowed. Open **API & access**, find it under **Waiting requests** or **Refused requests**, and choose **Allow**. See [Use your models from another device](/docs/server/sharing).
:::

:::accordion{title="The window waits for the Server"}
Give the Server a moment to start, then read the Server's log. Another program using port 7283 or an unavailable keychain can prevent the Server from starting. A runtime startup failure is logged and prevents that runtime from serving models. Do not start a second Server to work around a busy port.

If the window shows "The dashboard and server are incompatible.", update both to the same version, quit the older Server and choose **Retry connection**.
:::

:::accordion{title="Hearthscale says the Server is older"}
The **Server** button at the bottom of Hearthscale's rail shows a dot, and the button's name says that the Server is older than Hearthscale. Another Server runs on this device at an older version, such as a standalone Server or with `hearthd`. Update it, then start it again.
:::

## Data folder and logs {#data}

| System  | Server data                            |
| ------- | -------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\inference` |
| Linux   | `~/.local/share/hearthscale/inference` |

In this folder, `models` holds the downloads, unless you [moved your models](/docs/server/models/library#folder) to another folder, and `logs/hearthd.log` is the log. On Linux, `XDG_DATA_HOME` moves the folder. Keep it out of sync folders such as Dropbox or OneDrive.

## Report a problem {#report}

Include the Hearthscale version, your operating system, the runtime and its build, the model id and file, and the exact message. Say whether the request came from this device or another one, and whether a smaller model works. Check log excerpts for private content before you share them.

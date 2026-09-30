---
title: Server troubleshooting
description: Fix downloads, models that will not load, and connection problems.
---

Read the reason Server shows in **My models**, **Runtime** or the application's answer first. A model needs a complete download, a compatible runtime and enough memory.

## Models {#models}

:::accordion{title="A download failed"}
Check the network connection, the free disk space and, for a gated repository, the token saved in Explore. Then choose **Retry download** on the model. A download you paused uses **Resume download** instead.

**Finishing…** means Server still checks or unpacks the files. Large models can stay there for a while.
:::

:::accordion{title="A model will not load"}

1. In **Runtime**, check that the runtime shows as compatible.
2. Check that the download is complete.
3. Unload models you do not need.
4. In the model's settings, lower **Context length** or **GPU layers**.
5. Choose a smaller file of the same model.

A model needs more memory than its file size.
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

If the window reports an incompatible Server, update both to the same version, quit the older Server and choose **Retry connection**.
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

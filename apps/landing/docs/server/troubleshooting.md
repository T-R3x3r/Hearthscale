---
title: Server troubleshooting
description: Resolve model downloads, loading failures and connection problems.
---

Read the reason shown in **My models**, **Runtime** or the requesting application's response before retrying. A downloaded model, a compatible engine and enough memory are all needed for inference.

## A download failed

Check the network connection, free disk space and any repository access requirement. For Hugging Face repositories, verify access and the token saved in Explore. Choose **Retry download** from the model's row. A deliberately cancelled download uses **Resume download** instead.

If Explore cannot read a repository, use **Retry** in the details pane after resolving the error.

**Finishing…** means verification or unpacking is still running after the transfer. Large models can remain in this state for a while.

## A model will not load

1. Open **Runtime** and check the selected engine's compatibility.
2. Confirm the model download completed.
3. Stop idle models you no longer need.
4. Reduce the model's context length or GPU offload.
5. Try a smaller model or quantization if memory is still insufficient.

Use the model's gear to reach [Model settings](/docs/server/models/loading). A model's file size is smaller than its total runtime memory needs.

## A model keeps unloading

Check **Runtime → Unload idle models after** and **Models loaded at once**. An unpinned, idle model can expire or make room for another model. Use the keep-loaded switch in **Loaded** if you need it to remain resident.

## A model will not stop

A model serving a request cannot be unloaded while that request is active. Finish or cancel the request in its application, then try **Stop** again.

## An application cannot connect

Use the endpoint and bearer token from **Local API**. Do not use the desktop platform's token. The endpoint accepts connections only from this computer.

For remote Hearthscale access, check that the computer is approved in **Surfaces**, the Server is running, and both computers have connectivity.

## The dashboard is waiting for the daemon

Give startup a moment, then inspect the Server log if it does not recover. A port conflict, runtime startup failure or an unavailable credential store can prevent normal startup.

Port **7283** belongs to the local inference Server. Do not start another copy to work around a port conflict.

If the dashboard reports an incompatible server, update the dashboard and Server together, stop the older Server process and choose **Retry connection**. The dashboard checks their inference contract before sending management requests.

## Find Server data and logs

| Operating system | Server data                                           |
| ---------------- | ----------------------------------------------------- |
| Windows          | `%LOCALAPPDATA%\Hearthscale\inference`                |
| macOS            | `~/Library/Application Support/Hearthscale/inference` |
| Linux            | `~/.local/share/hearthscale/inference`                |

Linux honors **XDG_DATA_HOME**. Under the data folder, **models** holds downloads and **logs/hearthd.log** holds the Server log. Rotated logs have numbered suffixes.

Keep this data outside sync folders. Review log excerpts for private information before sharing them.

## What to include in a report

Record the Hearthscale version, operating system, selected engine, model ID, quantization, load settings and exact error. Explain whether the request came from the same computer or another one, and whether a smaller model works.

---
title: Set up Hearthscale Server
description: Open the dashboard, download a model and connect an application.
---

Use Server on the computer that will do the model computation. It needs enough disk space for the downloads and enough memory to run the model you choose.

## Open or install Server

::::tabs
:::tab{title="With the desktop app"}
Open Hearthscale and click **Server** in the title bar. The desktop app starts its bundled Server when it needs one and can attach to an already-running Server.
:::
:::tab{title="Server on its own"}
Choose **Hearthscale Server** on the [download page](/download). Download a build offered for your operating system, run the installer and open Server.

Follow the download page's availability labels. Headless one-line installers are not available yet.
:::
::::

## Run your first model

::::steps
:::step

### Check the runtime

Open **Runtime**. Confirm that a compatible engine is selected. If the offered engine pack is not installed, use **Install** and wait for it to finish.
:::
:::step

### Download a model

Open **Explore**, choose a model and inspect its download options. Select a file that fits your available storage and memory. See [Download a model](/docs/server/models/download).
:::
:::step

### Start the model

Open **My models**. Once the download is complete, choose **Start** on a chat model. Open **Loaded** to see its status.
:::
:::step

### Connect an app

In Hearthscale, choose that model from a conversation's model picker. For another application on this computer, use the endpoint and bearer token from [Local API](/docs/server/local-api).
:::
::::

## Keep the Server available

When the desktop app starts and owns a Server, quitting the desktop app also stops that Server. A Server started independently has its own lifetime.

Closing the independently running Server's dashboard leaves the tray application available. Use **Quit the server** when you intend to stop inference. A computer that is asleep cannot answer requests.

## Sign-in is optional for local use

Applications on this computer can use the local Server without a Hearthscale account. Link an account when you want to select it from another computer's device list.

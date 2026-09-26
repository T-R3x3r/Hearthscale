---
title: Choose a model
description: Use models on this computer, another Hearthscale Server or an external provider.
---

The model does the reasoning and writes the reply. Hearthscale supplies the conversation, tools and permissions around it. You can change models without changing where your app's tools run.

## Choose a model for a conversation {#picker}

Click the model name above the conversation. Select an available model from the list. Models must meet the app's requirements, including tool support when the app needs tools.

If the picker is empty, open **Settings → Providers**. Check the provider's status and its explanation before trying again.

:::figure{caption="The model picker shows available models and which one this conversation uses."}
![An open model picker showing the models available on this device.](/docs/images/model-picker.jpg)
:::

## Models on this computer {#device}

Hearthscale Server runs the local models. **Settings → Providers → This device** lists them with their size, quantization and state. Their settings belong to the Server: choose **Settings in the Server** on a model's row to open the Server's window at that model, or open the dashboard from the Server control in Hearthscale's title bar to download and manage models.

Use **Explore** to find a model, **My models** to manage downloads, and **Loaded** to see what is in memory. Follow [Find and download models](/docs/server/models/explore) for the full walkthrough.

A local model needs enough memory for both its weights and its working context. Its download size is not the total memory it needs while running.

## Connect a provider {#providers}

::::tabs
:::tab{title="A cloud service"}
Open **Settings → Providers** and choose **Add a service**. Pick the service by name, or **Another service** for any server that answers like OpenAI's; its address is filled in for a service you pick by name. Paste the key the service gave you: it goes to this computer's keychain, never to a file.

Enter the context window, and say whether its models can use tools and read pictures, to match the models you use there. The service does not report these. Do not turn on capabilities just to make a model appear in the picker: the service must actually support them.
:::
:::tab{title="Ollama or LM Studio"}
Hearthscale finds Ollama and LM Studio when they are installed on this computer, and lists them under **Runtimes on this computer**. It reads LM Studio's port from LM Studio's own settings. It never starts them: while a runtime's server does not run, its row says **Installed, not running** and its models cannot be picked. Start the server in that app, and its models appear.

Models stay managed by that runtime. When a runtime does not report a model's context window, enter one on its row. If Hearthscale looks in the wrong place, correct the **Address** on the row.
:::
::::

## Use another computer's models

Choose **Add a computer** in Providers, select a linked Server, and approve the connection on that Server. See [Share models between computers](/docs/server/sharing).

The model runs on the Server. File operations and tools still run where the app is hosted. Sharing inference does not give the requesting computer access to the Server's files or shell.

## Set defaults {#defaults}

Under **Defaults**, choose the **Chat model** for new work and the **Utility model** for background tasks such as naming conversations. An app's model requirements can narrow which models it can use.

A conversation's model picker lets you make a choice for that conversation.

## If a model is unavailable

Check the provider's status, authentication and context-window information. For local models, also check the Server's **Runtime** and **My models** pages. Start with [Server troubleshooting](/docs/server/troubleshooting) if a download or load fails.

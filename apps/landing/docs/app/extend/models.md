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

Hearthscale Server runs the local models. Open its dashboard from the Server control in Hearthscale's title bar to download and manage them.

Use **Explore** to find a model, **My models** to manage downloads, and **Loaded** to see what is in memory. Follow [Find and download models](/docs/server/models/explore) for the full walkthrough.

A local model needs enough memory for both its weights and its working context. Its download size is not the total memory it needs while running.

## Connect a provider {#providers}

Open **Settings → Providers → Add provider**. The choices include an OpenAI-compatible endpoint and supported runtimes or subscriptions.

::::tabs
:::tab{title="OpenAI-compatible endpoint"}
Enter a label, the provider's base URL and its key if required. Set **Takes tool definitions**, **Takes images** and the context window to match the model service you are connecting. Use the endpoint information supplied by that provider.

Choose **Add**, then **Check again** if the status needs refreshing. Do not turn on capabilities just to make a model appear in the picker: the service must actually support them.
:::
:::tab{title="Another local runtime"}
Use the Ollama or LM Studio provider for an existing installation. Start that runtime's server and check its **Base URL** in Providers. Models remain managed by that runtime.

If it is running on another computer, use a reachable address from that runtime's configuration. The loopback address of your current computer cannot reach a different machine.
:::
:::tab{title="Codex subscription"}
The Codex provider uses an installed Codex binary and its sign-in state. Use **Choose binary** if Hearthscale cannot find it. Follow the provider's status message if it is not installed or not signed in.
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

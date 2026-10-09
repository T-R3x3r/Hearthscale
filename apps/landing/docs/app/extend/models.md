---
title: Choose a model
description: Use models on this computer, another Hearthscale Server, Ollama, LM Studio or an external provider.
---

The model does the reasoning and writes the reply. Hearthscale supplies the conversation, tools and permissions around it. You can change models without changing where your app's tools run.

## Choose a model for a conversation {#picker}

The model picker sits in the composer's footer, beside **Attach**. It shows the model in use with its maker's mark; point at it to see which kind of model it is, such as **Chat model**, and where it runs, such as **This computer**. **Automatic** followed by a model's name means Hearthscale picked that model for you. Each tile's composer has a picker of its own.

Click it to open the picker:

- The rail on the left filters the list by provider. The top entry shows every provider.
- A search field sits above a long list.
- **Automatic** comes first: Hearthscale picks the model that fits the app, and names it.
- Each model shows where it runs: **This computer**, another computer ("On" and the Server's name), a runtime on this computer such as LM Studio, the network, or the cloud. A model that cannot run now is greyed out with the reason, such as **Not downloaded**.

What your choice changes depends on the model:

- The chat model applies to this conversation. On a new conversation, it applies to the conversation you are about to start.
- An app that also uses other kinds of model, such as an image model, shows a picker for each kind. A choice there applies to the app, like the model choice on the app's settings page. With three or more kinds, only the first keeps its own button, and the others share one, for example "2 more models".

The picker lists only the models that meet the app's needs, such as tool support when the app uses tools. If it shows **No model**, open **Settings → Providers** and check the providers. While the local Server starts, the picker says "Starting the Server…".

:::figure{caption="The model picker: providers on the rail, Automatic first, and where each model runs."}
![The model picker open above the composer of an Ash conversation, with the provider rail on the left, the Automatic row and its model, and the models of a provider, each with where it runs.](/docs/images/model-picker-light.jpg)
:::

## Models on this computer {#device}

Hearthscale Server runs the local models. **Settings → Providers → This device** lists them with their size, quantization and state. Their settings belong to the Server: while the Server runs on this computer, choose **Settings in the Server** on a model's row to open the Server's window at that model, or open the system button near the foot of the rail and choose **Server** to download and manage models.

Use **Explore** to find a model, **My models** to manage downloads, and **Loaded** to see what is in memory. Follow [Find and download models](/docs/server/models/explore) for the full walkthrough.

A local model needs enough memory for both its weights and its working context. Its download size is not the total memory it needs while running.

## Ollama and LM Studio {#runtimes}

Hearthscale finds Ollama and LM Studio when they are installed on this computer, and lists them under **Runtimes on this computer**. It reads LM Studio's port from LM Studio's own settings. It never installs, starts, stops or loads anything inside them: while a runtime's server does not run, its row says **Installed, not running** and its models cannot be picked. Start the server in that app, and its models appear.

Models stay managed by that runtime. When a runtime does not report a model's context window, enter one in **Context window** on its row. If Hearthscale looks in the wrong place, correct the **Address** on the row. **Check again** reads the runtime's state at once.

## Add a service {#add}

Open **Settings → Providers** and choose **Add a service**. Pick the service by name, or **Another service** for any server, in the cloud or on your network, that answers like OpenAI's; its address is filled in for a service you pick by name. Paste the key the service gave you: it goes to this computer's keychain, never to a file, and is never shown again.

Enter the context window, and say whether its models can use tools and read pictures, to match the models you use there. The service does not report these. Do not turn on capabilities just to make a model appear in the picker: the service must actually support them.

The service then shows under **Cloud**, where you can change its address, key and capabilities, or **Remove** it.

## Add a computer {#add-computer}

Use the models of another computer that runs [Hearthscale Server](/docs/server). Choose **Add a computer** in Providers, sign in to your account if Hearthscale asks, choose the computer with **Add**, and approve the connection on that computer. See [Share models between computers](/docs/server/sharing).

The model runs on that computer. File operations and tools still run where the app is hosted. Sharing inference does not give this computer access to the other computer's files or shell. The computer then shows under **Other computers**, where **Detach** removes it.

## Set defaults {#defaults}

Under **Defaults**, choose the model for each role. **Automatic** lets Hearthscale pick one; for the Utility model, the unset choice is **The chat model**.

| Role                | What it does                                                                   |
| ------------------- | ------------------------------------------------------------------------------ |
| Chat model          | What every app runs on unless its own settings name another model.             |
| Utility model       | What compacts a long conversation, names conversations and does Auto's review. |
| Image model         | What draws a picture an app or an agent asks for.                              |
| Speech model        | What reads text aloud.                                                         |
| Transcription model | What writes down speech.                                                       |
| Music model         | What composes from a description.                                              |
| Embedding model     | What turns text into vectors for search.                                       |

Left unset, the Utility model is the chat model. An app's model needs can narrow which models it can use, and the picker in a conversation makes a choice for that conversation.

## If a model is unavailable

Check the provider's status, sign-in and context window. For local models, also check the Server's **Runtime** and **My models** pages. Start with [Server troubleshooting](/docs/server/troubleshooting) if a download or load fails.

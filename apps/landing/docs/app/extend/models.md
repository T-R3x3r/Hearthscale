---
title: Choose a model
description: Use models on this computer, another Hearthscale Server, Ollama, LM Studio or an external provider.
---

The model reasons about your request and writes the reply. Hearthscale manages the conversation, runs tools and checks permissions. When you change the model, your app's tools still run in the same place.

## Choose a model for a conversation {#picker}

The model picker is at the bottom of the composer, beside **Attach**. It shows the model in use with its maker's logo. Point at it to see the kind of model, such as **Chat model**, and where it runs, such as **This computer**. **Automatic** followed by a model's name means that Hearthscale picked that model for you. The composer in each tile has its own picker.

Click the picker to open it:

- The rail on the left filters the list by provider. The top entry shows every provider.
- A long list has a search field above it.
- **Automatic** is first. With it, Hearthscale picks the model that fits the app, and shows its name.
- Each model shows where it runs: **This computer**, another computer ("On" and the Server's name), a runtime on this computer such as LM Studio, the network, or the cloud. A model that cannot run now is greyed out with the reason, such as **Not downloaded**.

What your choice changes depends on the kind of model:

- The chat model applies to this conversation. In a new conversation, it applies to the conversation you are about to start.
- An app that also uses other kinds of model, such as an image model, shows a picker for each kind. A choice there applies to the app, like the model choice on the app's settings page. With three or more kinds, only the first has its own button, and the others share one, for example "2 more models".

The picker lists only the models that meet the app's needs, such as tool support when the app uses tools. If it shows **No model**, open **Settings → Providers** and check the providers. While the local Server starts, the picker says "Starting the Server…".

:::figure{caption="The model picker, with the providers on the rail, Automatic first, and where each model runs."}
![The model picker open above the composer of an Ash conversation, with the provider rail on the left, the Automatic row and its model, and the models of a provider, each with where it runs.](/docs/images/model-picker-light.jpg)
:::

## Models on this computer {#device}

Hearthscale Server runs the local models. **Settings → Providers → This device** lists them with their size, quantization and state. Their settings are in the Server. While the Server runs on this computer, choose **Settings in the Server** on a model's row to open the Server window at that model. To download and manage models, click the **System** button near the bottom of the rail and choose **Server**.

In the Server window, use **Explore** to find a model, **My models** to manage downloads, and **Loaded** to see what is in memory. [Find and download models](/docs/server/models/explore) shows each step.

A local model needs enough memory for its weights and for its working context. Its download size is not all the memory it needs while it runs.

## Use Ollama or LM Studio {#runtimes}

When Ollama or LM Studio is installed on this computer, Hearthscale finds it and lists it under **Runtimes on this computer**. Hearthscale reads LM Studio's port from LM Studio's settings.

Hearthscale never installs, starts, stops or loads anything in these runtimes. While a runtime's server is not running, its row says **Installed, not running**, and you cannot pick its models. Start the server in that app, and its models appear.

The runtime keeps managing its models. If the runtime does not report a model's context window, enter one in **Context window** under that runtime. This setting applies to its models that do not report a context window. If Hearthscale looks in the wrong place, correct the **Address** on the row. **Check again** refreshes the runtime's status immediately.

## Add a service {#add}

Open **Settings → Providers** and choose **Add a service**. Pick the service by name, or choose **Another service** for any server, in the cloud or on your network, with an OpenAI-compatible API. For a service you pick by name, Hearthscale fills in the address. Paste the key the service gave you. Hearthscale keeps it in this computer's keychain, never in a file, and never shows it again.

Enter the **Context window**, the amount of text the model can work with at once, measured in tokens. Set **Its models can use tools** and **Its models can read pictures** to match the service. The service does not report these, so set them to match the models you use there. Do not turn on a capability only to make a model appear in the picker: the service must really support it.

The service then shows under **Cloud**. There you can change its address, key and capabilities, or **Remove** it.

## Add a computer {#add-computer}

You can use the models of another computer that runs [Hearthscale Server](/docs/server). Choose **Add a computer** in **Settings → Providers**, and sign in to your account if Hearthscale asks. Choose **Add** beside the computer, then approve the connection on that computer. See [Share models between computers](/docs/server/sharing).

The model runs on that computer. File operations and tools still run where the app runs. Using the other computer's models does not give this computer access to its files or its shell. The computer then shows under **Other computers**, where **Detach** removes it.

## Set default models {#defaults}

Under **Defaults**, choose the model for each role. **Automatic** lets Hearthscale pick one. For the Utility model, the choice when nothing is set is **The chat model**.

| Role                | What it does                                                                    |
| ------------------- | ------------------------------------------------------------------------------- |
| Chat model          | Answers messages, unless an app's settings choose another model.                |
| Utility model       | Summarizes long conversations, names conversations and reviews actions at Auto. |
| Image model         | Generates images requested by an app or agent.                                  |
| Speech model        | Reads text aloud.                                                               |
| Transcription model | Converts speech to text.                                                        |
| Music model         | Composes music from a description.                                              |
| Embedding model     | Converts text to numerical representations (vectors) for search.                |

An app's requirements can limit which models it can use. The chat model picker sets the model for the current conversation.

## If a model is unavailable

Check the provider's status, sign-in and context window. For local models, also check the **Runtime** and **My models** pages in the Server window. If a download or a load fails, start with [Server troubleshooting](/docs/server/troubleshooting).

---
title: Choose a model
description: Use models on this computer, another Hearthscale Server, Ollama, LM Studio or an external provider.
---

Models generate replies; Hearthscale manages conversations, tools and
permissions. Changing where a model runs does not move your app's tools.

## Choose a model for a conversation {#picker}

Click the model at the bottom right of the composer, then select a model. The
list shows the models that meet the app's requirements, ready models first.
Each row shows where the model runs and how much memory it takes; an
unavailable model shows the reason. A long list has a search field.

A chat-model choice applies to the conversation. Choices for other model
kinds, such as images, apply to the app. Until you choose, the conversation
uses the [default model](#defaults) of its kind. If the picker shows
**No model**, check **Settings → Providers**.

To give an app its own model, choose one in the picker on the app's settings
page. New conversations in that app then start with it. To go back to the
default, choose **Use the default model** below the list in that picker.

To find a model that is not in the list, choose **Get more models** at the
end of the picker. The Server window opens at **Explore**, showing models of
the picker's kind. See [Find models](/docs/server/models/explore).

:::figure{caption="The model picker, with where each model runs and the memory it takes."}
![The model picker open above the composer of an Ash conversation, with one list of models: Qwen3 4B, checked, with This computer and the memory it takes, and Qwen3 0.6B, not downloaded, with Download.](/docs/images/model-picker-light.jpg)
:::

## Models on this computer {#device}

**Settings → Providers → This device** lists models from Hearthscale Server.
Use **Settings in the Server** on a model's row, or **System → Server**, to
manage them. The Server has **Explore** for downloads, **My models** for the
library and **Loaded** for memory usage.

A model needs memory for both weights and context; download size alone is
not its memory requirement. See [Find models](/docs/server/models/explore).

An app can ask to install a model it needs, also one it found on Hugging
Face. It asks only after you click in it, on a card at every permission
level that names the model and the room it takes on disk. Choose **Install**
to start the download, or **Not now**. The download shows in the Server's
window. A Server on another computer installs the model only after the person
there approves it too, even when that computer is on your account.

## Use Ollama or LM Studio {#runtimes}

Installed runtimes appear under **Runtimes on this computer**. Start their
servers in those apps; Hearthscale does not start them or manage their models.

Correct **Address** if needed and use **Check again** to refresh. Set
**Context window** for models whose runtime does not report one.

## Add a service {#add}

1. Choose **Settings → Providers → Add a service**.
2. Select a provider or **Another service** for an OpenAI-compatible endpoint.
3. Enter its address and API key.
4. Set the context window and tool/picture capabilities to match its models.

Keys stay in the computer's keychain. The service appears under **Cloud**, where
you can edit or remove it. Enable capabilities only when the provider supports them.

## Models on your other computers {#computers}

When you [sign in](/docs/app/start/account), each Server on your account
appears under **Other computers**. You don't add it or approve it. Its row
says **Ready** and how many of its models are ready, or **Offline** when its
computer is off or not connected. Its models are listed below the row. In
the model picker, they show **On** and the computer's name.

A Server on your account has no **Detach**. It leaves the list when it
leaves your account.

Using a computer's models grants no access to its files or shell.

## Add a computer {#add-computer}

Use **Add a computer** for a Server that is not on your account. Choose
**Add a computer** in Providers, then choose **Add** beside the Server. A
Server on the same network shows the computer's name and the start and end
of the endpoint id. The Server window shows the full id under **API &
access**. For a Server on another network, enter the Server's endpoint id and a name,
then choose **Add by endpoint id**. See
[Share models](/docs/server/sharing#elsewhere).

Its models appear under **Other computers** after that computer's Server
allows this one. Until then, its row says **Not approved**. To send the
request again, choose **Ask again**, then choose **Allow** in the Server
window on that computer. **Detach** removes the connection.

In the model picker, a model that computer's Server offers but has not
installed shows **Ask** with the computer's name, and so does the app's
settings page when the app has no model it can run. Choose it to send an
install request; until someone at that computer approves it, the model shows
**Waiting for** and the computer's name, also after you restart Hearthscale.
If the request is denied, fails or expires, the model shows **Ask** again, and
the app's settings page says why. See
[Install requests](/docs/server/sharing/requests).

## Set default models {#defaults}

Under **Defaults**, choose a model for each role, or **Recommended** for the
model Hearthscale recommends for this computer. Utility uses **The chat
model** until you choose one:

| Role                                | Use                                                         |
| ----------------------------------- | ----------------------------------------------------------- |
| Chat                                | Replies, unless overridden by an app or conversation.       |
| Utility                             | Summaries, conversation titles and Auto permission reviews. |
| Image, speech, transcription, music | The corresponding generation or transcription task.         |
| Video                               | Video generation.                                           |
| Embedding                           | Text vectors for search.                                    |
| Rerank                              | Ordering search results by how well they answer the query.  |
| Separation, upscale and other kinds | The jobs of that kind that apps and agents ask for.         |

Chat and Utility always show. Each other role shows once a provider lists a
model of its kind or an app needs one. A LoRA adapter has no role. An app
names the adapters for each picture it draws, and a language model loads with
the adapters set in its [Server settings](/docs/server/models/settings#lora).

## If a model is unavailable

Check provider status, credentials and context settings. For local models,
also check **Runtime** and **My models** in the Server. If **This device**
says the Server here is older than Hearthscale, update the Server. See
[Server troubleshooting](/docs/server/troubleshooting) for failed downloads or loads.

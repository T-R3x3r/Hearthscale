---
title: Write a message
description: Send messages, guide a running reply, answer requests and questions, and choose a model, a thinking level and a permission level.
---

The **composer** is the message box below a conversation. It works the same in
every app with an agent.

:::figure{caption="The composer of a new conversation in a project: a skill and a file in the message, a document attached, and the footer's level, model, Attach and Send."}
![The composer under the heading New conversation in Balcony garden, with the skill chip summarise and the file chip garden-plan.md in the text, the attached planting-calendar.csv above it, and Supervised, the model picker, the attach button and Send in its footer.](/docs/images/composer-light.jpg)
:::

## Send a message and stop a reply {#send}

Press **Enter** to send and **Shift+Enter** for a new line. You can send while
the agent works; it reads your message at its next step.

**Stop** ends the reply and returns unread messages to the composer. It does
not undo completed commands or file changes.

In an empty composer, **Arrow Up** and **Arrow Down** recall earlier messages.
Drafts stay with their conversations. The last 100 drafts survive a restart,
except pasted pictures and audio with no file on your device.

## Run a command or a skill with / {#slash}

Type **/** at the start of a line. Use the arrow keys to choose an item,
**Enter** or **Tab** to select it, and **Escape** to close the menu.

- `/compact` summarizes older messages immediately.
- `/fork` starts a new conversation from the last answer. It appears after
  the first answer.
- A [skill](/docs/app/extend/skills) adds its instructions to your message.

:::figure{caption="Type / to list the composer's commands, then the skills the agent can use."}
![The / menu above the composer with /compact and /fork, followed by Ash's skill Summarise with its description.](/docs/images/composer-commands-light.jpg)
:::

## Mention a file, folder or app item with @ {#mention}

Type **@** to find items in the project's folder, folders attached to the
conversation, the app's workspace, or items offered by apps. Select an item
to add it as a chip. Attach files from elsewhere on your device instead.

## What apps add to your message {#app-context}

**Add to chat** in Files, comments in Diff and Browser notes appear as chips
above the composer. Hover over a chip to read it; click **×** to remove it.
An app cannot add context without a visible chip.

The chips appear in every composer in the window and accompany the next
message sent from any of them. A removed chip stays removed until you add
context from that app again.

## Attach files and folders {#attach}

Choose **Attach → Files…**, drop files onto the conversation, or paste a
picture. Use **A folder → Read only…** or **Read and write…** for folders.
Attachments wait above your text until you send; **×** removes one.

Folder access starts immediately in an existing conversation, or with the
first message in a new one. See [Work with files](/docs/app/use/files) for
access rules and supported formats.

The Attach menu also lets you switch attached connectors on or off and open
**Manage connectors**.

## Search in one place {#search-in}

When you have added places to [File search](/docs/app/settings/file-search),
an agent that searches your files, such as Ash, searches every place it may
read. To search one place in this conversation, choose
**Attach → Search in**, then the place. **Search in:** and the place's name appear above your text. Click
**×** on it, or choose **Search in → All places**, to search every place
again.

If the conversation cannot read the folder yet, choosing it also gives this
conversation read-only access to the folder. The access stays when you
search every place again, and the folder then shows above your text.

## Dictate a message {#dictate}

Click the microphone and speak. A short rising tone tells you that
recording has started. Click the microphone again to stop: a falling tone
plays, and what you said is at the cursor, ready to change and send. To
stop and send at once, press Enter or click Send. Dictation also stops
after 30 seconds of silence.

With a model that hears speech as it comes, such as **Nemotron 3.5 ASR
Streaming**, your words show at the cursor while you speak. Other
transcription models write the words when you stop, and take up to about 14
minutes of sound in one dictation. To change something
while you dictate, click into the text and type: dictation stops, and
nothing is sent.

The recording goes to the transcription model of the conversation's app (see
[Set default models](/docs/app/extend/models#defaults)) and is not kept.
Without a transcription model, the click records nothing, and a note above
your text says why.

## Choose the model {#model}

Click the model's name to select a model for this conversation. See
[Choose a model](/docs/app/extend/models#picker).

## Choose the thinking level {#thinking}

The thinking level sets how much reasoning comes before an answer. A higher
level often gives a better answer to a hard question, and the reply takes
longer. Beside the model's name, the thinking control shows the level in
force. Click it and choose **Off**, **Low**, **Medium**, **High** or **Max**.
**Max** sets no limit.

The menu lists only the levels the model has, and the control appears only
for a model with two or more levels. A level you choose applies to this
conversation. **Default** returns to the level the app sets, or else to the
level in the model's settings on the Server, and names that level.

## Change the permission level {#level}

Click the level to choose **Supervised**, **Auto** or **Full access**. This
changes the level for every conversation of the app.

**Bypass all permissions** can only be enabled in the app's settings. If it
is active, choosing another level here lowers it immediately. See
[Permission levels](/docs/app/settings/permissions#level).

The conversation marks the level its replies ran at: a line with the level's
name stands before the first reply of the conversation and before each reply
after the level changed.

## Check the context ring {#context}

The ring beside **Send** shows how much of the model's context window is in
use. It appears after the first message and turns red above 90%. Click it to
see the size of the window in tokens. Hearthscale automatically summarizes
older messages as the conversation grows.

Click the ring, then **Compact**, to summarize now. While a reply runs whose
app limits the tokens or requests of each turn, **Budget for this turn** shows
how much of each limit the reply has used. This budget counts every request
of the turn together, so it can be far larger than the context window.
**Details** shows token and request counts, discovered tools, and the parts
of the prompt. You can also tell a manual summary what it must keep.

:::figure{caption="The context ring's panel, with Compact and the details of what fills the window."}
![The context ring's panel open above the composer, showing the share used, the Compact button and the open Details with the summary field, the token counts and the prompt's parts.](/docs/images/context-ring-light.jpg)
:::

## Helpers, programs and background commands {#helpers}

The transcript groups delegated work into rows:

- **Helpers** work in separate conversations. Click their row to open one.
- **Programs** group several tool calls.
- **Background commands** continue running while the agent reads their output.

The banner above the composer counts work still running, even after a reply
ends. **View** opens or scrolls to it; **Stop** stops everything in the banner.
Individual programs and commands also have **Stop** on their rows. They end
when you delete the conversation, disable its app or quit Hearthscale.

:::figure{caption="The helpers banner on the composer, and the helpers under their conversation in Ash's sidebar."}
![An Ash conversation with the banner "2 helpers working" and its View and Stop buttons on the composer, and two helper rows with the helper mark under the conversation in Ash's sidebar.](/docs/images/helpers-at-work-light.jpg)
:::

## Answer a request {#requests}

At **Supervised**, permission requests appear above the composer, including
requests from helpers. Read the named app, command, file or tool before
answering:

- **Allow once** permits the action. On a card of the sandbox, **Allow**
  permits [that command alone](/docs/app/settings/permissions#sandbox).
  **Enter** selects the main answer.
- **Not now** refuses it. **Escape** does the same.
- **More** offers lasting permissions. Remove these later in
  [Settings → Permissions](/docs/app/settings/permissions#access).
- **Stop** on the composer ends the reply and refuses the request.

For a tool of an app or a connector, one sentence says what the call would do.
A model writes that sentence, so choose **Show the input** to see the call
itself.

Requests cannot be covered by an app. If their conversation is not visible,
they appear on the app's tab or over the window. They ignore input for half
a second after appearing or moving to prevent accidental answers.

An unanswered request is refused after ten minutes. A request made while
no Hearthscale window is open waits until you open one.

:::figure{caption="A request waits on the composer: the first answer, Not now, and the lasting answers under More."}
![A request on top of an Ash composer asking to open a file outside Ash's reach, with the path of the file, Ash's name on the right, the Enter and Esc keys, and the More, Not now and Allow once buttons.](/docs/images/composer-request-light.jpg)
:::

## Answer a question {#questions}

Questions appear at every permission level. Click an answer, press its
number key while focus is outside the composer, or type your own answer
and press **Answer**. **Cancel** tells the agent you did not answer.

A question has no timeout and survives a restart. It stays until you answer,
cancel it or stop the reply. Questions from helpers name the helper.

## Install what an agent suggests {#suggestions}

An agent can suggest a missing Marketplace app or connector. Choose
**Install** or **Not now**. Review its access before
[enabling it](/docs/app/use/apps#enable).

---
title: Write a message
description: Send a request, steer a reply while it runs, answer the agent, and use the composer's menus, attachments, model, level and context ring.
---

The composer is the box at the foot of a conversation. You type your request in it, and its footer holds the controls for the conversation: the permission level on the left, then on the right the model, **Attach**, the context ring and **Send**. Hearthscale draws the conversation and its composer for every app with an agent, so they work the same in Ash and in any other app.

:::figure{caption="The composer of a new conversation in a project: a skill and a file in the message, a document attached, and the footer's level, model, Attach and Send."}
![The composer under the heading New conversation in Balcony garden, with the skill chip summarise and the file chip garden-plan.md in the text, the attached planting-calendar.csv above it, and Supervised, the model picker, the attach button and Send in its footer.](/docs/images/composer-light.jpg)
:::

## Send, steer and stop {#send}

Press **Enter** to send and **Shift+Enter** for a new line. While a reply runs, a **Stop** button stops it. Stopping does not undo a file change or a command that already finished.

You do not have to wait for a reply to finish. Type while it runs and press **Enter**, or **Send to the running turn**: your message waits in the transcript under "Waits for the next step of the turn", and the agent reads it at its next step. If you press **Stop** before it does, the messages it had not read come back into the composer.

Press **Arrow Up** in an empty composer to bring back your earlier messages in this conversation, and **Arrow Down** to go forward again. Each conversation keeps its own draft and attachments, also when you switch conversations or restart Hearthscale.

## Commands and skills with / {#slash}

Type **/** at the start of a line to open the menu of commands and skills. Keep typing to narrow it, move with the arrow keys, and press **Enter** or **Tab** to pick. **Escape** closes the menu.

| Command    | What it does                                         |
| ---------- | ---------------------------------------------------- |
| `/compact` | Compact the conversation now.                        |
| `/fork`    | Continue from the last answer in a new conversation. |

A command runs at once and sends nothing. A command that cannot run yet, such as `/fork` before the first answer, is not listed.

After the commands, the menu lists the [skills](/docs/app/extend/skills) this app's agent can use. A skill you pick becomes a chip in your message, and the agent follows its instructions for that request.

:::figure{caption="Type / to list the composer's commands, then the skills the agent can use."}
![The / menu above the composer with /compact and /fork, followed by Ash's skill Summarise with its description.](/docs/images/composer-commands-light.jpg)
:::

## Files, folders and app items with @ {#mention}

Type **@** at the start of a word to search the files and folders the agent works in: the project's folder when the conversation is in a [project](/docs/app/use/conversations#projects), the folders you gave the conversation, and the app's own workspace. Apps can offer their own items here too, such as a page or a note, each with its app's name and mark. Pick one to put it in your message as a chip. The agent then knows exactly which file, folder or item you mean.

To bring in a file from anywhere else on your computer, attach it instead.

## Context from apps {#app-context}

An app beside the conversation can hand it something to read: the file you chose **Add to chat** for in [Files](/docs/app/use/files#files-app), a [comment on a change](/docs/app/use/coding#diff), or your [notes on a web page](/docs/app/use/browser#annotate). Each one shows as a chip above your text, with the icon of the app it comes from; point at the chip to see the app's name and what it hands over. Chips belong to the window, so every composer in it shows them, and they go to the model with the next message you send from any of them. Nothing an app hands over reaches the model without a chip you can see.

Remove a chip with its **×**. It stays removed until you act in that app again, for example with another **Add to chat**.

## Attach files and folders {#attach}

Click **Attach** (the **+** in the footer) to open its menu:

- **Files…** picks one or more files.
- **A folder** gives the conversation a folder, **Read only…** or **Read and write…**.
- Under **Connectors**, a switch for each connector attached to this app turns its tools on or off for the app. **Manage connectors** opens their settings.

You can also drop files anywhere on the conversation, or paste a picture. Files wait above your text until you send them; remove one with its **×**. A folder you give a conversation that has started is given at once and shows as a chip; in a new conversation it waits with the files until the first message. [Work with files](/docs/app/use/files) explains what attaching a file gives the agent.

## The model {#model}

The model's name sits in the footer, before **Attach**. Click it to choose another model for this conversation, or **Automatic** to let Hearthscale pick ([Choose a model](/docs/app/extend/models#picker)). Each tile's composer has its own picker, so two conversations side by side can run on different models.

## The permission level {#level}

The left of the footer shows the permission level of this conversation's app, such as **Supervised**. Click it to choose **Supervised**, **Auto** or **Full access**. The choice becomes the app's own level, so it applies to every conversation of that app.

**Bypass all permissions** is never offered here. When an app is at that level, the switch shows it in the error colour, and choosing any level here lowers it at once. [Permission levels](/docs/app/settings/permissions#level) explains what each level lets the agent do.

## The context ring {#context}

The ring beside **Send** shows how full the model's context window is: how much of what the model can read at once this conversation already uses. It turns to the error colour when more than nine tenths are used. When the window fills up, Hearthscale compacts older messages into a summary by itself.

Click the ring to see the share used in words and to **Compact** now. The answer shows beside the button: **Compacted**, **Nothing to compact yet**, or **Wait for the reply to finish**. Open **Details** for:

- **What must the summary keep?**, a field whose words go with **Compact** in this panel, to tell that summary what to keep.
- The tokens used and the model's window, for example "12k of 32k tokens on Qwen3 4B".
- What the conversation has spent so far, in tokens and requests.
- The tools of other apps and connectors that the agent found with a search, after **Found**.
- Each part of the prompt and each tool, with what it costs. Click a part to read it.

The ring appears once the conversation has its first message.

:::figure{caption="The context ring's panel, with Compact and the details of what fills the window."}
![The context ring's panel open above the composer, showing the share used, the Compact button and the open Details with the summary field, the token counts and the prompt's parts.](/docs/images/context-ring-light.jpg)
:::

## Work that goes on beside the reply {#helpers}

Some of an agent's work runs beside its reply, and can go on after the reply ends:

- **Helpers.** The agent hands parts of a task to helpers, which work in conversations of their own. The transcript shows "Started 2 helpers", and later "2 helpers finished". Click the row to list the helpers, and a helper to open it.
- **Programs.** The agent writes a short program that calls its tools, where it would otherwise make many calls one by one. The transcript shows **Running a program**, then **Ran a program**, with the calls the program made grouped under the row.
- **Commands in the background.** A long command, such as a build, a test run or a server, keeps running after about ten seconds, and the transcript shows **Running in the background** with the command's name. The agent reads its output as it goes, and can type an answer when the command asks for one.

A running program or command has **Stop** on its row. While any of this work runs, a banner on top of the composer counts it, for example **2 helpers working, 1 program running, 1 command running**. **View** opens the first helper that still runs, or scrolls to the first running program or command, and **Stop** stops everything the banner counts. The banner stays after the conversation's own reply has ended, as long as something still runs. Programs and commands end when you delete the conversation, disable its app or quit Hearthscale. In Ash, helpers also show in the sidebar, under the conversation that started them ([Helpers](/docs/app/use/conversations#helpers)).

:::figure{caption="The helpers banner on the composer, and the helpers under their conversation in Ash's sidebar."}
![An Ash conversation with the banner "2 helpers working" and its View and Stop buttons on the composer, and two helper rows with the helper mark under the conversation in Ash's sidebar.](/docs/images/helpers-at-work-light.jpg)
:::

## Answer a request {#requests}

When an app runs at **Supervised** and the agent wants to do something that needs your answer, the request appears on top of the composer of that conversation. While it waits, the composer rests with "Answer the request above to continue", so you cannot miss it. A request raised by one of the conversation's helpers appears there too.

The request says in one line what the agent wants, such as **Run a command?**, **Change a file?**, **Open a file outside Ash’s reach?** or **Let Ash use Search the web?**, with the app's name on the right. A request from a helper names it, for example "Ash, in the helper Water reminder". The line under it names the command, the file or the folder exactly, and below it you see what the call would do: the command, the text it would write into a file, or the lines it would take out of a file and put in. When several requests wait, the head counts them, for example "1 of 3".

- The main button gives the first answer, usually **Allow once**. **Enter** presses it.
- **Not now** refuses. **Escape** presses it.
- **More** holds the lasting answers: **Always allow Search the web** for a tool, or, for a file, reading and writing its folder for this conversation or always. A lasting answer becomes a permission you can remove later in [Permissions](/docs/app/settings/permissions#access).

A request from an app that asks you to choose lists its choices instead, each with its number key, and **Cancel**.

A request ignores clicks and keys for half a second after it appears or moves, so a click meant for something else never answers it. It shows on the composer of every tile that shows its conversation. A request of a conversation that no tile shows appears on the composer of its app's tab, or floats over the whole window when no tile shows the app, and Ash's sidebar marks that conversation as waiting for you. No app's screen can cover a request.

A request you leave unanswered for ten minutes is refused, and the agent is told that nobody answered. A request raised while no Hearthscale window is open waits until you open one.

:::figure{caption="A request waits on the composer: the first answer, Not now, and the lasting answers under More."}
![A request on top of an Ash composer, showing what Ash wants to do, Ash's name on the right, the Enter and Esc keys, and the More, Not now and Allow once buttons.](/docs/images/composer-request-light.jpg)
:::

## Answer a question {#questions}

An agent can stop to ask you something only you can decide, such as which of two plans you prefer. The question appears on top of the composer under the title **Question**, at every permission level, with up to four answers the agent offers, each with its number key. Click an answer, or press its number while the focus is not in the composer, or type your own answer in the composer, which then reads "Answer in your own words, or pick an answer above", and press **Answer**. The agent goes on with your answer in the same reply. **Cancel** tells it that you did not answer.

A question waits as long as it takes: it never expires, and it is still there after Hearthscale restarts. A question from one of the conversation's helpers appears here too, and names the helper.

## Suggestions to install {#suggestions}

When an agent needs an app or a connector from the Marketplace that is not installed, it can suggest it. The suggestion sits on the composer, for example "Browser is not installed.", with **Install** and **Not now**.

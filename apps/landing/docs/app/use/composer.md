---
title: Write a message
description: Send messages, guide a running reply, answer requests and questions, and choose a model and permission level.
---

The **composer** is the message box at the bottom of a conversation. Its footer contains the conversation controls: the permission level on the left, and on the right the model, **Attach**, the context ring and **Send**. Hearthscale draws the conversation and its composer for every app with an agent, so they work the same in Ash and in any other app.

:::figure{caption="The composer of a new conversation in a project: a skill and a file in the message, a document attached, and the footer's level, model, Attach and Send."}
![The composer under the heading New conversation in Balcony garden, with the skill chip summarise and the file chip garden-plan.md in the text, the attached planting-calendar.csv above it, and Supervised, the model picker, the attach button and Send in its footer.](/docs/images/composer-light.jpg)
:::

## Send a message and stop a reply {#send}

Press **Enter** to send, and **Shift+Enter** for a new line. While a reply runs, **Stop** stops it. Stopping does not undo a file change or a command that already finished.

You do not have to wait for a reply to finish. Type while it runs and press **Enter**, or **Send to the running turn**. Your message waits in the transcript under "Waits for the next step of the turn", and the agent reads it at its next step. If you press **Stop**, any messages the agent has not read return to the composer.

In an empty composer, press **Arrow Up** to bring back your earlier messages in this conversation, and **Arrow Down** to go forward again. Each conversation keeps its own draft and attachments when you switch conversations. Hearthscale saves the drafts of the last 100 conversations across restarts, except for pictures and audio with no file on your computer, such as pasted content. See [Work with files](/docs/app/use/files).

## Run a command or a skill with / {#slash}

Type **/** at the start of a line to open the menu of commands and skills. Keep typing to narrow the list, move with the arrow keys, and press **Enter** or **Tab** to pick. **Escape** closes the menu.

| Command    | What it does                                         |
| ---------- | ---------------------------------------------------- |
| `/compact` | Compact the conversation now.                        |
| `/fork`    | Continue from the last answer in a new conversation. |

Commands run immediately without sending a message. Unavailable commands are hidden; for example, `/fork` appears only after the first answer.

After the commands, the menu lists the [skills](/docs/app/extend/skills) this app's agent can use. A skill you pick becomes a chip in your message, and the agent follows its instructions for that message.

:::figure{caption="Type / to list the composer's commands, then the skills the agent can use."}
![The / menu above the composer with /compact and /fork, followed by Ash's skill Summarise with its description.](/docs/images/composer-commands-light.jpg)
:::

## Mention a file, folder or app item with @ {#mention}

Type **@** at the start of a word to search the files and folders the agent works in:

- the project's folder, when the conversation is in a [project](/docs/app/use/conversations#projects);
- the folders you gave the conversation;
- the app's workspace folder.

Apps can also add items such as pages or notes, each with the app's name and icon. Pick one to put it in your message as a chip. The agent then knows exactly which file, folder or item you mean.

To add a file from anywhere else on your computer, attach it instead.

## What apps add to your message {#app-context}

An app beside the conversation can add context to your next message:

- a file you chose **Add to chat** for in [Files](/docs/app/use/files#files-app);
- a [comment on a change](/docs/app/use/coding#diff);
- your [notes on a web page](/docs/app/use/browser#annotate).

Each item appears as a chip above your text, with the source app's icon. Hover over it to see the app's name and the content it adds. These chips appear in every composer in the window and go to the model with the next message you send from any of them. An app screen cannot add context without a visible chip.

To remove a chip, click its **×**. It stays removed until you use that app again, for example with another **Add to chat**.

## Attach files and folders {#attach}

Click **Attach** (the **+** in the footer) to open its menu:

- **Files…** picks one or more files.
- **A folder** gives the conversation a folder, with **Read only…** or **Read and write…**.
- Under **Connectors**, a switch for each connector attached to this app turns its tools on or off for the app. **Manage connectors** opens their settings.

You can also drop files anywhere on the conversation, or paste a picture. Files wait above your text until you send them. To remove one, click its **×**.

In an existing conversation, folder access takes effect immediately and appears as a chip. In a new conversation, access takes effect when you send the first message. [Work with files](/docs/app/use/files) explains what attaching a file gives the agent.

## Choose the model {#model}

The model's name is in the footer, before **Attach**. Click it to choose another model for this conversation, or **Automatic** to let Hearthscale choose ([Choose a model](/docs/app/extend/models#picker)). Each tile's composer has its own model picker, so two conversations side by side can use different models.

## Change the permission level {#level}

The permission level on the left of the footer belongs to the conversation's app, such as **Supervised**. Click it to choose **Supervised**, **Auto** or **Full access**. The choice becomes the app's level, so it applies to every conversation of that app.

**Bypass all permissions** is never offered here. When an app uses that level, the picker shows it in the error colour. Choosing another level here lowers it immediately. [Permission levels](/docs/app/settings/permissions#level) explains what each level lets the agent do.

## Check the context ring {#context}

The ring next to **Send** shows how much of the model's **context window** the conversation uses. This is the amount of information the model can read at once. The ring turns to the error colour above 90%. As the conversation grows, Hearthscale automatically compacts older messages into a summary to leave room for replies.

Click the ring to see a description of how much space is used, or choose **Compact** to summarize older messages now. The result shows next to the button: **Compacted**, **Nothing to compact yet**, or **Wait for the reply to finish**. Open **Details** for:

- **What must the summary keep?**: instructions for the summary made by **Compact** in this panel.
- The tokens used and the model's window, for example "12k of 32k tokens on Qwen3 4B".
- The conversation's usage so far, in tokens and requests.
- After **Found**, the tools of other apps and connectors that the agent found with a search.
- Each part of the prompt and each tool, with its token count. Click a part to read it.

The ring shows after the conversation's first message.

:::figure{caption="The context ring's panel, with Compact and the details of what fills the window."}
![The context ring's panel open above the composer, showing the share used, the Compact button and the open Details with the summary field, the token counts and the prompt's parts.](/docs/images/context-ring-light.jpg)
:::

## Helpers, programs and background commands {#helpers}

An agent can start work that runs in the background and can continue after its reply ends:

- **Helpers.** The agent gives parts of a task to helpers, which work in separate conversations. The transcript shows "Started 2 helpers", and later "2 helpers finished". Click the row to list the helpers, and click a helper to open it.
- **Programs.** Instead of many tool calls one by one, the agent writes a short program that makes the calls. The transcript shows **Running a program**, then **Ran a program**, with the program's calls grouped under the row.
- **Commands in the background.** A long command, such as a build, a test run or a server, keeps running after about ten seconds. The transcript then shows **Running in the background** with the command's name. The agent reads the command's output as it runs, and can type an answer when the command asks for one.

A running program or command has **Stop** on its row. A banner above the composer counts the running work, for example **2 helpers working, 1 program running, 1 command running**. **View** opens the first running helper, or scrolls to the first running program or command. **Stop** stops everything the banner counts.

The banner stays after the conversation's reply has ended, as long as something still runs. Programs and commands end when you delete the conversation, disable its app or quit Hearthscale. In Ash, helpers also show in the sidebar, under the conversation that started them ([Helper conversations](/docs/app/use/conversations#helpers)).

:::figure{caption="The helpers banner on the composer, and the helpers under their conversation in Ash's sidebar."}
![An Ash conversation with the banner "2 helpers working" and its View and Stop buttons on the composer, and two helper rows with the helper mark under the conversation in Ash's sidebar.](/docs/images/helpers-at-work-light.jpg)
:::

## Answer a request {#requests}

At **Supervised**, an action that needs your permission shows a request above the conversation's composer. The composer pauses with **Answer the request above to continue**. Requests from the conversation's helpers appear there too.

The first line of the request says what the agent wants, such as **Run a command?**, **Change a file?**, **Open a file outside Ash’s reach?** or **Let Ash use Search the web?**. The app's name is on the right. A request from a helper also names the helper, for example "Ash, in the helper Water reminder". When several requests wait, the first line counts them, for example "1 of 3".

The next line names the exact command, file or folder. Below it, you see what the call would do: the command, the text it would write into a file, or the lines it would remove from a file and add.

- The main button gives the first answer, usually **Allow once**. **Enter** presses it.
- **Not now** refuses. **Escape** presses it.
- **More** offers lasting permissions, such as **Always allow Search the web**. For file access, you can allow reading and writing the folder for this conversation or always. Remove these permissions later in [Permissions](/docs/app/settings/permissions#access).

A request from an app that asks you to choose lists its choices instead, each with its number key, and **Cancel**.

Requests ignore clicks and keys for half a second after appearing or moving, to avoid accidental answers.

A request shows on the composer of every tile that shows its conversation. If no tile shows the conversation, the request shows on the composer of the app's tab. If no tile shows the app, the request appears over the whole window. Ash's sidebar marks conversations waiting for your answer. No app screen can cover a request.

If you do not answer a request within ten minutes, Hearthscale refuses it and tells the agent that nobody answered. A request made while no Hearthscale window is open waits until you open one.

:::figure{caption="A request waits on the composer: the first answer, Not now, and the lasting answers under More."}
![A request on top of an Ash composer, showing what Ash wants to do, Ash's name on the right, the Enter and Esc keys, and the More, Not now and Allow once buttons.](/docs/images/composer-request-light.jpg)
:::

## Answer a question {#questions}

An agent can pause to ask for a decision, such as which of two plans you prefer. **Question** appears above the composer at every permission level. It offers up to four answers, each with its number key.

To answer, do one of these:

- Click an answer.
- Press its number key while the focus is not in the composer.
- Type your own answer in the composer, which then shows "Answer in your own words, or pick an answer above", and press **Answer**.

The agent continues with your answer in the same reply. **Cancel** tells the agent that you did not answer.

A question has no time limit and survives a Hearthscale restart. It waits until you answer or cancel it, or stop the reply. A question from one of the conversation's helpers shows here too, and names the helper.

## Install what an agent suggests {#suggestions}

When an agent needs an app or a connector from the Marketplace that is not installed, it can suggest it. The suggestion shows on the composer, for example "Browser is not installed.", with **Install** and **Not now**.

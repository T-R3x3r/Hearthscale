---
title: Start conversations
description: Read the app's own conversations, hand a task to a child, and start a conversation in another app.
---

A backend can read its app's conversations, start new ones, and wait for their turns. With the person's grant it can start a conversation in another app, which runs that app's agent on that app's tools.

## The app's own conversations

With `sessions` in `uses`, `ctx.sessions` lists and opens the app's conversations and the ones it started elsewhere:

```javascript
for (const s of await ctx.sessions.list()) console.log(s.app, s.title, s.updatedAt);
const { entries } = await ctx.sessions.open(id);
```

`ctx.sessions.create({ title, message, agent })` starts one in this app, on a named agent when `agent` is given; `send(id, text)` posts a message; `wait(id)` resolves when the turn ends, with the stop reason and the reply's text. `ctx.sessions.on('finished', fn)` and `on('deleted', fn)` hear every conversation the app holds.

A conversation a backend starts runs under the app's permission level, and a card it raises waits for a window. Nothing runs while no window can answer, so a backend that works on its own should ask for nothing a card must answer.

## Hand a task to a child

An agent that names `delegate` hands a self-contained task to a child conversation, in this app, on the default agent or a named one; it sees only the child's final answer. Several delegations in one message run at the same time. The child's tools are the agent's own; its budget counts against the parent's.

## Start a conversation in another app

With `sessions.create` in `uses`, a backend can start a conversation in another app:

```javascript
const { id } = await ctx.sessions.create({
  app: 'ash',
  title: 'Weekly summary',
  message: 'Summarise the notes in the workspace from this week.',
});
const { stopReason, text } = await ctx.sessions.wait(id);
```

Enabling the app grants it every app with an agent, now or later, as its enable card says. The person narrows the grant under **Conversations in other apps** on the app's settings page, one switch per app, and a conversation in an app outside it is refused in words. The conversation runs that app's agent, with that app's tools and roots and under that app's level; it shows in the target app's list, marked as started by this app. `project` files it into one of the target app's projects, which `ctx.projects.list(app)` lists; `model` names one of the chat cards `ctx.models.for(app)` lists; `agent` names one of the target's named agents.

A backend hears the conversation's end with `on('finished')`, and reads it with `open(id)`. It cannot read any other conversation of the target app.

An `app` that is not enabled, or holds no conversations, is refused with the apps it could name, such as `no enabled app "default"; the apps that hold conversations are: ash (Ash), notebook (Scratch Notebook).` A tool body can pass these words on, so the model that called it can fix its call.

## From a page

A page reaches the same through its client: `client.sessions.list()`, `open(id)`, `create({ title, message })`, `send(id, text)` and `entries(id)`, for this app's conversations only. `client.open({ session })` shows one in the desktop.

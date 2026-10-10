---
title: Start conversations
description: Read the app's own conversations, hand tasks to helpers, and start a conversation in another app.
---

A backend can read its app's conversations, start new ones, and wait for their turns. With the person's grant it can start a conversation in another app, which runs that app's agent on that app's tools.

## The app's own conversations

With `sessions` in `uses`, `ctx.sessions` lists and opens the app's conversations and the ones it started elsewhere:

```javascript
for (const s of await ctx.sessions.list()) console.log(s.app, s.title, s.updatedAt);
const { entries } = await ctx.sessions.open(id);
```

`ctx.sessions.create({ title, message, agent })` starts one in this app, on a named agent when `agent` is given, and answers `{ id }`; with `message`, its first turn starts at once. `send(id, text)` posts a message, which starts a turn, or is queued in the turn that runs. `wait(id)` resolves when the running turn ends, with the turn's id, the stop reason, the reply's text, which is the model's reasoning when the reply held no other words and no call, and the agent's [result](/docs/developers/apps/agent#result) when it declares one; with no turn running, it answers the last turn at once, and it rejects for a conversation that has run none. `create` and `send` change something, so inside a tool body they need a tool declared `mutating`. `ctx.sessions.on('finished', fn)` hears a turn end in a conversation the app started, here or in another app. `on('deleted', fn)` hears the id of a conversation the app holds or started when it is deleted, so you can drop what you kept for it. A backend that is not running hears nothing, so compare what you kept with `ctx.sessions.list()` when it starts as well.

A conversation a backend starts runs under the app's permission level, and a card it raises waits for a window. Nothing runs while no window can answer, so a backend that works on its own should ask for nothing a card must answer. An agent's [question](/docs/developers/apps/agent#questions) in such a conversation, or in one of its helpers, answers at once that nobody can answer now.

## Helpers

An agent that names `spawn_agent` hands self-contained tasks to helpers: conversations of their own in this app, on the default agent or a named one, which work while the agent goes on. Several run at the same time, and the agent reads each one's final reply, or its result, with `wait_agents`. What a helper spends counts against the budget of the conversation's newest turn, also after that turn has ended. See [Helpers](/docs/developers/apps/agent#helpers).

## Start a conversation in another app

With `sessions` and `sessions.create` in `uses`, a backend can start a conversation in another app:

```javascript
const { id } = await ctx.sessions.create({
  app: 'ash',
  title: 'Weekly summary',
  message: 'Summarise the notes in the workspace from this week.',
});
const { stopReason, text, result } = await ctx.sessions.wait(id);
```

Enabling the app grants it every app with an agent, now or later, as its enable card says. The person narrows the grant under **Conversations in other apps** on the app's settings page, one switch per app, and a conversation in an app outside it is refused in words. The conversation runs that app's agent, with that app's tools and roots and under that app's level; it shows in the target app's list, marked as started by this app. `project` files it into one of the target app's projects, which `ctx.projects.list(app)` lists; `model` names one of the chat cards `ctx.models.for(app)` lists; `agent` names one of the target's named agents. When that agent declares a `result`, the conversation ends its turn with it through `finish`, and `wait` answers it as `result`; a turn that ends without one stops with the reason `no_result`.

A backend hears the conversation's end with `on('finished')`, and reads it with `open(id)`. It cannot read any other conversation of the target app.

An `app` that is not enabled, or holds no conversations, is refused with the apps it could name, such as `no enabled app "default"; the apps that hold conversations are: ash (Ash), notebook (Scratch Notebook).` A tool body can pass these words on, so the model that called it can fix its call.

## From a view

A view reaches the app's own conversations and projects with the [`hearthscale/sessions/*` extensions](/docs/developers/reference/bridge#sessions), which `sessions` in `uses` gives it: `list`, `create`, `update`, `fork`, `entries`, `send` and `delete`, and the projects under `hearthscale/sessions/projects/*`. It hears `hearthscale/sessions/changed` and `hearthscale/sessions/deleted` as conversations of the app change. Sending the person's words and deleting run only on a click inside the view. To show a conversation, place it in a [`chat` slot](/docs/developers/views/slots#chat), or open it in its own app, as a notification's click does, with `hearthscale/surfaces/open` and its `session` alone, which `surfaces.open` in `uses` gives.

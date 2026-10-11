---
title: Start conversations
description: Read and start your app's conversations, hand tasks to helpers, and start a conversation in another app.
---

Your backend can read its app's conversations, start new ones and wait for their turns. With the user's grant, it can also start a conversation in another app, which runs that app's agent with that app's tools.

## Read and start your app's conversations {#the-apps-own-conversations}

With `sessions` in `uses`, `ctx.sessions` lists and opens your app's conversations, and the ones it started in other apps.

```javascript
for (const s of await ctx.sessions.list()) console.log(s.app, s.title, s.updatedAt);
const { entries } = await ctx.sessions.open(id);
```

| Method                              | What it does                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `create({ title, message, agent })` | Starts a conversation in this app and returns `{ id }`. The optional `agent` selects a named agent; omit it to use the default agent. With `message`, the first turn starts at once. |
| `send(id, text)`                    | Posts a message. It starts a turn, or is queued in the running turn.                                                                                                                 |
| `wait(id)`                          | Resolves when the running turn ends. See below.                                                                                                                                      |
| `on('finished', fn)`                | Calls `fn` when a turn ends in a conversation the app started, in this app or in another app.                                                                                        |
| `on('deleted', fn)`                 | Calls `fn` with the id of a deleted conversation that the app holds or started, so you can drop what you kept for it.                                                                |

`wait(id)` returns `{ turn, stopReason, text, result }`: the turn's id, the stop reason, the text of the conversation's newest reply, and the agent's [result](/docs/developers/apps/agent#result), if the agent declares one. If a reply ends normally or at its length limit with no text and no tool call, its text is taken from the model's reasoning. If no turn is running, `wait` returns the last turn at once. It rejects for a conversation that has run no turn, with `this session has not run a turn`.

`create` and `send` change something, so in a tool's function, the tool must be declared `mutating`.

A stopped backend misses events. Reconcile any stored conversation data with `ctx.sessions.list()` when the backend starts.

### Conversations with no window open

A conversation that a backend starts runs at the app's permission level. If it raises a card, the operation waits until a window can show it and the user answers. For unattended work, avoid operations that need a card. An agent's [question](/docs/developers/apps/agent#questions) in such a conversation, or in one of its helpers, gets this answer at once: "Nobody can answer now: no person takes part in this conversation. Decide yourself, or end with what you have."

## Hand tasks to helpers {#helpers}

An agent that names `spawn_agent` hands self-contained tasks to helpers. A helper is a conversation of its own in this app, on the default agent or a named one, and works while the agent goes on. Several helpers run at the same time. The agent reads each helper's final reply, or its result, with `wait_agents`.

What a helper spends counts against the budget of the conversation's newest turn, also after that turn has ended. See [Helpers](/docs/developers/apps/agent#helpers).

## Start a conversation in another app

With `sessions` and `sessions.create` in `uses`, a backend can start a conversation in another app.

```javascript
const { id } = await ctx.sessions.create({
  app: 'ash',
  title: 'Weekly summary',
  message: 'Summarise the notes in the workspace from this week.',
});
const { stopReason, text, result } = await ctx.sessions.wait(id);
```

The enable card lists this as **May start conversations in your other apps**. Once the user enables your app, it may start conversations in every app with an agent, now or later. The user can narrow this under **Conversations in other apps** on your app's settings page: the switch **Every app with an agent, now or later**, and one switch per app. A conversation in an app outside the grant is refused with `capability.denied: <app> may not start conversations in <target>; the person narrowed it in Settings`.

The conversation runs the target app's agent, with that app's tools and roots, at that app's level. It shows in the target app's list, and its `startedBy` names your app.

- `project` places the conversation in one of the target app's projects, which `ctx.projects.list(app)` lists.
- `model` names a model in the catalogue, such as one of the chat models `ctx.models.for(app)` lists. An unknown model is refused with `no model "<id>" in the catalogue`.
- `agent` names one of the target app's named agents.

If that agent declares a `result`, it ends its turn by calling `finish` with the result, and `wait` returns it as `result`. If the agent ends its turn without a result, Hearthscale sends one reminder: "Call finish now with your result." Ending again without a result stops the turn with the reason `no_result`. A reply cut at its length limit stops with `length`, with no reminder.

Your backend learns that the turn ended with `on('finished')`, and reads the conversation with `open(id)`. It cannot read any other conversation of the target app.

If `app` is not enabled, or holds no conversations, the call is refused with an error that lists the apps it can name, such as `no enabled app "default"; the apps that hold conversations are: ash (Ash), notebook (Scratch Notebook).` A tool's function can return this error, so the model that called the tool can fix its call.

## Use conversations from a view {#from-a-view}

With `sessions` in `uses`, a view reaches the app's conversations and projects through the [`hearthscale/sessions/*` extensions](/docs/developers/reference/bridge#sessions): `list`, `create`, `update`, `fork`, `entries`, `send` and `delete`, and the projects under `hearthscale/sessions/projects/*`. The view gets `hearthscale/sessions/changed` and `hearthscale/sessions/deleted` when the app's conversations change.

These run only on a click in the view: `send`, `create` with a `message`, `delete` and `projects/delete`.

To show a conversation, place it in a [`chat` slot](/docs/developers/views/slots#chat). Or open it in its app, as a click on a notification does, with `hearthscale/surfaces/open` and only its `session`. This needs `surfaces.open` in `uses`.

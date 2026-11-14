---
title: Start conversations
description: Read and start your app's conversations, hand tasks to helpers, and start a conversation in another app.
---

Read your app's conversations, start turns and wait for results. With
`sessions.create`, you can also start conversations in other apps.

## Read and start your app's conversations {#the-apps-own-conversations}

Declare `sessions` in `uses`:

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

`wait(id)` returns `{ turn, stopReason, text, result }`. Without an active turn,
it returns the last one; a conversation with no turns rejects. An empty reply
ending normally or at its length limit uses reasoning as text when there are
no tool calls. `result` holds a declared [typed result](/docs/developers/apps/agent#result).

`create` and `send` require `mutating` inside a tool. Reread the list at
activation because stopped backends miss events.

### Conversations with no window open

Backend-started conversations use the app's permission level. Permission
cards wait for a window and an answer. Agent questions return immediately
with an explanation that nobody can answer. Give unattended tasks the access
they need before starting them.

## Hand tasks to helpers {#helpers}

Agents use `spawn_agent` for separate, concurrent conversations and
`wait_agents` for results. Helper usage counts against the parent's latest
turn budget, even after that turn ends. See [Helpers](/docs/developers/apps/agent#helpers).

## Start a conversation in another app

Declare both `sessions` and `sessions.create`:

```javascript
const { id } = await ctx.sessions.create({
  app: 'ash',
  title: 'Weekly summary',
  message: 'Summarise the notes in the workspace from this week.',
});
const { stopReason, text, result } = await ctx.sessions.wait(id);
```

Enablement grants access to start conversations in any agent app. Users can
narrow this under **Conversations in other apps** in your app's settings.
Calls outside that grant are refused.

The conversation uses the target's agent, tools, roots and level. It appears
in the target app with your app as `startedBy`.

- `project`: a target project from `ctx.projects.list(app)`.
- `model`: a catalogue model; unknown IDs fail.
- `agent`: a named agent in the target app.

Typed-result agents finish through `finish`; ending without it gets one
reminder, then `no_result`. Length limits return `length` without a reminder.
A turn ends with `repeated` after three replies whose calls are all refused,
each with at least one call refused as a
[repeat](/docs/developers/apps/agent-loop#guards).
Listen for `finished`, then read with `open(id)` or `wait(id)`.
Your app cannot read unrelated target conversations.

Disabled apps and apps without agents return an error listing valid targets.
Pass that reason to the model so it can correct its call.

## Use conversations from a view {#from-a-view}

Declare `sessions` for the [conversation and project bridge](/docs/developers/reference/bridge#sessions).
Changes arrive as `hearthscale/sessions/changed` and `deleted`. Sending,
creating with a message, and deleting conversations or projects require a click.

Show conversations in a [chat slot](/docs/developers/views/slots#chat), or use
`hearthscale/surfaces/open` with only `session` to open one in its app.
The latter requires `surfaces.open`.

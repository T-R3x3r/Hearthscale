---
title: Compose the agent
description: The model an agent needs, its instructions, its tools and its skills.
---

An app with an `agent` in its manifest has one assistant. Its conversations run on a model the person has, with the instructions, tools and skills your backend gives it.

## The model

The manifest says what the agent needs of a model, not which model to use:

```json
"agent": {
  "name": "Hello",
  "model": { "kind": "chat", "tools": true, "vision": false, "models": ["qwen3-4b"] }
}
```

Hearthscale picks the best model on the computer that meets the requirement, and the person can change it for the app or for one conversation. `models` names models the app is known to run well on; a match is preferred, and a name that matches nothing costs nothing.

With `vision: true`, people can send the agent pictures; a model that cannot read them receives a description instead. With `vision: false`, the app's conversations take no pictures.

## Instructions

Compose the agent in `activate`. Each call to `ctx.agent` adds to the same agent:

```javascript
await ctx.agent((agent) => {
  agent.prompt.layer('role', 'You help people keep a reading list.', 'static');
  agent.prompt.layer('today', () => 'Today is ' + new Date().toDateString() + '.', 'turn');
  agent.tools.add('save_article', 'fetch_article');
});
```

A layer is a named piece of the system prompt. Its text can be a string, or a function that runs before each turn and receives `{ sessionId, workspace, project }`. The last argument says how often the text changes, and so where it goes:

| Volatility | Use it for                                         | Position                       |
| ---------- | -------------------------------------------------- | ------------------------------ |
| `static`   | The role and rules, which never change.            | After Hearthscale's own rules. |
| `session`  | Facts about one conversation, such as its project. | After the skills list.         |
| `turn`     | Facts that change every turn, such as the time.    | Last.                          |

Text that stays the same keeps the start of the prompt identical from turn to turn, which lets the model reuse its work. Put what changes last.

## Tools

The agent can call every tool the app registers. `agent.tools.add(...names)` names them explicitly; a registered tool you do not name is offered anyway.

Core tools come from `ctx.tools` and are added with `agent.tools.use(...)`:

```javascript
const root = await ctx.roots.request('Notes', 'The notes to search.', 'read', 'folder');
if (root !== null) {
  const files = await ctx.tools.file(root);
  await ctx.agent((agent) => agent.tools.use(...files));
}
```

`ctx.tools.file(root)` gives `read`, `write`, `edit` and `find` for a folder the person granted, `ctx.tools.shell(root)` gives `bash`, and `ctx.tools.image()` gives `create_image`. Each needs its capability in `uses`; see [permissions](/docs/developers/apps/permissions).

Connectors the person attaches to the app are added too. All tool definitions together may fill a quarter of the model's context window; a tool with `minParams` is left out on smaller models.

## Skills

Put each skill in its own folder under `skills/` in the app. Hearthscale reads them when the backend starts, lists their names and descriptions in the prompt, and the agent reads a skill's instructions when it needs them. People can also pick one with `/` in the composer. See [Build a skill](/docs/developers/extensions/skills).

## Conversations and projects

`sessions: "many"` gives the app a list of conversations in the sidebar; `sessions: "one"` gives it exactly one. With `projects: true`, people can group conversations into projects. Each project is a folder under `~/Hearthscale/<App name>/`, and a layer function receives it as `workspace`, with the project's name and instructions as `project`.

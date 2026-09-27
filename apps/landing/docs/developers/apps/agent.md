---
title: Compose the agent
description: The model an agent needs, its instructions, its tools, its skills and its budget.
---

An app with an `agent` in its manifest has an assistant. Its conversations run on a model the person has, with the instructions, tools and skills the manifest gives it. Everything about the agent is declared: the backend implements tools, and nothing else about the agent is code.

## The model

The manifest says what the agent needs of a model, not which model to use:

```json
"agent": {
  "name": "Hello",
  "model": { "kind": "chat", "tools": true, "vision": false, "recommend": ["qwen3-4b"] }
}
```

The person can pick a model for one conversation in the header's model picker, or for the app on its settings page. When neither is set, the conversation runs on the default model the person set for the kind under **Settings → Providers**. With no default either, Hearthscale takes a model the app recommends that meets the requirement, else the first model on the computer that does, and the picker shows **Automatic** with its name. `recommend` names models the app is known to run well on, as a catalogue spells them; a name that matches nothing costs nothing.

With `vision: true`, people can send the agent pictures; a model that cannot read them receives a description instead. Without it, the app's conversations take no pictures.

`sampling` sets `temperature`, `topP` and `maxTokens`; `reasoning` asks a model that can think to think `none`, `auto` or `high`.

## Instructions

The agent's instructions are files under `prompt/`, named in order:

```json
"agent": {
  "prompt": ["prompt/system.md", "prompt/style.md"]
}
```

Hearthscale builds the prompt in layers: its own rules, then your files, then the skills list, then what belongs to one conversation, such as the project's instructions and an `AGENTS.md` at the project folder's root, and last what changes every turn. Text that stays the same keeps the start of the prompt identical from turn to turn, which lets the model reuse its work.

`compaction.focus` says what a summary must keep when a long conversation is folded to fit the model's window.

## Tools

`agent.tools` names the tools the agent gets, and an agent gets no tool it does not name:

```json
"agent": {
  "tools": ["read", "grep", "greet", "tool_search", "tool_describe", "tool_call"]
}
```

The core tools Hearthscale implements are `read`, `write`, `edit`, `find`, `grep`, `bash`, `generate`, `delegate`, `tool_search`, `tool_describe` and `tool_call`. The file tools work inside the agent's [roots](/docs/developers/apps/roots); `bash` runs commands in the sandbox; `generate` makes a picture, music, speech or a transcription on the person's models; `delegate` hands a task to a child conversation. The three bridge tools reach the [capability bus](/docs/developers/apps/capabilities): other apps' offered tools and the connectors the person attached.

The app's own tools are the names declared under `tools`. See [Build useful tools](/docs/developers/apps/tools).

## Memory

An agent that names `memory` in its `roots` keeps notes across the conversations of a project. In a conversation filed in a project, the `memory` root is that project's store, and the agent gets the `memory` tool without naming it in `tools`. The tool is the one way to keep or drop a note: `remember` takes a short title and the fact, and writes the note as a file with its front matter and a line in the store's `index.md`; `forget` takes the title of a note the index lists. The file tools read the notes and never write them.

Outside a project, the `memory` root is the person's own notes, read only, and only when the person gave them to the app under **Settings → Memory**; the agent gets no `memory` tool there. Either way, the prompt carries the store's index at the start of every conversation, marked as notes to weigh and check rather than instructions, and the agent reads a note's file with `read` on the `memory` root. When the person switches memory off, no agent gets the root.

## Skills

`agent.skills` names folders of skills, each `<name>/SKILL.md`. Hearthscale lists their names and first sentences in the prompt, and the agent reads a skill's folder when it needs it.

People pick a skill themselves with `/` in the composer. The menu lists the composer's own commands first, **compact** to fold the conversation now and **fork** to continue from the last answer in a new conversation, then the skills this agent carries. A picked skill reaches the agent at the end of the message, as an instruction to read that skill's `SKILL.md` first. A skill the person switched off under **Settings → Skills** is neither in the prompt nor in the menu. See [Build a skill](/docs/developers/extensions/skills).

## Budget

`budget` bounds a conversation and the helper conversations it starts: `tokens`, the most they may spend together, and `rounds`, the most requests to the model. The turn that reaches the budget stops and says so. A conversation another app starts may narrow the budget further, never widen it.

## Named agents

`agents` declares agents beside the default one, each with the same fields and an optional `description`:

```json
"agents": {
  "reviewer": {
    "name": "Reviewer",
    "description": "Reads a change and lists its mistakes.",
    "model": { "kind": "chat" },
    "prompt": ["prompt/review.md"]
  }
}
```

The default agent's `delegate` tool can hand a task to a named agent: the model picks one by its key, and reads each agent's `name` and `description` to choose, so the description says what the agent is for. Another app that starts a conversation in this app can name one too. Only the default agent files conversations into projects.

## Conversations and projects

An app with an agent has a list of conversations in the sidebar. With `projects: true`, people can group them into projects. Each project is a folder under the app's workspace, and the agent works in it: the `project` root and the folder's `AGENTS.md` belong to that conversation. See [Roots](/docs/developers/apps/roots).

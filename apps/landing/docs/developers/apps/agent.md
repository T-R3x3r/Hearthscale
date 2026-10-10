---
title: Compose the agent
description: The model an agent needs, its instructions, its tools, its skills, its budget and its result.
---

An app with an `agent` in its manifest has an assistant. Its conversations run on a model the person has, with the instructions, tools and skills the manifest gives it. Everything about the agent is declared: the backend implements tools, and nothing else about the agent is code.

## The model

The manifest says what the agent needs of a model, not which model to use:

```json
"agent": {
  "name": "Hello",
  "model": { "kind": "chat", "tools": true, "vision": false, "recommend": ["hearthscale/qwen3-4b"] }
}
```

The person can pick a model for one conversation in the composer's model picker, or for the app on its settings page. When neither is set, the conversation runs on the default model the person set for the kind under **Settings → Providers**. With no default either, Hearthscale takes the first model the app recommends that meets the requirement, else the first available model that does, and the picker shows **Automatic** with its name. Either way it passes over a model that this computer cannot hold with room left for its other programs. `recommend` names models the app is known to run well on, as a catalogue spells them; a name that matches nothing costs nothing. A model the person picked is never replaced: when it cannot run, the turn is refused in words that say why.

`vision: true` says the agent works with pictures, and the enable card tells the person so. People can send pictures in every conversation either way; a model that cannot read them gets a description from this computer's vision model instead, when there is one.

`sampling` sets `temperature`, `topP` and `maxTokens`; `reasoning` asks a model that can think to think `none`, `auto` or `high`.

## Instructions

The agent's instructions are files under `prompt/`, named in order:

```json
"agent": {
  "prompt": ["prompt/system.md", "prompt/style.md"]
}
```

Hearthscale builds the prompt in layers: its own rules, then your files, then the roots the agent reaches, the skills list and, for an agent that names `tool_search`, the tools it can reach on the [capability bus](/docs/developers/apps/capabilities), then the person's own instructions, then what belongs to one conversation, such as the project's instructions, the `AGENTS.md` at the root of the project's folder, or of the workspace outside a project, and the memory index. Last, after the message that starts a turn, comes what changed since the turns before: the date on a new day, and, when the apps the window shows or their tools changed, those apps in each tile with their ids for `workspace_open` and, for an agent that names `tool_call`, the tools they and the headless apps offer it, which it calls without a search. A turn where nothing changed adds nothing. These lines stay after their message in every later request, and the start of the prompt stays the same too, so nothing earlier in a conversation changes and the model reuses its work. When a compaction summarises the message that carried them, the next turn tells them again.

Hearthscale reads your prompt files and the skills list again for each turn, so an edit to them reaches the next turn of every conversation, an open one too.

`compaction.focus` says what a summary must keep when a long conversation is folded to fit the model's window.

## Tools

`agent.tools` names the tools the agent gets, and an agent gets no tool it does not name:

```json
"agent": {
  "tools": ["read", "grep", "greet", "exec", "exec_wait", "tool_search", "tool_call"]
}
```

The core tools Hearthscale implements:

| Tool                                                        | What it does                                                                                                                                                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`, `write`, `edit`, `find`, `grep`                     | Work with files inside the agent's [roots](/docs/developers/apps/roots).                                                                                                            |
| `bash`, `bash_wait`                                         | Run a command in the sandbox. A command still running after `yield_s` seconds keeps running in the background; `bash_wait` reads it, answers its input or stops it.                 |
| `exec`, `exec_wait`                                         | Run a [program](#programs) that calls the agent's tools; `exec_wait` collects one that still runs.                                                                                  |
| `generate`                                                  | Make a picture, music, speech, a transcription or embeddings on the person's models.                                                                                                |
| `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent` | Start and steer [helpers](#helpers).                                                                                                                                                |
| `ask`                                                       | Put a [question](#questions) to the person and wait for the answer.                                                                                                                 |
| `tool_search`, `tool_call`                                  | Reach the [capability bus](/docs/developers/apps/capabilities): the tools of your app's MCP servers, other apps' offered tools and the tools of the connectors the person attached. |
| `workspace_open`                                            | Open a surface of an installed app beside the conversation, in a new tile, or as a tab when the window already holds four tiles. It runs at every level.                            |

Two more core tools come another way, and `tools` refuses their names: `finish`, which an agent gets by declaring a [result](#result), and `memory`, which it gets with a memory store by naming `memory` in its [roots](#memory).

The agent names each one it gets; naming `bash` does not give it `bash_wait`, and naming `exec` does not give it `exec_wait`. The tools the model is offered stay the same for the whole conversation: a tool found on the bus is called through `tool_call` or from a program, never added to the list.

The app's own tools are the names declared under `tools`. See [Build useful tools](/docs/developers/apps/tools).

## Programs {#programs}

With `exec`, the model can write one JavaScript program where it would otherwise make a chain of calls: read twenty files and keep a line of each, or call a search and then call a tool on each hit. The program runs in a bare JavaScript engine, with no Node, no files and no network of its own. It reaches everything through the global `tools`, one async function per tool the agent may call except `exec`, `exec_wait`, `ask`, `finish`, `tool_search` and `tool_call`, and per tool the app can call on the [capability bus](/docs/developers/apps/capabilities), as `tools["<its name>"]`. It answers only what it writes with `text()`:

```javascript
const found = await tools.find({ root: 'workspace', query: '*.md' });
for (const path of found.text.split('\n').slice(0, 20)) {
  const file = await tools.read({ root: 'workspace', path });
  text(path + ': ' + file.text.split('\n')[0]);
}
```

A tool resolves to `{ text, structured, assets }`, with the fields of its structured result beside them, and a refused or failed call rejects with the reason. Every call a program makes is an ordinary call of that tool: it runs at the app's level, a card it needs asks the person, and it shows in the transcript under the program's row. `picture(assetId)` shows a picture, and `store(key, value)` and `load(key)` keep JSON values between the programs of one conversation.

A program still running after `yield_s` seconds answers with its cell number and keeps running; `exec_wait` collects it, or stops it. A program can run past its turn: a call it makes while no turn runs waits for the next one. It stops at its end, when the person stops it, when the conversation is deleted, when the app is updated, disabled or removed, and when Hearthscale stops; it never resumes after a restart. One program has ten minutes, 200 calls and 1 MB of output, and four run in a conversation at once; the values a conversation's programs keep with `store` hold 1 MB together. A program's heap may hold an eighth of the memory the computer had free when the program started, and its array buffers another eighth.

## Helpers {#helpers}

With `spawn_agent`, the agent hands a task to a helper: a conversation of its own in this app, which works while the agent goes on. The helper sees only the task and the agent's messages, never the conversation that started it. `spawn_agent` answers the helper's id at once; `wait_agents` waits until helpers end their turns and answers each one's final reply, or its result; `message_agent` sends a helper more words, or interrupts it with them; `stop_agent` closes it.

A helper runs on the default agent, or on a [named agent](#named-agents) when the model names one in `agent`. It gets its agent's tools, except the four that start and steer helpers, so a helper starts none of its own. Four helpers may be open in a conversation at once. A helper's spending counts against the [budget](#budget) of the conversation's newest turn, also after that turn has ended, and stopping that conversation stops its helpers.

## Questions {#questions}

With `ask`, the agent puts a question to the person on a card and waits for the answer: one of up to four choices it offers, or the person's own words, typed in the composer. The turn goes on with the answer. The card asks at every [permission level](/docs/developers/apps/permissions#levels) and grants nothing; it never expires, and waits until the person answers or stops the turn. In a conversation an app's backend started, where nobody reads the cards, `ask` answers at once that nobody can answer now.

## Memory

An agent that names `memory` in its `roots` keeps notes across the conversations of a project. In a conversation filed in a project, the `memory` root is that project's store, and the agent gets the `memory` tool without naming it in `tools`. The tool is the one way to keep or drop a note: `remember` takes a short title and the fact, and writes the note as a file with its front matter and a line in the store's `index.md`; `forget` takes the title of a note the index lists. The file tools read the notes and never write them.

Outside a project, the `memory` root is the app's store for all its conversations outside projects, and only when the person switches the app on under **Your user-wide notes** in **Settings → Memory**; there too the agent gets the `memory` tool. Either way, the prompt carries the store's index at the start of every conversation, marked as notes to weigh and check rather than instructions, and the agent reads a note's file with `read` on the `memory` root. When the person switches memory off, no agent gets the root. Where an agent that names `memory` has no store, its prompt says why and where the person turns memory on, so that it never claims a note it did not keep.

## Skills

`agent.skills` names folders of skills, each `<name>/SKILL.md`. Hearthscale lists their names and the first sentences of their descriptions in the prompt, beside the person's own skills and the skills other apps offer this app, and the agent reads a skill's `SKILL.md` with the `read` tool when it needs it, so an agent with skills names `read` in its `tools`. Where two skills share a name, the app's own one wins.

People pick a skill themselves with `/` in the composer. The menu lists the composer's own commands first, **compact** to fold the conversation now and **fork** to continue from the last answer in a new conversation, then the skills this agent carries. A picked skill reaches the agent at the end of the message, as an instruction to read that skill's `SKILL.md` first. A skill the person switched off under **Settings → Skills** is neither in the prompt nor in the menu. See [Build a skill](/docs/developers/extensions/skills).

## Budget

`budget` bounds each turn: everything the conversation spends from the message that starts the turn until the next turn starts, its helpers' work included, also the work of a helper an earlier turn started. `tokens` is the most the turn and its helpers may spend together, and `rounds` the most requests to the model. The agent's requests, the model calls of your tool bodies, the descriptions of pictures, compaction and the helpers' work all count, and each request counts the whole history the model reads; an Auto review of a call is not charged. The first request of a turn always runs, whatever its size, so every message gets an answer. When a later request could cross a limit, the turn stops before it and the transcript says so. The next message starts a new turn with the full budget, so the conversation always goes on.

Hearthscale reads the budget from your manifest when each turn starts, so a conversation another app starts runs under it too. A helper on a named agent with a budget of its own is also held to that budget in each of its turns, and a helper's first request is held to its parent's turn. Hearthscale keeps the turns' budgets in memory: after it restarts, a resumed turn counts from the resume, and a helper whose parent has run no turn since then is held to its own budget only.

## Result {#result}

`result` is an object schema: the typed answer a conversation of this agent gives to whoever started it.

```json
"agents": {
  "researcher": {
    "name": "Researcher",
    "model": { "kind": "chat", "tools": true },
    "result": {
      "type": "object",
      "properties": {
        "topic": { "type": "string" },
        "facts": { "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": 5 }
      },
      "required": ["topic", "facts"]
    }
  }
}
```

When a helper's parent or another app's backend starts the conversation, the agent gets the `finish` tool, whose input is this schema; calling it ends the turn with the result. A turn that ends without it is reminded once, and then stops with the reason `no_result`. The starter reads the result from `wait_agents`, or from [`ctx.sessions.wait`](/docs/developers/apps/sessions). A person's own conversation with the agent asks for no result, and an agent never names `finish` in `tools`.

## Named agents {#named-agents}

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

The default agent's `spawn_agent` tool can start a helper on a named agent: the model picks one by its key, and reads each agent's `name` and `description` to choose, so the description says what the agent is for. Another app that starts a conversation in this app can name one too. Only the default agent files conversations into projects.

## Conversations and projects

An app's conversations show where its views show them: a view lists them with [`hearthscale/sessions/list`](/docs/developers/reference/bridge#sessions) and shows one in a [`chat` slot](/docs/developers/views/slots#chat), in a sidebar of its own or any other way. With `projects: true`, people can group them into projects. Each project is a folder under the app's workspace, and the agent works in it: the `project` root and the folder's `AGENTS.md` belong to that conversation. See [Roots](/docs/developers/apps/roots).

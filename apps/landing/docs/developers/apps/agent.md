---
title: Give your app an agent
description: Configure your app's agent with model requirements, instructions, tools, skills and a budget.
---

Add an `agent` block to your manifest to give your app an assistant. The manifest defines its model requirements, instructions, tools and skills. Hearthscale runs its conversations on a model available to the user; your backend implements any custom tools.

## Set model requirements {#the-model}

```json
"agent": {
  "name": "Hello",
  "model": { "kind": "chat", "tools": true, "vision": false, "recommend": ["hearthscale/qwen3-4b"] }
}
```

The manifest defines the capabilities the agent needs from a model. The user chooses which model to use.

The user can pick a model for one conversation in the composer's model picker, or for the app on its settings page. If neither is set, the conversation runs on the default model the user set for that kind under **Settings → Providers**. If there is no default either, Hearthscale takes the first model the app recommends that meets the requirement, or else the first available model that does. The picker then shows **Automatic** with the model's name. Automatic selection skips models that would leave too little memory for other programs.

Use catalogue model identifiers in `recommend` to suggest models you've verified with your app. Hearthscale ignores identifiers that don't match an available model. It never replaces a model the user picked. If that model cannot run, Hearthscale refuses the turn with an error that says why.

`vision: true` says the agent works with pictures, and the enable card tells the user so. Users can send pictures in every conversation either way. If the model cannot read pictures, it gets a description from this computer's vision model instead, when there is one.

`sampling` sets `temperature` (0 to 2), `topP` (0 to 1) and `maxTokens` (a positive integer). `reasoning` sets the requested reasoning effort to `none`, `auto` or `high` for models that support it.

## Write the agent's instructions {#instructions}

```json
"agent": {
  "prompt": ["prompt/system.md", "prompt/style.md"]
}
```

Put the agent's instruction files in `prompt/` and list them in the order they should be read. Hearthscale builds the prompt in this order:

1. Hearthscale's rules.
2. Your prompt files.
3. The roots the agent can access, the skills list and, for an agent that names `tool_search`, the tools it can reach from [other apps](/docs/developers/apps/capabilities).
4. The user's instructions.
5. Conversation-specific context, such as the project's instructions, the `AGENTS.md` at the root of the project's folder (or of the workspace, outside a project), and the memory index.
6. Updates since earlier turns, inserted after the message that starts the turn.

These updates include:

- the date, on a new day
- the apps in each tile, with their ids for `workspace_open`, when the apps the window shows or their tools changed
- at the same time, for an agent that names `tool_call`, the tools those apps and the headless apps offer it, which it calls without a search

If nothing changed, Hearthscale adds no update. Updates stay after their original message in later requests, preserving the earlier prompt so the model can reuse cached processing. If compaction removes the message containing an update, Hearthscale repeats the current information on the next turn.

Hearthscale reads your prompt files and the skills list again for each turn. An edit to them reaches the next turn of every conversation, including open ones.

`compaction.focus` says what a summary must keep when Hearthscale compacts a long conversation to fit the model's context window.

## Give the agent tools {#tools}

```json
"agent": {
  "tools": ["read", "grep", "greet", "exec", "exec_wait", "tool_search", "tool_call"]
}
```

`agent.tools` names the tools the agent gets. Except for `finish` and `memory`, described below, an agent receives only the tools it names. Hearthscale implements these core tools:

| Tool                                                        | What it does                                                                                                                                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`, `write`, `edit`, `find`, `grep`                     | Work with files in the agent's [roots](/docs/developers/apps/roots).                                                                                                                                |
| `bash`, `bash_wait`                                         | Run a command in the sandbox. A command still running after `yield_s` seconds keeps running in the background. `bash_wait` retrieves its output, sends input or stops it.                           |
| `exec`, `exec_wait`                                         | Run a [program](#programs) that calls the agent's tools. `exec_wait` retrieves output from a program that is still running.                                                                         |
| `generate`                                                  | Make a picture, music, speech, a transcription or embeddings on the user's models.                                                                                                                  |
| `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent` | Start and steer [helpers](#helpers).                                                                                                                                                                |
| `ask`                                                       | Ask the user a [question](#questions) and wait for the answer.                                                                                                                                      |
| `tool_search`, `tool_call`                                  | Find and call [tools that other apps share](/docs/developers/apps/capabilities): the tools of your app's MCP servers, other apps' offered tools, and the tools of the connectors the user attached. |
| `workspace_open`                                            | Open a surface of an installed app beside the conversation: in a new tile, or as a tab when the window already has four tiles. It runs at every level.                                              |

Two core tools are added automatically when their conditions apply. Don't list them in `tools`:

- `finish`, which an agent gets by declaring a [result](#result)
- `memory`, which it gets with a memory store by naming `memory` in its [roots](#memory)

The check stops with an error such as `"agent.tools" names "finish", which an agent gets by declaring "result"`.

List each tool separately. Naming `bash` does not give it `bash_wait`, and naming `exec` does not give it `exec_wait`. The tools the model is offered stay the same for the whole conversation. A tool it finds from another app is called through `tool_call` or from a program, and never added to the list.

Your app's tools are the names you declare under `tools`. See [Build a tool](/docs/developers/apps/tools).

## Let the agent run programs (`exec`) {#programs}

With `exec`, the model writes one JavaScript program instead of a chain of calls. For example, it reads twenty files and keeps a line of each, or it searches and then calls a tool on each hit:

```javascript
const found = await tools.find({ root: 'workspace', query: '*.md' });
for (const path of found.text.split('\n').slice(0, 20)) {
  const file = await tools.read({ root: 'workspace', path });
  text(path + ': ' + file.text.split('\n')[0]);
}
```

The program runs in a bare JavaScript engine, with no Node, no files and no network. It reaches everything through the global `tools`, which has one async function per tool, as `tools["<its name>"]`:

- each tool the agent may call, except `exec`, `exec_wait`, `ask`, `finish`, `tool_search` and `tool_call`
- each tool the app can call from [other apps](/docs/developers/apps/capabilities)

Use `text()` to return text from the program.

A tool resolves to `{ text, structured, assets }`, with the fields of its structured result beside them. A refused or failed call rejects with the reason. Every call a program makes is an ordinary call of that tool. It follows the app's permission level, including any required approval, and appears in the transcript under the program's row.

`picture(assetId)` shows a picture. `store(key, value)` and `load(key)` keep JSON values between the programs of one conversation.

If a program still runs after `yield_s` seconds, `exec` returns its cell number and the program keeps running. Use `exec_wait` to retrieve its output or stop it. A program can outlive its turn. Tool calls made between turns wait for the next turn.

A program stops at its end, when the user stops it, when the conversation is deleted, when the app is updated, disabled or removed, and when Hearthscale stops. It never resumes after a restart.

Limits:

- Each program is limited to ten minutes, 200 calls and 1 MB of output.
- At most four programs can run concurrently in one conversation.
- Values saved with `store` share a 1 MB limit per conversation.
- A program's heap may hold an eighth of the memory the computer had free when the program started, and its array buffers another eighth.

## Delegate tasks to helpers {#helpers}

With `spawn_agent`, the agent delegates a task to a helper: a separate conversation in the same app that runs while the parent agent continues. The helper sees only the task and the agent's messages, never the conversation that started it.

- `spawn_agent` returns the helper's id at once.
- `wait_agents` waits until helpers end their turns, and returns each one's final reply, or its result.
- `message_agent` sends a message to a helper and can interrupt it.
- `stop_agent` closes it.

A helper runs on the default agent, or on a [named agent](#named-agents) when the model names one in the `agent` argument. It gets its agent's tools, except the four that start and steer helpers, so helpers cannot delegate further. A conversation can have up to four open helpers.

A helper's usage counts against the parent conversation's latest turn [budget](#budget), even after that turn ends. Stopping that conversation stops its helpers.

## Ask the user a question {#questions}

With `ask`, the agent shows a question card and waits for the user's answer. The user picks one of up to four choices the agent offers, or types their own answer in the composer. The turn resumes with the answer.

The card asks at every [permission level](/docs/developers/apps/permissions#levels) and grants nothing. It never expires, and waits until the user answers or stops the turn. In a conversation started by an app's backend, there is no user to answer. `ask` returns immediately: `Nobody can answer now: no person takes part in this conversation. Decide yourself, or end with what you have.`

## Keep notes across conversations (`memory`) {#memory}

An agent that names `memory` in its `roots` keeps notes across the conversations of a project.

- In a conversation filed in a project, the `memory` root is that project's store. The agent gets the `memory` tool without naming it in `tools`.
- Outside a project, the `memory` root is the app's store for all its conversations outside projects. It is there only when the user switches the app on under **Your user-wide notes** in **Settings → Memory**. The agent then gets the `memory` tool too.

Use the `memory` tool to save or remove a note:

- `remember` takes a short title and the fact. It writes the note as a file with front matter, and adds a line to the store's `index.md`.
- `forget` takes the title of a note in the index.

The file tools read the notes and never write them. The prompt carries the store's index at the start of every conversation, marked as notes to weigh and check rather than instructions. The agent reads a note's file with `read` on the `memory` root.

When the user switches memory off, no agent gets the root. If an agent that names `memory` has no store, its prompt says why and where the user turns memory on. The agent can then explain why it cannot save the note.

## Give the agent skills {#skills}

```json
"agent": { "skills": ["skills"], "tools": ["read"] }
```

`agent.skills` names folders of skills, each `<name>/SKILL.md`. Hearthscale lists their names and the first sentences of their descriptions in the prompt, alongside the user's skills and skills shared by other apps. The agent reads a skill's `SKILL.md` with the `read` tool when it needs it, so an agent with skills names `read` in its `tools`. If two skills share a name, the app's skill wins.

Users can select a skill by typing `/` in the composer. The menu lists the composer's commands first: `/compact` to compact the conversation now, and `/fork` to continue from the last answer in a new conversation. Then it lists the skills this agent has. The selected skill is appended to the message with an instruction to read its `SKILL.md` first.

A skill the user switched off under **Settings → Skills** is neither in the prompt nor in the menu. See [Build a skill](/docs/developers/extensions/skills).

## Set a turn budget (`budget`) {#budget}

```json
"agent": { "budget": { "tokens": 200000, "rounds": 40 } }
```

`budget` limits each turn. For accounting, a turn includes usage from its starting message until the next turn starts. This includes work by helpers, even helpers started in an earlier turn.

- `tokens` limits the combined token usage of the turn and its helpers.
- `rounds` limits agent-loop model requests, including helpers' requests. Model calls inside tools, image descriptions and compaction count toward `tokens`, but do not add rounds.

The agent's requests, the model calls of your tools' functions, the descriptions of pictures, compaction and the helpers' work all count. Each request counts the whole history the model reads. An Auto review of a call is not charged.

A turn's own budget does not block its first request, regardless of size. A helper's first request is still subject to its parent's budget. When a later request could cross a limit, the turn stops before it, and the transcript says so. The next message starts a new turn with the full budget, allowing the user to continue the conversation.

Hearthscale reads the budget from your manifest when each turn starts, so a conversation another app starts runs under it too. A helper on a named agent that declares a budget is also held to that budget in each of its turns. A helper's first request is held to its parent's turn.

Hearthscale keeps turn budget counters in memory. After a restart, a resumed turn counts from the resume. A helper whose parent has run no turn since then is held only to its agent's budget.

## Return a typed result {#result}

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

`result` is an object schema: the typed answer a conversation of this agent returns to whoever started it.

When a helper's parent or another app's backend starts the conversation, the agent gets the `finish` tool, whose input is this schema. Calling `finish` ends the turn with the result. A turn that ends without it gets one reminder, and then stops with the reason `no_result`. The caller reads the result from `wait_agents`, or from [`ctx.sessions.wait`](/docs/developers/apps/sessions).

A conversation the user starts with the agent asks for no result, and an agent never names `finish` in `tools`.

## Add named agents {#named-agents}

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

`agents` declares additional agents alongside the default agent. Each accepts the same fields, including an optional `description`, except that only the default agent can enable `projects`.

The default agent's `spawn_agent` tool can start a helper on a named agent. The model picks one by its key, and reads each agent's `name` and `description` to choose. Describe the tasks each named agent should handle. Another app that starts a conversation in this app can name one too. Only the default agent files conversations into projects.

## Show conversations and projects {#conversations-and-projects}

Your views control where the app's conversations appear. A view lists them with [`hearthscale/sessions/list`](/docs/developers/reference/bridge#sessions) and shows one in a [`chat` slot](/docs/developers/views/slots#chat), in a sidebar or any other way.

With `projects: true`, users can group conversations into projects. Each project is a folder under the app's workspace, and the agent works in it. The `project` root and the folder's `AGENTS.md` belong to that conversation. See [Roots](/docs/developers/apps/roots).

---
title: Give your app an agent
description: Configure your app's agent with model requirements, instructions, tools, skills and a budget.
---

Declare `agent` in `app.json` to give your app an assistant. Hearthscale runs
the conversations; your backend implements custom tools.

## Set model requirements {#the-model}

```json
"agent": {
  "name": "Hello",
  "model": { "kind": "chat", "tools": true, "recommend": ["qwen/qwen3.5-9b"] }
}
```

Model selection uses the conversation's choice, the app's choice, the user's
default, your recommendations, the model the Server recommends for that
device, then the first other available model that leaves enough memory.
Recommendations use model ids and must meet the requirements. An
explicitly selected model that cannot run produces an error.

- `vision: true` declares picture support. Users can attach pictures either
  way; non-vision models receive descriptions when a local vision model is available.
- `sampling` accepts `temperature` (0–2), `topP` (0–1) and positive `maxTokens`.
- `reasoning` sets how much the model thinks before it answers: `none` (Off),
  `low`, `medium`, `high` or `max`. Without it, a conversation thinks at the
  model's own level. On a model with two or more levels, a level the user
  picks beside the model picker goes over it, and **Default** in that menu
  returns the conversation to it. A model that lacks the level thinks at
  the nearest one it has, and a model that does not think ignores it.

## Write the agent's instructions {#instructions}

```json
"agent": { "prompt": ["prompt/system.md", "prompt/style.md"] }
```

Prompt files load in order, after Hearthscale's rules and before the shared
tools, roots, skills, user instructions and conversation context. Project or
workspace `AGENTS.md` and the memory index supply conversation context.

Prompt files and the skills list are reread each turn. Each turn appends the
date and the time. The first entries of each attached folder and workspace
changes are appended when they change; unchanged information is not repeated.
An agent with `tool_call` also gets up to five tools beyond its own list that
match the user's message, found by the same search as `tool_search`.
`compaction.focus` specifies what summaries of long conversations must preserve.

On a model under 15 billion parameters, as its card states, the prompt is
shorter. Core tools carry short descriptions, and an agent with `tool_call`
reaches `generate`, the helper tools and `exec_wait` through it, from one line
each in the prompt instead of the tool list. Each skill gets a shorter line.
The prompt follows the conversation's model, so it changes only when the model
does.

A reply that would end the turn is set aside once, and the request sent again
carries a reminder, when it announces a step without making a call, or when it
states figures, such as a sum, that no tool result or user message holds while
no `python`, `bash` or `exec` call ran in the turn.

## Give the agent tools {#tools}

List every tool explicitly, including companion wait tools:

```json
"agent": { "tools": ["read", "grep", "greet", "exec", "exec_wait", "tool_search", "tool_call"] }
```

| Tools                                                       | Purpose                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `read`, `write`, `edit`, `find`, `grep`                     | Files in the agent's roots.                                                                                                 |
| `file_search`                                               | Passages of the files in the index's places that the conversation can read, by words and meaning, with a link to each page. |
| `bash`, `bash_wait`                                         | Sandboxed commands, including background input and output.                                                                  |
| `python`                                                    | Python code, each call in a new sandboxed process, with the [Python that ships](/docs/developers/apps/environment#python).  |
| `exec`, `exec_wait`                                         | JavaScript programs that call tools.                                                                                        |
| `generate`                                                  | Jobs of the models the app can run: images, video, music, speech, transcription, embeddings and more.                       |
| `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent` | Helpers.                                                                                                                    |
| `ask`                                                       | Questions for the user.                                                                                                     |
| `tool_search`, `tool_call`                                  | Tools from MCP servers, attached connectors and other apps.                                                                 |
| `workspace_open`                                            | Open an app surface beside the conversation, at every level.                                                                |

Your own tool names come from the manifest's `tools`. Do not list `finish` or
`memory`: Hearthscale adds them through `result` and `roots` respectively.
The model's tool list stays fixed for the conversation; discovered tools use
`tool_call` or programs. See [Build a tool](/docs/developers/apps/tools).

## Let the agent run programs (`exec`) {#programs}

`exec` runs JavaScript with async functions under `tools`, without Node, direct
filesystem access or networking. It exposes callable tools except `exec`,
`exec_wait`, `ask`, `finish`, `tool_search` and `tool_call`, plus accessible
tools from other apps.

Tool results contain `{ text, structured, assets, links }` and structured
fields; `links` holds each `{ uri, name }` a result links to, such as the
file `read` read. Failures reject. Calls keep the conversation's
permissions and appear in the transcript. Use `text()` for output, `picture(assetId)` for pictures, and
`store(key, value)` / `load(key)` for JSON shared between programs.

After `yield_s`, a running program returns a cell number. Use `exec_wait` for
output or cancellation. Programs may outlive a turn, but calls between turns
wait for the next turn. Programs never resume after a restart and stop when
the conversation is deleted or the app is updated, disabled or removed.

Limits: ten minutes, 200 calls and 1 MB output per program; four concurrent
programs and 1 MB stored JSON per conversation. Heap and array buffers each
have a cap of one eighth of the memory free at startup.

## Delegate tasks to helpers {#helpers}

`spawn_agent` starts a separate conversation and returns its ID immediately.
The helper receives the task and subsequent messages, not the parent's history.
Use `message_agent` to steer it, `wait_agents` for its final reply or result,
and `stop_agent` to close it.

Set `agent` to a named agent's key, or omit it for the default agent. Up to
four helpers can be open. Helpers cannot delegate further. Their usage counts
against the parent's latest turn budget, even after that turn ends. Stopping
the parent stops its helpers.

## Ask the user a question {#questions}

`ask` offers up to four choices and a free-text answer at every permission
level. It grants no access and waits until answered or the turn stops.
Conversations started by a backend have no user to answer; `ask` returns
immediately with that explanation.

## Keep notes across conversations (`memory`) {#memory}

Add `memory` to `agent.roots`. Project conversations use that project's store.
Outside projects, the app's shared store is available only when enabled under
**Settings → Memory → Your user-wide notes**. A missing store is explained in
the prompt.

The `memory` tool's `remember` action saves a title and fact; `forget` removes
a note by title. The prompt includes an index, and `read` opens notes. File
tools cannot write them. Disabling memory removes the root and tool.

## Give the agent skills {#skills}

```json
"agent": { "skills": ["skills"], "tools": ["read"] }
```

Each skill is a `<name>/SKILL.md` under a listed folder. The prompt lists
skills; `read` retrieves their instructions when needed. Users can select them
with `/`. Disabled skills are excluded, and an app's skill wins a name collision.
See [Build a skill](/docs/developers/extensions/skills).

## Set a turn budget (`budget`) {#budget}

```json
"agent": { "budget": { "tokens": 200000, "rounds": 40 } }
```

`tokens` counts the turn and helpers, including tool model calls, picture
descriptions and compaction. Each request counts its full input history.
`rounds` counts only agent-loop requests, including helpers. Auto reviews
count toward neither.

The turn's first request is allowed regardless of its own budget; a helper's
first request is still subject to its parent's. Later requests that could
cross a limit stop the turn. A new message starts with the full budget.
Named helpers also obey their own declared budgets.

Budgets are read at turn start. Counters are in memory and restart from zero
on resume after a daemon restart. Until the parent runs again, a helper has
only its own agent's budget.

## Return a typed result {#result}

Declare an object schema in `result`:

```json
"result": {
  "type": "object",
  "properties": { "summary": { "type": "string" } },
  "required": ["summary"]
}
```

When a helper's parent or a backend starts the conversation, Hearthscale adds
`finish` with this schema. Calling it ends the turn with a typed result, read
through `wait_agents` or [`ctx.sessions.wait`](/docs/developers/apps/sessions).
Ending without it gets one reminder, then `no_result`. User-started
conversations do not require a result.

## Add named agents {#named-agents}

```json
"agents": {
  "reviewer": {
    "name": "Reviewer",
    "description": "Reviews code changes for mistakes.",
    "model": { "kind": "chat" },
    "prompt": ["prompt/review.md"]
  }
}
```

Named agents take the default agent's fields except `projects`. Helpers and
other apps select them by key. Give each a description that explains its task.

## Show conversations and projects {#conversations-and-projects}

Your view lists conversations with
[`hearthscale/sessions/list`](/docs/developers/reference/bridge#sessions) and
displays one in a [`chat` slot](/docs/developers/views/slots#chat).

Set `projects: true` on the default agent to group conversations into project
folders. Each gets a `project` root and its folder's `AGENTS.md`.
See [Roots](/docs/developers/apps/roots).
